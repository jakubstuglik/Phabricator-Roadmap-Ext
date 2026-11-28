<?php

/**
 * Deeper demo tree: several nested roadmaps under Application quality.
 */

function roadmap_demo_rich(PhabricatorUser $actor, ManiphestTask $root, array $projects) {
  roadmap_demo_rename($actor, $root, 'Application quality');
  roadmap_demo_capacity($actor, $projects['2.140'], 13);
  roadmap_demo_capacity($actor, $projects['2.150'], 34);
  roadmap_demo_capacity($actor, $projects['2.200'], 21);

  $security = roadmap_demo_aspect($actor, $root, 'Security');
  $speed = roadmap_demo_aspect($actor, $root, 'Speed');
  $import = roadmap_demo_aspect($actor, $root, 'Data import');
  $billing = roadmap_demo_aspect($actor, $root, 'Billing migration');

  roadmap_demo_place($actor, 'Public API', $billing->getPHID(), 'open', 8, null);
  roadmap_demo_place($actor, 'Schema design', $billing->getPHID(), 'progress', 5, strtotime('2026-12-15 UTC'));
  roadmap_demo_place($actor, 'Error codes', null, 'resolved', 2, null);
  roadmap_demo_place($actor, 'Cutover', $billing->getPHID(), 'open', 8, strtotime('2026-11-01 UTC'));
  roadmap_demo_place($actor, 'Operator notes', $billing->getPHID(), 'resolved', 1, strtotime('2026-10-01 UTC'));

  $catalog = roadmap_demo_child(
    $actor, 'Error catalog', 'resolved', $projects['2.140'], 'Error codes', 1, null);
  roadmap_demo_child(
    $actor, 'Error catalog examples', 'resolved', $projects['2.140'], 'Error catalog', 1, null);

  $auth = roadmap_demo_child(
    $actor, 'Auth tokens', 'resolved', $projects['2.140'], 'Security', 3, null);
  $rotate = roadmap_demo_child(
    $actor, 'Rotate keys', 'resolved', $projects['2.140'], 'Auth tokens', 2, null);
  roadmap_demo_child(
    $actor, 'Audit log', 'resolved', $projects['2.140'], 'Rotate keys', 1, null);
  roadmap_demo_child(
    $actor, 'Session expiry', 'open', $projects['2.150'], 'Auth tokens', 2, null);
  $csp = roadmap_demo_child(
    $actor, 'CSP headers', 'open', $projects['2.150'], 'Security', 3, null);
  roadmap_demo_child(
    $actor, 'Report-only', 'open', $projects['2.150'], 'CSP headers', 1, null);
  roadmap_demo_child(
    $actor, 'Dependency scan', 'open', $projects['2.200'], 'Security', 5, null);

  $cache = roadmap_demo_child(
    $actor, 'Query cache', 'resolved', $projects['2.140'], 'Speed', 3, null);
  roadmap_demo_child(
    $actor, 'Cache key', 'resolved', $projects['2.140'], 'Query cache', 1, null);
  roadmap_demo_child(
    $actor, 'Invalidation', 'open', $projects['2.150'], 'Query cache', 2, null);
  $pages = roadmap_demo_child(
    $actor, 'List pagination', 'open', $projects['2.150'], 'Speed', 5, strtotime('2026-11-20 UTC'));
  $cursor = roadmap_demo_child(
    $actor, 'Cursor', 'open', $projects['2.150'], 'List pagination', 2, null);
  roadmap_demo_child(
    $actor, 'Stable order', 'open', $projects['2.150'], 'Cursor', 1, null);
  roadmap_demo_child(
    $actor, 'Asset pipeline', 'open', $projects['2.200'], 'Speed', 8, null);

  $csv = roadmap_demo_child(
    $actor, 'CSV parser', 'open', $projects['2.150'], 'Data import', 5, strtotime('2026-12-20 UTC'));
  roadmap_demo_child(
    $actor, 'Quoted fields', 'open', $projects['2.150'], 'CSV parser', 2, null);
  roadmap_demo_child(
    $actor, 'Encoding', 'open', $projects['2.150'], 'CSV parser', 1, null);
  roadmap_demo_child(
    $actor, 'Dry run', 'open', $projects['2.200'], 'Data import', 3, null);
  $rollback = roadmap_demo_child(
    $actor, 'Rollback', 'open', $projects['2.200'], 'Data import', 5, null);
  roadmap_demo_child(
    $actor, 'Snapshot', 'open', $projects['2.200'], 'Rollback', 2, null);
  roadmap_demo_child(
    $actor, 'Rollback window', 'open', $projects['2.200'], 'Cutover', 3, null);

  echo "Rich tree ready under T{$root->getID()}.\n";
}

function roadmap_demo_aspect(PhabricatorUser $actor, ManiphestTask $root, $title) {
  $task = roadmap_demo_ensure(
    $actor,
    $title,
    'open',
    array(),
    $root->getPHID(),
    "RoadmapPhabricatorRender\n",
    null);
  roadmap_demo_set_body(
    $actor,
    $task,
    $title." is its own roadmap. Open this task to see only this aspect.\n\nRoadmapPhabricatorRender\n");
  roadmap_demo_parent($actor, $task, $root->getPHID());
  return $task;
}

function roadmap_demo_child(
  PhabricatorUser $actor,
  $title,
  $status,
  $project_phid,
  $parent_title,
  $fibonacci,
  $due) {

  $parent = id(new ManiphestTask())->loadOneWhere('title = %s', $parent_title);
  if (!$parent) {
    throw new Exception('Missing parent '.$parent_title);
  }
  $task = roadmap_demo_ensure(
    $actor,
    $title,
    $status,
    $project_phid ? array($project_phid) : array(),
    $parent->getPHID(),
    '',
    $due);
  roadmap_demo_place($actor, $title, $parent->getPHID(), $status, $fibonacci, $due);
  return $task;
}

function roadmap_demo_place($actor, $title, $parent_phid, $status, $fibonacci, $due) {
  $task = id(new ManiphestTask())->loadOneWhere('title = %s', $title);
  if (!$task) {
    echo "  missing {$title}\n";
    return null;
  }
  if ($parent_phid) {
    roadmap_demo_parent($actor, $task, $parent_phid);
  }
  if ($task->getStatus() !== $status) {
    id(new ManiphestTransactionEditor())
      ->setActor($actor)
      ->setContentSource(PhabricatorContentSource::newForSource(
        PhabricatorConsoleContentSource::SOURCECONST))
      ->setContinueOnNoEffect(true)
      ->setContinueOnMissingFields(true)
      ->applyTransactions($task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
          ->setNewValue($status),
      ));
    $task = id(new ManiphestTask())->loadOneWhere('id = %d', $task->getID());
  }
  if ($fibonacci) {
    RoadmapGraph::setFibonacci($actor, $task->getID(), $fibonacci);
  }
  return $task;
}

function roadmap_demo_parent(PhabricatorUser $actor, ManiphestTask $task, $parent_phid) {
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
  id(new ManiphestTransactionEditor())
    ->setActor($actor)
    ->setContentSource(PhabricatorContentSource::newForSource(
      PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
        ->setMetadataValue('edge:type', $type)
        ->setNewValue($value),
    ));
}

function roadmap_demo_rename(PhabricatorUser $actor, ManiphestTask $task, $title) {
  if ($task->getTitle() === $title) {
    return;
  }
  id(new ManiphestTransactionEditor())
    ->setActor($actor)
    ->setContentSource(PhabricatorContentSource::newForSource(
      PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskTitleTransaction::TRANSACTIONTYPE)
        ->setNewValue($title),
    ));
  echo "Renamed T{$task->getID()} to {$title}.\n";
}

function roadmap_demo_capacity(PhabricatorUser $actor, $project_phid, $days) {
  $project = id(new PhabricatorProjectQuery())
    ->setViewer($actor)
    ->withPHIDs(array($project_phid))
    ->executeOne();
  if (!$project) {
    return;
  }
  $fields = PhabricatorCustomField::getObjectFields(
    $project,
    PhabricatorCustomField::ROLE_EDIT);
  $fields->readFieldsFromStorage($project);
  foreach ($fields->getFields() as $key => $field) {
    $name = method_exists($field, 'getFieldName') ? $field->getFieldName() : '';
    if (stripos($key, 'capacity') === false && stripos($name, 'capacity') === false) {
      continue;
    }
    if ((int)$field->getValueForStorage() === (int)$days) {
      return;
    }
    id(new PhabricatorProjectTransactionEditor())
      ->setActor($actor)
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
    echo "Capacity {$days} on {$project->getName()}.\n";
    return;
  }
  echo "No capacity field on {$project->getName()}.\n";
}
