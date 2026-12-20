<?php
/**
 * Live Phabricator integration tests (PHP 5.6, inside container).
 * Creates temporary tasks and cleans up edges/statuses afterward.
 */

error_reporting(E_ALL);
ini_set('display_errors', '1');

require_once '/srv/phabricator/scripts/init/init-script.php';

$GLOBALS['test_passed'] = 0;
$GLOBALS['test_failed'] = 0;

function t_assert($cond, $msg) {
  if ($cond) {
    $GLOBALS['test_passed']++;
  } else {
    $GLOBALS['test_failed']++;
    echo "  FAIL: {$msg}\n";
  }
}

function t_eq($actual, $expected, $msg) {
  if ($actual === $expected) {
    $GLOBALS['test_passed']++;
  } else {
    $GLOBALS['test_failed']++;
    echo "  FAIL: {$msg} (expected ".var_export($expected, true).", got ".var_export($actual, true).")\n";
  }
}

function make_temp_task(PhabricatorUser $actor, $title, $desc = '') {
  $task = ManiphestTask::initializeNewTask($actor);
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
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskDescriptionTransaction::TRANSACTIONTYPE)
        ->setNewValue($desc),
    ));
  return $task;
}

function add_parent_edge(PhabricatorUser $actor, ManiphestTask $child, ManiphestTask $parent) {
  id(new ManiphestTransactionEditor())
    ->setActor($actor)
    ->setContentSource(PhabricatorContentSource::newForSource(
      PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($child, array(
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
        ->setMetadataValue('edge:type', ManiphestTaskDependedOnByTaskEdgeType::EDGECONST)
        ->setNewValue(array('+' => array($parent->getPHID() => $parent->getPHID()))),
    ));
}

function get_parent_phids(ManiphestTask $task) {
  $type = ManiphestTaskDependedOnByTaskEdgeType::EDGECONST;
  $edges = id(new PhabricatorEdgeQuery())
    ->withSourcePHIDs(array($task->getPHID()))
    ->withEdgeTypes(array($type));
  $edges->execute();
  return $edges->getDestinationPHIDs(array($task->getPHID()), array($type));
}

function destroy_tasks(array $tasks) {
  $engine = new PhabricatorDestructionEngine();
  foreach (array_reverse($tasks) as $t) {
    if (!$t) {
      continue;
    }
    try {
      $fresh = $t->reload();
      if ($fresh) {
        $engine->destroyObject($fresh);
      }
    } catch (Exception $ex) {
      // Kill any open transaction across all DAO connections so PHP shutdown
      // does not throw AphrontDatabaseTransactionState fatal error.
      $daos = array(
        $t,
        new ManiphestTransaction(),
        new PhabricatorProject(),
        new PhabricatorProjectColumnPosition(),
        new PhabricatorFeedStoryData(),
        new PhabricatorWorkerActiveTask(),
        new PhabricatorSearchDocument(),
      );
      foreach ($daos as $dao) {
        try {
          $conn = $dao->establishConnection('w');
          while ($conn->isInsideTransaction()) {
            $conn->killTransaction();
          }
        } catch (Exception $inner) {
          // Ignore
        }
      }
    }
  }
}

echo "=== Phabricator Integration Tests ===\n";

$actor = id(new PhabricatorUser())->loadOneWhere('username = %s', 'admin');
if (!$actor) {
  echo "FAIL: admin user not found.\n";
  exit(1);
}

$cleanup = array();
try {
  // ------------------------------------------------------------------
  // Test 0: Site-wide config roadmap.release-pattern & releases: glob list
  // ------------------------------------------------------------------
  t_eq(RoadmapGraph::defaultReleasePattern(), '2.#', 'site-wide roadmap.release-pattern config is read');
  $glob_root = make_temp_task($actor, '[TEST] Glob root', "RoadmapPhabricatorRender releases:2.100,2.120\n");
  $cleanup[] = $glob_root;
  $glob_graph = RoadmapGraph::load($actor, $glob_root->getID());
  $glob_rel_names = array();
  foreach ($glob_graph['releases'] as $r) {
    $glob_rel_names[] = $r['name'];
  }
  sort($glob_rel_names, SORT_NATURAL);
  t_eq($glob_rel_names, array('2.100', '2.120'), 'releases:2.100,2.120 filters release projects to exact list');

  // ------------------------------------------------------------------
  // Test 0b: Remarkup preview (contextObject=null) produces cache-safe /roadmap/embed/0/
  // and does not poison markup_cache or break subsequent engines
  // ------------------------------------------------------------------
  $preview_engine = PhabricatorMarkupEngine::newManiphestMarkupEngine();
  $preview_engine->setConfig('viewer', $actor);
  $preprocessed = $preview_engine->preprocessText("RoadmapPhabricatorRender releases:2.#");
  $preview_html = (string)$preview_engine->postprocessText($preprocessed);
  t_assert(
    strpos($preview_html, '/roadmap/embed/0/') !== false,
    'preview without contextObject emits cache-safe /roadmap/embed/0/ iframe');

  $task_engine = PhabricatorMarkupEngine::newManiphestMarkupEngine();
  $task_engine->setConfig('viewer', $actor);
  $task_engine->setConfig('contextObject', $glob_root);
  $rendered_from_cached = (string)$task_engine->postprocessText($preprocessed);
  t_assert(
    strpos($rendered_from_cached, '/roadmap/embed/0/') !== false,
    'postprocessing preview-cached markup on a real task emits valid iframe');

  // ------------------------------------------------------------------
  // Test 1: RoadmapGraph::create with anchor_id = null attaches to root
  // ------------------------------------------------------------------
  $root = make_temp_task($actor, '[TEST] Root roadmap', "RoadmapPhabricatorRender\n");
  $cleanup[] = $root;

  $graph = RoadmapGraph::create($actor, $root->getID(), '[TEST] Band-created child', null, '2.120', 3);
  $found = null;
  foreach ($graph['tasks'] as $row) {
    if ($row['title'] === '[TEST] Band-created child') {
      $found = $row;
      break;
    }
  }
  $created_task = id(new ManiphestTask())->loadOneWhere('title = %s', '[TEST] Band-created child');
  if ($created_task) {
    $cleanup[] = $created_task;
  }
  t_assert($found !== null, 'create() with null anchor must attach child to root and appear in loaded graph');
  if ($found) {
    t_assert(in_array((int)$root->getID(), $found['parentIds']), 'band-created child has root in parentIds');
    t_eq($found['fibonacci'], 3, 'band-created child keeps fibonacci value');
  }

  // ------------------------------------------------------------------
  // Test 2: RoadmapGraph::place preserves external parents outside roadmap
  // ------------------------------------------------------------------
  $ext_parent = make_temp_task($actor, '[TEST] External epic');
  $cleanup[] = $ext_parent;
  $in_parent = make_temp_task($actor, '[TEST] In-roadmap parent');
  $cleanup[] = $in_parent;
  $shared_child = make_temp_task($actor, '[TEST] Shared child');
  $cleanup[] = $shared_child;

  add_parent_edge($actor, $in_parent, $root);
  add_parent_edge($actor, $shared_child, $root);
  add_parent_edge($actor, $shared_child, $ext_parent);

  // Move shared_child under in_parent on this roadmap
  RoadmapGraph::place($actor, $root->getID(), $shared_child->getID(), $in_parent->getID(), '2.130');

  $parents_after = get_parent_phids($shared_child);
  t_assert(
    in_array($in_parent->getPHID(), $parents_after),
    'place() attaches task to new in-roadmap parent');
  t_assert(
    !in_array($root->getPHID(), $parents_after),
    'place() removes previous in-roadmap parent');
  t_assert(
    in_array($ext_parent->getPHID(), $parents_after),
    'place() MUST preserve external parent outside this roadmap');

  // ------------------------------------------------------------------
  // Test 3: Cycle detection works beyond 40 descendant nodes
  // ------------------------------------------------------------------
  $wide_parent = make_temp_task($actor, '[TEST] Wide parent');
  $cleanup[] = $wide_parent;
  add_parent_edge($actor, $wide_parent, $root);
  // Create 42 direct children, then a grandchild under the 42nd child
  $last_child = null;
  for ($i = 1; $i <= 42; $i++) {
    $c = make_temp_task($actor, '[TEST] Wide child '.$i);
    $cleanup[] = $c;
    add_parent_edge($actor, $c, $wide_parent);
    $last_child = $c;
  }
  $deep_child = make_temp_task($actor, '[TEST] Deep grandchild');
  $cleanup[] = $deep_child;
  add_parent_edge($actor, $deep_child, $last_child);

  $threw = false;
  try {
    RoadmapGraph::place($actor, $root->getID(), $wide_parent->getID(), $deep_child->getID(), null);
  } catch (Exception $ex) {
    $threw = true;
  }
  t_assert($threw, 'place() must reject cycle even when subtree has >40 nodes');

  // ------------------------------------------------------------------
  // Test 4: bin/roadmap.php standalone export parity (priorityValue, capacity, releases)
  // ------------------------------------------------------------------
  $token = '';
  if (is_file('/opt/roadmap-out/api-token.txt')) {
    $token = trim(file_get_contents('/opt/roadmap-out/api-token.txt'));
  }
  if ($token === '' && is_file('/opt/roadmap-params.json')) {
    $params_data = json_decode(file_get_contents('/opt/roadmap-params.json'), true);
    if (is_array($params_data) && !empty($params_data['token'])) {
      $token = $params_data['token'];
    }
  }
  if ($token !== '' && is_file('/opt/roadmap-out/root-task.txt')) {
    $demo_root = trim(file_get_contents('/opt/roadmap-out/root-task.txt'));
    $tmp_html = '/opt/roadmap-out/test-standalone.html';
    @unlink($tmp_html);
    $in_container_params = '/tmp/test-roadmap-params.json';
    file_put_contents($in_container_params, json_encode(array(
      'address' => 'http://phabricator.localtest.me/',
      'token' => $token,
      'releasePattern' => '2.#',
    )));
    $cmd = 'php /opt/roadmap-bin/roadmap.php --task '.escapeshellarg($demo_root)
      .' --out '.escapeshellarg($tmp_html)
      .' --params '.escapeshellarg($in_container_params).' 2>&1';
    $out_lines = array();
    $rc = 0;
    exec($cmd, $out_lines, $rc);
    t_assert($rc === 0 && is_file($tmp_html), 'bin/roadmap.php succeeds against container Phabricator (rc='.$rc.' out='.implode(' ', $out_lines).')');
    if ($rc === 0 && is_file($tmp_html)) {
      $html = file_get_contents($tmp_html);
      $marker = '<script type="application/json" id="roadmap-data">';
      $start = strpos($html, $marker);
      $end = ($start !== false) ? strpos($html, '</script>', $start + strlen($marker)) : false;
      t_assert($start !== false && $end !== false, 'standalone HTML embeds roadmap-data JSON');
      if ($start !== false && $end !== false) {
        $raw_json = substr($html, $start + strlen($marker), $end - $start - strlen($marker));
        $data = json_decode(str_replace('\\u003c', '<', $raw_json), true);
        t_assert(is_array($data), 'standalone JSON parses cleanly');
        $has_nonzero_priority = false;
        foreach ($data['tasks'] as $t) {
          if (!empty($t['priorityValue']) && (int)$t['priorityValue'] > 0) {
            $has_nonzero_priority = true;
            break;
          }
        }
        t_assert($has_nonzero_priority, 'bin/roadmap.php exports real non-zero priorityValue');

        $has_capacity = false;
        foreach ($data['releases'] as $rel) {
          if (!empty($rel['capacity']) && (int)$rel['capacity'] > 0) {
            $has_capacity = true;
            break;
          }
        }
        t_assert($has_capacity, 'bin/roadmap.php exports release capacity values');
        t_assert($data['conduit'] === null, 'view-only standalone HTML has null conduit');
        t_assert(strpos($html, $token) === false, 'view-only standalone HTML does not leak token');
      }
      @unlink($tmp_html);
    }
    @unlink($in_container_params);
  }

  // ------------------------------------------------------------------
  // Test 5: Locked task resolution via PhabricatorHandleQuery / RoadmapGraph::load
  // ------------------------------------------------------------------
  $secret_task = make_temp_task($actor, '[TEST] Secret child');
  $cleanup[] = $secret_task;
  // Make root viewable by logged-in users and secret_task restricted to admin only
  id(new ManiphestTransactionEditor())
    ->setActor($actor)
    ->setContentSource(PhabricatorContentSource::newForSource(
      PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($secret_task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(PhabricatorTransactions::TYPE_VIEW_POLICY)
        ->setNewValue($actor->getPHID()),
    ));
  add_parent_edge($actor, $secret_task, $root);

  // Use a non-admin regular user object (with dummy PHID) as viewer
  $other_user = id(new PhabricatorUser())
    ->setUsername('roadmap_test_viewer')
    ->setPHID('PHID-USER-roadmaptestviewer00000');
  $other_graph = RoadmapGraph::load($other_user, $root->getID());
  t_assert($other_graph !== null, 'non-admin viewer can load root roadmap');
  if ($other_graph) {
    $locked_row = null;
    foreach ($other_graph['tasks'] as $row) {
      if ((int)$row['id'] === (int)$secret_task->getID()) {
        $locked_row = $row;
        break;
      }
    }
    t_assert($locked_row !== null && !empty($locked_row['locked']), 'unprivileged viewer sees LOCKED placeholder via PhabricatorHandleQuery');
    if ($locked_row) {
      t_eq($locked_row['title'], 'LOCKED', 'locked tile hides real title');
    }
  }

  // ------------------------------------------------------------------
  // Test 6: Assign & Mark as Roadmap on single-task RoadmapGraph
  // ------------------------------------------------------------------
  $pm_task = make_temp_task($actor, '[TEST] PM actions task', 'Initial description.');
  $cleanup[] = $pm_task;
  add_parent_edge($actor, $pm_task, $root);
  $alice = id(new PhabricatorUser())->loadOneWhere('username = %s', 'alice');
  if ($alice) {
    RoadmapGraph::assign($actor, $pm_task->getID(), $alice->getPHID());
    $g_assign = RoadmapGraph::load($actor, $root->getID());
    $assigned_row = null;
    foreach ($g_assign['tasks'] as $r) {
      if ((int)$r['id'] === (int)$pm_task->getID()) {
        $assigned_row = $r;
        break;
      }
    }
    t_assert($assigned_row !== null && $assigned_row['owner'] === 'alice', 'RoadmapGraph::assign updates task owner to alice');
  }
  RoadmapGraph::markRoadmap($actor, $pm_task->getID(), '2.#');
  $g_marked = RoadmapGraph::load($actor, $root->getID());
  $marked_row = null;
  foreach ($g_marked['tasks'] as $r) {
    if ((int)$r['id'] === (int)$pm_task->getID()) {
      $marked_row = $r;
      break;
    }
  }
  t_assert($marked_row !== null && !empty($marked_row['hasRoadmap']), 'RoadmapGraph::markRoadmap sets hasRoadmap=true');

  // ------------------------------------------------------------------
  // Test 7: Workboard Roadmap Graph (Project #10 Core Workflow)
  // ------------------------------------------------------------------
  $wb_id_file = '/opt/roadmap-out/workboard-id.txt';
  if (is_file($wb_id_file)) {
    $wb_id = (int)trim(file_get_contents($wb_id_file));
    $wb = RoadmapWorkboardGraph::load($actor, $wb_id);
    t_assert($wb !== null, 'RoadmapWorkboardGraph::load loads seeded workboard #'.$wb_id);
    if ($wb) {
      t_eq($wb['boardType'], 'workboard', 'workboard graph has boardType=workboard');
      t_eq($wb['pattern'], 'REL (2.#)', 'workboard auto-detects REL (2.#) release pattern');
      t_assert(count($wb['tasks']) >= 150, 'workboard loads open tasks (>=150, got '.count($wb['tasks']).')');
      t_assert((int)$wb['closedAvailableCount'] >= 20, 'workboard reports closedAvailableCount without loading all closed tasks');
      t_assert(count($wb['columns']) >= 6, 'workboard exposes active board columns');
      t_assert(count($wb['users']) >= 6, 'workboard exposes active assignable users');
      t_assert(count($wb['tags']) >= 5, 'workboard exposes non-release category tags');

      // Scoped closed task loader: load closed tasks ONLY for REL (2.100)
      $wb_closed = RoadmapWorkboardGraph::load($actor, $wb_id, null, null, array(
        'closedReleases' => array('REL (2.100)'),
      ));
      $closed_loaded_count = 0;
      foreach ($wb_closed['tasks'] as $trow) {
        if (!empty($trow['closed'])) {
          $closed_loaded_count++;
        }
      }
      t_assert($closed_loaded_count > 0 && $closed_loaded_count < (int)$wb['closedAvailableCount'],
        'scoped closed loader fetches only selected release closed tasks (got '.$closed_loaded_count.')');

      // Workboard createTask (asRoadmap=true) + setColumn + cleanup
      $col_target = $wb['columns'][1]['phid'];
      $created_wb = RoadmapWorkboardGraph::createTask(
        $actor,
        $wb_id,
        array(
          'title' => '[TEST] Temp Workboard Roadmap',
          'description' => 'Testing workboard creation.',
          'parentId' => 0,
          'release' => 'REL (2.130)',
          'columnPHID' => $col_target,
          'ownerPHID' => $alice ? $alice->getPHID() : null,
          'priority' => 'high',
          'days' => 5,
          'asRoadmap' => true,
        ),
        'REL (2.#)');
      $new_wb_id = (int)$created_wb['createdId'];
      $new_wb_task = id(new ManiphestTask())->load($new_wb_id);
      if ($new_wb_task) {
        $cleanup[] = $new_wb_task;
      }
      t_assert($new_wb_id > 0, 'RoadmapWorkboardGraph::createTask creates roadmap task on workboard');
      $found_wb = null;
      foreach ($created_wb['graph']['tasks'] as $trow) {
        if ((int)$trow['id'] === $new_wb_id) {
          $found_wb = $trow;
          break;
        }
      }
      t_assert(
        $found_wb !== null
          && !empty($found_wb['hasRoadmap'])
          && $found_wb['columnPHID'] === $col_target
          && in_array('REL (2.130)', $found_wb['releases']),
        'workboard-created roadmap task has hasRoadmap=true, chosen column, and release tag');
    }
  }

  // --- 9. Tag-triggered inline roadmap rendering (RoadmapTagTaskField) ---
  $client_north = id(new PhabricatorProjectQuery())
    ->setViewer($actor)
    ->withNames(array('Client-North'))
    ->executeOne();
  if ($client_north) {
    $tag_task = make_temp_task(
      $actor,
      '[TEST] Tag Triggered Roadmap Task',
      'Plain description with no trigger line.');
    $cleanup[] = $tag_task;
    id(new ManiphestTransactionEditor())
      ->setActor($actor)
      ->setContentSource(PhabricatorContentSource::newForSource(
        PhabricatorConsoleContentSource::SOURCECONST))
      ->setContinueOnNoEffect(true)
      ->setContinueOnMissingFields(true)
      ->applyTransactions($tag_task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
          ->setMetadataValue('edge:type', PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
          ->setNewValue(array('+' => array($client_north->getPHID() => $client_north->getPHID()))),
      ));

    $both_task = make_temp_task(
      $actor,
      '[TEST] Both Trigger And Tag Task',
      "Intro\n\nRoadmapPhabricatorRender");
    $cleanup[] = $both_task;
    id(new ManiphestTransactionEditor())
      ->setActor($actor)
      ->setContentSource(PhabricatorContentSource::newForSource(
        PhabricatorConsoleContentSource::SOURCECONST))
      ->setContinueOnNoEffect(true)
      ->setContinueOnMissingFields(true)
      ->applyTransactions($both_task, array(
        id(new ManiphestTransaction())
          ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
          ->setMetadataValue('edge:type', PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
          ->setNewValue(array('+' => array($client_north->getPHID() => $client_north->getPHID()))),
      ));

    $plain_task = make_temp_task(
      $actor,
      '[TEST] Untagged Plain Task',
      'Plain description.');
    $cleanup[] = $plain_task;

    $env = PhabricatorEnv::beginScopedEnv();
    try {
      $env->overrideEnvConfig('roadmap.roadmap-tags', 'Client-North');

      $f_tag = new RoadmapTagTaskField();
      $f_tag->setObject($tag_task);
      $f_tag->setViewer($actor);
      $rendered_tag = $f_tag->renderPropertyViewValue(array());
      $rendered_tag_html = $rendered_tag !== null ? (string)hsprintf('%s', $rendered_tag) : '';
      t_assert(
        strpos($rendered_tag_html, 'data-roadmap-own="1"') !== false
          && strpos($rendered_tag_html, 'data-roadmap-source="tag"') !== false
          && strpos($rendered_tag_html, '/roadmap/embed/'.$tag_task->getID().'/') !== false,
        'RoadmapTagTaskField renders inline roadmap embed for task tagged with roadmap.roadmap-tags');

      $f_both = new RoadmapTagTaskField();
      $f_both->setObject($both_task);
      $f_both->setViewer($actor);
      t_assert(
        $f_both->renderPropertyViewValue(array()) === null,
        'RoadmapTagTaskField returns null when task already has RoadmapPhabricatorRender (no double embed)');

      $f_plain = new RoadmapTagTaskField();
      $f_plain->setObject($plain_task);
      $f_plain->setViewer($actor);
      t_assert(
        $f_plain->renderPropertyViewValue(array()) === null,
        'RoadmapTagTaskField returns null for tasks without matching roadmap.roadmap-tags');
    } finally {
      unset($env);
    }
  }

  // --- 10. Single-task tags, statuses, setStatus, and roadmap.done-statuses carryover skip ---
  $st_root = make_temp_task($actor, '[TEST] Status & Done-Status Root', "RoadmapPhabricatorRender releases:2.#\n");
  $cleanup[] = $st_root;
  RoadmapGraph::move($actor, $st_root->getID(), $st_root->getID(), '2.120');

  $st_child_done = make_temp_task($actor, '[TEST] Soft-Closed Child', '');
  $cleanup[] = $st_child_done;
  RoadmapGraph::place($actor, $st_root->getID(), $st_child_done->getID(), $st_root->getID(), '2.110');
  RoadmapGraph::setStatus($actor, $st_child_done->getID(), 'progress');

  $st_child_open = make_temp_task($actor, '[TEST] Open Carryover Child', '');
  $cleanup[] = $st_child_open;
  RoadmapGraph::place($actor, $st_root->getID(), $st_child_open->getID(), $st_root->getID(), '2.110');

  $env2 = PhabricatorEnv::beginScopedEnv();
  try {
    $env2->overrideEnvConfig('roadmap.done-statuses', 'progress');
    $st_graph = RoadmapGraph::load($actor, $st_root->getID());
    t_assert(
      !empty($st_graph['statuses'])
        && !empty($st_graph['priorities'])
        && is_array($st_graph['tags'])
        && $st_graph['doneStatuses'] === array('progress'),
      'RoadmapGraph::load exposes statuses, priorities, tags, and roadmap.done-statuses');

    RoadmapGraph::setPriority($actor, $st_child_open->getID(), 'unbreak');
    $after_carry = RoadmapGraph::carryover($actor, $st_root->getID(), '2.110', '2.120');
    $by_id = array();
    foreach ($after_carry['tasks'] as $tr) {
      $by_id[$tr['id']] = $tr;
    }
    t_assert(
      $by_id[$st_child_done->getID()]['status'] === 'progress'
        && $by_id[$st_child_done->getID()]['releases'] === array('2.110')
        && $by_id[$st_child_open->getID()]['releases'] === array('2.120')
        && (int)$by_id[$st_child_open->getID()]['priorityValue'] === 100,
      'setStatus, setPriority, and carryover skip tasks matching roadmap.done-statuses');

    // Bulk move + bulk setPriority across both child tasks in one call
    $after_bulk_prio = RoadmapGraph::bulk($actor, $st_root->getID(), array(
      'op' => 'setPriority',
      'taskIds' => array($st_child_done->getID(), $st_child_open->getID()),
      'priority' => 'low',
    ));
    $after_bulk_move = RoadmapGraph::bulk($actor, $st_root->getID(), array(
      'op' => 'move',
      'taskIds' => array($st_child_done->getID(), $st_child_open->getID()),
      'release' => '2.130',
    ));
    $b_by_id = array();
    foreach ($after_bulk_move['tasks'] as $btr) {
      $b_by_id[$btr['id']] = $btr;
    }
    t_assert(
      !empty($after_bulk_prio['tasks'])
        && (int)$b_by_id[$st_child_done->getID()]['priorityValue'] === 25
        && (int)$b_by_id[$st_child_open->getID()]['priorityValue'] === 25
        && $b_by_id[$st_child_done->getID()]['releases'] === array('2.130')
        && $b_by_id[$st_child_open->getID()]['releases'] === array('2.130'),
      'RoadmapGraph::bulk applies setPriority and move across multiple tasks cleanly');

    // Bulk undo restores per-task original releases and priorities
    $after_undo_move = RoadmapGraph::bulkUndo($actor, $st_root->getID(), array(
      'op' => 'move',
      'items' => array(
        array('taskId' => $st_child_done->getID(), 'release' => '2.110'),
        array('taskId' => $st_child_open->getID(), 'release' => '2.120'),
      ),
    ));
    $after_undo_prio = RoadmapGraph::bulkUndo($actor, $st_root->getID(), array(
      'op' => 'setPriority',
      'items' => array(
        array('taskId' => $st_child_done->getID(), 'priority' => 'normal'),
        array('taskId' => $st_child_open->getID(), 'priority' => 'unbreak'),
      ),
    ));
    $u_by_id = array();
    foreach ($after_undo_prio['tasks'] as $utr) {
      $u_by_id[$utr['id']] = $utr;
    }
    t_assert(
      !empty($after_undo_move['tasks'])
        && $u_by_id[$st_child_done->getID()]['releases'] === array('2.110')
        && $u_by_id[$st_child_open->getID()]['releases'] === array('2.120')
        && (int)$u_by_id[$st_child_done->getID()]['priorityValue'] === 50
        && (int)$u_by_id[$st_child_open->getID()]['priorityValue'] === 100,
      'RoadmapGraph::bulkUndo restores each task to its individual prior release and priority');

    // --- 11. searchProjects (excludes release pattern), setTags, and coalesced commitBatch ---
    $searched = RoadmapGraph::searchProjects($actor, '', '2.#');
    $has_rel_in_search = false;
    $sample_tag = null;
    foreach ($searched as $sp) {
      if (preg_match('/^2\.\d+$/', $sp['name'])) {
        $has_rel_in_search = true;
      } else if ($sample_tag === null) {
        $sample_tag = $sp;
      }
    }
    t_assert(
      !$has_rel_in_search && $sample_tag !== null,
      'RoadmapGraph::searchProjects returns non-release projects and excludes release-pattern projects');

    RoadmapGraph::setTags($actor, $st_child_open->getID(), array($sample_tag['phid']), array(), '2.#');
    $after_tag_add = RoadmapGraph::load($actor, $st_root->getID());
    $t_by_id = array();
    foreach ($after_tag_add['tasks'] as $ttr) {
      $t_by_id[$ttr['id']] = $ttr;
    }
    t_assert(
      in_array($sample_tag['name'], $t_by_id[$st_child_open->getID()]['tags'], true)
        && isset($after_tag_add['tagPhids'][$sample_tag['name']]),
      'RoadmapGraph::setTags adds non-release tag and load() exposes tagPhids map');

    // Coalesced commitBatch: move release + change priority + remove tag in ONE call
    $after_commit = RoadmapGraph::commitBatch($actor, $st_root->getID(), array(
      'items' => array(
        array(
          'taskId' => $st_child_open->getID(),
          'release' => '2.130',
          'priority' => 'low',
          'tagsRemove' => array($sample_tag['phid']),
        ),
      ),
    ));
    $c_by_id = array();
    foreach ($after_commit['tasks'] as $ctr) {
      $c_by_id[$ctr['id']] = $ctr;
    }
    t_assert(
      $c_by_id[$st_child_open->getID()]['releases'] === array('2.130')
        && (int)$c_by_id[$st_child_open->getID()]['priorityValue'] === 25
        && !in_array($sample_tag['name'], $c_by_id[$st_child_open->getID()]['tags'], true),
      'RoadmapGraph::commitBatch coalesces release move, priority update, and tag removal atomically');
  } finally {
    unset($env2);
  }
} finally {
  destroy_tasks($cleanup);
}

echo "\nPhabricator Integration Summary: {$GLOBALS['test_passed']} passed, {$GLOBALS['test_failed']} failed.\n";
exit($GLOBALS['test_failed'] > 0 ? 1 : 0);
