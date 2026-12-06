<?php

/**
 * Shared roadmap trigger parsing and release-name matching helpers.
 * No Phabricator classes and no network. PHP 5.6 compatible.
 *
 * Release patterns may be:
 *   - Simple wildcards (globs): Sprint-*  (* = 1+ chars, # = digits, ? = 1 char)
 *   - Comma-separated globs/names: 2.100,2.120,2.140 or Sprint-*,Release-*
 *   - Legacy slash-delimited PCRE regex: /^2\.\d+$/
 */

function roadmap_default_release_pattern() {
  return 'Sprint-*';
}

function roadmap_is_regex_pattern($spec) {
  if (!is_string($spec) || strlen($spec) < 3) {
    return false;
  }
  return $spec[0] === '/' && strrpos($spec, '/') > 0;
}

function roadmap_release_regex_ok($pattern) {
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

function roadmap_release_glob_ok($spec) {
  if (!is_string($spec)) {
    return false;
  }
  $spec = trim($spec);
  if ($spec === '' || strlen($spec) > 200) {
    return false;
  }
  if ($spec[0] === '/') {
    return false;
  }
  if (preg_match('/[\x00-\x1f\x7f]/', $spec)) {
    return false;
  }
  $parts = explode(',', $spec);
  foreach ($parts as $part) {
    if (trim($part) === '') {
      return false;
    }
  }
  return true;
}

function roadmap_release_pattern_ok($pattern) {
  if (!is_string($pattern) || $pattern === '') {
    return false;
  }
  if ($pattern[0] === '/') {
    return roadmap_release_regex_ok($pattern);
  }
  return roadmap_release_glob_ok($pattern);
}

function roadmap_compile_glob_part($glob) {
  $glob = trim((string)$glob);
  $len = strlen($glob);
  $out = '';
  for ($i = 0; $i < $len; $i++) {
    $ch = $glob[$i];
    if ($ch === '*') {
      $out .= '.+';
    } else if ($ch === '#') {
      $out .= '\\d+';
    } else if ($ch === '?') {
      $out .= '.';
    } else {
      $out .= preg_quote($ch, '/');
    }
  }
  return $out;
}

function roadmap_compile_release_pattern($spec = null) {
  if (!roadmap_release_pattern_ok($spec)) {
    $spec = roadmap_default_release_pattern();
  }
  if (roadmap_is_regex_pattern($spec)) {
    return $spec;
  }
  $parts = explode(',', trim($spec));
  $compiled = array();
  foreach ($parts as $part) {
    $compiled[] = roadmap_compile_glob_part($part);
  }
  return '/^(?:'.implode('|', $compiled).')$/';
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
    $in_quote = null;
    while ($i < $len) {
      $ch = $rest[$i];
      if ($in_quote !== null) {
        if ($ch === $in_quote) {
          $in_quote = null;
        }
        $i++;
        continue;
      }
      if ($ch === '"' || $ch === "'") {
        $in_quote = $ch;
        $i++;
        continue;
      }
      if (ctype_space($ch)) {
        break;
      }
      $i++;
    }
    if ($in_quote !== null) {
      return null;
    }
    $tokens[] = substr($rest, $start, $i - $start);
  }
  return $tokens;
}

function roadmap_unquote($text) {
  $len = strlen($text);
  if ($len >= 2 && (($text[0] === '"' && $text[$len - 1] === '"')
    || ($text[0] === "'" && $text[$len - 1] === "'"))) {
    return substr($text, 1, $len - 2);
  }
  return $text;
}

function roadmap_parse_trigger_line($line) {
  $line = trim((string)$line);
  $matches = array();
  if (!preg_match('/^RoadmapPhabricatorRender(?:\\s+(.*))?$/', $line, $matches)) {
    return null;
  }
  $rest = isset($matches[1]) ? trim($matches[1]) : '';
  $task = 0;
  $has_pattern = false;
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
      if (!$has_pattern && stripos($part, 'releases:') === 0) {
        $has_pattern = true;
        $candidate = roadmap_unquote(substr($part, 9));
        $pattern = roadmap_release_pattern_ok($candidate) ? trim($candidate) : null;
        continue;
      }
      if (!$has_pattern && strlen($part) >= 2 && $part[0] === '/' && strrpos($part, '/') > 0) {
        $has_pattern = true;
        $pattern = roadmap_release_regex_ok($part) ? $part : null;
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

function roadmap_days_field_from_text($text, $default = null) {
  $parsed = roadmap_first_trigger($text);
  if ($parsed && $parsed['days'] !== null) {
    return $parsed['days'];
  }
  return roadmap_days_field_ok($default) ? $default : null;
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

function roadmap_release_pattern_from_text($text, $default = null) {
  $parsed = roadmap_first_trigger($text);
  if ($parsed && $parsed['pattern'] !== null) {
    return $parsed['pattern'];
  }
  if ($default !== null && roadmap_release_pattern_ok($default)) {
    return trim($default);
  }
  return roadmap_default_release_pattern();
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

function roadmap_glob_literal_prefix($glob) {
  $glob = trim((string)$glob);
  $len = strlen($glob);
  $prefix = '';
  for ($i = 0; $i < $len; $i++) {
    $ch = $glob[$i];
    if ($ch === '*' || $ch === '#' || $ch === '?') {
      break;
    }
    $prefix .= $ch;
  }
  return $prefix;
}

function roadmap_common_prefix(array $strings) {
  if (!$strings) {
    return '';
  }
  $prefix = $strings[0];
  $count = count($strings);
  for ($i = 1; $i < $count; $i++) {
    $cur = $strings[$i];
    $max = min(strlen($prefix), strlen($cur));
    $j = 0;
    while ($j < $max && $prefix[$j] === $cur[$j]) {
      $j++;
    }
    $prefix = ($j > 0) ? substr($prefix, 0, $j) : '';
    if ($prefix === '') {
      break;
    }
  }
  return $prefix;
}

function roadmap_release_prefix($pattern) {
  if (!is_string($pattern) || $pattern === '') {
    return null;
  }
  if (!roadmap_is_regex_pattern($pattern)) {
    if (!roadmap_release_glob_ok($pattern)) {
      return null;
    }
    $parts = explode(',', trim($pattern));
    $prefixes = array();
    foreach ($parts as $part) {
      $prefixes[] = roadmap_glob_literal_prefix($part);
    }
    $common = roadmap_common_prefix($prefixes);
    return $common === '' ? null : $common;
  }

  $body = $pattern;
  $end = strrpos($body, '/');
  if ($end > 0) {
    $body = substr($body, 1, $end - 1);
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
  $regex = roadmap_compile_release_pattern($pattern);
  $prev_limit = ini_get('pcre.backtrack_limit');
  @ini_set('pcre.backtrack_limit', '10000');
  $matched = (@preg_match($regex, (string)$name) === 1);
  if ($prev_limit !== false) {
    @ini_set('pcre.backtrack_limit', (string)$prev_limit);
  }
  return $matched;
}

function roadmap_parse_tag_patterns($raw) {
  if (is_array($raw)) {
    $parts = $raw;
  } else {
    $parts = preg_split('/[\r\n,]+/', (string)$raw);
  }
  $out = array();
  $seen = array();
  foreach ($parts as $part) {
    $trimmed = trim((string)$part);
    if ($trimmed === '' || strlen($trimmed) > 200) {
      continue;
    }
    if (preg_match('/[\x00-\x1f\x7f]/', $trimmed)) {
      continue;
    }
    $key = strtolower($trimmed);
    if (!isset($seen[$key])) {
      $seen[$key] = true;
      $out[] = $trimmed;
    }
  }
  return $out;
}

function roadmap_is_roadmap_tag($name, $patterns) {
  $name = trim((string)$name);
  if ($name === '') {
    return false;
  }
  $list = roadmap_parse_tag_patterns($patterns);
  if (!$list) {
    return false;
  }
  foreach ($list as $pat) {
    if (roadmap_is_regex_pattern($pat)) {
      if (roadmap_release_regex_ok($pat) && @preg_match($pat, $name) === 1) {
        return true;
      }
      continue;
    }
    $regex = '/^'.roadmap_compile_glob_part($pat).'$/i';
    if (@preg_match($regex, $name) === 1) {
      return true;
    }
  }
  return false;
}
