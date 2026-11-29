<?php

/**
 * One-shot local demo data: password login, statuses, release-tagged tasks.
 * PHP 5.6. Safe to run again.
 */

require_once '/srv/phabricator/scripts/init/init-script.php';

if (!getenv('ROADMAP_DEMO_READY')) {
  roadmap_demo_prepare_config();
  $cmd = 'ROADMAP_DEMO_READY=1 php '.escapeshellarg(__FILE__);
  passthru($cmd, $code);
  exit($code);
}

$actor = id(new PhabricatorUser())->loadOneWhere('username = %s', 'admin');
if (!$actor) {
  throw new Exception('Admin user is missing. Start the container so seed.php runs.');
}

roadmap_demo_enable_password_login();
$token = roadmap_demo_api_token($actor);

$projects = array();
foreach (array('2.140', '2.150', '2.200') as $name) {
  $project = id(new PhabricatorProjectQuery())
    ->setViewer($actor)
    ->withNames(array($name))
    ->executeOne();
  if (!$project) {
    throw new Exception('Missing release project '.$name);
  }
  $projects[$name] = $project->getPHID();
}

$root = roadmap_demo_ensure(
  $actor,
  'Roadmap: Billing migration',
  'open',
  array($projects['2.150']),
  null,
  '',
  null);
$description = <<<'EOT'
Application quality rolls several roadmaps into one board. Each aspect below has its own `RoadmapPhabricatorRender`, and this page blends them into the same releases.

- **Security**, **Speed**, **Data import**, and **Billing**
- Drag a card between releases. The column counts Fibonacci days against the release.

RoadmapPhabricatorRender

Normal remarkup still works here: **bold**, lists, and mentions.
EOT;
roadmap_demo_set_body($actor, $root, $description);
$api = roadmap_demo_ensure(
  $actor,
  'Public API',
  'open',
  array($projects['2.150']),
  $root->getPHID(),
  '',
  strtotime('2026-12-01 UTC'));
roadmap_demo_ensure(
  $actor,
  'Schema design',
  'progress',
  array($projects['2.150']),
  $root->getPHID(),
  '',
  strtotime('2026-12-15 UTC'));
roadmap_demo_ensure(
  $actor,
  'Error codes',
  'open',
  array($projects['2.140']),
  $api->getPHID(),
  '',
  null);
roadmap_demo_ensure(
  $actor,
  'Cutover',
  'blocked',
  array($projects['2.200']),
  $root->getPHID(),
  '',
  strtotime('2026-11-01 UTC'));
roadmap_demo_ensure(
  $actor,
  'Operator notes',
  'resolved',
  array($projects['2.140']),
  $root->getPHID(),
  '',
  strtotime('2026-10-01 UTC'));
require_once dirname(__FILE__).'/rich.php';
roadmap_demo_rich($actor, $root, $projects);

@mkdir('/opt/roadmap-out', 0777, true);
file_put_contents('/opt/roadmap-out/api-token.txt', $token."\n");
file_put_contents('/opt/roadmap-out/root-task.txt', 'T'.$root->getID()."\n");
echo "Root task T{$root->getID()}\n";
echo "API token written.\n";

function roadmap_demo_prepare_config() {
  $statuses = PhabricatorEnv::getEnvConfig('maniphest.statuses');
  $statuses['progress'] = array(
    'name' => 'In Progress',
    'prefixes' => array('progress'),
  );
  $statuses['blocked'] = array(
    'name' => 'Blocked',
    'prefixes' => array('blocked'),
  );
  roadmap_demo_set_config('maniphest.statuses', $statuses);
  roadmap_demo_set_config(
    'maniphest.custom-field-definitions',
    array(
      'roadmap.deadline' => array(
        'name' => 'Deadline',
        'type' => 'date',
        'caption' => 'Target date used by the roadmap.',
      ),
      'roadmap.fibonacci' => array(
        'name' => 'Fibonacci days',
        'type' => 'int',
        'caption' => 'Effort in Fibonacci days.',
      ),
    ));
  roadmap_demo_set_config(
    'projects.custom-field-definitions',
    array(
      'roadmap.capacity' => array(
        'name' => 'Fibonacci days',
        'type' => 'int',
        'caption' => 'How many Fibonacci days this release can hold.',
      ),
    ));
  roadmap_demo_set_config('roadmap.release-pattern', '2.#');
  echo "Wrote statuses, custom fields, and release pattern.\n";
}

function roadmap_demo_set_config($key, $value) {
  $payload = is_string($value) ? $value : json_encode($value);
  $cmd = '/srv/phabricator/bin/config set '.escapeshellarg($key).' --stdin';
  $spec = array(
    0 => array('pipe', 'r'),
    1 => array('pipe', 'w'),
    2 => array('pipe', 'w'),
  );
  $proc = proc_open($cmd, $spec, $pipes, '/srv/phabricator');
  if (!is_resource($proc)) {
    throw new Exception('Could not run bin/config.');
  }
  fwrite($pipes[0], $payload);
  fclose($pipes[0]);
  $stdout = stream_get_contents($pipes[1]);
  $stderr = stream_get_contents($pipes[2]);
  fclose($pipes[1]);
  fclose($pipes[2]);
  $code = proc_close($proc);
  if ($code !== 0) {
    throw new Exception(trim($key.' config failed: '.$stdout.' '.$stderr));
  }
}

function roadmap_demo_enable_password_login() {
  $found = false;
  foreach (id(new PhabricatorAuthProviderConfig())->loadAll() as $row) {
    if ($row->getProviderClass() === 'PhabricatorPasswordAuthProvider') {
      $found = true;
      if (!$row->getIsEnabled()) {
        $row->setIsEnabled(1);
        $row->setShouldAllowLogin(1);
        $row->save();
        echo "Enabled the existing password provider.\n";
      }
    }
  }
  if ($found) {
    return;
  }
  $config = id(new PhabricatorPasswordAuthProvider())->getDefaultProviderConfig();
  $config
    ->setProviderType('password')
    ->setProviderDomain('self')
    ->setShouldAllowLogin(1)
    ->setShouldAllowRegistration(1)
    ->setShouldAllowLink(0)
    ->setShouldAllowUnlink(0)
    ->save();
  echo "Enabled username/password login.\n";
}

function roadmap_demo_api_token(PhabricatorUser $user) {
  $tokens = id(new PhabricatorConduitTokenQuery())
    ->setViewer(PhabricatorUser::getOmnipotentUser())
    ->withObjectPHIDs(array($user->getPHID()))
    ->withTokenTypes(array(PhabricatorConduitToken::TYPE_STANDARD))
    ->withExpired(false)
    ->execute();
  if ($tokens) {
    $token = head($tokens);
    return $token->getToken();
  }
  $token = PhabricatorConduitToken::initializeNewToken(
    $user->getPHID(),
    PhabricatorConduitToken::TYPE_STANDARD);
  $unguarded = AphrontWriteGuard::beginScopedUnguardedWrites();
  $token->save();
  unset($unguarded);
  return $token->getToken();
}

function roadmap_demo_ensure(
  PhabricatorUser $actor,
  $title,
  $status,
  array $project_phids,
  $parent_phid,
  $description,
  $due) {

  $existing = id(new ManiphestTask())->loadOneWhere('title = %s', $title);
  if ($existing) {
    echo "  T{$existing->getID()} {$title} already exists\n";
    if ($due) {
      roadmap_demo_set_deadline($actor, $existing, $due);
    }
    return $existing;
  }
  return roadmap_demo_task(
    $actor,
    $title,
    $status,
    $project_phids,
    $parent_phid,
    $description,
    $due);
}

function roadmap_demo_task(
  PhabricatorUser $actor,
  $title,
  $status,
  array $project_phids,
  $parent_phid,
  $description,
  $due) {

  $task = ManiphestTask::initializeNewTask($actor);
  $xactions = array();
  $xactions[] = id(new ManiphestTransaction())
    ->setTransactionType(ManiphestTaskTitleTransaction::TRANSACTIONTYPE)
    ->setNewValue($title);
  $xactions[] = id(new ManiphestTransaction())
    ->setTransactionType(ManiphestTaskDescriptionTransaction::TRANSACTIONTYPE)
    ->setNewValue($description);
  $xactions[] = id(new ManiphestTransaction())
    ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
    ->setNewValue($status);
  $xactions[] = id(new ManiphestTransaction())
    ->setTransactionType(ManiphestTaskOwnerTransaction::TRANSACTIONTYPE)
    ->setNewValue($actor->getPHID());

  if ($project_phids) {
    $map = array();
    foreach ($project_phids as $phid) {
      $map[$phid] = $phid;
    }
    $xactions[] = id(new ManiphestTransaction())
      ->setTransactionType(PhabricatorTransactions::TYPE_EDGE)
      ->setMetadataValue(
        'edge:type',
        PhabricatorProjectObjectHasProjectEdgeType::EDGECONST)
      ->setNewValue(array('=' => $map));
  }
  if ($parent_phid) {
    $xactions[] = id(new ManiphestTransaction())
      ->setTransactionType(ManiphestTaskParentTransaction::TRANSACTIONTYPE)
      ->setNewValue($parent_phid);
  }

  $editor = id(new ManiphestTransactionEditor())
    ->setActor($actor)
    ->setContentSource(
      PhabricatorContentSource::newForSource(
        PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true);
  $editor->applyTransactions($task, $xactions);

  if ($due) {
    roadmap_demo_set_deadline($actor, $task, $due);
  }
  echo "  T{$task->getID()} {$title} ({$status})\n";
  return $task;
}

function roadmap_demo_set_body(PhabricatorUser $actor, ManiphestTask $task, $body) {
  if ($task->getDescription() === $body) {
    echo "Description already has the roadmap trigger.\n";
    return;
  }
  id(new ManiphestTransactionEditor())
    ->setActor($actor)
    ->setContentSource(
      PhabricatorContentSource::newForSource(
        PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($task, array(
      id(new ManiphestTransaction())
        ->setTransactionType(ManiphestTaskDescriptionTransaction::TRANSACTIONTYPE)
        ->setNewValue($body),
    ));
  echo "Updated T{$task->getID()} description.\n";
}

function roadmap_demo_set_deadline(PhabricatorUser $actor, ManiphestTask $task, $due) {
  $fields = PhabricatorCustomField::getObjectFields(
    $task,
    PhabricatorCustomField::ROLE_EDIT);
  $fields->readFieldsFromStorage($task);
  $key = null;
  $field = null;
  foreach ($fields->getFields() as $field_key => $candidate) {
    if (strpos($field_key, 'deadline') !== false) {
      $key = $field_key;
      $field = $candidate;
      break;
    }
  }
  if (!$key) {
    echo "  (no deadline field yet)\n";
    return;
  }
  $xaction = id(new ManiphestTransaction())
    ->setTransactionType(PhabricatorTransactions::TYPE_CUSTOMFIELD)
    ->setMetadataValue('customfield:key', $key)
    ->setOldValue($field->getOldValueForApplicationTransactions())
    ->setNewValue((int)$due);
  id(new ManiphestTransactionEditor())
    ->setActor($actor)
    ->setContentSource(
      PhabricatorContentSource::newForSource(
        PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($task, array($xaction));
}
