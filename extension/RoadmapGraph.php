<?php

final class RoadmapGraph {

  const MAX_GRAPH_NODES = 500;
  const MAX_CYCLE_NODES = 2000;

  public static function load(
    PhabricatorUser $viewer,
    $task_id,
    $pattern_override = null,
    $days_override = null) {

    $root = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array((int)$task_id))
      ->needProjectPHIDs(true)
      ->executeOne();
    if (!$root) {
      return null;
    }
    self::triggerLib();
    $pattern = roadmap_release_pattern_ok($pattern_override)
      ? $pattern_override
      : roadmap_release_pattern_from_text(
          $root->getDescription(),
          self::defaultReleasePattern());
    $days_field = roadmap_days_field_ok($days_override)
      ? $days_override
      : roadmap_days_field_from_text(
          $root->getDescription(),
          self::defaultDaysField());

    // Frontier-batched BFS (1 edge query + 1 task query per depth level).
    $tasks = array($root->getPHID() => $root);
    $children = array();
    $frontier = array($root->getPHID());
    $edge_type = ManiphestTaskDependsOnTaskEdgeType::EDGECONST;
    $truncated = false;

    while ($frontier) {
      if (count($tasks) >= self::MAX_GRAPH_NODES) {
        $truncated = true;
        break;
      }
      $edges = id(new PhabricatorEdgeQuery())
        ->withSourcePHIDs($frontier)
        ->withEdgeTypes(array($edge_type));
      $edges->execute();

      $missing = array();
      foreach ($frontier as $phid) {
        $child_phids = $edges->getDestinationPHIDs(array($phid), array($edge_type));
        $children[$phid] = $child_phids;
        foreach ($child_phids as $child_phid) {
          if (empty($tasks[$child_phid]) && empty($missing[$child_phid])) {
            $missing[$child_phid] = $child_phid;
          }
        }
      }

      if (!$missing) {
        break;
      }
      $budget = self::MAX_GRAPH_NODES - count($tasks);
      if (count($missing) > $budget) {
        $missing = array_slice($missing, 0, $budget, true);
        $truncated = true;
      }
      $loaded = id(new ManiphestTaskQuery())
        ->setViewer($viewer)
        ->withPHIDs(array_values($missing))
        ->needProjectPHIDs(true)
        ->execute();
      $next_frontier = array();
      foreach ($loaded as $child) {
        $cphid = $child->getPHID();
        if (empty($tasks[$cphid])) {
          $tasks[$cphid] = $child;
          $next_frontier[] = $cphid;
        }
      }
      $frontier = $next_frontier;
    }

    $parents = array();
    foreach ($children as $parent_phid => $child_phids) {
      foreach ($child_phids as $child_phid) {
        if (empty($parents[$child_phid])) {
          $parents[$child_phid] = array();
        }
        $parents[$child_phid][] = $parent_phid;
      }
    }

    $unresolved = array();
    foreach ($children as $child_phids) {
      foreach ($child_phids as $child_phid) {
        if (empty($tasks[$child_phid])) {
          $unresolved[$child_phid] = $child_phid;
        }
      }
    }
    $locked = self::lockedIds($viewer, array_values($unresolved));

    $project_phids = array();
    foreach ($tasks as $task) {
      foreach ($task->getProjectPHIDs() as $project_phid) {
        $project_phids[$project_phid] = $project_phid;
      }
    }
    $project_names = self::projectNames($viewer, array_values($project_phids));
    $release_projects = self::releaseProjects($viewer, $pattern);

    $owner_phids = array();
    foreach ($tasks as $task) {
      if ($task->getOwnerPHID()) {
        $owner_phids[$task->getOwnerPHID()] = $task->getOwnerPHID();
      }
    }
    $owners = array();
    if ($owner_phids) {
      $users = id(new PhabricatorPeopleQuery())
        ->setViewer($viewer)
        ->withPHIDs(array_values($owner_phids))
        ->execute();
      foreach ($users as $user) {
        $owners[$user->getPHID()] = $user->getUsername();
      }
    }

    $days_label = null;
    $roadmap_tags = self::roadmapTagPatterns();
    $done_statuses = self::doneStatuses();
    $all_tags_set = array();
    $tag_phids = array();
    $records = array();
    foreach ($tasks as $phid => $task) {
      $releases = array();
      $tags = array();
      $has_roadmap_tag = false;
      foreach ($task->getProjectPHIDs() as $project_phid) {
        if (empty($project_names[$project_phid])) {
          continue;
        }
        $name = $project_names[$project_phid];
        if (roadmap_is_release_name($name, $pattern)) {
          $releases[] = $name;
        } else {
          if (!in_array($name, $tags, true)) {
            $tags[] = $name;
          }
          $all_tags_set[$name] = true;
          $tag_phids[$name] = $project_phid;
        }
        if ($roadmap_tags && roadmap_is_roadmap_tag($name, $roadmap_tags)) {
          $has_roadmap_tag = true;
        }
      }
      sort($releases, SORT_NATURAL);
      sort($tags, SORT_NATURAL);
      $sub_ids = array();
      foreach (idx($children, $phid, array()) as $child_phid) {
        if (isset($tasks[$child_phid])) {
          $sub_ids[] = (int)$tasks[$child_phid]->getID();
        } else if (isset($locked[$child_phid])) {
          $sub_ids[] = (int)$locked[$child_phid];
        }
      }
      $parent_ids = array();
      foreach (idx($parents, $phid, array()) as $parent_phid) {
        if (isset($tasks[$parent_phid])) {
          $parent_ids[] = (int)$tasks[$parent_phid]->getID();
        }
      }
      $custom = self::readTaskCustomFields($task, $days_field);
      if ($days_label === null && !empty($custom['daysLabel'])) {
        $days_label = $custom['daysLabel'];
      }
      $due = $custom['due'];
      $description = (string)$task->getDescription();
      $records[] = array(
        'id' => (int)$task->getID(),
        'phid' => $task->getPHID(),
        'monogram' => 'T'.$task->getID(),
        'title' => $task->getTitle(),
        'status' => $task->getStatus(),
        'statusName' => ManiphestTaskStatus::getTaskStatusName($task->getStatus()),
        'closed' => (bool)$task->isClosed(),
        'owner' => idx($owners, $task->getOwnerPHID()),
        'priority' => ManiphestTaskPriority::getTaskPriorityName($task->getPriority()),
        'priorityValue' => (int)$task->getPriority(),
        'points' => $task->getPoints(),
        'due' => $due ? gmdate('Y-m-d', $due) : null,
        'dueEpoch' => $due,
        'dateModified' => $task->getDateModified() ? (int)$task->getDateModified() : null,
        'fibonacci' => $custom['fibonacci'],
        'hasRoadmap' => roadmap_has_trigger($description) || $has_roadmap_tag,
        'releases' => $releases,
        'tags' => $tags,
        'subtaskIds' => $sub_ids,
        'parentIds' => $parent_ids,
        'uri' => PhabricatorEnv::getProductionURI('/T'.$task->getID()),
        'isRoot' => $phid === $root->getPHID(),
        'locked' => false,
      );
    }

    foreach ($locked as $phid => $id) {
      $parent_ids = array();
      foreach (idx($parents, $phid, array()) as $parent_phid) {
        if (isset($tasks[$parent_phid])) {
          $parent_ids[] = (int)$tasks[$parent_phid]->getID();
        }
      }
      $records[] = array(
        'id' => (int)$id,
        'phid' => $phid,
        'monogram' => 'T'.$id,
        'title' => 'LOCKED',
        'locked' => true,
        'status' => 'open',
        'statusName' => '',
        'closed' => false,
        'owner' => null,
        'priority' => null,
        'priorityValue' => 0,
        'points' => null,
        'due' => null,
        'dueEpoch' => null,
        'dateModified' => null,
        'fibonacci' => null,
        'hasRoadmap' => false,
        'releases' => array(),
        'tags' => array(),
        'subtaskIds' => array(),
        'parentIds' => $parent_ids,
        'uri' => PhabricatorEnv::getProductionURI('/T'.$id),
        'isRoot' => false,
      );
    }

    $all_tags = array_keys($all_tags_set);
    sort($all_tags, SORT_NATURAL);

    return array(
      'rootId' => (int)$root->getID(),
      'tasks' => $records,
      'releases' => $release_projects,
      'tags' => $all_tags,
      'tagPhids' => $tag_phids ? $tag_phids : new stdClass(),
      'users' => self::listActiveUsers($viewer),
      'statuses' => self::listStatuses(),
      'priorities' => self::listPriorities(),
      'doneStatuses' => $done_statuses,
      'daysLabel' => $days_label ? $days_label : 'Fibonacci days',
      'truncated' => $truncated,
    );
  }

  public static function listStatuses() {
    $map = ManiphestTaskStatus::getTaskStatusMap();
    $out = array();
    foreach ($map as $key => $name) {
      $out[] = array(
        'value' => (string)$key,
        'name' => (string)$name,
        'closed' => (bool)ManiphestTaskStatus::isClosedStatus($key),
      );
    }
    return $out;
  }

  public static function setStatus(PhabricatorUser $viewer, $task_id, $status_key) {
    $status_key = trim((string)$status_key);
    $map = ManiphestTaskStatus::getTaskStatusMap();
    if ($status_key === '' || !isset($map[$status_key])) {
      throw new Exception(pht('Unknown status "%s".', $status_key));
    }
    $task = self::needTask($viewer, $task_id);
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
        ->setNewValue($status_key),
    ));
  }

  public static function listPriorities() {
    $config = ManiphestTaskPriority::getConfig();
    $out = array();
    foreach ($config as $code => $spec) {
      if (!is_array($spec) || !empty($spec['disabled'])) {
        continue;
      }
      $keywords = isset($spec['keywords']) && is_array($spec['keywords'])
        ? array_values($spec['keywords'])
        : array();
      $kw = $keywords ? (string)$keywords[0] : '';
      if ($kw === '') {
        continue;
      }
      $out[] = array(
        'value' => (int)$code,
        'keyword' => $kw,
        'name' => isset($spec['name']) ? (string)$spec['name'] : $kw,
        'color' => isset($spec['color']) ? (string)$spec['color'] : '',
      );
    }
    usort($out, array('RoadmapGraph', 'comparePriorities'));
    return $out;
  }

  public static function comparePriorities(array $a, array $b) {
    if ($b['value'] === $a['value']) {
      return 0;
    }
    return ($b['value'] > $a['value']) ? 1 : -1;
  }

  public static function setPriority(PhabricatorUser $viewer, $task_id, $priority_keyword) {
    $kw = trim((string)$priority_keyword);
    if ($kw === '') {
      throw new Exception(pht('Priority keyword is required.'));
    }
    $resolved = ManiphestTaskPriority::getTaskPriorityFromKeyword($kw);
    if ($resolved === null) {
      throw new Exception(pht('Unknown priority "%s".', $kw));
    }
    $task = self::needTask($viewer, $task_id);
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskPriorityTransaction::TRANSACTIONTYPE)
        ->setNewValue($kw),
    ));
  }

  public static function doneStatuses() {
    self::triggerLib();
    $configured = PhabricatorEnv::getEnvConfigIfExists('roadmap.done-statuses');
    if (is_string($configured) && trim($configured) !== '') {
      return roadmap_parse_tag_patterns($configured);
    }
    return array();
  }

  public static function isSoftClosedStatus($status, $status_name, array $done_statuses) {
    if (!$done_statuses) {
      return false;
    }
    $st = strtolower(trim((string)$status));
    $nm = strtolower(trim((string)$status_name));
    $st_norm = preg_replace('/[\s_-]+/', '', $st);
    $nm_norm = preg_replace('/[\s_-]+/', '', $nm);
    foreach ($done_statuses as $entry) {
      $cand = strtolower(trim((string)$entry));
      $cand_norm = preg_replace('/[\s_-]+/', '', $cand);
      if ($cand !== '' && (
        $cand === $st ||
        $cand === $nm ||
        ($cand_norm !== '' && ($cand_norm === $st_norm || $cand_norm === $nm_norm))
      )) {
        return true;
      }
    }
    return false;
  }

  public static function listActiveUsers(PhabricatorUser $viewer) {
    $users = id(new PhabricatorPeopleQuery())
      ->setViewer($viewer)
      ->withIsDisabled(false)
      ->setLimit(200)
      ->execute();
    $out = array();
    foreach ($users as $u) {
      $out[] = array(
        'phid' => $u->getPHID(),
        'username' => $u->getUsername(),
        'realName' => (string)$u->getRealName(),
      );
    }
    usort($out, array('RoadmapGraph', 'compareUsers'));
    return $out;
  }

  public static function compareUsers(array $a, array $b) {
    return strcasecmp($a['username'], $b['username']);
  }

  public static function assign(PhabricatorUser $viewer, $task_id, $owner_phid) {
    $task = self::needTask($viewer, $task_id);
    $val = ($owner_phid !== null && $owner_phid !== '') ? (string)$owner_phid : null;
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskOwnerTransaction::TRANSACTIONTYPE)
        ->setNewValue($val),
    ));
  }

  public static function setColumn(PhabricatorUser $viewer, $task_id, $column_phid) {
    $column_phid = trim((string)$column_phid);
    if ($column_phid === '') {
      throw new Exception(pht('Column PHID is required.'));
    }
    $task = self::needTask($viewer, $task_id);
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_COLUMNS)
        ->setNewValue(array(array('columnPHID' => $column_phid))),
    ));
  }

  public static function markRoadmap(PhabricatorUser $viewer, $task_id, $pattern = null) {
    self::triggerLib();
    $task = self::needTask($viewer, $task_id);
    $desc = (string)$task->getDescription();
    if (roadmap_has_trigger($desc)) {
      return;
    }
    $line = 'RoadmapPhabricatorRender';
    if ($pattern !== null && roadmap_release_pattern_ok($pattern)) {
      $pat = trim((string)$pattern);
      $default = self::defaultReleasePattern();
      if ($pat !== '' && $pat !== $default) {
        if (preg_match('/\s/', $pat)) {
          $line .= ' releases:"'.str_replace('"', '', $pat).'"';
        } else {
          $line .= ' releases:'.$pat;
        }
      }
    }
    $next = (trim($desc) === '') ? ($line."\n") : (rtrim($desc)."\n\n".$line."\n");
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskDescriptionTransaction::TRANSACTIONTYPE)
        ->setNewValue($next),
    ));
  }

  public static function move(
    PhabricatorUser $viewer,
    $root_id,
    $task_id,
    $release,
    $pattern_override = null,
    $days_override = null) {

    $task = self::needTask($viewer, $task_id);
    $pattern = self::releasePatternFor($viewer, $root_id, $pattern_override);
    $releases = self::releaseProjects($viewer, $pattern);
    $by_phid = array();
    $by_name = array();
    foreach ($releases as $row) {
      $by_phid[$row['phid']] = $row['name'];
      $by_name[$row['name']] = $row['phid'];
    }
    $remove = array();
    foreach ($task->getProjectPHIDs() as $phid) {
      if (isset($by_phid[$phid])) {
        $remove[$phid] = $phid;
      }
    }
    $add = array();
    if ($release !== null && $release !== '') {
      if (empty($by_name[$release])) {
        throw new Exception(pht('Unknown release %s.', $release));
      }
      $phid = $by_name[$release];
      $add[$phid] = $phid;
      unset($remove[$phid]);
    }
    $value = array();
    if ($add) {
      $value['+'] = $add;
    }
    if ($remove) {
      $value['-'] = $remove;
    }
    if ($value) {
      self::apply($viewer, $task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
          ->setMetadataValue(
            'edge:type',
            PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
          ->setNewValue($value),
      ));
    }
    return self::load($viewer, $root_id, $pattern_override, $days_override);
  }

  public static function bulkApply(PhabricatorUser $viewer, array $payload, $pattern) {
    $op = trim((string)idx($payload, 'op'));
    $raw_ids = idx($payload, 'taskIds');
    if (!is_array($raw_ids) || !$raw_ids) {
      throw new Exception(pht('Select at least one task.'));
    }
    $ids = array();
    foreach ($raw_ids as $rid) {
      $tid = (int)$rid;
      if ($tid > 0 && !isset($ids[$tid])) {
        $ids[$tid] = $tid;
      }
    }
    if (!$ids) {
      throw new Exception(pht('Select at least one task.'));
    }
    if (count($ids) > 200) {
      throw new Exception(pht('Bulk updates are capped at 200 tasks per action.'));
    }

    if ($op === 'move') {
      $rel = idx($payload, 'release');
      $target = ($rel !== null && $rel !== '') ? (string)$rel : null;
      foreach ($ids as $tid) {
        self::moveReleaseOnly($viewer, 0, $tid, $target, $pattern);
      }
    } else if ($op === 'setStatus') {
      $st = trim((string)idx($payload, 'status'));
      foreach ($ids as $tid) {
        self::setStatus($viewer, $tid, $st);
      }
    } else if ($op === 'setPriority') {
      $prio = trim((string)idx($payload, 'priority'));
      foreach ($ids as $tid) {
        self::setPriority($viewer, $tid, $prio);
      }
    } else if ($op === 'assign') {
      $owner = idx($payload, 'ownerPHID');
      foreach ($ids as $tid) {
        self::assign($viewer, $tid, $owner);
      }
    } else if ($op === 'setColumn') {
      $col = trim((string)idx($payload, 'columnPHID'));
      foreach ($ids as $tid) {
        self::setColumn($viewer, $tid, $col);
      }
    } else if ($op === 'close') {
      foreach ($ids as $tid) {
        self::setStatus($viewer, $tid, 'resolved');
      }
    } else if ($op === 'editTags') {
      $add_phids = is_array(idx($payload, 'addPhids')) ? $payload['addPhids'] : array();
      $remove_phids = is_array(idx($payload, 'removePhids')) ? $payload['removePhids'] : array();
      foreach ($ids as $tid) {
        self::setTags($viewer, $tid, $add_phids, $remove_phids, $pattern);
      }
    } else {
      throw new Exception(pht('Unknown bulk operation "%s".', $op));
    }
  }

  public static function searchProjects(PhabricatorUser $viewer, $query, $pattern = null) {
    self::triggerLib();
    if (!roadmap_release_pattern_ok($pattern)) {
      $pattern = self::defaultReleasePattern();
    }
    $q = trim((string)$query);
    $pq = id(new PhabricatorProjectQuery())
      ->setViewer($viewer)
      ->withStatuses(array(PhabricatorProjectStatus::STATUS_ACTIVE))
      ->setLimit(40);
    if ($q !== '') {
      $tokens = preg_split('/\s+/', $q);
      $clean = array();
      foreach ($tokens as $tok) {
        if ($tok !== '') {
          $clean[] = $tok;
        }
      }
      if ($clean) {
        $pq->withNameTokens($clean);
      }
    }
    $projects = $pq->execute();
    $out = array();
    foreach ($projects as $proj) {
      $name = (string)$proj->getName();
      if ($name === '' || roadmap_is_release_name($name, $pattern)) {
        continue;
      }
      $out[] = array(
        'name' => $name,
        'phid' => $proj->getPHID(),
      );
      if (count($out) >= 25) {
        break;
      }
    }
    usort($out, array('RoadmapGraph', 'compareNamedRows'));
    return $out;
  }

  public static function compareNamedRows($a, $b) {
    return strnatcasecmp($a['name'], $b['name']);
  }

  private static function filterNonReleaseProjectPHIDs(
    PhabricatorUser $viewer,
    array $phids,
    $pattern = null) {

    self::triggerLib();
    if (!roadmap_release_pattern_ok($pattern)) {
      $pattern = self::defaultReleasePattern();
    }
    $clean = array();
    foreach ($phids as $p) {
      $ps = trim((string)$p);
      if ($ps !== '') {
        $clean[$ps] = $ps;
      }
    }
    if (!$clean) {
      return array();
    }
    $names = self::projectNames($viewer, array_values($clean));
    $out = array();
    foreach ($clean as $phid) {
      if (isset($names[$phid]) && roadmap_is_release_name($names[$phid], $pattern)) {
        continue;
      }
      $out[$phid] = $phid;
    }
    return $out;
  }

  public static function setTags(
    PhabricatorUser $viewer,
    $task_id,
    array $add_phids,
    array $remove_phids,
    $pattern = null) {

    $task = self::needTask($viewer, $task_id);
    $add = self::filterNonReleaseProjectPHIDs($viewer, $add_phids, $pattern);
    $remove = self::filterNonReleaseProjectPHIDs($viewer, $remove_phids, $pattern);
    foreach (array_keys($add) as $phid) {
      unset($remove[$phid]);
    }
    $current = array();
    foreach ($task->getProjectPHIDs() as $cphid) {
      $current[$cphid] = true;
    }
    foreach (array_keys($add) as $phid) {
      if (isset($current[$phid])) {
        unset($add[$phid]);
      }
    }
    foreach (array_keys($remove) as $phid) {
      if (!isset($current[$phid])) {
        unset($remove[$phid]);
      }
    }
    $value = array();
    if ($add) {
      $value['+'] = $add;
    }
    if ($remove) {
      $value['-'] = $remove;
    }
    if ($value) {
      self::apply($viewer, $task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
          ->setMetadataValue(
            'edge:type',
            PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
          ->setNewValue($value),
      ));
    }
  }

  public static function bulk(
    PhabricatorUser $viewer,
    $root_id,
    array $payload,
    $pattern_override = null,
    $days_override = null) {

    $pattern = self::releasePatternFor($viewer, $root_id, $pattern_override);
    self::bulkApply($viewer, $payload, $pattern);
    return self::load($viewer, $root_id, $pattern_override, $days_override);
  }

  public static function bulkUndoApply(PhabricatorUser $viewer, array $payload, $pattern) {
    $op = trim((string)idx($payload, 'op'));
    $items = idx($payload, 'items');
    if (!is_array($items) || !$items) {
      throw new Exception(pht('Nothing to undo.'));
    }
    if (count($items) > 200) {
      throw new Exception(pht('Bulk undo is capped at 200 tasks per action.'));
    }
    foreach ($items as $item) {
      if (!is_array($item)) {
        continue;
      }
      $tid = (int)idx($item, 'taskId');
      if ($tid <= 0) {
        continue;
      }
      if ($op === 'move') {
        $rel = idx($item, 'release');
        $target = ($rel !== null && $rel !== '') ? (string)$rel : null;
        self::moveReleaseOnly($viewer, 0, $tid, $target, $pattern);
      } else if ($op === 'setStatus' || $op === 'close') {
        $st = trim((string)idx($item, 'status'));
        if ($st !== '') {
          self::setStatus($viewer, $tid, $st);
        }
      } else if ($op === 'setPriority') {
        $prio = trim((string)idx($item, 'priority'));
        if ($prio !== '') {
          self::setPriority($viewer, $tid, $prio);
        }
      } else if ($op === 'assign') {
        self::assign($viewer, $tid, idx($item, 'ownerPHID'));
      } else if ($op === 'setColumn') {
        $col = trim((string)idx($item, 'columnPHID'));
        if ($col !== '') {
          self::setColumn($viewer, $tid, $col);
        }
      } else if ($op === 'editTags') {
        $add_p = is_array(idx($item, 'addPhids')) ? $item['addPhids'] : array();
        $rem_p = is_array(idx($item, 'removePhids')) ? $item['removePhids'] : array();
        if ($add_p || $rem_p) {
          self::setTags($viewer, $tid, $add_p, $rem_p, $pattern);
        }
      } else {
        throw new Exception(pht('Unknown bulk undo operation "%s".', $op));
      }
    }
  }

  public static function commitBatchApply(
    PhabricatorUser $viewer,
    array $items,
    $pattern,
    $days_field = null,
    array $in_graph_phids = array()) {

    self::triggerLib();
    if (!roadmap_release_pattern_ok($pattern)) {
      $pattern = self::defaultReleasePattern();
    }
    if (!$items) {
      throw new Exception(pht('Nothing to commit.'));
    }
    if (count($items) > 200) {
      throw new Exception(pht('Batch commit is capped at 200 tasks per push.'));
    }
    $releases = self::releaseProjects($viewer, $pattern);
    $rel_by_phid = array();
    $rel_by_name = array();
    foreach ($releases as $row) {
      $rel_by_phid[$row['phid']] = $row['name'];
      $rel_by_name[$row['name']] = $row['phid'];
    }
    $parent_edge_type = ManiphestTaskDependedOnByTaskEdgeType::EDGECONST;

    foreach ($items as $item) {
      if (!is_array($item)) {
        continue;
      }
      $tid = (int)idx($item, 'taskId');
      if ($tid <= 0) {
        continue;
      }
      $task = self::needTask($viewer, $tid);
      $xactions = array();

      if (array_key_exists('status', $item)) {
        $st = trim((string)$item['status']);
        if ($st !== '') {
          $xactions[] = id(new ManiphestTransaction())
            ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
            ->setNewValue($st);
        }
      }

      if (array_key_exists('priority', $item)) {
        $prio = trim((string)$item['priority']);
        if ($prio !== '') {
          $xactions[] = id(new ManiphestTransaction())
            ->setTransactionType(ManiphestTaskPriorityTransaction::TRANSACTIONTYPE)
            ->setNewValue($prio);
        }
      }

      if (array_key_exists('ownerPHID', $item)) {
        $owner = $item['ownerPHID'];
        $owner_val = ($owner !== null && trim((string)$owner) !== '') ? trim((string)$owner) : null;
        $xactions[] = id(new ManiphestTransaction())
          ->setTransactionType(ManiphestTaskOwnerTransaction::TRANSACTIONTYPE)
          ->setNewValue($owner_val);
      }

      if (array_key_exists('columnPHID', $item)) {
        $col = trim((string)$item['columnPHID']);
        if ($col !== '') {
          $xactions[] = id(new ManiphestTransaction())
            ->setTransactionType(PhabricatorTransactions::TYPE_COLUMNS)
            ->setNewValue(array(array('columnPHID' => $col)));
        }
      }

      if (array_key_exists('days', $item)) {
        $raw_days = $item['days'];
        $days_val = ($raw_days === null || $raw_days === '') ? null : (int)$raw_days;
        if ($days_val !== null && $days_val < 1) {
          throw new Exception(pht('Choose a positive number of days or None.'));
        }
        $fields = PhabricatorCustomField::getObjectFields(
          $task,
          PhabricatorCustomField::ROLE_EDIT);
        $fields->readFieldsFromStorage($task);
        foreach ($fields->getFields() as $fkey => $field) {
          $fname = method_exists($field, 'getFieldName') ? $field->getFieldName() : '';
          if (!self::fieldHit($fkey, $fname, array('fibonacci'), $days_field)) {
            continue;
          }
          $xactions[] = id(new ManiphestTransaction())
            ->setTransactionType(PhabricatorTransactions::TYPE_CUSTOMFIELD)
            ->setMetadataValue('customfield:key', $fkey)
            ->setOldValue($field->getOldValueForApplicationTransactions())
            ->setNewValue($days_val);
          break;
        }
      }

      // Merge release move + tag additions/removals into ONE project edge transaction.
      $proj_add = array();
      $proj_rem = array();
      $cur_projs = array();
      foreach ($task->getProjectPHIDs() as $cphid) {
        $cur_projs[$cphid] = true;
      }

      if (array_key_exists('release', $item)) {
        $rel = ($item['release'] !== null) ? trim((string)$item['release']) : '';
        foreach ($task->getProjectPHIDs() as $cphid) {
          if (isset($rel_by_phid[$cphid])) {
            $proj_rem[$cphid] = $cphid;
          }
        }
        if ($rel !== '') {
          if (empty($rel_by_name[$rel])) {
            throw new Exception(pht('Unknown release %s.', $rel));
          }
          $rphid = $rel_by_name[$rel];
          unset($proj_rem[$rphid]);
          if (!isset($cur_projs[$rphid])) {
            $proj_add[$rphid] = $rphid;
          }
        }
      }

      $t_add = is_array(idx($item, 'tagsAdd'))
        ? self::filterNonReleaseProjectPHIDs($viewer, $item['tagsAdd'], $pattern)
        : array();
      $t_rem = is_array(idx($item, 'tagsRemove'))
        ? self::filterNonReleaseProjectPHIDs($viewer, $item['tagsRemove'], $pattern)
        : array();
      foreach (array_keys($t_add) as $phid) {
        unset($t_rem[$phid]);
        if (!isset($cur_projs[$phid])) {
          $proj_add[$phid] = $phid;
        }
      }
      foreach (array_keys($t_rem) as $phid) {
        if (isset($cur_projs[$phid]) && !isset($proj_add[$phid])) {
          $proj_rem[$phid] = $phid;
        }
      }

      $proj_val = array();
      if ($proj_add) {
        $proj_val['+'] = $proj_add;
      }
      if ($proj_rem) {
        $proj_val['-'] = $proj_rem;
      }
      if ($proj_val) {
        $xactions[] = id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
          ->setMetadataValue(
            'edge:type',
            PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
          ->setNewValue($proj_val);
      }

      if (array_key_exists('parentId', $item)) {
        $pid = (int)$item['parentId'];
        $parent_phid = null;
        if ($pid > 0) {
          if ($pid === $tid) {
            throw new Exception(pht('A task cannot be its own parent.'));
          }
          $parent = self::needTask($viewer, $pid);
          if (self::reaches($task->getPHID(), $parent->getPHID())) {
            throw new Exception(pht('That would put a task inside its own subtask.'));
          }
          $parent_phid = $parent->getPHID();
        }
        $edges = id(new PhabricatorEdgeQuery())
          ->withSourcePHIDs(array($task->getPHID()))
          ->withEdgeTypes(array($parent_edge_type));
        $edges->execute();
        $cur_parents = $edges->getDestinationPHIDs(array($task->getPHID()), array($parent_edge_type));
        $p_rem = array();
        $p_present = false;
        foreach ($cur_parents as $cpar) {
          if ($parent_phid !== null && $cpar === $parent_phid) {
            $p_present = true;
            continue;
          }
          if (!$in_graph_phids || isset($in_graph_phids[$cpar])) {
            $p_rem[$cpar] = $cpar;
          }
        }
        $p_val = array();
        if ($parent_phid !== null && !$p_present) {
          $p_val['+'] = array($parent_phid => $parent_phid);
        }
        if ($p_rem) {
          $p_val['-'] = $p_rem;
        }
        if ($p_val) {
          $xactions[] = id(new ManiphestTransaction())
            ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
            ->setMetadataValue('edge:type', $parent_edge_type)
            ->setNewValue($p_val);
        }
      }

      if ($xactions) {
        self::apply($viewer, $task, $xactions);
      }
    }
  }

  public static function commitBatch(
    PhabricatorUser $viewer,
    $root_id,
    array $payload,
    $pattern_override = null,
    $days_override = null) {

    $pattern = self::releasePatternFor($viewer, $root_id, $pattern_override);
    $days_field = self::daysFieldFor($viewer, $root_id, $days_override);
    $items = is_array(idx($payload, 'items')) ? $payload['items'] : array();
    $in_graph_phids = self::collectGraphPHIDs($viewer, $root_id);
    self::commitBatchApply($viewer, $items, $pattern, $days_field, $in_graph_phids);
    return self::load($viewer, $root_id, $pattern_override, $days_override);
  }

  public static function bulkUndo(
    PhabricatorUser $viewer,
    $root_id,
    array $payload,
    $pattern_override = null,
    $days_override = null) {

    $pattern = self::releasePatternFor($viewer, $root_id, $pattern_override);
    self::bulkUndoApply($viewer, $payload, $pattern);
    return self::load($viewer, $root_id, $pattern_override, $days_override);
  }

  public static function carryover(
    PhabricatorUser $viewer,
    $root_id,
    $from_release,
    $to_release,
    $pattern_override = null,
    $days_override = null) {

    $from_release = trim((string)$from_release);
    $to_release = trim((string)$to_release);
    if ($from_release === '' || $to_release === '') {
      throw new Exception(pht('Both source and target releases are required.'));
    }
    if ($from_release === $to_release) {
      return self::load($viewer, $root_id, $pattern_override, $days_override);
    }

    $graph = self::load($viewer, $root_id, $pattern_override, $days_override);
    if (!$graph) {
      throw new Exception(pht('Unknown roadmap task T%s.', (int)$root_id));
    }

    $pattern = self::releasePatternFor($viewer, $root_id, $pattern_override);
    $releases = self::releaseProjects($viewer, $pattern);
    $by_phid = array();
    $by_name = array();
    foreach ($releases as $row) {
      $by_phid[$row['phid']] = $row['name'];
      $by_name[$row['name']] = $row['phid'];
    }
    if (empty($by_name[$to_release])) {
      throw new Exception(pht('Unknown release %s.', $to_release));
    }
    $to_phid = $by_name[$to_release];

    $done_statuses = self::doneStatuses();
    $move_ids = array();
    foreach ($graph['tasks'] as $rec) {
      if (!empty($rec['isRoot']) || !empty($rec['locked']) || !empty($rec['closed'])) {
        continue;
      }
      if (self::isSoftClosedStatus(idx($rec, 'status'), idx($rec, 'statusName'), $done_statuses)) {
        continue;
      }
      $rels = !empty($rec['releases']) ? $rec['releases'] : array();
      $primary = $rels ? end($rels) : null;
      if ($primary === $from_release) {
        $move_ids[] = (int)$rec['id'];
      }
    }

    foreach ($move_ids as $tid) {
      $task = self::needTask($viewer, $tid);
      $remove = array();
      foreach ($task->getProjectPHIDs() as $phid) {
        if (isset($by_phid[$phid]) && $phid !== $to_phid) {
          $remove[$phid] = $phid;
        }
      }
      $add = array();
      if (!in_array($to_phid, $task->getProjectPHIDs(), true)) {
        $add[$to_phid] = $to_phid;
      }
      $value = array();
      if ($add) {
        $value['+'] = $add;
      }
      if ($remove) {
        $value['-'] = $remove;
      }
      if ($value) {
        self::apply($viewer, $task, array(
          id(new ManiphestTransaction())
            ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
            ->setMetadataValue(
              'edge:type',
              PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
            ->setNewValue($value),
        ));
      }
    }

    return self::load($viewer, $root_id, $pattern_override, $days_override);
  }

  public static function close(
    PhabricatorUser $viewer,
    $root_id,
    $task_id,
    $pattern_override = null,
    $days_override = null) {

    $task = self::needTask($viewer, $task_id);
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
        ->setNewValue('resolved'),
    ));
    return self::load($viewer, $root_id, $pattern_override, $days_override);
  }

  public static function place(
    PhabricatorUser $viewer,
    $root_id,
    $task_id,
    $parent_id,
    $release,
    $pattern_override = null,
    $days_override = null,
    $with_subtasks = false) {

    $task = self::needTask($viewer, $task_id);
    $parent = self::needTask($viewer, $parent_id);
    if ((int)$task_id === (int)$parent_id) {
      throw new Exception(pht('A task cannot be its own parent.'));
    }
    if (self::reaches($task->getPHID(), $parent->getPHID())) {
      throw new Exception(pht('That would put a task inside its own subtask.'));
    }
    $target_release = ($release !== null && $release !== '') ? $release : null;
    $descendant_ids = array();
    if ($with_subtasks) {
      $graph = self::load($viewer, $root_id, $pattern_override, $days_override);
      if ($graph && !empty($graph['tasks'])) {
        $by_id = array();
        foreach ($graph['tasks'] as $rec) {
          $by_id[(int)$rec['id']] = $rec;
        }
        $root_rec = isset($by_id[(int)$task_id]) ? $by_id[(int)$task_id] : null;
        if ($root_rec) {
          $from_rels = !empty($root_rec['releases']) ? $root_rec['releases'] : array();
          $from_primary = $from_rels ? end($from_rels) : null;
          if ($from_primary !== $target_release) {
            $queue = !empty($root_rec['subtaskIds']) ? $root_rec['subtaskIds'] : array();
            $seen = array((int)$task_id => true);
            $guard = 0;
            while ($queue && $guard < 600) {
              $guard++;
              $cid = (int)array_shift($queue);
              if (!$cid || isset($seen[$cid])) {
                continue;
              }
              $seen[$cid] = true;
              if (!isset($by_id[$cid])) {
                continue;
              }
              $child = $by_id[$cid];
              if (!empty($child['isRoot']) || !empty($child['locked'])) {
                continue;
              }
              $c_rels = !empty($child['releases']) ? $child['releases'] : array();
              $c_primary = $c_rels ? end($c_rels) : null;
              if (empty($child['closed']) && $c_primary === $from_primary) {
                $descendant_ids[] = $cid;
              }
              if (!empty($child['subtaskIds'])) {
                foreach ($child['subtaskIds'] as $sub_id) {
                  if (!isset($seen[(int)$sub_id])) {
                    $queue[] = (int)$sub_id;
                  }
                }
              }
            }
          }
        }
      }
    }
    $in_graph_phids = self::collectGraphPHIDs($viewer, $root_id);
    self::setParentEdge($viewer, $task, $parent->getPHID(), $in_graph_phids);
    self::moveReleaseOnly(
      $viewer,
      $root_id,
      $task_id,
      $target_release,
      $pattern_override);
    foreach ($descendant_ids as $did) {
      self::moveReleaseOnly(
        $viewer,
        $root_id,
        $did,
        $target_release,
        $pattern_override);
    }
    return self::load($viewer, $root_id, $pattern_override, $days_override);
  }

  public static function moveReleaseOnly(
    PhabricatorUser $viewer,
    $root_id,
    $task_id,
    $release,
    $pattern_override = null) {

    $task = self::needTask($viewer, $task_id);
    $pattern = self::releasePatternFor($viewer, $root_id, $pattern_override);
    $releases = self::releaseProjects($viewer, $pattern);
    $by_phid = array();
    $by_name = array();
    foreach ($releases as $row) {
      $by_phid[$row['phid']] = $row['name'];
      $by_name[$row['name']] = $row['phid'];
    }
    $remove = array();
    foreach ($task->getProjectPHIDs() as $phid) {
      if (isset($by_phid[$phid])) {
        $remove[$phid] = $phid;
      }
    }
    $add = array();
    if ($release !== null && $release !== '') {
      if (empty($by_name[$release])) {
        throw new Exception(pht('Unknown release %s.', $release));
      }
      $phid = $by_name[$release];
      $add[$phid] = $phid;
      unset($remove[$phid]);
    }
    $value = array();
    if ($add) {
      $value['+'] = $add;
    }
    if ($remove) {
      $value['-'] = $remove;
    }
    if ($value) {
      self::apply($viewer, $task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
          ->setMetadataValue(
            'edge:type',
            PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
          ->setNewValue($value),
      ));
    }
  }

  public static function create(
    PhabricatorUser $viewer,
    $root_id,
    $title,
    $anchor_id,
    $release,
    $fibonacci = null,
    $pattern_override = null,
    $days_override = null) {

    $pattern = self::releasePatternFor($viewer, $root_id, $pattern_override);
    $days_field = self::daysFieldFor($viewer, $root_id, $days_override);
    $root = ($root_id > 0) ? self::needTask($viewer, $root_id) : null;

    $parent_phid = null;
    if ($anchor_id) {
      // Creating from a task tile creates a direct subtask of that task.
      $anchor = self::needTask($viewer, $anchor_id);
      $parent_phid = $anchor->getPHID();
      if ($release === null || $release === '') {
        $release = self::primaryRelease($viewer, $anchor, $pattern);
      }
    } else if ($root) {
      // Creating from a release band attaches directly under the roadmap root.
      $parent_phid = $root->getPHID();
    }

    $task = ManiphestTask::initializeNewTask($viewer);
    $xactions = array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskTitleTransaction::TRANSACTIONTYPE)
        ->setNewValue($title),
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskDescriptionTransaction::TRANSACTIONTYPE)
        ->setNewValue(''),
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
        ->setNewValue('open'),
    );
    if ($release !== null && $release !== '') {
      $phid = self::releasePHID($viewer, $release, $pattern);
      if ($phid) {
        $xactions[] = id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
          ->setMetadataValue(
            'edge:type',
            PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
          ->setNewValue(array('=' => array($phid => $phid)));
      }
    }
    if ($parent_phid) {
      $xactions[] = id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskParentTransaction::TRANSACTIONTYPE)
        ->setNewValue($parent_phid);
    }
    self::apply($viewer, $task, $xactions);
    if ($fibonacci) {
      self::setCustomNumber(
        $viewer,
        $task,
        'fibonacci',
        (int)$fibonacci,
        $days_field);
    }
    if ($root_id <= 0) {
      return null;
    }
    return self::load($viewer, $root_id, $pattern_override, $days_override);
  }

  public static function setReleaseCapacity(
    PhabricatorUser $viewer,
    $name,
    $days,
    $pattern = null) {

    $phid = self::releasePHID($viewer, $name, $pattern);
    if (!$phid) {
      throw new Exception(pht('Unknown release %s.', $name));
    }
    $project = id(new PhabricatorProjectQuery())
      ->setViewer($viewer)
      ->withPHIDs(array($phid))
      ->executeOne();
    if (!$project) {
      throw new Exception(pht('Unknown release %s.', $name));
    }
    $fields = PhabricatorCustomField::getObjectFields(
      $project,
      PhabricatorCustomField::ROLE_EDIT);
    $fields->readFieldsFromStorage($project);
    foreach ($fields->getFields() as $key => $field) {
      $label = method_exists($field, 'getFieldName') ? $field->getFieldName() : '';
      if (stripos($key, 'capacity') === false && stripos($label, 'capacity') === false
        && stripos($key, 'fibonacci') === false && stripos($label, 'fibonacci') === false) {
        continue;
      }
      id(new PhabricatorProjectTransactionEditor())
        ->setActor($viewer)
        ->setContentSource(self::contentSource())
        ->setContinueOnNoEffect(true)
        ->setContinueOnMissingFields(true)
        ->applyTransactions($project, array(
          id(new PhabricatorProjectTransaction())
            ->setTransactionType(PhabricatorTransactions::TYPE_CUSTOMFIELD)
            ->setMetadataValue('customfield:key', $key)
            ->setOldValue($field->getOldValueForApplicationTransactions())
            ->setNewValue((int)$days),
        ));
      return;
    }
    throw new Exception(pht('This release has no capacity custom field.'));
  }

  public static function taskFibonacci(ManiphestTask $task, $exact = null) {
    $custom = self::readTaskCustomFields($task, $exact);
    return $custom['fibonacci'];
  }

  public static function setFibonacci(PhabricatorUser $viewer, $task_id, $value, $exact = null) {
    $task = self::needTask($viewer, $task_id);
    self::setCustomNumber(
      $viewer,
      $task,
      'fibonacci',
      ($value === null || $value === '') ? null : (int)$value,
      $exact);
  }

  private static function collectGraphPHIDs(PhabricatorUser $viewer, $root_id) {
    if ($root_id <= 0) {
      return array();
    }
    $root = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array((int)$root_id))
      ->executeOne();
    if (!$root) {
      return array();
    }
    $seen = array($root->getPHID() => true);
    $frontier = array($root->getPHID());
    $edge_type = ManiphestTaskDependsOnTaskEdgeType::EDGECONST;
    while ($frontier && count($seen) < self::MAX_GRAPH_NODES) {
      $edges = id(new PhabricatorEdgeQuery())
        ->withSourcePHIDs($frontier)
        ->withEdgeTypes(array($edge_type));
      $edges->execute();
      $next = array();
      foreach ($frontier as $phid) {
        foreach ($edges->getDestinationPHIDs(array($phid), array($edge_type)) as $child) {
          if (empty($seen[$child])) {
            $seen[$child] = true;
            $next[] = $child;
          }
        }
      }
      $frontier = $next;
    }
    return $seen;
  }

  public static function reaches($from_phid, $target_phid) {
    $type = ManiphestTaskDependsOnTaskEdgeType::EDGECONST;
    $frontier = array($from_phid);
    $seen = array($from_phid => true);
    while ($frontier && count($seen) < self::MAX_CYCLE_NODES) {
      $edges = id(new PhabricatorEdgeQuery())
        ->withSourcePHIDs($frontier)
        ->withEdgeTypes(array($type));
      $edges->execute();
      $next = array();
      foreach ($frontier as $phid) {
        $children = $edges->getDestinationPHIDs(array($phid), array($type));
        foreach ($children as $child) {
          if ($child === $target_phid) {
            return true;
          }
          if (empty($seen[$child])) {
            $seen[$child] = true;
            $next[] = $child;
          }
        }
      }
      $frontier = $next;
    }
    return false;
  }

  public static function setParentEdge(
    PhabricatorUser $viewer,
    ManiphestTask $task,
    $parent_phid,
    array $in_graph_phids = array()) {

    $type = ManiphestTaskDependedOnByTaskEdgeType::EDGECONST;
    $edges = id(new PhabricatorEdgeQuery())
      ->withSourcePHIDs(array($task->getPHID()))
      ->withEdgeTypes(array($type));
    $edges->execute();
    $current = $edges->getDestinationPHIDs(array($task->getPHID()), array($type));

    $remove = array();
    $already_present = false;
    foreach ($current as $phid) {
      if ($parent_phid !== null && $phid === $parent_phid) {
        $already_present = true;
        continue;
      }
      // Only remove previous parents that belong to this roadmap/workboard graph,
      // preserving external parent/epic edges outside this view.
      if (!$in_graph_phids || isset($in_graph_phids[$phid])) {
        $remove[$phid] = $phid;
      }
    }
    if (($parent_phid === null || $already_present) && !$remove) {
      return;
    }
    $value = array();
    if ($parent_phid !== null && !$already_present) {
      $value['+'] = array($parent_phid => $parent_phid);
    }
    if ($remove) {
      $value['-'] = $remove;
    }
    if ($value) {
      self::apply($viewer, $task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
          ->setMetadataValue('edge:type', $type)
          ->setNewValue($value),
      ));
    }
  }

  public static function contentSource() {
    $source = (php_sapi_name() === 'cli')
      ? PhabricatorConsoleContentSource::SOURCECONST
      : PhabricatorWebContentSource::SOURCECONST;
    return PhabricatorContentSource::newForSource($source);
  }

  public static function apply(PhabricatorUser $viewer, ManiphestTask $task, array $xactions) {
    id(new ManiphestTransactionEditor())
      ->setActor($viewer)
      ->setContentSource(self::contentSource())
      ->setContinueOnNoEffect(true)
      ->setContinueOnMissingFields(true)
      ->applyTransactions($task, $xactions);
  }

  public static function needTask(PhabricatorUser $viewer, $task_id) {
    $task = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array((int)$task_id))
      ->needProjectPHIDs(true)
      ->executeOne();
    if (!$task) {
      throw new Exception(pht('Task T%s was not found.', $task_id));
    }
    return $task;
  }

  public static function readTaskCustomFields(ManiphestTask $task, $days_field = null) {
    $fields = PhabricatorCustomField::getObjectFields(
      $task,
      PhabricatorCustomField::ROLE_VIEW);
    $fields->readFieldsFromStorage($task);
    $due = null;
    $fibonacci = null;
    $days_label = null;
    foreach ($fields->getFields() as $key => $field) {
      $name = method_exists($field, 'getFieldName') ? $field->getFieldName() : '';
      if ($due === null && (stripos($key, 'deadline') !== false || stripos($key, 'due') !== false)) {
        $val = $field->getValueForStorage();
        if (is_numeric($val) && (int)$val > 0) {
          $due = (int)$val;
        }
      }
      if (self::fieldHit($key, $name, array('fibonacci'), $days_field)) {
        if ($days_label === null && $name !== '') {
          $days_label = $name;
        }
        if ($fibonacci === null) {
          $val = $field->getValueForStorage();
          if (is_numeric($val) && (int)$val > 0) {
            $fibonacci = (int)$val;
          }
        }
      }
    }
    return array(
      'due' => $due,
      'fibonacci' => $fibonacci,
      'daysLabel' => $days_label,
    );
  }

  private static function customNumber($object, array $needles, $exact = null) {
    $fields = PhabricatorCustomField::getObjectFields(
      $object,
      PhabricatorCustomField::ROLE_VIEW);
    $fields->readFieldsFromStorage($object);
    foreach ($fields->getFields() as $key => $field) {
      $name = method_exists($field, 'getFieldName') ? $field->getFieldName() : '';
      if (!self::fieldHit($key, $name, $needles, $exact)) {
        continue;
      }
      $value = $field->getValueForStorage();
      if (is_numeric($value) && (int)$value > 0) {
        return (int)$value;
      }
    }
    return null;
  }

  private static function fieldHit($key, $name, array $needles, $exact) {
    self::triggerLib();
    if ($exact && function_exists('roadmap_field_is')) {
      return roadmap_field_is($key, $name, $exact);
    }
    foreach ($needles as $needle) {
      if (stripos($key, $needle) !== false || stripos($name, $needle) !== false) {
        return true;
      }
    }
    return false;
  }

  private static function setCustomNumber(
    PhabricatorUser $viewer,
    ManiphestTask $task,
    $needle,
    $value,
    $exact = null) {

    $fields = PhabricatorCustomField::getObjectFields(
      $task,
      PhabricatorCustomField::ROLE_EDIT);
    $fields->readFieldsFromStorage($task);
    foreach ($fields->getFields() as $key => $field) {
      $name = method_exists($field, 'getFieldName') ? $field->getFieldName() : '';
      if (!self::fieldHit($key, $name, array($needle), $exact)) {
        continue;
      }
      self::apply($viewer, $task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_CUSTOMFIELD)
          ->setMetadataValue('customfield:key', $key)
          ->setOldValue($field->getOldValueForApplicationTransactions())
          ->setNewValue($value === null ? null : (int)$value),
      ));
      return;
    }
  }

  private static function lockedIds(PhabricatorUser $viewer, array $phids) {
    // PhabricatorHandleQuery intentionally hides task IDs for restricted PHIDs
    // ("Restricted Maniphest Task"). Per ADR 0002, we display only T<id> + LOCKED
    // without loading titles, priorities, projects, or subtasks.
    $phids = array_values(array_filter($phids));
    if (!$phids) {
      return array();
    }
    try {
      $table = new ManiphestTask();
      $rows = queryfx_all(
        $table->establishConnection('r'),
        'SELECT id, phid FROM %T WHERE phid IN (%Ls)',
        $table->getTableName(),
        $phids);
    } catch (Exception $ex) {
      return array();
    }
    $map = array();
    foreach ($rows as $row) {
      $map[$row['phid']] = (int)$row['id'];
    }
    return $map;
  }

  private static function projectNames(PhabricatorUser $viewer, array $phids) {
    if (!$phids) {
      return array();
    }
    $projects = id(new PhabricatorProjectQuery())
      ->setViewer($viewer)
      ->withPHIDs($phids)
      ->execute();
    $names = array();
    foreach ($projects as $project) {
      $names[$project->getPHID()] = $project->getName();
    }
    return $names;
  }

  public static function defaultReleasePattern() {
    self::triggerLib();
    try {
      $configured = PhabricatorEnv::getEnvConfigIfExists('roadmap.release-pattern');
      if (is_string($configured) && roadmap_release_pattern_ok($configured)) {
        return trim($configured);
      }
    } catch (Exception $ex) {
      // Fall back to built-in default if config option is unavailable.
    }
    return roadmap_default_release_pattern();
  }

  public static function defaultDaysField() {
    self::triggerLib();
    try {
      $configured = PhabricatorEnv::getEnvConfigIfExists('roadmap.days-field');
      if (is_string($configured) && roadmap_days_field_ok($configured)) {
        return trim($configured);
      }
    } catch (Exception $ex) {
      // Ignore unavailable config option.
    }
    return null;
  }

  public static function releasePatternFor(
    PhabricatorUser $viewer,
    $task_id,
    $override = null) {

    self::triggerLib();
    if ($override !== null && roadmap_release_pattern_ok($override)) {
      return trim($override);
    }
    $default = self::defaultReleasePattern();
    $task = ($task_id > 0) ? self::triggerTask($viewer, $task_id) : null;
    if (!$task || !function_exists('roadmap_release_pattern_from_text')) {
      return $default;
    }
    return roadmap_release_pattern_from_text($task->getDescription(), $default);
  }

  public static function daysFieldFor(
    PhabricatorUser $viewer,
    $task_id,
    $override = null) {

    self::triggerLib();
    if ($override !== null && roadmap_days_field_ok($override)) {
      return $override;
    }
    $default = self::defaultDaysField();
    $task = ($task_id > 0) ? self::triggerTask($viewer, $task_id) : null;
    if (!$task || !function_exists('roadmap_days_field_from_text')) {
      return $default;
    }
    return roadmap_days_field_from_text($task->getDescription(), $default);
  }

  public static function daysFieldLabel(
    PhabricatorUser $viewer,
    $task_id,
    $override = null) {

    $task = ($task_id > 0) ? self::triggerTask($viewer, $task_id) : null;
    if (!$task) {
      return 'Fibonacci days';
    }
    $days_field = self::daysFieldFor($viewer, $task_id, $override);
    $custom = self::readTaskCustomFields($task, $days_field);
    return !empty($custom['daysLabel']) ? $custom['daysLabel'] : 'Fibonacci days';
  }

  private static function triggerTask(PhabricatorUser $viewer, $task_id) {
    self::triggerLib();
    return id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array((int)$task_id))
      ->executeOne();
  }

  public static function releaseProjects(PhabricatorUser $viewer, $pattern = null) {
    self::triggerLib();
    if (!roadmap_release_pattern_ok($pattern)) {
      $pattern = self::defaultReleasePattern();
    }
    $query = id(new PhabricatorProjectQuery())
      ->setViewer($viewer);
    $prefix = roadmap_release_prefix($pattern);
    if ($prefix !== null) {
      $query->withNamePrefixes(array($prefix));
    }
    $projects = $query->execute();
    $rows = array();
    foreach ($projects as $project) {
      $name = $project->getName();
      if (!roadmap_is_release_name($name, $pattern)) {
        continue;
      }
      $rows[] = array(
        'name' => $name,
        'phid' => $project->getPHID(),
        'capacity' => self::customNumber($project, array('capacity', 'fibonacci')),
      );
    }
    return $rows;
  }

  private static function releasePHID(PhabricatorUser $viewer, $name, $pattern = null) {
    self::triggerLib();
    if (!roadmap_release_pattern_ok($pattern)) {
      $pattern = self::defaultReleasePattern();
    }
    if (!roadmap_is_release_name($name, $pattern)) {
      return null;
    }
    $project = id(new PhabricatorProjectQuery())
      ->setViewer($viewer)
      ->withNames(array((string)$name))
      ->executeOne();
    return $project ? $project->getPHID() : null;
  }

  public static function roadmapTagPatterns() {
    self::triggerLib();
    $configured = PhabricatorEnv::getEnvConfigIfExists('roadmap.roadmap-tags');
    if (is_string($configured) && trim($configured) !== '') {
      return roadmap_parse_tag_patterns($configured);
    }
    return array();
  }

  public static function triggerLib() {
    if (function_exists('roadmap_release_pattern_from_text')) {
      return;
    }
    $path = RoadmapApplication::libPath('Roadmap.php');
    if (is_file($path)) {
      require_once $path;
    }
  }

  private static function primaryRelease(
    PhabricatorUser $viewer,
    ManiphestTask $task,
    $pattern = null) {

    self::triggerLib();
    $names = self::projectNames($viewer, $task->getProjectPHIDs());
    $releases = array();
    foreach ($names as $name) {
      if (roadmap_is_release_name($name, $pattern)) {
        $releases[] = $name;
      }
    }
    sort($releases, SORT_NATURAL);
    return $releases ? $releases[0] : null;
  }

}
