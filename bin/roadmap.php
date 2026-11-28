<?php

/**
 * Build a standalone roadmap HTML file from Phabricator Conduit.
 * Viewing the file does not call the API.
 * PHP 5.6.
 *
 * Address and token live in params.json:
 *   { "address": "http://phabricator.example/", "token": "api-..." }
 *
 * php bin/roadmap.php --task T34 --out out/roadmap.html
 * php bin/roadmap.php --task T34 --out out/roadmap.html --edit
 *
 * Without --edit the file is view-only and contains no edit script.
 * With --edit the file calls the Conduit API and contains the token.
 */

$roadmap_lib = dirname(__FILE__).'/../lib/Roadmap.php';
if (!is_file($roadmap_lib)) {
  $roadmap_lib = '/opt/roadmap-lib/Roadmap.php';
}
require_once $roadmap_lib;

$opts = roadmap_cli_options($argv);
$params_path = !empty($opts['params'])
  ? $opts['params']
  : dirname(__FILE__).'/../params.json';
$params = roadmap_params($params_path);
$base = rtrim($params['address'], '/');
$api = $base.'/';
$token = $params['token'];
$task = isset($opts['task']) ? $opts['task'] : null;
$out = isset($opts['out']) ? $opts['out'] : null;

$editable = !empty($opts['edit']);

if (!$task || !$out) {
  fwrite(STDERR, "Usage: php bin/roadmap.php --task T34 --out out/roadmap.html [--edit]\n");
  fwrite(STDERR, "Address and token are read from params.json.\n");
  fwrite(STDERR, "Pass --edit to embed editing. That file contains the token.\n");
  exit(1);
}

$client = new RoadmapConduit($api, $token, $base);
$id = (int)preg_replace('/\D/', '', $task);
$client->loadTree($id);
$model = $client->model($id, $base, $token, $editable);
$page = dirname(__FILE__).'/../lib/page.php';
if (!is_file($page)) {
  $page = '/opt/roadmap-lib/page.php';
}
require_once $page;
$html = roadmap_board_html(json_encode($model), true, $editable);

$dir = dirname($out);
if ($dir && $dir !== '.' && !is_dir($dir)) {
  mkdir($dir, 0777, true);
}
file_put_contents($out, $html);
echo "Wrote {$out} for T{$id}\n";

function roadmap_params($path) {
  if (!is_file($path)) {
    fwrite(STDERR, "Missing params file: {$path}\n");
    exit(1);
  }
  $data = json_decode(file_get_contents($path), true);
  if (!is_array($data) || empty($data['address']) || empty($data['token'])) {
    fwrite(STDERR, "params file needs address and token.\n");
    exit(1);
  }
  return $data;
}

function roadmap_aux_number($aux, $needle, $exact = null) {
  if (!is_array($aux)) {
    return null;
  }
  foreach ($aux as $key => $value) {
    $hit = $exact
      ? roadmap_field_is($key, '', $exact)
      : (stripos($key, $needle) !== false);
    if (!$hit) {
      continue;
    }
    if (is_numeric($value) && (int)$value > 0) {
      return (int)$value;
    }
  }
  return null;
}

function roadmap_cli_options($argv) {
  $opts = array();
  $count = count($argv);
  for ($i = 1; $i < $count; $i++) {
    $arg = $argv[$i];
    if (substr($arg, 0, 2) !== '--') {
      continue;
    }
    $arg = substr($arg, 2);
    $eq = strpos($arg, '=');
    if ($eq !== false) {
      $opts[substr($arg, 0, $eq)] = substr($arg, $eq + 1);
      continue;
    }
    $next = ($i + 1 < $count) ? $argv[$i + 1] : null;
    if ($next !== null && substr($next, 0, 2) !== '--') {
      $opts[$arg] = $next;
      $i++;
    } else {
      $opts[$arg] = true;
    }
  }
  return $opts;
}

final class RoadmapConduit {
  private $api;
  private $token;
  private $base;
  private $tasks = array();
  private $projects = array();
  private $users = array();

  public function __construct($api, $token, $base) {
    $this->api = rtrim($api, '/').'/';
    $this->token = $token;
    $this->base = rtrim($base, '/');
  }

  public function loadTree($id) {
    $this->fetchTasksByIds(array($id));
    $root = null;
    foreach ($this->tasks as $task) {
      if ((int)$task['id'] === (int)$id) {
        $root = $task;
        break;
      }
    }
    if (!$root) {
      throw new Exception("Task T{$id} was not returned by maniphest.query.");
    }
    return $this->nodeFor($root, array(), 0, 6);
  }

  public function model($root_id, $public_base, $token, $editable = false) {
    $this->rememberLocked();
    $parents = array();
    foreach ($this->tasks as $task) {
      $child_phids = isset($task['dependsOnTaskPHIDs']) ? $task['dependsOnTaskPHIDs'] : array();
      foreach ($child_phids as $child_phid) {
        if (!isset($parents[$child_phid])) {
          $parents[$child_phid] = array();
        }
        $parents[$child_phid][] = $task['phid'];
      }
    }
    $project_phids = array();
    foreach ($this->tasks as $task) {
      if (!empty($task['projectPHIDs'])) {
        foreach ($task['projectPHIDs'] as $project_phid) {
          $project_phids[] = $project_phid;
        }
      }
    }
    $this->fetchProjects($project_phids);
    $pattern = roadmap_default_release_pattern();
    $days_field = null;
    foreach ($this->tasks as $task) {
      if ((int)$task['id'] === (int)$root_id && !empty($task['description'])) {
        $pattern = roadmap_release_pattern_from_text($task['description']);
        $days_field = roadmap_days_field_from_text($task['description']);
        break;
      }
    }
    $releases = array();
    foreach ($this->projects as $phid => $name) {
      if ($name && roadmap_is_release_name($name, $pattern)) {
        $releases[$name] = array('name' => $name, 'phid' => $phid);
      }
    }
    $records = array();
    foreach ($this->tasks as $task) {
      $rels = array();
      if (!empty($task['projectPHIDs'])) {
        foreach ($task['projectPHIDs'] as $project_phid) {
          if (!empty($this->projects[$project_phid]) &&
              roadmap_is_release_name($this->projects[$project_phid], $pattern)) {
            $rels[] = $this->projects[$project_phid];
          }
        }
      }
      sort($rels, SORT_NATURAL);
      $due = null;
      if (!empty($task['auxiliary']) && is_array($task['auxiliary'])) {
        foreach ($task['auxiliary'] as $key => $value) {
          if (stripos($key, 'deadline') === false && stripos($key, 'due') === false) {
            continue;
          }
          if (is_numeric($value) && (int)$value > 0) {
            $due = (int)$value;
          }
        }
      }
      $owner = null;
      if (!empty($task['ownerPHID'])) {
        $this->fetchUsers(array($task['ownerPHID']));
        if (isset($this->users[$task['ownerPHID']])) {
          $owner = $this->users[$task['ownerPHID']];
        }
      }
      $sub_ids = array();
      $child_phids = isset($task['dependsOnTaskPHIDs']) ? $task['dependsOnTaskPHIDs'] : array();
      foreach ($child_phids as $child_phid) {
        if (isset($this->tasks[$child_phid])) {
          $sub_ids[] = (int)$this->tasks[$child_phid]['id'];
        }
      }
      $parent_ids = array();
      if (isset($parents[$task['phid']])) {
        foreach ($parents[$task['phid']] as $parent_phid) {
          if (isset($this->tasks[$parent_phid])) {
            $parent_ids[] = (int)$this->tasks[$parent_phid]['id'];
          }
        }
      }
      $records[] = array(
        'id' => (int)$task['id'],
        'phid' => $task['phid'],
        'monogram' => 'T'.$task['id'],
        'title' => !empty($task['locked']) ? 'LOCKED' : $task['title'],
        'locked' => !empty($task['locked']),
        'status' => $task['status'],
        'statusName' => $task['statusName'],
        'closed' => !empty($task['isClosed']),
        'owner' => $owner,
        'priority' => isset($task['priority']) ? $task['priority'] : null,
        'priorityValue' => 0,
        'points' => isset($task['points']) ? $task['points'] : null,
        'due' => $due ? gmdate('Y-m-d', $due) : null,
        'dueEpoch' => $due,
        'fibonacci' => roadmap_aux_number(
          isset($task['auxiliary']) ? $task['auxiliary'] : array(),
          'fibonacci',
          $days_field),
        'hasRoadmap' => !empty($task['description']) &&
          roadmap_has_trigger($task['description']),
        'releases' => $rels,
        'subtaskIds' => $sub_ids,
        'parentIds' => $parent_ids,
        'uri' => rtrim($public_base, '/').'/T'.$task['id'],
        'isRoot' => ((int)$task['id'] === (int)$root_id),
      );
    }
    return array(
      'mode' => 'standalone',
      'rootId' => (int)$root_id,

      'api' => null,
      'csrf' => null,
      'conduit' => $editable ? array(
        'endpoint' => rtrim($public_base, '/'),
        'token' => $token,
      ) : null,
      'releases' => array_values($releases),
      'tasks' => $records,
    );
  }

  private function nodeFor($task, $seen, $depth, $max_depth) {
    $phid = $task['phid'];
    $seen[$phid] = true;
    $children = array();
    if ($depth < $max_depth) {
      $child_phids = isset($task['dependsOnTaskPHIDs'])
        ? $task['dependsOnTaskPHIDs']
        : array();
      $missing = array();
      foreach ($child_phids as $child_phid) {
        if (!isset($this->tasks[$child_phid])) {
          $missing[] = $child_phid;
        }
      }
      if ($missing) {
        $this->fetchTasksByPhids($missing);
      }
      foreach ($child_phids as $child_phid) {
        if (isset($seen[$child_phid]) || empty($this->tasks[$child_phid])) {
          continue;
        }
        $children[] = $this->nodeFor(
          $this->tasks[$child_phid],
          $seen,
          $depth + 1,
          $max_depth);
      }
    }

    $this->fetchProjects(isset($task['projectPHIDs']) ? $task['projectPHIDs'] : array());
    $releases = array();
    if (!empty($task['projectPHIDs'])) {
      foreach ($task['projectPHIDs'] as $project_phid) {
        if (empty($this->projects[$project_phid])) {
          continue;
        }
        $name = $this->projects[$project_phid];
        if (roadmap_is_release_name($name)) {
          $releases[] = $name;
        }
      }
    }
    sort($releases, SORT_NATURAL);

    $owner = null;
    if (!empty($task['ownerPHID'])) {
      $this->fetchUsers(array($task['ownerPHID']));
      if (isset($this->users[$task['ownerPHID']])) {
        $owner = $this->users[$task['ownerPHID']];
      }
    }

    $due = null;
    if (!empty($task['auxiliary']) && is_array($task['auxiliary'])) {
      foreach ($task['auxiliary'] as $key => $value) {
        if (strpos($key, 'deadline') === false) {
          continue;
        }
        if (is_numeric($value) && (int)$value > 0) {
          $due = (int)$value;
        }
      }
    }

    $id = (int)$task['id'];
    return array(
      'monogram' => 'T'.$id,
      'title' => $task['title'],
      'uri' => $this->base.'/T'.$id,
      'status' => $task['status'],
      'statusName' => $task['statusName'],
      'closed' => !empty($task['isClosed']),
      'owner' => $owner,
      'due' => $due,
      'releases' => $releases,
      'children' => $children,
    );
  }

  private function rememberLocked() {
    $missing = array();
    foreach ($this->tasks as $task) {
      $child_phids = isset($task['dependsOnTaskPHIDs']) ? $task['dependsOnTaskPHIDs'] : array();
      foreach ($child_phids as $child_phid) {
        if ($child_phid && !isset($this->tasks[$child_phid])) {
          $missing[$child_phid] = $child_phid;
        }
      }
    }
    if (!$missing) {
      return;
    }
    try {
      $result = $this->call('phid.query', array('phids' => array_values($missing)));
    } catch (Exception $ex) {
      return;
    }
    if (!is_array($result)) {
      return;
    }
    foreach ($result as $phid => $info) {
      if (!is_array($info)) {
        continue;
      }
      $id = 0;
      if (!empty($info['name']) && preg_match('/^T(\d+)$/', $info['name'], $match)) {
        $id = (int)$match[1];
      } else if (!empty($info['uri']) && preg_match('/T(\d+)/', $info['uri'], $match)) {
        $id = (int)$match[1];
      } else if (!empty($info['fullName']) && preg_match('/T(\d+)/', $info['fullName'], $match)) {
        $id = (int)$match[1];
      }
      if (!$id) {
        continue;
      }
      $real = !empty($info['phid']) ? $info['phid'] : $phid;
      $this->tasks[$real] = array(
        'id' => $id,
        'phid' => $real,
        'title' => 'LOCKED',
        'locked' => true,
        'status' => 'open',
        'statusName' => '',
        'isClosed' => false,
        'dependsOnTaskPHIDs' => array(),
        'projectPHIDs' => array(),
      );
    }
  }

  private function fetchTasksByIds(array $ids) {
    if (!$ids) {
      return;
    }
    $result = $this->call('maniphest.query', array('ids' => array_values($ids)));
    $this->storeTasks($result);
  }

  private function fetchTasksByPhids(array $phids) {
    if (!$phids) {
      return;
    }
    $result = $this->call('maniphest.query', array('phids' => array_values($phids)));
    $this->storeTasks($result);
  }

  private function storeTasks($result) {
    if (!is_array($result)) {
      return;
    }
    foreach ($result as $phid => $task) {
      if (is_array($task) && !empty($task['phid'])) {
        $this->tasks[$task['phid']] = $task;
      }
    }
  }

  private function fetchProjects(array $phids) {
    $missing = array();
    foreach ($phids as $phid) {
      if (!isset($this->projects[$phid])) {
        $missing[] = $phid;
      }
    }
    if (!$missing) {
      return;
    }
    $result = $this->call('project.query', array('phids' => array_values($missing)));
    $data = array();
    if (isset($result['data']) && is_array($result['data'])) {
      $data = $result['data'];
    }
    foreach ($data as $phid => $project) {
      if (is_array($project) && isset($project['name'])) {
        $key = isset($project['phid']) ? $project['phid'] : $phid;
        $this->projects[$key] = $project['name'];
      }
    }
    foreach ($missing as $phid) {
      if (!isset($this->projects[$phid])) {
        $this->projects[$phid] = null;
      }
    }
  }

  private function fetchUsers(array $phids) {
    $missing = array();
    foreach ($phids as $phid) {
      if ($phid && !isset($this->users[$phid])) {
        $missing[] = $phid;
      }
    }
    if (!$missing) {
      return;
    }
    $result = $this->call('user.query', array('phids' => array_values($missing)));
    if (is_array($result)) {
      foreach ($result as $user) {
        if (is_array($user) && !empty($user['phid'])) {
          $this->users[$user['phid']] = $user['userName'];
        }
      }
    }
    foreach ($missing as $phid) {
      if (!isset($this->users[$phid])) {
        $this->users[$phid] = null;
      }
    }
  }

  private function call($method, array $params) {
    $url = $this->api.'api/'.$method;
    $params['__conduit__'] = array(
      'token' => $this->token,
    );
    $body = http_build_query(array(
      'params' => json_encode($params),
      'output' => 'json',
    ));
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, array('Host: phabricator.localtest.me'));
    $raw = curl_exec($ch);
    if ($raw === false) {
      throw new Exception('Conduit '.$method.' failed: '.curl_error($ch));
    }
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $json = json_decode($raw, true);
    if (!is_array($json)) {
      throw new Exception('Conduit '.$method.' returned HTTP '.$code.' and no JSON.');
    }
    if (!empty($json['error_info'])) {
      throw new Exception('Conduit '.$method.': '.$json['error_info']);
    }
    return isset($json['result']) ? $json['result'] : null;
  }
}
