<?php

final class RoadmapGraph {

  public static function load(PhabricatorUser $viewer, $task_id) {
    $root = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array((int)$task_id))
      ->needProjectPHIDs(true)
      ->executeOne();
    if (!$root) {
      return null;
    }
    self::triggerLib();
    $pattern = roadmap_release_pattern_from_text($root->getDescription());
    $days_field = function_exists('roadmap_days_field_from_text')
      ? roadmap_days_field_from_text($root->getDescription())
      : null;

    $tasks = array($root->getPHID() => $root);
    $children = array();
    $queue = array($root->getPHID());
    $guard = 0;
    while ($queue && $guard < 200) {
      $guard++;
      $phid = array_shift($queue);
      $task = $tasks[$phid];
      $edge_type = ManiphestTaskDependsOnTaskEdgeType::EDGECONST;
      $edges = id(new PhabricatorEdgeQuery())
        ->withSourcePHIDs(array($phid))
        ->withEdgeTypes(array($edge_type));
      $edges->execute();
      $child_phids = $edges->getDestinationPHIDs(array($phid), array($edge_type));
      $children[$phid] = $child_phids;
      if (!$child_phids) {
        continue;
      }
      $missing = array();
      foreach ($child_phids as $child_phid) {
        if (empty($tasks[$child_phid])) {
          $missing[] = $child_phid;
        }
      }
      if (!$missing) {
        continue;
      }
      $loaded = id(new ManiphestTaskQuery())
        ->setViewer($viewer)
        ->withPHIDs($missing)
        ->needProjectPHIDs(true)
        ->execute();
      foreach ($loaded as $child) {
        $tasks[$child->getPHID()] = $child;
        $queue[] = $child->getPHID();
      }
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
    $locked = self::lockedIds(array_values($unresolved));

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

    $records = array();
    foreach ($tasks as $phid => $task) {
      $releases = array();
      foreach ($task->getProjectPHIDs() as $project_phid) {
        if (empty($project_names[$project_phid])) {
          continue;
        }
        $name = $project_names[$project_phid];
        if (roadmap_is_release_name($name, $pattern)) {
          $releases[] = $name;
        }
      }
      sort($releases, SORT_NATURAL);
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
      $due = self::deadline($task);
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
        'fibonacci' => self::customNumber($task, array('fibonacci'), $days_field),
        'hasRoadmap' => roadmap_has_trigger($description),
        'releases' => $releases,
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
        'fibonacci' => null,
        'hasRoadmap' => false,
        'releases' => array(),
        'subtaskIds' => array(),
        'parentIds' => $parent_ids,
        'uri' => PhabricatorEnv::getProductionURI('/T'.$id),
        'isRoot' => false,
      );
    }

    return array(
      'rootId' => (int)$root->getID(),
      'releasePattern' => $pattern,
      'daysField' => $days_field,
      'tasks' => $records,
      'releases' => $release_projects,
    );
  }

  public static function move(PhabricatorUser $viewer, $root_id, $task_id, $release) {
    $task = self::needTask($viewer, $task_id);
    $releases = self::releaseProjects($viewer, self::releasePatternFor($viewer, $root_id));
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
    if ($release) {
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
    return self::load($viewer, $root_id);
  }

  public static function close(PhabricatorUser $viewer, $root_id, $task_id) {
    $task = self::needTask($viewer, $task_id);
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
        ->setNewValue('resolved'),
    ));
    return self::load($viewer, $root_id);
  }

  public static function place(
    PhabricatorUser $viewer,
    $root_id,
    $task_id,
    $parent_id,
    $release) {

    $task = self::needTask($viewer, $task_id);
    $parent = self::needTask($viewer, $parent_id);
    if ((int)$task_id === (int)$parent_id) {
      throw new Exception(pht('A task cannot be its own parent.'));
    }
    if (self::reaches($task->getPHID(), $parent->getPHID())) {
      throw new Exception(pht('That would put a task inside its own subtask.'));
    }
    self::setParentEdge($viewer, $task, $parent->getPHID());
    return self::move($viewer, $root_id, $task_id, $release ? $release : null);
  }

  public static function create(
    PhabricatorUser $viewer,
    $root_id,
    $title,
    $anchor_id,
    $release,
    $fibonacci = null) {

    $anchor = null;
    $parent_phid = null;
    if ($anchor_id) {
      $anchor = self::needTask($viewer, $anchor_id);
      $parent_type = ManiphestTaskDependedOnByTaskEdgeType::EDGECONST;
      $edges = id(new PhabricatorEdgeQuery())
        ->withSourcePHIDs(array($anchor->getPHID()))
        ->withEdgeTypes(array($parent_type));
      $edges->execute();
      $parent_phids = $edges->getDestinationPHIDs(
        array($anchor->getPHID()),
        array($parent_type));
      $parent_phid = $parent_phids ? head($parent_phids) : $anchor->getPHID();
      if (!$release) {
        $release = self::primaryRelease(
          $viewer,
          $anchor,
          self::releasePatternFor($viewer, $root_id));
      }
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
    if ($release) {
      $phid = self::releasePHID(
        $viewer,
        $release,
        self::releasePatternFor($viewer, $root_id));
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
        self::daysFieldFor($viewer, $root_id));
    }
    return self::load($viewer, $root_id);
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
        ->setContentSource(PhabricatorContentSource::newForSource(
          PhabricatorConsoleContentSource::SOURCECONST))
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
    throw new Exception(pht('This release has no Fibonacci days field.'));
  }

  public static function setFibonacci(PhabricatorUser $viewer, $task_id, $value, $exact = null) {
    $task = self::needTask($viewer, $task_id);
    self::setCustomNumber($viewer, $task, 'fibonacci', (int)$value, $exact);
  }

  public static function duplicate(PhabricatorUser $viewer, $root_id, $task_id, $into_id) {
    $task = self::needTask($viewer, $task_id);
    $into = self::needTask($viewer, $into_id);
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskMergedIntoTransaction::TRANSACTIONTYPE)
        ->setNewValue($into->getPHID()),
    ));
    return self::load($viewer, $root_id);
  }

  private static function reaches($from_phid, $target_phid) {
    $type = ManiphestTaskDependsOnTaskEdgeType::EDGECONST;
    $queue = array($from_phid);
    $seen = array();
    $guard = 0;
    while ($queue && $guard < 40) {
      $guard++;
      $phid = array_shift($queue);
      if (isset($seen[$phid])) {
        continue;
      }
      $seen[$phid] = true;
      $edges = id(new PhabricatorEdgeQuery())
        ->withSourcePHIDs(array($phid))
        ->withEdgeTypes(array($type));
      $edges->execute();
      $children = $edges->getDestinationPHIDs(array($phid), array($type));
      foreach ($children as $child) {
        if ($child === $target_phid) {
          return true;
        }
        $queue[] = $child;
      }
    }
    return false;
  }

  private static function setParentEdge(
    PhabricatorUser $viewer,
    ManiphestTask $task,
    $parent_phid) {

    $type = ManiphestTaskDependedOnByTaskEdgeType::EDGECONST;
    $edges = id(new PhabricatorEdgeQuery())
      ->withSourcePHIDs(array($task->getPHID()))
      ->withEdgeTypes(array($type));
    $edges->execute();
    $current = $edges->getDestinationPHIDs(array($task->getPHID()), array($type));
    if (count($current) === 1 && $current[0] === $parent_phid) {
      return;
    }
    $remove = array();
    foreach ($current as $phid) {
      if ($phid !== $parent_phid) {
        $remove[$phid] = $phid;
      }
    }
    $value = array('+' => array($parent_phid => $parent_phid));
    if ($remove) {
      $value['-'] = $remove;
    }
    self::apply($viewer, $task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
        ->setMetadataValue('edge:type', $type)
        ->setNewValue($value),
    ));
  }

  private static function apply(PhabricatorUser $viewer, ManiphestTask $task, array $xactions) {
    id(new ManiphestTransactionEditor())
      ->setActor($viewer)
      ->setContentSource(
        PhabricatorContentSource::newForSource(
          PhabricatorConsoleContentSource::SOURCECONST))
      ->setContinueOnNoEffect(true)
      ->setContinueOnMissingFields(true)
      ->applyTransactions($task, $xactions);
  }

  private static function needTask(PhabricatorUser $viewer, $task_id) {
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
          ->setNewValue((int)$value),
      ));
      return;
    }
  }

  private static function deadline(ManiphestTask $task) {
    $fields = PhabricatorCustomField::getObjectFields(
      $task,
      PhabricatorCustomField::ROLE_VIEW);
    $fields->readFieldsFromStorage($task);
    foreach ($fields->getFields() as $key => $field) {
      if (stripos($key, 'deadline') === false && stripos($key, 'due') === false) {
        continue;
      }
      $value = $field->getValueForStorage();
      if (is_numeric($value) && (int)$value > 0) {
        return (int)$value;
      }
    }
    return null;
  }

  private static function lockedIds(array $phids) {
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

  public static function releasePatternFor(PhabricatorUser $viewer, $task_id) {
    $task = self::triggerTask($viewer, $task_id);
    if (!$task || !function_exists('roadmap_release_pattern_from_text')) {
      return '/^2\\.\\d+$/';
    }
    return roadmap_release_pattern_from_text($task->getDescription());
  }

  public static function daysFieldFor(PhabricatorUser $viewer, $task_id) {
    $task = self::triggerTask($viewer, $task_id);
    if (!$task || !function_exists('roadmap_days_field_from_text')) {
      return null;
    }
    return roadmap_days_field_from_text($task->getDescription());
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
      $pattern = roadmap_default_release_pattern();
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
    foreach (self::releaseProjects($viewer, $pattern) as $row) {
      if ($row['name'] === $name) {
        return $row['phid'];
      }
    }
    return null;
  }

  private static function triggerLib() {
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
