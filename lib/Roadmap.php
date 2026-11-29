<?php

/**
 * Shared roadmap trigger parsing and release-name matching helpers.
 * No Phabricator classes and no network. PHP 5.6 compatible.
 */

function roadmap_default_release_pattern() {
  return '/^2\\.\\d+$/';
}

function roadmap_release_pattern_ok($pattern) {
  if (!is_string($pattern) || strlen($pattern) < 3 || strlen($pattern) > 200) {
    return false;
  }
  if ($pattern[0] !== '/') {
    return false;
  }
  $end = strrpos($pattern, '/');
  if ($end === false || $end < 1) {
    return false;
  }
  $body = substr($pattern, 1, $end - 1);
  if ($body === '') {
    return false;
  }
  $flags = ($end + 1 < strlen($pattern)) ? substr($pattern, $end + 1) : '';
  if ($flags !== '' && !preg_match('/^[iumsxDA]+$/', $flags)) {
    return false;
  }
  $prev_limit = ini_get('pcre.backtrack_limit');
  @ini_set('pcre.backtrack_limit', '10000');
  $ok = (@preg_match($pattern, '') !== false);
  if ($prev_limit !== false) {
    @ini_set('pcre.backtrack_limit', (string)$prev_limit);
  }
  return $ok;
}

function roadmap_days_field_ok($field) {
  return is_string($field)
    && $field !== ''
    && strlen($field) <= 80
    && (bool)preg_match('/^[A-Za-z0-9_.:-]+$/', $field);
}

function roadmap_split_trigger_tokens($rest) {
  $tokens = array();
  $len = strlen($rest);
  $i = 0;
  while ($i < $len) {
    while ($i < $len && ctype_space($rest[$i])) {
      $i++;
    }
    if ($i >= $len) {
      break;
    }
    if ($rest[$i] === '/') {
      $start = $i;
      $i++;
      $escaped = false;
      $closed = false;
      while ($i < $len) {
        $ch = $rest[$i];
        if ($escaped) {
          $escaped = false;
          $i++;
          continue;
        }
        if ($ch === '\\') {
          $escaped = true;
          $i++;
          continue;
        }
        if ($ch === '/') {
          $i++;
          while ($i < $len && !ctype_space($rest[$i])) {
            $i++;
          }
          $closed = true;
          break;
        }
        $i++;
      }
      if (!$closed) {
        return null;
      }
      $tokens[] = substr($rest, $start, $i - $start);
      continue;
    }
    $start = $i;
    while ($i < $len && !ctype_space($rest[$i])) {
      $i++;
    }
    $tokens[] = substr($rest, $start, $i - $start);
  }
  return $tokens;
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
  $has_days = false;
  $days = null;
  if ($rest !== '') {
    $parts = roadmap_split_trigger_tokens($rest);
    if ($parts === null) {
      return null;
    }
    foreach ($parts as $part) {
      $task_match = array();
      if (!$task && preg_match('/^T([1-9]\\d*)$/', $part, $task_match)) {
        $task = (int)$task_match[1];
        continue;
      }
      if ($pattern === null && strlen($part) >= 2 && $part[0] === '/' && strrpos($part, '/') > 0) {
        $pattern = $part;
        continue;
      }
      if (!$has_days && stripos($part, 'days:') === 0) {
        $has_days = true;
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

function roadmap_first_trigger($text) {
  $lines = preg_split('/\r\n|\n|\r/', (string)$text);
  $fence = null;
  foreach ($lines as $line) {
    $trimmed = ltrim($line);
    if ($fence !== null) {
      if (strpos($trimmed, $fence) === 0) {
        $fence = null;
      }
      continue;
    }
    if (strpos($trimmed, '```') === 0) {
      $fence = '```';
      continue;
    }
    if (strpos($trimmed, '~~~') === 0) {
      $fence = '~~~';
      continue;
    }
    $parsed = roadmap_parse_trigger_line($line);
    if ($parsed) {
      return $parsed;
    }
  }
  return null;
}

function roadmap_days_field_from_text($text) {
  $parsed = roadmap_first_trigger($text);
  return $parsed ? $parsed['days'] : null;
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
  $parsed = roadmap_first_trigger($text);
  return $parsed ? $parsed['pattern'] : roadmap_default_release_pattern();
}

function roadmap_has_trigger($text) {
  return roadmap_first_trigger($text) !== null;
}

function roadmap_has_top_level_alternation($body) {
  $length = strlen($body);
  $depth = 0;
  $in_class = false;
  $escaped = false;
  for ($i = 0; $i < $length; $i++) {
    $ch = $body[$i];
    if ($escaped) {
      $escaped = false;
      continue;
    }
    if ($ch === '\\') {
      $escaped = true;
      continue;
    }
    if ($in_class) {
      if ($ch === ']') {
        $in_class = false;
      }
      continue;
    }
    if ($ch === '[') {
      $in_class = true;
      continue;
    }
    if ($ch === '(') {
      $depth++;
    } else if ($ch === ')' && $depth > 0) {
      $depth--;
    } else if ($ch === '|' && $depth === 0) {
      return true;
    }
  }
  return false;
}

function roadmap_next_is_optional_quantifier($body, $pos) {
  $length = strlen($body);
  if ($pos >= $length) {
    return false;
  }
  $ch = $body[$pos];
  if ($ch === '?' || $ch === '*') {
    return true;
  }
  if ($ch === '{') {
    $rest = substr($body, $pos);
    $m = array();
    if (preg_match('/^\{(\d+)(?:,\d*)?\}/', $rest, $m)) {
      return ((int)$m[1]) === 0;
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
  if (roadmap_has_top_level_alternation($body)) {
    return null;
  }
  $prefix = '';
  $length = strlen($body);
  $i = 1;
  while ($i < $length) {
    $char = $body[$i];
    if ($char === '\\' && ($i + 1) < $length) {
      $next = $body[$i + 1];
      if (strpos('^$.*+?()[]{}|\\/-', $next) !== false) {
        if (roadmap_next_is_optional_quantifier($body, $i + 2)) {
          break;
        }
        $prefix .= $next;
        $i += 2;
        continue;
      }
      break;
    }
    if (strpos('.+*?()[]{}|^$', $char) !== false) {
      break;
    }
    if (roadmap_next_is_optional_quantifier($body, $i + 1)) {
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
  $prev_limit = ini_get('pcre.backtrack_limit');
  @ini_set('pcre.backtrack_limit', '10000');
  $matched = (@preg_match($pattern, (string)$name) === 1);
  if ($prev_limit !== false) {
    @ini_set('pcre.backtrack_limit', (string)$prev_limit);
  }
  return $matched;
}
