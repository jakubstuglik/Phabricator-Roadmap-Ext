<?php
/**
 * Pure PHP 5.6 unit tests for lib/Roadmap.php, lib/page.php, and static checks.
 * Run via: Get-Content tests/php_unit.php -Raw | docker exec -i phab-roadmap-phabricator-1 php
 */

error_reporting(E_ALL);
ini_set('display_errors', '1');

$lib_dir = is_dir('/opt/roadmap-lib') ? '/opt/roadmap-lib' : dirname(__FILE__).'/../lib';
$bin_dir = is_dir('/opt/roadmap-bin') ? '/opt/roadmap-bin' : dirname(__FILE__).'/../bin';

require_once $lib_dir.'/Roadmap.php';
require_once $lib_dir.'/page.php';

$GLOBALS['test_passed'] = 0;
$GLOBALS['test_failed'] = 0;
$GLOBALS['test_failures'] = array();

function t_assert($cond, $msg) {
  if ($cond) {
    $GLOBALS['test_passed']++;
  } else {
    $GLOBALS['test_failed']++;
    $GLOBALS['test_failures'][] = $msg;
    echo "  FAIL: {$msg}\n";
  }
}

function t_eq($actual, $expected, $msg) {
  if ($actual === $expected) {
    $GLOBALS['test_passed']++;
  } else {
    $GLOBALS['test_failed']++;
    $detail = $msg.' (expected '.var_export($expected, true).', got '.var_export($actual, true).')';
    $GLOBALS['test_failures'][] = $detail;
    echo "  FAIL: {$detail}\n";
  }
}

echo "=== PHP Unit Tests ===\n";

// 1. Trigger line parsing
$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender');
t_assert(is_array($p), 'bare trigger matches');
t_eq($p['task'], 0, 'bare trigger task is 0');
t_eq($p['pattern'], '/^2\\.\\d+$/', 'bare trigger uses default pattern');
t_eq($p['days'], null, 'bare trigger days is null');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender T123 /^Sprint-\\d+$/ days:roadmap.fibonacci');
t_eq($p['task'], 123, 'parses task id');
t_eq($p['pattern'], '/^Sprint-\\d+$/', 'parses custom pattern');
t_eq($p['days'], 'roadmap.fibonacci', 'parses days field');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender days:custom.pts /^R\\d+$/ T45');
t_eq($p['task'], 45, 'any order: task id');
t_eq($p['pattern'], '/^R\\d+$/', 'any order: pattern');
t_eq($p['days'], 'custom.pts', 'any order: days field');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender /[unclosed/');
t_eq($p['pattern'], '/^2\\.\\d+$/', 'invalid regex falls back to default');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender days:bad!field');
t_eq($p['days'], null, 'invalid days field falls back to null');

t_eq(roadmap_parse_trigger_line('NotRoadmapPhabricatorRender'), null, 'non-trigger ignored');
t_eq(roadmap_parse_trigger_line('RoadmapPhabricatorRender extra_junk'), null, 'unknown token rejected');

// Trigger line with space inside slash-delimited regex
$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender /^Sprint \\d+$/ T7');
t_assert(is_array($p), 'regex containing space should parse');
if (is_array($p)) {
  t_eq($p['task'], 7, 'regex with space: task id');
  t_eq($p['pattern'], '/^Sprint \\d+$/', 'regex with space: pattern');
}

// 2. Code fence ignoring in roadmap_has_trigger / pattern / days extraction
$doc_with_fence = "How to embed:\n\n```\nRoadmapPhabricatorRender /^Fake-\\d+$/ days:fake.field\n```\n\nNormal text.";
t_eq(roadmap_has_trigger($doc_with_fence), false, 'trigger inside fenced code block must be ignored');
t_eq(roadmap_release_pattern_from_text($doc_with_fence), '/^2\\.\\d+$/', 'pattern inside fenced code block must be ignored');
t_eq(roadmap_days_field_from_text($doc_with_fence), null, 'days inside fenced code block must be ignored');

$doc_fence_then_real = "```\nRoadmapPhabricatorRender /^Fake-\\d+$/\n```\n\nRoadmapPhabricatorRender /^Real-\\d+$/ days:real.days\n";
t_eq(roadmap_has_trigger($doc_fence_then_real), true, 'real trigger after fence matches');
t_eq(roadmap_release_pattern_from_text($doc_fence_then_real), '/^Real-\\d+$/', 'real pattern after fence wins');
t_eq(roadmap_days_field_from_text($doc_fence_then_real), 'real.days', 'real days after fence wins');

// 3. roadmap_release_prefix edge cases
t_eq(roadmap_release_prefix('/^2\\.\\d+$/'), '2.', 'prefix for default 2.x');
t_eq(roadmap_release_prefix('/^Sprint-\\d+$/'), 'Sprint-', 'prefix for Sprint-');
t_eq(roadmap_release_prefix('/^2\\.1(0|2)0$/'), '2.1', 'prefix stops at group');
t_eq(roadmap_release_prefix('/2\\.\\d+/'), null, 'unanchored regex has no prefix');
t_eq(roadmap_release_prefix('/^2\\.1|3\\.0/'), null, 'top-level alternation must NOT return partial prefix 2.1');
t_eq(roadmap_release_prefix('/^Sprint?/'), 'Sprin', 'optional quantifier ? must not include optional char');
t_eq(roadmap_release_prefix('/^v*2\\./'), null, 'zero-or-more * on first char must return null');
t_eq(roadmap_release_prefix('/^v{0,1}2\\./'), null, 'brace quantifier {0,1} on first char must return null');
t_eq(roadmap_release_prefix('/^2\\.{1,2}\\d+$/'), '2.', 'brace quantifier {1,2} keeps required char');

// 4. roadmap_field_is
t_eq(roadmap_field_is('std:maniphest:roadmap.fibonacci', 'Fibonacci days', 'roadmap.fibonacci'), true, 'suffix match');
t_eq(roadmap_field_is('roadmap.fibonacci', 'Fibonacci days', 'roadmap.fibonacci'), true, 'exact key match');
t_eq(roadmap_field_is('x', 'Effort', 'effort'), true, 'case-insensitive label match');
t_eq(roadmap_field_is('std:maniphest:other', 'Other', 'roadmap.fibonacci'), false, 'non-matching field');

// 5. ReDoS protection: catastrophic regex must not hang
$start = microtime(true);
$evil_pattern = '/^(a+)+$/';
$evil_input = str_repeat('a', 32).'!';
$ok = roadmap_is_release_name($evil_input, $evil_pattern);
$elapsed = microtime(true) - $start;
t_eq($ok, false, 'catastrophic regex does not match');
t_assert($elapsed < 0.25, 'catastrophic regex completes quickly (<250ms, took '.round($elapsed * 1000).'ms)');

// 6. roadmap_js_source(false) strips //<edit> blocks and leaves no edit markers
$stripped_js = roadmap_js_source(false);
t_assert(strpos($stripped_js, '//<edit>') === false, 'stripped JS has no //<edit>');
t_assert(strpos($stripped_js, 'conduitWrite') === false, 'stripped JS omits conduitWrite');
t_assert(strpos($stripped_js, 'openMenu') === false, 'stripped JS omits openMenu');

// 7. roadmap_board_html escapes < and avoids hardcoded ?v=37
$html_embed = roadmap_board_html('{"title":"</script><img onerror=1>"}', false);
t_assert(strpos($html_embed, '</script><img') === false, 'JSON escapes < to prevent script breakout');
t_assert(strpos($html_embed, '?v=37') === false, 'asset URLs should use dynamic cache-busting, not hardcoded ?v=37');

// 8. bin/roadmap.php must not hardcode Host: phabricator.localtest.me
$cli_src = file_get_contents($bin_dir.'/roadmap.php');
t_assert(
  strpos($cli_src, 'Host: phabricator.localtest.me') === false,
  'bin/roadmap.php must not hardcode Host: phabricator.localtest.me');

echo "\nPHP Unit Summary: {$GLOBALS['test_passed']} passed, {$GLOBALS['test_failed']} failed.\n";
exit($GLOBALS['test_failed'] > 0 ? 1 : 0);
