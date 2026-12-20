<?php

/**
 * Loads and mutates a Phabricator Project Workboard as an interactive
 * Release Roadmap & Triage board.
 *
 * PHP 5.6 strict compatibility. Stock Phabricator (2021, e7d3bae2).
 */
final class RoadmapWorkboardGraph {

  const MAX_WORKBOARD_TASKS = 500;
  const MAX_CLOSED_TASKS = 200;

  public static function load(
    PhabricatorUser $viewer,
    $project_id,
    $pattern_override = null,
    $days_override = null,
    array $options = array()) {

    RoadmapGraph::triggerLib();

    $project = id(new PhabricatorProjectQuery())
      ->setViewer($viewer)
      ->withIDs(array((int)$project_id))
      ->executeOne();
    if (!$project) {
      return null;
    }

    // 1. Load active workboard columns ordered by sequence
    $raw_columns = id(new PhabricatorProjectColumnQuery())
      ->setViewer($viewer)
      ->withProjectPHIDs(array($project->getPHID()))
      ->execute();
    $columns = array();
    $col_by_phid = array();
    $default_col = null;
    foreach ($raw_columns as $col) {
      if ((int)$col->getStatus() !== PhabricatorProjectColumn::STATUS_ACTIVE) {
        continue;
      }
      $rec = array(
        'phid' => $col->getPHID(),
        'id' => (int)$col->getID(),
        'name' => $col->getDisplayName(),
        'sequence' => (int)$col->getSequence(),
        'isDefault' => (bool)$col->isDefaultColumn(),
      );
      $columns[] = $rec;
      $col_by_phid[$col->getPHID()] = $rec;
      if ($col->isDefaultColumn() && $default_col === null) {
        $default_col = $rec;
      }
    }
    usort($columns, array('RoadmapWorkboardGraph', 'compareColumns'));

    // 2. Query open tasks belonging to this workboard project (scale-safe cap)
    $open_statuses = ManiphestTaskStatus::getOpenStatusConstants();
    $open_tasks = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withEdgeLogicPHIDs(
        PhabricatorProjectObjectHasProjectEdgeType::EDGECONST,
        PhabricatorQueryConstraint::OPERATOR_AND,
        array($project->getPHID()))
      ->withStatuses($open_statuses)
      ->needProjectPHIDs(true)
      ->setLimit(self::MAX_WORKBOARD_TASKS + 1)
      ->execute();

    $truncated = false;
    if (count($open_tasks) > self::MAX_WORKBOARD_TASKS) {
      $open_tasks = array_slice($open_tasks, 0, self::MAX_WORKBOARD_TASKS, true);
      $truncated = true;
    }

    // Count available closed tasks on this workboard cheaply (capped check)
    $closed_statuses = ManiphestTaskStatus::getClosedStatusConstants();
    $closed_count = 0;
    if ($closed_statuses) {
      $closed_probe = id(new ManiphestTaskQuery())
        ->setViewer($viewer)
        ->withEdgeLogicPHIDs(
          PhabricatorProjectObjectHasProjectEdgeType::EDGECONST,
          PhabricatorQueryConstraint::OPERATOR_AND,
          array($project->getPHID()))
        ->withStatuses($closed_statuses)
        ->setLimit(501)
        ->execute();
      $closed_count = count($closed_probe);
    }

    $tasks = array();
    foreach ($open_tasks as $t) {
      $tasks[$t->getPHID()] = $t;
    }

    // 3. Collect project names across open tasks first so we can auto-detect release pattern if needed
    $proj_phids = array();
    foreach ($tasks as $t) {
      foreach ($t->getProjectPHIDs() as $pphid) {
        $proj_phids[$pphid] = $pphid;
      }
    }
    $proj_names = self::projectNamesMap($viewer, array_values($proj_phids));

    $pattern = self::resolveReleasePattern($pattern_override, $proj_names, $project->getPHID());
    $release_projects = RoadmapGraph::releaseProjects($viewer, $pattern);
    $release_by_name = array();
    $release_by_phid = array();
    foreach ($release_projects as $rp) {
      $release_by_name[$rp['name']] = $rp;
      $release_by_phid[$rp['phid']] = $rp;
    }

    // 4. Optional scoped loading of closed tasks (ONLY for chosen release(s) or column(s)!)
    $closed_releases = isset($options['closedReleases']) && is_array($options['closedReleases'])
      ? $options['closedReleases']
      : array();
    $closed_columns = isset($options['closedColumns']) && is_array($options['closedColumns'])
      ? $options['closedColumns']
      : array();
    $visible_releases = isset($options['visibleReleases']) && is_array($options['visibleReleases'])
      ? $options['visibleReleases']
      : array();
    $vis_rel_phid_set = array();
    foreach ($visible_releases as $vr_name) {
      if (isset($release_by_name[$vr_name])) {
        $vis_rel_phid_set[$release_by_name[$vr_name]['phid']] = true;
      }
    }
    $all_rel_phid_set = array();
    foreach ($release_by_name as $r_info) {
      $all_rel_phid_set[$r_info['phid']] = true;
    }
    $loaded_closed_releases = array();
    $loaded_closed_columns = array();

    $remaining = self::MAX_CLOSED_TASKS;
    if ($remaining > 0 && $closed_statuses && ($closed_releases || $closed_columns)) {
      $filter_phids = array();
      foreach ($closed_releases as $rname) {
        if (isset($release_by_name[$rname])) {
          $filter_phids[] = $release_by_name[$rname]['phid'];
          $loaded_closed_releases[] = $rname;
        }
      }

      if ($filter_phids) {
        $q = id(new ManiphestTaskQuery())
          ->setViewer($viewer)
          ->withEdgeLogicPHIDs(
            PhabricatorProjectObjectHasProjectEdgeType::EDGECONST,
            PhabricatorQueryConstraint::OPERATOR_AND,
            array($project->getPHID()))
          ->withEdgeLogicPHIDs(
            PhabricatorProjectObjectHasProjectEdgeType::EDGECONST,
            PhabricatorQueryConstraint::OPERATOR_OR,
            $filter_phids)
          ->withStatuses($closed_statuses)
          ->setOrder(ManiphestTaskQuery::ORDER_MODIFIED)
          ->needProjectPHIDs(true)
          ->setLimit($remaining + 1);
        $extra = $q->execute();
        if (count($extra) > $remaining) {
          $extra = array_slice($extra, 0, $remaining, true);
          $truncated = true;
        }
        $added_rel = 0;
        foreach ($extra as $et) {
          if (!isset($tasks[$et->getPHID()])) {
            $added_rel++;
          }
          $tasks[$et->getPHID()] = $et;
        }
        $remaining = max(0, $remaining - $added_rel);
      }

      if ($remaining > 0 && $closed_columns) {
        $valid_cols = array();
        foreach ($closed_columns as $cphid) {
          if (isset($col_by_phid[$cphid])) {
            $valid_cols[] = $cphid;
            $loaded_closed_columns[] = $cphid;
          }
        }
        if ($valid_cols) {
          $positions = id(new PhabricatorProjectColumnPositionQuery())
            ->setViewer($viewer)
            ->withBoardPHIDs(array($project->getPHID()))
            ->withColumnPHIDs($valid_cols)
            ->execute();
          $col_obj_phids = array();
          foreach ($positions as $pos) {
            $op = $pos->getObjectPHID();
            if (!isset($tasks[$op])) {
              $col_obj_phids[$op] = $op;
            }
          }
          if ($col_obj_phids) {
            $extra_col = id(new ManiphestTaskQuery())
              ->setViewer($viewer)
              ->withPHIDs(array_values($col_obj_phids))
              ->withStatuses($closed_statuses)
              ->setOrder(ManiphestTaskQuery::ORDER_MODIFIED)
              ->needProjectPHIDs(true)
              ->setLimit($remaining + 1)
              ->execute();
            if (count($extra_col) > $remaining) {
              $extra_col = array_slice($extra_col, 0, $remaining, true);
              $truncated = true;
            }
            foreach ($extra_col as $ec) {
              if ($vis_rel_phid_set) {
                $has_any_rel = false;
                $in_vis_rel = false;
                foreach ($ec->getProjectPHIDs() as $ec_pphid) {
                  if (isset($all_rel_phid_set[$ec_pphid])) {
                    $has_any_rel = true;
                    if (isset($vis_rel_phid_set[$ec_pphid])) {
                      $in_vis_rel = true;
                      break;
                    }
                  }
                }
                if ($has_any_rel && !$in_vis_rel) {
                  continue;
                }
              }
              $tasks[$ec->getPHID()] = $ec;
            }
          }
        }
      }

      // Refresh project names map for any newly added closed tasks
      foreach ($tasks as $t) {
        foreach ($t->getProjectPHIDs() as $pphid) {
          if (!isset($proj_phids[$pphid])) {
            $proj_phids[$pphid] = $pphid;
          }
        }
      }
      $proj_names = self::projectNamesMap($viewer, array_values($proj_phids));
    }

    // 5. Batch load workboard column positions, owners, and parent/subtask edges
    $task_phids = array_keys($tasks);
    $col_by_task = array();
    $owners = array();
    $owner_phids = array();
    $subtasks_map = array();
    $parents_map = array();
    $ext_phids = array();

    if ($task_phids) {
      $positions = id(new PhabricatorProjectColumnPositionQuery())
        ->setViewer($viewer)
        ->withBoardPHIDs(array($project->getPHID()))
        ->withObjectPHIDs($task_phids)
        ->execute();
      foreach ($positions as $pos) {
        $cphid = $pos->getColumnPHID();
        if (isset($col_by_phid[$cphid])) {
          $col_by_task[$pos->getObjectPHID()] = $col_by_phid[$cphid];
        }
      }

      foreach ($tasks as $t) {
        if ($t->getOwnerPHID()) {
          $owner_phids[$t->getOwnerPHID()] = $t->getOwnerPHID();
        }
      }
      if ($owner_phids) {
        $u_objs = id(new PhabricatorPeopleQuery())
          ->setViewer($viewer)
          ->withPHIDs(array_values($owner_phids))
          ->execute();
        foreach ($u_objs as $u) {
          $owners[$u->getPHID()] = $u->getUsername();
        }
      }

      $sub_type = ManiphestTaskDependsOnTaskEdgeType::EDGECONST;
      $par_type = ManiphestTaskDependedOnByTaskEdgeType::EDGECONST;
      $edge_query = id(new PhabricatorEdgeQuery())
        ->withSourcePHIDs($task_phids)
        ->withEdgeTypes(array($sub_type, $par_type));
      $edge_query->execute();
      foreach ($task_phids as $tphid) {
        $subs = $edge_query->getDestinationPHIDs(array($tphid), array($sub_type));
        $pars = $edge_query->getDestinationPHIDs(array($tphid), array($par_type));
        $subtasks_map[$tphid] = $subs;
        $parents_map[$tphid] = $pars;
        foreach ($subs as $sp) {
          if (!isset($tasks[$sp])) {
            $ext_phids[$sp] = $sp;
          }
        }
        foreach ($pars as $pp) {
          if (!isset($tasks[$pp])) {
            $ext_phids[$pp] = $pp;
          }
        }
      }
    }

    // Resolve external task handles (permission-safe!) without crawling external trees
    $ext_handles = array();
    if ($ext_phids) {
      $handles = id(new PhabricatorHandleQuery())
        ->setViewer($viewer)
        ->withPHIDs(array_values($ext_phids))
        ->execute();
      foreach ($handles as $hphid => $h) {
        $m = array();
        if (preg_match('/^T([1-9]\d*)$/', (string)$h->getName(), $m)) {
          $ext_handles[$hphid] = array(
            'id' => (int)$m[1],
            'monogram' => 'T'.$m[1],
            'title' => (string)$h->getTitle(),
            'uri' => PhabricatorEnv::getProductionURI('/T'.$m[1]),
          );
        }
      }
    }

    // 6. Build task records
    $days_field = RoadmapGraph::daysFieldFor($viewer, 0, $days_override);
    $roadmap_tags = RoadmapGraph::roadmapTagPatterns();
    $days_label = null;
    $records = array();
    $open_rels = array();
    $all_tags_set = array();
    $tag_phids = array();

    foreach ($tasks as $phid => $task) {
      $rels = array();
      $tags = array();
      $has_roadmap_tag = false;
      foreach ($task->getProjectPHIDs() as $pphid) {
        if ($pphid === $project->getPHID()) {
          continue;
        }
        if (empty($proj_names[$pphid])) {
          continue;
        }
        $pname = $proj_names[$pphid];
        if (roadmap_is_release_name($pname, $pattern)) {
          $rels[] = $pname;
          if (!isset($release_by_name[$pname])) {
            $rp_rec = array('name' => $pname, 'phid' => $pphid, 'capacity' => null);
            $release_by_name[$pname] = $rp_rec;
            $release_projects[] = $rp_rec;
          }
        } else {
          if (!in_array($pname, $tags, true)) {
            $tags[] = $pname;
          }
          $all_tags_set[$pname] = true;
          $tag_phids[$pname] = $pphid;
        }
        if ($roadmap_tags && roadmap_is_roadmap_tag($pname, $roadmap_tags)) {
          $has_roadmap_tag = true;
        }
      }
      sort($rels, SORT_NATURAL);
      sort($tags, SORT_NATURAL);

      if (!$task->isClosed() && $rels) {
        $prim = end($rels);
        $open_rels[$prim] = true;
      }

      $sub_ids = array();
      $ext_subs = array();
      foreach (idx($subtasks_map, $phid, array()) as $sp) {
        if (isset($tasks[$sp])) {
          $sub_ids[] = (int)$tasks[$sp]->getID();
        } else if (isset($ext_handles[$sp])) {
          $ext_subs[] = $ext_handles[$sp];
        }
      }
      $par_ids = array();
      $ext_pars = array();
      foreach (idx($parents_map, $phid, array()) as $pp) {
        if (isset($tasks[$pp])) {
          $par_ids[] = (int)$tasks[$pp]->getID();
        } else if (isset($ext_handles[$pp])) {
          $ext_pars[] = $ext_handles[$pp];
        }
      }

      $custom = RoadmapGraph::readTaskCustomFields($task, $days_field);
      if ($days_label === null && !empty($custom['daysLabel'])) {
        $days_label = $custom['daysLabel'];
      }
      $due = $custom['due'];
      $col_rec = isset($col_by_task[$phid]) ? $col_by_task[$phid] : $default_col;

      $records[] = array(
        'id' => (int)$task->getID(),
        'phid' => $phid,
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
        'hasRoadmap' => roadmap_has_trigger((string)$task->getDescription()) || $has_roadmap_tag,
        'releases' => $rels,
        'tags' => $tags,
        'columnPHID' => $col_rec ? $col_rec['phid'] : null,
        'columnName' => $col_rec ? $col_rec['name'] : null,
        'subtaskIds' => $sub_ids,
        'parentIds' => $par_ids,
        'externalParents' => $ext_pars,
        'externalSubtasks' => $ext_subs,
        'uri' => PhabricatorEnv::getProductionURI('/T'.$task->getID()),
        'isRoot' => false,
        'locked' => false,
      );
    }

    // Compute default current release (lowest release with open tasks, or lowest available release)
    $rel_names = array();
    foreach ($release_projects as $rp) {
      $rel_names[] = $rp['name'];
    }
    sort($rel_names, SORT_NATURAL);
    $current_release = null;
    $open_rel_list = array_keys($open_rels);
    sort($open_rel_list, SORT_NATURAL);
    if ($open_rel_list) {
      // Prefer lowest release that has open tasks in active (non-On-Hold) columns if possible
      $active_rels = array();
      foreach ($records as $rec) {
        if ($rec['closed'] || !$rec['releases']) {
          continue;
        }
        $cn = strtolower((string)$rec['columnName']);
        if (strpos($cn, 'hold') === false && strpos($cn, 'backlog') === false && strpos($cn, 'incoming') === false) {
          $rlist = $rec['releases'];
          $active_rels[end($rlist)] = true;
        }
      }
      if ($active_rels) {
        $active_list = array_keys($active_rels);
        sort($active_list, SORT_NATURAL);
        $current_release = $active_list[0];
      } else {
        $current_release = $open_rel_list[0];
      }
    } else if ($rel_names) {
      $current_release = $rel_names[0];
    }

    $all_tags = array_keys($all_tags_set);
    sort($all_tags, SORT_NATURAL);

    return array(
      'boardType' => 'workboard',
      'projectId' => (int)$project->getID(),
      'projectPHID' => $project->getPHID(),
      'projectName' => $project->getName(),
      'projectUri' => PhabricatorEnv::getProductionURI('/project/board/'.$project->getID().'/'),
      'rootId' => 0,
      'pattern' => $pattern,
      'currentRelease' => $current_release,
      'columns' => $columns,
      'tags' => $all_tags,
      'tagPhids' => $tag_phids ? $tag_phids : new stdClass(),
      'users' => RoadmapGraph::listActiveUsers($viewer),
      'statuses' => RoadmapGraph::listStatuses(),
      'priorities' => RoadmapGraph::listPriorities(),
      'doneStatuses' => RoadmapGraph::doneStatuses(),
      'releases' => $release_projects,
      'tasks' => $records,
      'daysLabel' => $days_label ? $days_label : 'Fibonacci days',
      'closedAvailableCount' => $closed_count,
      'closedLoaded' => array(
        'releases' => $loaded_closed_releases,
        'columns' => $loaded_closed_columns,
      ),
      'truncated' => $truncated,
    );
  }

  public static function place(
    PhabricatorUser $viewer,
    $project_id,
    $task_id,
    $parent_id,
    $release,
    $pattern_override = null,
    $days_override = null,
    $with_subtasks = false,
    array $load_options = array()) {

    $task = RoadmapGraph::needTask($viewer, $task_id);
    $parent_id = (int)$parent_id;
    $parent = null;
    if ($parent_id > 0) {
      if ((int)$task_id === $parent_id) {
        throw new Exception(pht('A task cannot be its own parent.'));
      }
      $parent = RoadmapGraph::needTask($viewer, $parent_id);
      if (RoadmapGraph::reaches($task->getPHID(), $parent->getPHID())) {
        throw new Exception(pht('That would put a task inside its own subtask.'));
      }
    }

    $graph = self::load($viewer, $project_id, $pattern_override, $days_override, $load_options);
    if (!$graph) {
      throw new Exception(pht('Workboard project #%s not found.', (int)$project_id));
    }
    $eff_pattern = $graph['pattern'];
    $target_release = ($release !== null && $release !== '') ? (string)$release : null;

    $in_graph_phids = array();
    $by_id = array();
    foreach ($graph['tasks'] as $rec) {
      $in_graph_phids[$rec['phid']] = true;
      $by_id[(int)$rec['id']] = $rec;
    }

    $descendant_ids = array();
    if ($with_subtasks && isset($by_id[(int)$task_id])) {
      $root_rec = $by_id[(int)$task_id];
      $from_rels = !empty($root_rec['releases']) ? $root_rec['releases'] : array();
      $from_primary = $from_rels ? end($from_rels) : null;
      if ($from_primary !== $target_release) {
        $queue = !empty($root_rec['subtaskIds']) ? $root_rec['subtaskIds'] : array();
        $seen = array((int)$task_id => true);
        $guard = 0;
        while ($queue && $guard < 600) {
          $guard++;
          $cid = (int)array_shift($queue);
          if (!$cid || isset($seen[$cid]) || !isset($by_id[$cid])) {
            continue;
          }
          $seen[$cid] = true;
          $child = $by_id[$cid];
          if (!empty($child['locked'])) {
            continue;
          }
          $c_rels = !empty($child['releases']) ? $child['releases'] : array();
          $c_primary = $c_rels ? end($c_rels) : null;
          if (empty($child['closed']) && $c_primary === $from_primary) {
            $descendant_ids[] = $cid;
          }
          foreach (idx($child, 'subtaskIds', array()) as $sid) {
            if (!isset($seen[(int)$sid])) {
              $queue[] = (int)$sid;
            }
          }
        }
      }
    }

    // Update parent edge (null parent_phid detaches in-board parent while preserving external parents!)
    RoadmapGraph::setParentEdge(
      $viewer,
      $task,
      $parent ? $parent->getPHID() : null,
      $in_graph_phids);

    RoadmapGraph::moveReleaseOnly($viewer, 0, $task_id, $target_release, $eff_pattern);
    foreach ($descendant_ids as $did) {
      RoadmapGraph::moveReleaseOnly($viewer, 0, $did, $target_release, $eff_pattern);
    }

    return self::load($viewer, $project_id, $eff_pattern, $days_override, $load_options);
  }

  public static function move(
    PhabricatorUser $viewer,
    $project_id,
    $task_id,
    $release,
    $pattern_override = null,
    $days_override = null,
    array $load_options = array()) {

    $graph = self::load($viewer, $project_id, $pattern_override, $days_override, $load_options);
    if (!$graph) {
      throw new Exception(pht('Workboard project #%s not found.', (int)$project_id));
    }
    $eff_pattern = $graph['pattern'];
    RoadmapGraph::moveReleaseOnly(
      $viewer,
      0,
      $task_id,
      ($release !== null && $release !== '') ? $release : null,
      $eff_pattern);
    return self::load($viewer, $project_id, $eff_pattern, $days_override, $load_options);
  }

  public static function bulk(
    PhabricatorUser $viewer,
    $project_id,
    array $payload,
    $pattern_override = null,
    $days_override = null,
    array $load_options = array()) {

    $eff_pattern = $pattern_override;
    $op = idx($payload, 'op');
    if (($op === 'move' || $op === 'editTags') && ($eff_pattern === null || $eff_pattern === '')) {
      $cur = self::load($viewer, $project_id, $pattern_override, $days_override, $load_options);
      if ($cur && !empty($cur['pattern'])) {
        $eff_pattern = $cur['pattern'];
      }
    }
    RoadmapGraph::bulkApply($viewer, $payload, $eff_pattern);
    return self::load($viewer, $project_id, $eff_pattern, $days_override, $load_options);
  }

  public static function bulkUndo(
    PhabricatorUser $viewer,
    $project_id,
    array $payload,
    $pattern_override = null,
    $days_override = null,
    array $load_options = array()) {

    $eff_pattern = $pattern_override;
    $op = idx($payload, 'op');
    if (($op === 'move' || $op === 'editTags') && ($eff_pattern === null || $eff_pattern === '')) {
      $cur = self::load($viewer, $project_id, $pattern_override, $days_override, $load_options);
      if ($cur && !empty($cur['pattern'])) {
        $eff_pattern = $cur['pattern'];
      }
    }
    RoadmapGraph::bulkUndoApply($viewer, $payload, $eff_pattern);
    return self::load($viewer, $project_id, $eff_pattern, $days_override, $load_options);
  }

  public static function commitBatch(
    PhabricatorUser $viewer,
    $project_id,
    array $payload,
    $pattern_override = null,
    $days_override = null,
    array $load_options = array()) {

    $cur = self::load($viewer, $project_id, $pattern_override, $days_override, $load_options);
    $eff_pattern = ($cur && !empty($cur['pattern'])) ? $cur['pattern'] : $pattern_override;
    $days_field = RoadmapGraph::daysFieldFor($viewer, 0, $days_override);
    $in_graph_phids = array();
    if ($cur && !empty($cur['tasks'])) {
      foreach ($cur['tasks'] as $rec) {
        if (!empty($rec['phid'])) {
          $in_graph_phids[$rec['phid']] = true;
        }
      }
    }
    $items = is_array(idx($payload, 'items')) ? $payload['items'] : array();
    RoadmapGraph::commitBatchApply($viewer, $items, $eff_pattern, $days_field, $in_graph_phids);
    return self::load($viewer, $project_id, $eff_pattern, $days_override, $load_options);
  }

  public static function carryover(
    PhabricatorUser $viewer,
    $project_id,
    $from_release,
    $to_release,
    $pattern_override = null,
    $days_override = null,
    array $load_options = array()) {

    $from_release = trim((string)$from_release);
    $to_release = trim((string)$to_release);
    if ($from_release === '' || $to_release === '') {
      throw new Exception(pht('Both source and target releases are required.'));
    }
    $graph = self::load($viewer, $project_id, $pattern_override, $days_override, $load_options);
    if (!$graph) {
      throw new Exception(pht('Workboard project #%s not found.', (int)$project_id));
    }
    $eff_pattern = $graph['pattern'];
    if ($from_release === $to_release) {
      return $graph;
    }
    $done_statuses = RoadmapGraph::doneStatuses();
    foreach ($graph['tasks'] as $rec) {
      if (!empty($rec['locked']) || !empty($rec['closed'])) {
        continue;
      }
      if (RoadmapGraph::isSoftClosedStatus(idx($rec, 'status'), idx($rec, 'statusName'), $done_statuses)) {
        continue;
      }
      $rels = !empty($rec['releases']) ? $rec['releases'] : array();
      $primary = $rels ? end($rels) : null;
      if ($primary === $from_release) {
        RoadmapGraph::moveReleaseOnly($viewer, 0, (int)$rec['id'], $to_release, $eff_pattern);
      }
    }
    return self::load($viewer, $project_id, $eff_pattern, $days_override, $load_options);
  }

  public static function createTask(
    PhabricatorUser $viewer,
    $project_id,
    array $spec,
    $pattern_override = null,
    $days_override = null,
    array $load_options = array()) {

    RoadmapGraph::triggerLib();
    $project = id(new PhabricatorProjectQuery())
      ->setViewer($viewer)
      ->withIDs(array((int)$project_id))
      ->executeOne();
    if (!$project) {
      throw new Exception(pht('Workboard project #%s not found.', (int)$project_id));
    }
    $title = trim((string)idx($spec, 'title', ''));
    if ($title === '') {
      throw new Exception(pht('Title is required.'));
    }

    $graph = self::load($viewer, $project_id, $pattern_override, $days_override, $load_options);
    $eff_pattern = $graph ? $graph['pattern'] : RoadmapGraph::defaultReleasePattern();

    $is_roadmap = !empty($spec['asRoadmap']);
    $desc = (string)idx($spec, 'description', '');
    if ($is_roadmap && !roadmap_has_trigger($desc)) {
      $line = 'RoadmapPhabricatorRender';
      $default = RoadmapGraph::defaultReleasePattern();
      if ($eff_pattern && $eff_pattern !== $default) {
        if (preg_match('/\s/', $eff_pattern)) {
          $line .= ' releases:"'.str_replace('"', '', $eff_pattern).'"';
        } else {
          $line .= ' releases:'.$eff_pattern;
        }
      }
      $desc = (trim($desc) === '') ? ($line."\n") : (rtrim($desc)."\n\n".$line."\n");
    }

    $proj_phids = array($project->getPHID() => $project->getPHID());
    $release = trim((string)idx($spec, 'release', ''));
    if ($release !== '') {
      $rels = RoadmapGraph::releaseProjects($viewer, $eff_pattern);
      foreach ($rels as $rp) {
        if ($rp['name'] === $release) {
          $proj_phids[$rp['phid']] = $rp['phid'];
          break;
        }
      }
    }

    $task = ManiphestTask::initializeNewTask($viewer);
    $xactions = array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskTitleTransaction::TRANSACTIONTYPE)
        ->setNewValue($title),
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskDescriptionTransaction::TRANSACTIONTYPE)
        ->setNewValue($desc),
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
        ->setNewValue('open'),
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
        ->setMetadataValue(
          'edge:type',
          PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
        ->setNewValue(array('+' => $proj_phids)),
    );

    $prio = trim((string)idx($spec, 'priority', ''));
    if ($prio !== '') {
      $xactions[] = id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskPriorityTransaction::TRANSACTIONTYPE)
        ->setNewValue($prio);
    }

    $owner_phid = trim((string)idx($spec, 'ownerPHID', ''));
    if ($owner_phid !== '') {
      $xactions[] = id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskOwnerTransaction::TRANSACTIONTYPE)
        ->setNewValue($owner_phid);
    }

    $col_phid = trim((string)idx($spec, 'columnPHID', ''));
    if ($col_phid !== '') {
      $xactions[] = id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_COLUMNS)
        ->setNewValue(array(array('columnPHID' => $col_phid)));
    }

    $parent_id = (int)idx($spec, 'parentId', 0);
    if ($parent_id > 0) {
      $parent = RoadmapGraph::needTask($viewer, $parent_id);
      $xactions[] = id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
        ->setMetadataValue(
          'edge:type',
          ManiphestTaskDependedOnByTaskEdgeType::EDGECONST)
        ->setNewValue(array('+' => array($parent->getPHID() => $parent->getPHID())));
    }

    RoadmapGraph::apply($viewer, $task, $xactions);

    $raw_days = idx($spec, 'days');
    if ($raw_days !== null && $raw_days !== '' && (int)$raw_days > 0) {
      $days_field = RoadmapGraph::daysFieldFor($viewer, 0, $days_override);
      RoadmapGraph::setFibonacci($viewer, $task->getID(), (int)$raw_days, $days_field);
    }

    return array(
      'createdId' => (int)$task->getID(),
      'graph' => self::load($viewer, $project_id, $eff_pattern, $days_override, $load_options),
    );
  }

  public static function compareColumns(array $a, array $b) {
    if ($a['sequence'] !== $b['sequence']) {
      return ($a['sequence'] < $b['sequence']) ? -1 : 1;
    }
    return strcasecmp($a['name'], $b['name']);
  }

  private static function projectNamesMap(PhabricatorUser $viewer, array $phids) {
    if (!$phids) {
      return array();
    }
    $projects = id(new PhabricatorProjectQuery())
      ->setViewer($viewer)
      ->withPHIDs($phids)
      ->execute();
    $out = array();
    foreach ($projects as $p) {
      $out[$p->getPHID()] = $p->getName();
    }
    return $out;
  }

  public static function resolveReleasePattern($override, array $proj_names, $exclude_phid = null) {
    RoadmapGraph::triggerLib();
    if ($override !== null && roadmap_release_pattern_ok($override)) {
      return trim((string)$override);
    }
    $default = RoadmapGraph::defaultReleasePattern();
    foreach ($proj_names as $phid => $name) {
      if ($phid === $exclude_phid) {
        continue;
      }
      if (roadmap_is_release_name($name, $default)) {
        return $default;
      }
    }
    // Auto-detect common release tag families present on this workboard's tasks
    // e.g. "REL (2.120)" -> "REL (2.#)", "Sprint-12" -> "Sprint-#", "v1.2" -> "v1.#"
    $counts = array();
    foreach ($proj_names as $phid => $name) {
      if ($phid === $exclude_phid) {
        continue;
      }
      $m = array();
      if (preg_match('/^(.+?\(\d+\.)\d+(\))$/', $name, $m)) {
        $cand = $m[1].'#'.$m[2];
        $counts[$cand] = isset($counts[$cand]) ? ($counts[$cand] + 1) : 1;
      } else if (preg_match('/^([A-Za-z][A-Za-z0-9 _-]*[- ])\d+$/', $name, $m)) {
        $cand = $m[1].'#';
        $counts[$cand] = isset($counts[$cand]) ? ($counts[$cand] + 1) : 1;
      } else if (preg_match('/^(\d+\.)\d+$/', $name, $m)) {
        $cand = $m[1].'#';
        $counts[$cand] = isset($counts[$cand]) ? ($counts[$cand] + 1) : 1;
      }
    }
    if ($counts) {
      arsort($counts);
      $best = key($counts);
      if ($best && roadmap_release_pattern_ok($best)) {
        return $best;
      }
    }
    return $default;
  }

}
