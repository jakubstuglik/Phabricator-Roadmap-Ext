<?php

/**
 * Fresh roadmap, separate from the earlier messy demo tasks.
 * Root title: Quality program. Current release tag: 2.120.
 */

require_once '/srv/phabricator/scripts/init/init-script.php';

$actor = id(new PhabricatorUser())->loadOneWhere('username = %s', 'admin');
$names = array('2.100', '2.110', '2.120', '2.130', '2.140', '2.150', '2.160', '2.170');
$projects = array();
foreach ($names as $name) {
  $projects[$name] = reseed_project($actor, $name);
}
reseed_capacity($actor, $projects['2.100'], 8);
reseed_capacity($actor, $projects['2.110'], 8);
reseed_capacity($actor, $projects['2.120'], 21);
reseed_capacity($actor, $projects['2.130'], 21);
reseed_capacity($actor, $projects['2.140'], 13);
reseed_capacity($actor, $projects['2.150'], 13);
reseed_capacity($actor, $projects['2.160'], 13);
reseed_capacity($actor, $projects['2.170'], 8);

$root = id(new ManiphestTask())->loadOneWhere('title = %s', 'Quality program');
if (!$root) {
  RoadmapGraph::create($actor, 0, 'Quality program', null, '2.120', null);
  $root = id(new ManiphestTask())->loadOneWhere('title = %s', 'Quality program');
}
reseed_body($actor, $root, <<<'EOT'
Quality program collects Security, Speed, Import, and Billing.

The current release is the tag on this task: 2.120.
Cards sit flush in a column unless their parent is in that same release.

RoadmapPhabricatorRender
EOT
);
RoadmapGraph::move($actor, $root->getID(), $root->getID(), '2.120');

$security = reseed_task($actor, $root, 'Q Security', null, $root->getID(), null, 'open');
reseed_body($actor, $security, "Security roadmap. Only 2.100, 2.120, and 2.140 are releases here.\n\nRoadmapPhabricatorRender releases:2.100,2.120,2.140\n");
$speed = reseed_task($actor, $root, 'Q Speed', null, $root->getID(), null, 'open');
reseed_body($actor, $speed, "Speed roadmap.\n\nRoadmapPhabricatorRender releases:2.110,2.150,2.170\n");
$import = reseed_task($actor, $root, 'Q Import', null, $root->getID(), null, 'open');
reseed_body($actor, $import, "Import roadmap.\n\nRoadmapPhabricatorRender releases:2.130,2.140\n");
$billing = reseed_task($actor, $root, 'Q Billing', null, $root->getID(), null, 'open');
reseed_body($actor, $billing, "Billing roadmap.\n\nRoadmapPhabricatorRender releases:2.120,2.130,2.140,2.150,2.160,2.170\n");

$auth = reseed_task($actor, $root, 'Q Auth tokens', '2.100', $security->getID(), 3, 'resolved');
reseed_task($actor, $root, 'Q Rotate keys', '2.100', $auth->getID(), 2, 'resolved');
$expiry = reseed_task($actor, $root, 'Q Session expiry', '2.110', $auth->getID(), 2, 'open');
$csp = reseed_task($actor, $root, 'Q CSP headers', '2.120', $security->getID(), 3, 'open');
reseed_task($actor, $root, 'Q Report-only', '2.120', $csp->getID(), 1, 'open');
reseed_task($actor, $root, 'Q Dependency scan', '2.140', $security->getID(), 5, 'open');

$cache = reseed_task($actor, $root, 'Q Query cache', '2.110', $speed->getID(), 3, 'resolved');
reseed_task($actor, $root, 'Q Cache key', '2.110', $cache->getID(), 1, 'resolved');
$pages = reseed_task($actor, $root, 'Q List pagination', '2.120', $speed->getID(), 5, 'open');
$cursor = reseed_task($actor, $root, 'Q Cursor', '2.120', $pages->getID(), 2, 'open');
reseed_task($actor, $root, 'Q Stable order', '2.130', $cursor->getID(), 1, 'open');
$warmup = reseed_task($actor, $root, 'Q Cache warmup', '2.120', $speed->getID(), 3, 'open');
$warmup_loader = reseed_task($actor, $root, 'Q Warmup loader', '2.120', $warmup->getID(), 2, 'open');
reseed_task($actor, $root, 'Q Warmup metrics', '2.120', $warmup_loader->getID(), 1, 'open');
reseed_task($actor, $root, 'Q Warmup spec', '2.120', $warmup->getID(), 1, 'resolved');
reseed_task($actor, $root, 'Q Warmup rollout', '2.130', $warmup->getID(), 2, 'open');
reseed_task($actor, $root, 'Q Asset pipeline', '2.150', $speed->getID(), 8, 'open');

$csv = reseed_task($actor, $root, 'Q CSV parser', '2.130', $import->getID(), 5, 'open');
reseed_task($actor, $root, 'Q Quoted fields', '2.130', $csv->getID(), 2, 'open');
reseed_task($actor, $root, 'Q Dry run', '2.140', $import->getID(), 3, 'open');
reseed_task($actor, $root, 'Q Schema', '2.120', $billing->getID(), 5, 'progress');
$api = reseed_task($actor, $root, 'Q Public API', '2.130', $billing->getID(), 8, 'open');
reseed_task($actor, $root, 'Q Error codes', '2.140', $api->getID(), 2, 'open');
reseed_task($actor, $root, 'Q Cutover', '2.150', $billing->getID(), 8, 'open');
$ship = reseed_task($actor, $root, 'Q Ship notes', '2.160', $billing->getID(), 3, 'open');
reseed_task($actor, $root, 'Q Operator copy', '2.160', $ship->getID(), 2, 'open');
reseed_task($actor, $root, 'Q Rollback', '2.170', $ship->getID(), 5, 'open');
reseed_task($actor, $root, 'Q Status page', '2.170', $speed->getID(), 3, 'resolved');

foreach (array(
  'Application quality',
  'Security',
  'Speed',
  'Data import',
  'Billing migration',
) as $old_title) {
  $olds = id(new ManiphestTask())->loadAllWhere('title = %s', $old_title);
  foreach ($olds as $old) {
    $body = $old->getDescription();
    if (strpos($body, 'RoadmapPhabricatorRender') === false) {
      continue;
    }
    $clean = trim(preg_replace('/^RoadmapPhabricatorRender.*$/m', '', $body));
    $clean .= "\n\nThe live roadmap is T".$root->getID().".";
    reseed_body($actor, $old, $clean);
  }
}

$priority_by_title = array(
  'Q Security' => 'high',
  'Q Speed' => 'triage',
  'Q Import' => 'normal',
  'Q Billing' => 'wish',
  'Q Auth tokens' => 'high',
  'Q Session expiry' => 'unbreak',
  'Q CSP headers' => 'high',
  'Q Report-only' => 'low',
  'Q List pagination' => 'normal',
  'Q Schema' => 'low',
  'Q Ship notes' => 'high',
  'Q Status page' => 'low',
  'Q Public API' => 'triage',
  'Q Cutover' => 'unbreak',
);
foreach ($priority_by_title as $priority_title => $priority_value) {
  $priority_task = id(new ManiphestTask())->loadOneWhere('title = %s', $priority_title);
  if ($priority_task) {
    reseed_priority($actor, $priority_task, $priority_value);
  }
}

$stale_days_by_title = array(
  'Q Session expiry' => 38,
  'Q List pagination' => 22,
  'Q Dry run' => 19,
);
foreach ($stale_days_by_title as $stale_title => $days_ago) {
  $stale_task = id(new ManiphestTask())->loadOneWhere('title = %s', $stale_title);
  if ($stale_task) {
    $ts = time() - ($days_ago * 86400);
    queryfx(
      $stale_task->establishConnection('w'),
      'UPDATE %T SET dateModified = %d WHERE id = %d',
      $stale_task->getTableName(),
      $ts,
      $stale_task->getID());
  }
}

file_put_contents('/opt/roadmap-out/root-task.txt', 'T'.$root->getID()."\n");
echo "Root T{$root->getID()} Quality program. Session expiry T{$expiry->getID()} stays open in 2.110.\n";

function reseed_project(PhabricatorUser $actor, $name) {
  $existing = id(new PhabricatorProjectQuery())
    ->setViewer($actor)
    ->withNames(array($name))
    ->executeOne();
  if ($existing) {
    return $existing->getPHID();
  }
  $project = PhabricatorProject::initializeNewProject($actor);
  $project->getApplicationTransactionEditor()
    ->setActor($actor)
    ->setContentSource(PhabricatorContentSource::newForSource(
      PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($project, array(
      $project->getApplicationTransactionTemplate()
        ->setTransactionType(PhabricatorProjectNameTransaction::TRANSACTIONTYPE)
        ->setNewValue($name),
    ));
  echo "Created {$name}.\n";
  return $project->getPHID();
}

function reseed_task(
  PhabricatorUser $actor,
  ManiphestTask $root,
  $title,
  $release,
  $parent_id,
  $fibonacci,
  $status) {

  $task = id(new ManiphestTask())->loadOneWhere('title = %s', $title);
  if (!$task) {
    RoadmapGraph::create(
      $actor,
      $root->getID(),
      $title,
      null,
      $release,
      $fibonacci);
    $task = id(new ManiphestTask())->loadOneWhere('title = %s', $title);
  }
  RoadmapGraph::place($actor, $root->getID(), $task->getID(), $parent_id, $release);
  if ($fibonacci) {
    RoadmapGraph::setFibonacci($actor, $task->getID(), $fibonacci);
  }
  $task = id(new ManiphestTask())->loadOneWhere('id = %d', $task->getID());
  if (!$task->getOwnerPHID()) {
    id(new ManiphestTransactionEditor())
      ->setActor($actor)
      ->setContentSource(PhabricatorContentSource::newForSource(
        PhabricatorConsoleContentSource::SOURCECONST))
      ->setContinueOnNoEffect(true)
      ->setContinueOnMissingFields(true)
      ->applyTransactions($task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(ManiphestTaskOwnerTransaction::TRANSACTIONTYPE)
          ->setNewValue($actor->getPHID()),
      ));
    $task = id(new ManiphestTask())->loadOneWhere('id = %d', $task->getID());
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
  }
  return id(new ManiphestTask())->loadOneWhere('id = %d', $task->getID());
}

function reseed_priority(PhabricatorUser $actor, ManiphestTask $task, $keyword) {
  $scale = array(
    'unbreak' => 100,
    'triage' => 90,
    'high' => 80,
    'normal' => 50,
    'low' => 25,
    'wish' => 0,
  );
  $value = isset($scale[$keyword]) ? $scale[$keyword] : 50;
  if ((int)$task->getPriority() === $value) {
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
        ->setTransactionType(ManiphestTaskPriorityTransaction::TRANSACTIONTYPE)
        ->setNewValue($keyword),
    ));
}

function reseed_body(PhabricatorUser $actor, ManiphestTask $task, $body) {
  if ($task->getDescription() === $body) {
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
        ->setTransactionType(ManiphestTaskDescriptionTransaction::TRANSACTIONTYPE)
        ->setNewValue($body),
    ));
}

function reseed_capacity(PhabricatorUser $actor, $project_phid, $days) {
  $project = id(new PhabricatorProjectQuery())
    ->setViewer($actor)
    ->withPHIDs(array($project_phid))
    ->executeOne();
  RoadmapGraph::setReleaseCapacity($actor, $project->getName(), $days);
}
