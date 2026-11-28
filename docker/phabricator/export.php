<?php

require_once '/srv/phabricator/scripts/init/init-script.php';
require_once '/opt/roadmap-lib/page.php';

$viewer = id(new PhabricatorUser())->loadOneWhere('username = %s', 'admin');
$id = 1;
if (is_file('/opt/roadmap-out/root-task.txt')) {
  $id = (int)preg_replace('/\D/', '', file_get_contents('/opt/roadmap-out/root-task.txt'));
}
$graph = RoadmapGraph::load($viewer, $id);
if (!$graph) {
  throw new Exception('Roadmap task was not found.');
}
$token = '';
if (is_file('/opt/roadmap-out/api-token.txt')) {
  $token = trim(file_get_contents('/opt/roadmap-out/api-token.txt'));
}
$graph['mode'] = 'standalone';
$graph['api'] = null;
$graph['csrf'] = null;
$graph['conduit'] = array(
  'endpoint' => 'http://phabricator.localtest.me:8088',
  'token' => $token,
);
file_put_contents(
  '/opt/roadmap-out/roadmap.html',
  roadmap_board_html(json_encode($graph), true));
echo "Wrote out/roadmap.html for T{$id}\n";
