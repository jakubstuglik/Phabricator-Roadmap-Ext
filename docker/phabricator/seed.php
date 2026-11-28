<?php

/**
 * Local dev seed for the stock Phabricator container.
 * Creates an administrator and release projects named 2.xxx.
 * PHP 5.6, Phabricator e7d3bae2.
 */

require_once '/srv/phabricator/scripts/init/init-script.php';

$username = 'admin';
$password = 'Roadmap-Dev-2021';
$email_address = 'admin@roadmap.local';
$release_names = array('2.140', '2.150', '2.200');

$actor = PhabricatorUser::getOmnipotentUser();

$user = id(new PhabricatorUser())->loadOneWhere(
  'username = %s',
  $username);

if (!$user) {
  $user = id(new PhabricatorUser())
    ->setUsername($username)
    ->setRealName('Local Admin')
    ->setIsApproved(1);

  $email = id(new PhabricatorUserEmail())
    ->setAddress($email_address)
    ->setIsVerified(1);

  id(new PhabricatorUserEditor())
    ->setActor($actor)
    ->createNewUser($user, $email);

  echo "Created user {$username}.\n";
} else {
  echo "User {$username} already exists.\n";
}

if (!$user->getIsApproved()) {
  $user->setIsApproved(1);
  $user->save();
  echo "Approved {$username}.\n";
}

$passwords = id(new PhabricatorAuthPasswordQuery())
  ->setViewer($actor)
  ->withObjectPHIDs(array($user->getPHID()))
  ->withPasswordTypes(array(PhabricatorAuthPassword::PASSWORD_TYPE_ACCOUNT))
  ->withIsRevoked(false)
  ->execute();

if (!$passwords) {
  $password_object = PhabricatorAuthPassword::initializeNewPassword(
    $user,
    PhabricatorAuthPassword::PASSWORD_TYPE_ACCOUNT);
  $password_object
    ->setPassword(new PhutilOpaqueEnvelope($password), $user)
    ->save();
  echo "Set password for {$username}.\n";
} else {
  echo "Password already set for {$username}.\n";
}

if (!$user->getIsAdmin()) {
  // The omnipotent actor has no PHID, so the empower transaction cannot
  // record an author. The admin flag is a column; set it directly for seed.
  $user->setIsAdmin(1);
  $user->save();
  echo "Empowered {$username}.\n";
} else {
  echo "{$username} is already an administrator.\n";
}

foreach ($release_names as $name) {
  $existing = id(new PhabricatorProjectQuery())
    ->setViewer($actor)
    ->withNames(array($name))
    ->executeOne();
  if ($existing) {
    echo "Project {$name} already exists.\n";
    continue;
  }

  $project = PhabricatorProject::initializeNewProject($user);
  $xactions = array();
  $xactions[] = $project->getApplicationTransactionTemplate()
    ->setTransactionType(PhabricatorProjectNameTransaction::TRANSACTIONTYPE)
    ->setNewValue($name);

  $project->getApplicationTransactionEditor()
    ->setActor($user)
    ->setContentSource(
      PhabricatorContentSource::newForSource(
        PhabricatorConsoleContentSource::SOURCECONST))
    ->setContinueOnNoEffect(true)
    ->setContinueOnMissingFields(true)
    ->applyTransactions($project, $xactions);

  echo "Created release project {$name}.\n";
}

$found_password = false;
foreach (id(new PhabricatorAuthProviderConfig())->loadAll() as $row) {
  if ($row->getProviderClass() !== 'PhabricatorPasswordAuthProvider') {
    continue;
  }
  $found_password = true;
  if (!$row->getIsEnabled()) {
    $row->setIsEnabled(1);
    $row->setShouldAllowLogin(1);
    $row->save();
    echo "Enabled the existing password provider.\n";
  }
}
if (!$found_password) {
  $password_config = id(new PhabricatorPasswordAuthProvider())
    ->getDefaultProviderConfig();
  $password_config
    ->setProviderType('password')
    ->setProviderDomain('self')
    ->setShouldAllowLogin(1)
    ->setShouldAllowRegistration(1)
    ->setShouldAllowLink(0)
    ->setShouldAllowUnlink(0)
    ->save();
  echo "Enabled username/password login.\n";
}

echo "Seed complete.\n";
