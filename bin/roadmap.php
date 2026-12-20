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
$api = !empty($opts['api']) ? rtrim($opts['api'], '/').'/' : $base.'/';
$token = $params['token'];
$task = isset($opts['task']) ? $opts['task'] : null;
$out = isset($opts['out']) ? $opts['out'] : null;

$editable = !empty($opts['edit']);
$default_pattern = !empty($opts['releases'])
  ? (string)$opts['releases']
  : (!empty($params['releasePattern']) ? (string)$params['releasePattern'] : null);
$default_days = !empty($opts['days'])
  ? (string)$opts['days']
  : (!empty($params['daysField']) ? (string)$params['daysField'] : null);

if (!$task || !$out) {
  fwrite(STDERR, "Usage: php bin/roadmap.php --task T34 --out out/roadmap.html [--edit] [--releases 'Sprint-*'] [--days field.key]\n");
  fwrite(STDERR, "Address and token are read from params.json.\n");
  fwrite(STDERR, "Pass --edit to embed editing. That file contains the token.\n");
  exit(1);
}

$client = new RoadmapConduit($api, $token, $base);
$id = (int)preg_replace('/\D/', '', $task);
$client->loadTree($id);
$model = $client->model($id, $base, $token, $editable, $default_pattern, $default_days);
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

function roadmap_priority_value($priority) {
  if (is_numeric($priority)) {
    return (int)$priority;
  }
  $name = strtolower(trim((string)$priority));
  if ($name === '') {
    return 50;
  }
  if (strpos($name, 'unbreak') !== false) {
    return 100;
  }
  if (strpos($name, 'triage') !== false) {
    return 90;
  }
  if (strpos($name, 'high') !== false) {
    return 80;
  }
  if (strpos($name, 'normal') !== false) {
    return 50;
  }
  if (strpos($name, 'low') !== false) {
    return 25;
  }
  if (strpos($name, 'wish') !== false) {
    return 0;
  }
  return 50;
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
  const MAX_NODES = 500;

  private $api;
  private $token;
  private $base;
  private $tasks = array();
  private $projects = array();
  private $users = array();
  private $capacityFieldKey = 'custom.roadmap.capacity';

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
    $frontier = array($root['phid']);
    $visited = array($root['phid'] => true);
    while ($frontier && count($this->tasks) < self::MAX_NODES) {
      $missing = array();
      foreach ($frontier as $phid) {
        if (empty($this->tasks[$phid])) {
          continue;
        }
        $child_phids = isset($this->tasks[$phid]['dependsOnTaskPHIDs'])
          ? $this->tasks[$phid]['dependsOnTaskPHIDs']
          : array();
        foreach ($child_phids as $child_phid) {
          if ($child_phid && empty($visited[$child_phid]) && empty($missing[$child_phid])) {
            $missing[$child_phid] = $child_phid;
          }
        }
      }
      if (!$missing) {
        break;
      }
      $budget = self::MAX_NODES - count($this->tasks);
      if (count($missing) > $budget) {
        $missing = array_slice($missing, 0, $budget, true);
      }
      $this->fetchTasksByPhids(array_values($missing));
      $next = array();
      foreach ($missing as $child_phid) {
        $visited[$child_phid] = true;
        if (isset($this->tasks[$child_phid])) {
          $next[] = $child_phid;
        }
      }
      $frontier = $next;
    }
  }

  public function model(
    $root_id,
    $public_base,
    $token,
    $editable = false,
    $default_pattern = null,
    $default_days = null) {
    $this->rememberLocked();
    $parents = array();
    $project_phids = array();
    $owner_phids = array();
    foreach ($this->tasks as $task) {
      $child_phids = isset($task['dependsOnTaskPHIDs']) ? $task['dependsOnTaskPHIDs'] : array();
      foreach ($child_phids as $child_phid) {
        if (!isset($parents[$child_phid])) {
          $parents[$child_phid] = array();
        }
        $parents[$child_phid][] = $task['phid'];
      }
      if (!empty($task['projectPHIDs'])) {
        foreach ($task['projectPHIDs'] as $project_phid) {
          $project_phids[$project_phid] = $project_phid;
        }
      }
      if (!empty($task['ownerPHID'])) {
        $owner_phids[$task['ownerPHID']] = $task['ownerPHID'];
      }
    }
    $this->fetchProjects(array_values($project_phids));
    $this->fetchUsers(array_values($owner_phids));
    $this->hydrateTaskPoints();

    $pattern = roadmap_release_pattern_ok($default_pattern)
      ? trim($default_pattern)
      : roadmap_default_release_pattern();
    $days_field = roadmap_days_field_ok($default_days) ? $default_days : null;
    foreach ($this->tasks as $task) {
      if ((int)$task['id'] === (int)$root_id && !empty($task['description'])) {
        $pattern = roadmap_release_pattern_from_text($task['description'], $pattern);
        $days_field = roadmap_days_field_from_text($task['description'], $days_field);
        break;
      }
    }

    $releases = $this->fetchReleaseProjects($pattern);
    foreach ($this->projects as $phid => $name) {
      if ($name && roadmap_is_release_name($name, $pattern) && empty($releases[$name])) {
        $releases[$name] = array('name' => $name, 'phid' => $phid, 'capacity' => null);
      }
    }

    $records = array();
    $all_tags_set = array();
    $tag_phids = array();
    foreach ($this->tasks as $task) {
      $rels = array();
      $tags = array();
      if (!empty($task['projectPHIDs'])) {
        foreach ($task['projectPHIDs'] as $project_phid) {
          if (empty($this->projects[$project_phid])) {
            continue;
          }
          $p_name = $this->projects[$project_phid];
          if (roadmap_is_release_name($p_name, $pattern)) {
            $rels[] = $p_name;
          } else {
            if (!in_array($p_name, $tags, true)) {
              $tags[] = $p_name;
            }
            $all_tags_set[$p_name] = true;
            $tag_phids[$p_name] = $project_phid;
          }
        }
      }
      sort($rels, SORT_NATURAL);
      sort($tags, SORT_NATURAL);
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
      $owner = (!empty($task['ownerPHID']) && isset($this->users[$task['ownerPHID']]))
        ? $this->users[$task['ownerPHID']]
        : null;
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
      $is_locked = !empty($task['locked']);
      $priority_name = isset($task['priority']) ? $task['priority'] : null;
      $records[] = array(
        'id' => (int)$task['id'],
        'phid' => $task['phid'],
        'monogram' => 'T'.$task['id'],
        'title' => $is_locked ? 'LOCKED' : $task['title'],
        'locked' => $is_locked,
        'status' => $task['status'],
        'statusName' => $task['statusName'],
        'closed' => !empty($task['isClosed']),
        'owner' => $owner,
        'priority' => $priority_name,
        'priorityValue' => $is_locked ? 0 : roadmap_priority_value($priority_name),
        'points' => isset($task['points']) ? $task['points'] : null,
        'due' => $due ? gmdate('Y-m-d', $due) : null,
        'dueEpoch' => $due,
        'dateModified' => (!$is_locked && !empty($task['dateModified'])) ? (int)$task['dateModified'] : null,
        'fibonacci' => roadmap_aux_number(
          isset($task['auxiliary']) ? $task['auxiliary'] : array(),
          'fibonacci',
          $days_field),
        'hasRoadmap' => !empty($task['description']) &&
          roadmap_has_trigger($task['description']),
        'releases' => $rels,
        'tags' => $tags,
        'subtaskIds' => $sub_ids,
        'parentIds' => $parent_ids,
        'uri' => rtrim($public_base, '/').'/T'.$task['id'],
        'isRoot' => ((int)$task['id'] === (int)$root_id),
      );
    }
    $all_tags = array_keys($all_tags_set);
    sort($all_tags, SORT_NATURAL);
    $days_conduit_field = $this->discoverDaysConduitKey($days_field);
    return array(
      'mode' => 'standalone',
      'rootId' => (int)$root_id,
      'api' => null,
      'csrf' => null,
      'tags' => $all_tags,
      'tagPhids' => $tag_phids ? $tag_phids : new stdClass(),
      'conduit' => $editable ? array(
        'endpoint' => rtrim($public_base, '/'),
        'token' => $token,
        'capacityField' => $this->capacityFieldKey,
        'daysField' => $days_conduit_field,
      ) : null,
      'daysLabel' => $days_field ? $days_field : 'Fibonacci days',
      'generatedAt' => gmdate('Y-m-d\TH:i:s\Z'),
      'releases' => array_values($releases),
      'tasks' => $records,
    );
  }

  private function discoverDaysConduitKey($days_field) {
    if ($days_field) {
      if (strpos($days_field, 'custom.') === 0) {
        return $days_field;
      }
      if (strpos($days_field, 'std:maniphest:') === 0) {
        return 'custom.'.substr($days_field, strlen('std:maniphest:'));
      }
      return 'custom.'.$days_field;
    }
    foreach ($this->tasks as $task) {
      if (empty($task['auxiliary']) || !is_array($task['auxiliary'])) {
        continue;
      }
      foreach ($task['auxiliary'] as $key => $val) {
        if (stripos($key, 'fibonacci') === false) {
          continue;
        }
        if (strpos($key, 'std:maniphest:') === 0) {
          return 'custom.'.substr($key, strlen('std:maniphest:'));
        }
        if (strpos($key, 'custom.') === 0) {
          return $key;
        }
        return 'custom.'.$key;
      }
    }
    return 'custom.roadmap.fibonacci';
  }

  private function fetchReleaseProjects($pattern) {
    $releases = array();
    $after = null;
    $pages = 0;
    try {
      while ($pages < 10) {
        $pages++;
        $params = array('limit' => 100);
        if ($after !== null) {
          $params['after'] = $after;
        }
        $result = $this->call('project.search', $params);
        if (!is_array($result) || empty($result['data']) || !is_array($result['data'])) {
          break;
        }
        foreach ($result['data'] as $proj) {
          if (!is_array($proj) || empty($proj['phid']) || empty($proj['fields']['name'])) {
            continue;
          }
          $name = (string)$proj['fields']['name'];
          $this->projects[$proj['phid']] = $name;
          if (!roadmap_is_release_name($name, $pattern)) {
            continue;
          }
          $cap = null;
          foreach ($proj['fields'] as $fkey => $fval) {
            if (stripos($fkey, 'capacity') === false && stripos($fkey, 'fibonacci') === false) {
              continue;
            }
            if (strpos($fkey, 'custom.') === 0) {
              $this->capacityFieldKey = $fkey;
            }
            if (is_numeric($fval) && (int)$fval > 0) {
              $cap = (int)$fval;
              break;
            }
          }
          $releases[$name] = array(
            'name' => $name,
            'phid' => $proj['phid'],
            'capacity' => $cap,
          );
        }
        $cursor = isset($result['cursor']) && is_array($result['cursor']) ? $result['cursor'] : array();
        $after = !empty($cursor['after']) ? $cursor['after'] : null;
        if (!$after) {
          break;
        }
      }
    } catch (Exception $ex) {
      // Fallback: keep whatever release projects were discovered from task projectPHIDs.
    }
    return $releases;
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

  private function hydrateTaskPoints() {
    $ids = array();
    foreach ($this->tasks as $task) {
      if (empty($task['locked']) && !empty($task['id']) && !array_key_exists('points', $task)) {
        $ids[] = (int)$task['id'];
      }
    }
    if (!$ids) {
      return;
    }
    foreach (array_chunk($ids, 100) as $batch) {
      try {
        $res = $this->call('maniphest.search', array(
          'constraints' => array('ids' => array_values($batch)),
          'limit' => 100,
        ));
      } catch (Exception $ex) {
        return;
      }
      if (!is_array($res) || empty($res['data']) || !is_array($res['data'])) {
        continue;
      }
      foreach ($res['data'] as $row) {
        if (!is_array($row) || empty($row['phid']) || empty($row['fields'])) {
          continue;
        }
        $phid = $row['phid'];
        if (isset($this->tasks[$phid]) && array_key_exists('points', $row['fields'])) {
          $this->tasks[$phid]['points'] = $row['fields']['points'];
        }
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
