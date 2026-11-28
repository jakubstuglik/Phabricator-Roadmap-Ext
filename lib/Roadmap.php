<?php

/**
 * Standalone roadmap HTML. No Phabricator classes and no network.
 * PHP 5.6.
 *
 * A node is an array:
 *   monogram, title, uri, status, statusName, closed (bool),
 *   owner (string|null), due (int epoch|null), releases (list<string>),
 *   children (list<node>)
 */

function roadmap_render_document($node, $generated_at) {
  $fragment = roadmap_render_node($node, 0, 6);
  $when = gmdate('Y-m-d H:i', $generated_at).' UTC';
  $title = roadmap_e($node['monogram'].' '.$node['title']);

  return '<!DOCTYPE html>'."\n"
    .'<html><head><meta charset="utf-8">'
    .'<meta name="viewport" content="width=device-width, initial-scale=1">'
    .'<title>'.$title.'</title></head>'
    .'<body style="margin:0;background:#f6f7f9;color:#222;">'
    .'<div style="max-width:880px;margin:24px auto;padding:0 16px 48px;">'
    .'<p style="font:13px/1.4 sans-serif;color:#666;">'
    .'Generated '.$when.' from Phabricator. '
    .'This file does not call the API. Run the generator again to refresh it.'
    .'</p>'
    .$fragment
    .'</div></body></html>'."\n";
}

function roadmap_render_node($node, $depth, $max_depth) {
  $kind = roadmap_kind($node);
  $colors = roadmap_colors($kind);
  $counts = roadmap_counts($node);
  $pct = $counts['total'] ? (int)round(100 * $counts['closed'] / $counts['total']) : 0;

  $html = '<div style="margin:8px 0 8px '.($depth * 18).'px;'
    .'background:#fff;border:1px solid #e4e6ea;border-left:4px solid '.$colors['bar'].';'
    .'border-radius:4px;padding:10px 12px;font:14px/1.4 sans-serif;">';

  $html .= '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;">';
  $html .= '<span style="background:'.$colors['pill'].';color:#fff;border-radius:10px;'
    .'padding:1px 8px;font-size:12px;">'.roadmap_e($colors['label']).'</span>';
  $html .= '<a href="'.roadmap_e($node['uri']).'" style="color:#19558d;font-weight:600;'
    .'text-decoration:none;">'.roadmap_e($node['monogram'].' '.$node['title']).'</a>';
  $html .= '</div>';

  $meta = array();
  if (!empty($node['owner'])) {
    $meta[] = roadmap_e($node['owner']);
  }
  if (!empty($node['releases'])) {
    foreach ($node['releases'] as $release) {
      $meta[] = '<span style="background:#eef3f8;color:#2c3e50;border-radius:3px;'
        .'padding:0 6px;font-size:12px;">'.roadmap_e($release).'</span>';
    }
  }
  $timing = roadmap_timing($node);
  if ($timing !== null) {
    $meta[] = '<span style="color:'.$timing['color'].';font-size:12px;">'
      .roadmap_e($timing['text']).'</span>';
  }
  if ($meta) {
    $html .= '<div style="margin-top:6px;">'.implode(' ', $meta).'</div>';
  }

  if ($counts['total']) {
    $html .= '<div style="margin-top:8px;background:#eef0f3;border-radius:3px;height:8px;">'
      .'<div style="width:'.$pct.'%;background:'.$colors['bar'].';height:8px;border-radius:3px;"></div>'
      .'</div>';
    $html .= '<div style="margin-top:4px;color:#666;font-size:12px;">'
      .$counts['closed'].' / '.$counts['total'].' closed</div>';
  }

  if (!empty($node['children']) && $depth < $max_depth) {
    $html .= '<details open style="margin-top:8px;">';
    $html .= '<summary style="cursor:pointer;color:#555;font-size:13px;">Subtasks</summary>';
    foreach ($node['children'] as $child) {
      $html .= roadmap_render_node($child, $depth + 1, $max_depth);
    }
    $html .= '</details>';
  }

  $html .= '</div>';
  return $html;
}

function roadmap_kind($node) {
  if ($node['status'] === 'blocked') {
    return 'blocked';
  }
  if ($node['status'] === 'progress') {
    return 'progress';
  }
  if (!empty($node['closed'])) {
    return 'closed';
  }
  return 'open';
}

function roadmap_colors($kind) {
  $map = array(
    'open' => array('label' => 'Open', 'pill' => '#2980b9', 'bar' => '#2980b9'),
    'progress' => array('label' => 'In Progress', 'pill' => '#e67e22', 'bar' => '#e67e22'),
    'closed' => array('label' => 'Closed', 'pill' => '#1e8e3e', 'bar' => '#1e8e3e'),
    'blocked' => array('label' => 'Blocked', 'pill' => '#c0392b', 'bar' => '#c0392b'),
  );
  return $map[$kind];
}

function roadmap_counts($node) {
  $total = 0;
  $closed = 0;
  if (empty($node['children'])) {
    return array('total' => 0, 'closed' => 0);
  }
  foreach ($node['children'] as $child) {
    $total++;
    if (roadmap_kind($child) === 'closed') {
      $closed++;
    }
    $sub = roadmap_counts($child);
    $total += $sub['total'];
    $closed += $sub['closed'];
  }
  return array('total' => $total, 'closed' => $closed);
}

function roadmap_timing($node) {
  if (empty($node['due'])) {
    return null;
  }
  $due = (int)$node['due'];
  $label = 'Due '.gmdate('Y-m-d', $due);
  if (!empty($node['closed'])) {
    return array('text' => $label, 'color' => '#1e8e3e');
  }
  $today = gmmktime(0, 0, 0, (int)gmdate('n'), (int)gmdate('j'), (int)gmdate('Y'));
  if ($due < $today) {
    return array('text' => $label.' · Late', 'color' => '#c0392b');
  }
  return array('text' => $label.' · On time', 'color' => '#1e8e3e');
}

function roadmap_e($text) {
  return htmlspecialchars((string)$text, ENT_QUOTES, 'UTF-8');
}

function roadmap_default_release_pattern() {
  return '/^2\\.\\d+$/';
}

function roadmap_release_pattern_ok($pattern) {
  if (!is_string($pattern) || strlen($pattern) < 3 || strlen($pattern) > 200) {
    return false;
  }
  if (@preg_match($pattern, '') === false) {
    return false;
  }
  $end = strrpos($pattern, $pattern[0]);
  if ($end === false || $end < 1) {
    return false;
  }
  return substr($pattern, 1, $end - 1) !== '';
}

function roadmap_days_field_ok($field) {
  return is_string($field)
    && $field !== ''
    && strlen($field) <= 80
    && preg_match('/^[A-Za-z0-9_.:-]+$/', $field);
}

function roadmap_parse_trigger_line($line) {
  $line = trim((string)$line);
  $matches = array();
  if (!preg_match('/^RoadmapPhabricatorRender(?:\\s+(.*))?$/', $line, $matches)) {
    return null;
  }
  $rest = isset($matches[1]) ? trim($matches[1]) : '';
  $task = 0;
  $pattern = null;
  $days = null;
  if ($rest !== '') {
    foreach (preg_split('/\\s+/', $rest) as $part) {
      $task_match = array();
      if (!$task && preg_match('/^T(\\d+)$/', $part, $task_match)) {
        $task = (int)$task_match[1];
        continue;
      }
      if ($pattern === null && strlen($part) >= 2 && $part[0] === '/' && strrpos($part, '/') > 0) {
        $pattern = $part;
        continue;
      }
      if ($days === null && stripos($part, 'days:') === 0) {
        $candidate = substr($part, 5);
        $days = roadmap_days_field_ok($candidate) ? $candidate : null;
        continue;
      }
      return null;
    }
  }
  if (!roadmap_release_pattern_ok($pattern)) {
    $pattern = roadmap_default_release_pattern();
  }
  return array(
    'task' => $task,
    'pattern' => $pattern,
    'days' => $days,
  );
}

function roadmap_days_field_from_text($text) {
  $lines = preg_split('/\r\n|\n|\r/', (string)$text);
  foreach ($lines as $line) {
    $parsed = roadmap_parse_trigger_line($line);
    if ($parsed) {
      return $parsed['days'];
    }
  }
  return null;
}

function roadmap_field_is($key, $name, $exact) {
  if (!roadmap_days_field_ok($exact)) {
    return false;
  }
  if ((string)$key === $exact || strcasecmp((string)$name, $exact) === 0) {
    return true;
  }
  $suffix = ':'.$exact;
  $key = (string)$key;
  $length = strlen($suffix);
  return strlen($key) >= $length && substr($key, -$length) === $suffix;
}

function roadmap_release_pattern_from_text($text) {
  $lines = preg_split('/\r\n|\n|\r/', (string)$text);
  foreach ($lines as $line) {
    $parsed = roadmap_parse_trigger_line($line);
    if ($parsed) {
      return $parsed['pattern'];
    }
  }
  return roadmap_default_release_pattern();
}

function roadmap_has_trigger($text) {
  $lines = preg_split('/\r\n|\n|\r/', (string)$text);
  foreach ($lines as $line) {
    if (roadmap_parse_trigger_line($line)) {
      return true;
    }
  }
  return false;
}

function roadmap_release_prefix($pattern) {
  $body = (string)$pattern;
  if (strlen($body) >= 2 && $body[0] === '/') {
    $end = strrpos($body, '/');
    if ($end > 0) {
      $body = substr($body, 1, $end - 1);
    }
  }
  if ($body === '' || $body[0] !== '^') {
    return null;
  }
  $prefix = '';
  $length = strlen($body);
  $i = 1;
  while ($i < $length) {
    $char = $body[$i];
    if ($char === '\\' && ($i + 1) < $length) {
      $next = $body[$i + 1];
      if (strpos('^$.*+?()[]{}|\\\\', $next) !== false) {
        $prefix .= $next;
        $i += 2;
        continue;
      }
      break;
    }
    if (strpos('.+*?()[]{}|^$', $char) !== false) {
      break;
    }
    $prefix .= $char;
    $i++;
  }
  return $prefix === '' ? null : $prefix;
}

function roadmap_is_release_name($name, $pattern = null) {
  if (!roadmap_release_pattern_ok($pattern)) {
    $pattern = roadmap_default_release_pattern();
  }
  return (bool)preg_match($pattern, (string)$name);
}
