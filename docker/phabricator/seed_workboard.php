<?php

/**
 * Seeds a large synthetic multi-user workboard (~200 tasks) for stress-testing
 * Workboard Roadmap View.
 *
 * Uses 100% synthetic generic data (Core Workflow, REL (2.#), @alice..@frank).
 * Safe & idempotent: skips already-seeded tasks matched by deterministic titles.
 * PHP 5.6, stock Phabricator e7d3bae2.
 */

require_once '/srv/phabricator/scripts/init/init-script.php';

$omnipotent = PhabricatorUser::getOmnipotentUser();
$actor = id(new PhabricatorUser())->loadOneWhere('username = %s', 'admin');
if (!$actor) {
  throw new Exception('Run seed.php first to create admin.');
}

// 1. Ensure 6 synthetic team users
$team_specs = array(
  'alice' => 'Alice Chen',
  'bob'   => 'Bob Kowalski',
  'carol' => 'Carol Vega',
  'dave'  => 'Dave Miller',
  'erin'  => 'Erin Sato',
  'frank' => 'Frank Novak',
);
$users = array('admin' => $actor);
foreach ($team_specs as $uname => $rname) {
  $u = id(new PhabricatorUser())->loadOneWhere('username = %s', $uname);
  if (!$u) {
    $u = id(new PhabricatorUser())
      ->setUsername($uname)
      ->setRealName($rname)
      ->setIsApproved(1);
    $email = id(new PhabricatorUserEmail())
      ->setAddress($uname.'@roadmap.local')
      ->setIsVerified(1);
    id(new PhabricatorUserEditor())
      ->setActor($omnipotent)
      ->createNewUser($u, $email);
    echo "Created user @{$uname}.\n";
  }
  $users[$uname] = $u;
}

// 2. Ensure main workboard project: Core Workflow
$board_project = wb_ensure_project($actor, 'Core Workflow');
if (!$board_project->getHasWorkboard()) {
  $board_project->setHasWorkboard(1)->save();
}

// Ensure all team users are members of Core Workflow
$member_phids = array();
foreach ($users as $u) {
  $member_phids[$u->getPHID()] = $u->getPHID();
}
id(new PhabricatorProjectTransactionEditor())
  ->setActor($actor)
  ->setContentSource(wb_source())
  ->setContinueOnNoEffect(true)
  ->setContinueOnMissingFields(true)
  ->applyTransactions($board_project, array(
    id(new PhabricatorProjectTransaction())
      ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
      ->setMetadataValue(
        'edge:type',
        PhabricatorProjectProjectHasMemberEdgeType::EDGECONST)
      ->setNewValue(array('+' => $member_phids)),
  ));

// 3. Ensure 7 workboard columns in clean workflow order
$col_names = array(
  'Incoming',
  'Backlog',
  'Sprint',
  'Doing',
  'On Hold',
  'To Deploy',
  'Done',
);
$existing_cols = id(new PhabricatorProjectColumnQuery())
  ->setViewer($actor)
  ->withProjectPHIDs(array($board_project->getPHID()))
  ->execute();
$cols_by_name = array();
foreach ($existing_cols as $col) {
  $nm = $col->getDisplayName();
  if ($col->isDefaultColumn() && $col->getName() === '') {
    // Rename stock default Backlog column cleanly if needed
    $col->setName('Backlog')->save();
    $nm = 'Backlog';
  }
  $cols_by_name[$nm] = $col;
}
$seq = 0;
$columns = array();
foreach ($col_names as $cname) {
  if (isset($cols_by_name[$cname])) {
    $col = $cols_by_name[$cname];
    if ((int)$col->getSequence() !== $seq) {
      $col->setSequence($seq)->save();
    }
  } else {
    $col = PhabricatorProjectColumn::initializeNewColumn($actor)
      ->setProjectPHID($board_project->getPHID())
      ->setName($cname)
      ->setSequence($seq)
      ->setStatus(PhabricatorProjectColumn::STATUS_ACTIVE);
    if ($cname === 'Backlog' && !$existing_cols) {
      $col->setProperty('isDefault', true);
    }
    $col->save();
    echo "Created column {$cname}.\n";
  }
  $columns[$cname] = $col;
  $seq++;
}

// 4. Ensure release tags matching "REL (2.#)" and category tags
$release_caps = array(
  'REL (2.100)' => 21,
  'REL (2.110)' => 21,
  'REL (2.120)' => 55,
  'REL (2.130)' => 55,
  'REL (2.140)' => 34,
  'REL (2.150)' => 34,
);
$release_projs = array();
foreach ($release_caps as $rname => $cap) {
  $rp = wb_ensure_project($actor, $rname);
  wb_set_capacity($actor, $rp, $cap);
  $release_projs[$rname] = $rp;
}

$cat_names = array(
  'Bug',
  'Maintenance',
  'Feature',
  'Team-Core',
  'Team-API',
  'Client-North',
  'Client-South',
);
$cat_projs = array();
foreach ($cat_names as $cat) {
  $cat_projs[$cat] = wb_ensure_project($actor, $cat);
}

// 5. Load any already-seeded CW-### tasks to stay idempotent
$existing_tasks = id(new ManiphestTask())->loadAllWhere('title LIKE %~', 'CW-');
$tasks_by_code = array();
foreach ($existing_tasks as $et) {
  $m = array();
  if (preg_match('/^(CW-\d+)\b/', $et->getTitle(), $m)) {
    $tasks_by_code[$m[1]] = $et;
  }
}

$owner_ring = array(null, 'alice', 'bob', 'carol', 'dave', 'erin', 'frank');
$areas = array(
  'Auth gateway', 'Invoice export', 'Search index', 'Batch worker',
  'Webhook retry', 'Audit log', 'Rate limiter', 'Report builder',
  'Session cache', 'Billing ledger', 'Import wizard', 'Sync daemon',
  'Notification hub', 'Metrics rollup', 'Role policies', 'API pagination',
);
$verbs = array(
  'Fix timeout in', 'Add pagination to', 'Harden validation for',
  'Refactor queue in', 'Optimize query for', 'Support dry-run in',
  'Add retry backoff to', 'Clean up legacy path in', 'Handle edge case in',
  'Improve logging for', 'Add CSV export to', 'Fix race condition in',
);
$fib_ring = array(null, 1, 2, 3, 5, 8, 13, 2, 3, 5);
$prio_ring = array('normal', 'normal', 'high', 'low', 'triage', 'normal', 'wish', 'high', 'unbreak');

// Column distribution summing to 200 tasks:
// Incoming (24), Backlog (54), Sprint (34), Doing (22), On Hold (16), To Deploy (18), Done (32)
$plan = array(
  array('col' => 'Incoming',  'count' => 24),
  array('col' => 'Backlog',   'count' => 54),
  array('col' => 'Sprint',    'count' => 34),
  array('col' => 'Doing',     'count' => 22),
  array('col' => 'On Hold',   'count' => 16),
  array('col' => 'To Deploy', 'count' => 18),
  array('col' => 'Done',      'count' => 32),
);

$seq_num = 0;
$created_count = 0;
$seeded = array();

foreach ($plan as $bucket) {
  $cname = $bucket['col'];
  $count = $bucket['count'];
  for ($k = 0; $k < $count; $k++) {
    $seq_num++;
    $code = sprintf('CW-%03d', $seq_num);
    $area = $areas[($seq_num * 3 + $k) % count($areas)];
    $verb = $verbs[($seq_num * 5 + $k) % count($verbs)];
    $title = $code.' '.$verb.' '.$area;

    // Determine release, status, owner, priority, fibonacci, description, tags
    $rel_name = null;
    $status = 'open';
    $owner_key = null;
    $prio = $prio_ring[$seq_num % count($prio_ring)];
    $fib = $fib_ring[$seq_num % count($fib_ring)];
    $desc = '';
    $tags = array();

    if ($cname === 'Incoming') {
      $rel_name = null;
      $status = 'open';
      $owner_key = ($k % 5 === 0) ? 'alice' : null;
      $prio = 'triage';
      $fib = ($k % 4 === 0) ? 2 : null;
      $tags[] = ($k % 2 === 0) ? 'Bug' : 'Feature';
      $tags[] = ($k % 3 === 0) ? 'Client-North' : 'Client-South';
    } else if ($cname === 'Backlog') {
      if ($k < 36) {
        $rel_name = null;
      } else if ($k < 46) {
        $rel_name = 'REL (2.140)';
      } else {
        $rel_name = 'REL (2.150)';
      }
      $owner_key = ($k % 3 === 0) ? null : $owner_ring[1 + ($seq_num % 6)];
      $fib = ($k % 3 === 0) ? null : $fib_ring[1 + ($seq_num % 7)];
      $tags[] = ($k % 3 === 0) ? 'Maintenance' : 'Feature';
      $tags[] = ($k % 2 === 0) ? 'Team-Core' : 'Team-API';
    } else if ($cname === 'Sprint') {
      $rel_name = ($k < 20) ? 'REL (2.120)' : 'REL (2.130)';
      $owner_key = ($k % 6 === 0) ? null : $owner_ring[1 + ($seq_num % 6)];
      $fib = ($k % 5 === 0) ? null : $fib_ring[1 + ($seq_num % 6)];
      $tags[] = ($k % 2 === 0) ? 'Feature' : 'Bug';
      $tags[] = ($k % 2 === 0) ? 'Team-Core' : 'Team-API';
    } else if ($cname === 'Doing') {
      $rel_name = ($k < 18) ? 'REL (2.120)' : 'REL (2.130)';
      $status = ($k % 3 === 0) ? 'open' : 'progress';
      $owner_key = $owner_ring[1 + ($seq_num % 6)];
      $fib = $fib_ring[1 + ($seq_num % 6)];
      $tags[] = ($k % 2 === 0) ? 'Team-Core' : 'Team-API';
    } else if ($cname === 'On Hold') {
      $rel_name = ($k < 4) ? 'REL (2.110)' : (($k < 12) ? 'REL (2.120)' : 'REL (2.130)');
      $status = ($k % 2 === 0) ? 'blocked' : 'open';
      $owner_key = ($k % 4 === 0) ? null : $owner_ring[1 + ($seq_num % 6)];
      $fib = $fib_ring[1 + ($seq_num % 6)];
      $tags[] = 'Maintenance';
      $tags[] = ($k % 2 === 0) ? 'Client-North' : 'Client-South';
    } else if ($cname === 'To Deploy') {
      $rel_name = 'REL (2.120)';
      $status = 'open';
      $owner_key = $owner_ring[1 + ($seq_num % 6)];
      $fib = $fib_ring[1 + ($seq_num % 5)];
      $tags[] = 'Feature';
      $tags[] = ($k % 2 === 0) ? 'Team-Core' : 'Team-API';
    } else if ($cname === 'Done') {
      if ($k < 10) {
        $rel_name = 'REL (2.100)';
      } else if ($k < 22) {
        $rel_name = 'REL (2.110)';
      } else {
        $rel_name = 'REL (2.120)';
      }
      $status = 'resolved';
      $owner_key = $owner_ring[1 + ($seq_num % 6)];
      $fib = $fib_ring[1 + ($seq_num % 5)];
      $tags[] = ($k % 2 === 0) ? 'Feature' : 'Bug';
    }

    // Mark 4 milestone epics as Roadmaps
    $roadmap_codes = array(
      'CW-025' => 'CW-025 Epic: Auth & Policy Modernization',
      'CW-079' => 'CW-079 Epic: Next-Gen Billing Pipeline',
      'CW-080' => 'CW-080 Epic: Reporting & Export v2',
      'CW-113' => 'CW-113 Epic: High-Throughput Import Engine',
    );
    if (isset($roadmap_codes[$code])) {
      $title = $roadmap_codes[$code];
      $desc = "Synthetic epic roadmap on Core Workflow.\n\nRoadmapPhabricatorRender releases:\"REL (2.#)\"\n";
      $fib = null;
      $prio = 'high';
    }

    if (isset($tasks_by_code[$code])) {
      $seeded[$code] = $tasks_by_code[$code];
      continue;
    }

    $proj_phids = array($board_project->getPHID());
    if ($rel_name && isset($release_projs[$rel_name])) {
      $proj_phids[] = $release_projs[$rel_name]->getPHID();
    }
    foreach ($tags as $tg) {
      if (isset($cat_projs[$tg])) {
        $proj_phids[] = $cat_projs[$tg]->getPHID();
      }
    }

    $task = ManiphestTask::initializeNewTask($actor);
    $xactions = array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskTitleTransaction::TRANSACTIONTYPE)
        ->setNewValue($title),
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskDescriptionTransaction::TRANSACTIONTYPE)
        ->setNewValue($desc),
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
        ->setNewValue($status),
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskPriorityTransaction::TRANSACTIONTYPE)
        ->setNewValue($prio),
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
        ->setMetadataValue(
          'edge:type',
          PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
        ->setNewValue(array('+' => array_combine($proj_phids, $proj_phids))),
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_COLUMNS)
        ->setNewValue(array(array('columnPHID' => $columns[$cname]->getPHID()))),
    );
    if ($owner_key && isset($users[$owner_key])) {
      $xactions[] = id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskOwnerTransaction::TRANSACTIONTYPE)
        ->setNewValue($users[$owner_key]->getPHID());
    }

    id(new ManiphestTransactionEditor())
      ->setActor($actor)
      ->setContentSource(wb_source())
      ->setContinueOnNoEffect(true)
      ->setContinueOnMissingFields(true)
      ->applyTransactions($task, $xactions);

    if ($fib !== null) {
      RoadmapGraph::setFibonacci($actor, $task->getID(), $fib);
    }

    $seeded[$code] = $task;
    $created_count++;
  }
}

// 6. Wire parent-subtask trees among the seeded tasks (mix of same-release, cross-release, and 1 backward dep)
$tree_edges = array(
  // Epic CW-025 (Backlog/No release) -> 4 sprint/backlog children
  array('CW-025', 'CW-081'),
  array('CW-025', 'CW-082'),
  array('CW-025', 'CW-114'),
  array('CW-025', 'CW-115'),
  // Subtree under CW-081 -> CW-083 -> CW-084
  array('CW-081', 'CW-083'),
  array('CW-083', 'CW-084'),
  // Epic CW-079 -> children across 2.120 and 2.130
  array('CW-079', 'CW-085'),
  array('CW-079', 'CW-086'),
  array('CW-079', 'CW-100'),
  array('CW-079', 'CW-101'),
  array('CW-085', 'CW-087'),
  // Epic CW-080 -> children
  array('CW-080', 'CW-088'),
  array('CW-080', 'CW-089'),
  array('CW-080', 'CW-102'),
  // Epic CW-113 -> children across Doing / To Deploy
  array('CW-113', 'CW-116'),
  array('CW-113', 'CW-117'),
  array('CW-113', 'CW-151'),
  array('CW-113', 'CW-152'),
  // Intentional backward dependency: parent in REL (2.120) CW-090 blocked by later subtask in REL (2.130) CW-105
  array('CW-090', 'CW-105'),
  // Multi-level tree in Backlog (no release)
  array('CW-026', 'CW-027'),
  array('CW-026', 'CW-028'),
  array('CW-027', 'CW-029'),
);
foreach ($tree_edges as $pair) {
  $p_code = $pair[0];
  $c_code = $pair[1];
  if (isset($seeded[$p_code]) && isset($seeded[$c_code])) {
    wb_link_parent($actor, $seeded[$c_code], $seeded[$p_code]->getPHID());
  }
}

// Link 2 tasks to external task (root from out/root-task.txt) so external-link pills can be tested
$ext_root = id(new ManiphestTask())->loadOneWhere('title = %s', 'Quality program');
if ($ext_root && isset($seeded['CW-081'])) {
  wb_link_parent($actor, $seeded['CW-081'], $ext_root->getPHID());
}

// Backdate a handful of Doing / On Hold / Backlog tasks so Stale filter has live examples
$stale_map = array(
  'CW-116' => 18,
  'CW-118' => 34,
  'CW-136' => 41,
  'CW-138' => 25,
  'CW-030' => 52,
);
foreach ($stale_map as $scode => $days_ago) {
  if (isset($seeded[$scode])) {
    $st = $seeded[$scode];
    queryfx(
      $st->establishConnection('w'),
      'UPDATE %T SET dateModified = %d WHERE id = %d',
      $st->getTableName(),
      time() - ($days_ago * 86400),
      $st->getID());
  }
}

@mkdir('/opt/roadmap-out', 0777, true);
file_put_contents('/opt/roadmap-out/workboard-id.txt', $board_project->getID()."\n");
echo "Workboard project #{$board_project->getID()} ({$board_project->getName()}) ready. Created {$created_count} new tasks (total ".count($seeded).").\n";

function wb_source() {
  return PhabricatorContentSource::newForSource(
    PhabricatorConsoleContentSource::SOURCECONST);
}

function wb_ensure_project(PhabricatorUser $actor, $name) {
  $existing = id(new PhabricatorProjectQuery())
    ->setViewer($actor)
    ->withNames(array($name))
    ->executeOne();
  if ($existing) {
    return $existing;
  }
  $project = PhabricatorProject::initializeNewProject($actor);
  $project->getApplicationTransactionEditor()
    ->setActor($actor)
    ->setContentSource(wb_source())
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($project, array(
      $project->getApplicationTransactionTemplate()
        ->setTransactionType(PhabricatorProjectNameTransaction::TRANSACTIONTYPE)
        ->setNewValue($name),
    ));
  echo "Created project {$name}.\n";
  return $project;
}

function wb_set_capacity(PhabricatorUser $actor, PhabricatorProject $project, $days) {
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
      ->setActor($actor)
      ->setContentSource(wb_source())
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
}

function wb_link_parent(PhabricatorUser $actor, ManiphestTask $child, $parent_phid) {
  id(new ManiphestTransactionEditor())
    ->setActor($actor)
    ->setContentSource(wb_source())
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($child, array(
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
        ->setMetadataValue(
          'edge:type',
          ManiphestTaskDependedOnByTaskEdgeType::EDGECONST)
        ->setNewValue(array('+' => array($parent_phid => $parent_phid))),
    ));
}
