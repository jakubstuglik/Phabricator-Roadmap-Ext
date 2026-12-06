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

// 1. Trigger line parsing & new Sprint-* default + globs + legacy regex
t_eq(roadmap_default_release_pattern(), 'Sprint-*', 'built-in default release pattern is Sprint-*');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender');
t_assert(is_array($p), 'bare trigger matches');
t_eq($p['task'], 0, 'bare trigger task is 0');
t_eq($p['pattern'], null, 'bare trigger leaves pattern null so site config applies');
t_eq($p['days'], null, 'bare trigger days is null');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender releases:2.#');
t_eq($p['pattern'], '2.#', 'parses releases: glob');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender T35 releases:2.100,2.120,2.140 days:roadmap.fibonacci');
t_eq($p['task'], 35, 'glob trigger: task id');
t_eq($p['pattern'], '2.100,2.120,2.140', 'glob trigger: comma list');
t_eq($p['days'], 'roadmap.fibonacci', 'glob trigger: days field');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender releases:"Sprint #" T9');
t_assert(is_array($p), 'quoted releases glob with space parses');
if (is_array($p)) {
  t_eq($p['task'], 9, 'quoted glob: task id');
  t_eq($p['pattern'], 'Sprint #', 'quoted glob: pattern unquoted');
}

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender T123 /^Sprint-\\d+$/ days:roadmap.fibonacci');
t_eq($p['task'], 123, 'legacy regex: task id');
t_eq($p['pattern'], '/^Sprint-\\d+$/', 'legacy regex: custom pattern');
t_eq($p['days'], 'roadmap.fibonacci', 'legacy regex: days field');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender days:custom.pts /^R\\d+$/ T45');
t_eq($p['task'], 45, 'any order: task id');
t_eq($p['pattern'], '/^R\\d+$/', 'any order: pattern');
t_eq($p['days'], 'custom.pts', 'any order: days field');

$p = roadmap_parse_trigger_line('RoadmapPhabricatorRender /[unclosed/');
t_eq($p['pattern'], null, 'invalid regex leaves pattern null so default applies');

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

// 1b. Precedence: trigger > site default > Sprint-*
t_eq(roadmap_release_pattern_from_text("RoadmapPhabricatorRender\n"), 'Sprint-*', 'bare trigger falls back to Sprint-* without site default');
t_eq(roadmap_release_pattern_from_text("RoadmapPhabricatorRender\n", '2.#'), '2.#', 'bare trigger inherits site default 2.#');
t_eq(roadmap_release_pattern_from_text("RoadmapPhabricatorRender releases:Q#-2026\n", '2.#'), 'Q#-2026', 'explicit releases: overrides site default');

// 1c. Glob & comma-list matching
t_eq(roadmap_is_release_name('Sprint-12'), true, 'default Sprint-* matches Sprint-12');
t_eq(roadmap_is_release_name('Sprint-2026-Q1'), true, 'default Sprint-* matches Sprint-2026-Q1');
t_eq(roadmap_is_release_name('Sprint-'), false, 'default Sprint-* does not match bare Sprint-');
t_eq(roadmap_is_release_name('2.120'), false, 'default Sprint-* does not match 2.120');
t_eq(roadmap_is_release_name('2.120', '2.#'), true, '2.# matches 2.120');
t_eq(roadmap_is_release_name('2.notes', '2.#'), false, '2.# rejects non-digits 2.notes');
t_eq(roadmap_is_release_name('2.120', '2.100,2.120,2.140'), true, 'comma list matches 2.120');
t_eq(roadmap_is_release_name('2.110', '2.100,2.120,2.140'), false, 'comma list rejects 2.110');
t_eq(roadmap_is_release_name('Q2-2026', 'Q?-2026'), true, '? matches single char');
t_eq(roadmap_is_release_name('Q10-2026', 'Q?-2026'), false, '? rejects two chars');
t_eq(roadmap_is_release_name('Release-3', 'Sprint-*,Release-*'), true, 'comma list of globs matches second branch');
t_eq(roadmap_is_release_name('REL (2.120)', 'REL (2.#)'), true, 'parenthesized release glob matches REL (2.120)');
t_eq(roadmap_is_release_name('REL (2.notes)', 'REL (2.#)'), false, 'parenthesized release glob rejects non-digits');
t_eq(roadmap_release_prefix('REL (2.#)'), 'REL (2.', 'glob prefix preserves spaces and parentheses');
$p_paren = roadmap_parse_trigger_line('RoadmapPhabricatorRender releases:"REL (2.#)"');
t_assert(is_array($p_paren) && $p_paren['pattern'] === 'REL (2.#)', 'quoted trigger line parses parenthesized release pattern');

// 1d. Roadmap tag pattern parsing & case-insensitive glob matching
t_eq(roadmap_parse_tag_patterns("Roadmap, Epic\nMilestone-*, roadmap"), array('Roadmap', 'Epic', 'Milestone-*'), 'roadmap tag patterns split comma/newline and deduplicate case-insensitively');
t_eq(roadmap_is_roadmap_tag('roadmap', 'Roadmap, Epic'), true, 'roadmap tag match is case-insensitive');
t_eq(roadmap_is_roadmap_tag('Milestone-Q2', 'Roadmap, Milestone-*'), true, 'roadmap tag glob wildcard matches Milestone-Q2');
t_eq(roadmap_is_roadmap_tag('Bug', 'Roadmap, Epic'), false, 'non-matching tag returns false');

// 2. Code fence ignoring in roadmap_has_trigger / pattern / days extraction
$doc_with_fence = "How to embed:\n\n```\nRoadmapPhabricatorRender releases:Fake-* days:fake.field\n```\n\nNormal text.";
t_eq(roadmap_has_trigger($doc_with_fence), false, 'trigger inside fenced code block must be ignored');
t_eq(roadmap_release_pattern_from_text($doc_with_fence), 'Sprint-*', 'pattern inside fenced code block must be ignored');
t_eq(roadmap_days_field_from_text($doc_with_fence), null, 'days inside fenced code block must be ignored');

$doc_fence_then_real = "```\nRoadmapPhabricatorRender releases:Fake-*\n```\n\nRoadmapPhabricatorRender releases:Real-# days:real.days\n";
t_eq(roadmap_has_trigger($doc_fence_then_real), true, 'real trigger after fence matches');
t_eq(roadmap_release_pattern_from_text($doc_fence_then_real), 'Real-#', 'real pattern after fence wins');
t_eq(roadmap_days_field_from_text($doc_fence_then_real), 'real.days', 'real days after fence wins');

// 3. roadmap_release_prefix edge cases (globs + comma lists + legacy regex)
t_eq(roadmap_release_prefix('Sprint-*'), 'Sprint-', 'glob prefix for Sprint-*');
t_eq(roadmap_release_prefix('2.#'), '2.', 'glob prefix for 2.#');
t_eq(roadmap_release_prefix('2.100,2.120,2.140'), '2.1', 'common prefix for comma list');
t_eq(roadmap_release_prefix('Sprint-*,Release-*'), null, 'disjoint comma list returns null prefix');
t_eq(roadmap_release_prefix('*2026'), null, 'leading wildcard glob returns null prefix');
t_eq(roadmap_release_prefix('/^2\\.\\d+$/'), '2.', 'prefix for regex 2.x');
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
