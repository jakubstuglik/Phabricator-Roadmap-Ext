<?php

/**
 * One line, exact and case-sensitive, so ordinary prose can say "roadmap":
 *
 *   RoadmapPhabricatorRender
 *   RoadmapPhabricatorRender T123
 *   RoadmapPhabricatorRender releases:2.#
 *   RoadmapPhabricatorRender T123 releases:Sprint-* days:roadmap.fibonacci
 *
 * Everything else in the description is normal remarkup. With no task id,
 * the embed uses /roadmap/embed/0/ which resolves the viewed task from the
 * parent page URL / Referer, keeping markupText() 100% pure and safe under
 * Phabricator's markup_cache and live Edit previews.
 */
final class RoadmapRemarkupBlockRule
  extends PhabricatorRemarkupCustomBlockRule {

  public function getPriority() {
    return 350;
  }

  public function getRuleVersion() {
    return 16;
  }

  public function getMatchingLineCount(array $lines, $cursor) {
    $line = isset($lines[$cursor]) ? trim($lines[$cursor]) : '';
    if (self::parseLine($line) !== null) {
      return 1;
    }
    return 0;
  }

  public function markupText($text, $children) {
    $engine = $this->getEngine();
    if ($engine->isTextMode()) {
      return $text;
    }

    $parsed = self::parseLine(trim($text));
    if ($parsed === null) {
      return $text;
    }

    $explicit_task = (int)$parsed['task'];
    $task_id = $explicit_task;

    $query = array();
    if ($explicit_task && $parsed['pattern'] !== null) {
      $query['pattern'] = $parsed['pattern'];
    }
    if ($explicit_task && $parsed['days'] !== null) {
      $query['days'] = $parsed['days'];
    }
    return self::renderEmbed($task_id, $query, !$explicit_task);
  }

  public static function renderEmbed(
    $task_id,
    array $query = array(),
    $is_own = true,
    array $extra_attrs = array()) {
    $src = '/roadmap/embed/'.((int)$task_id).'/';
    if ($query) {
      $src .= '?'.http_build_query($query);
    }

    $out = array();
    // Hide the stock Related Objects task graph and fold non-comment timeline
    // history only when this roadmap is embedded as the task's own board
    // (not when referenced inside a timeline comment or with an explicit Tnnn).
    if ($is_own) {
      $css = 'body:has(.phui-property-list-section .roadmap-frame[data-roadmap-own]) '
        .'.phui-object-box:has(table.object-graph-table){display:none !important}'
        .'html:not(.rm-history-ready):has(.phui-property-list-section .roadmap-frame[data-roadmap-own]) '
        .'.phui-timeline-shell:has(.phui-timeline-minor-event){display:none}'
        .'.rm-history-hidden{display:none !important}'
        .'.rm-history-shell{margin:6px 0}'
        .'.rm-history-toggle{display:inline-flex;align-items:center;gap:6px;margin-left:52px;padding:5px 11px;'
        .'border:1px solid #d5dce6;border-radius:6px;background:#f8f9fb;color:#4b5563;font-size:12px;font-weight:600;cursor:pointer}'
        .'.rm-history-toggle:hover{background:#eef1f6;color:#1f2937}'
        .'.rm-history-caret{display:inline-block;transition:transform .2s ease}'
        .'.rm-history-toggle.is-open .rm-history-caret{transform:rotate(90deg)}';
      $out[] = phutil_tag('style', array(), $css);
    }
    $frame_attrs = array(
      'class' => 'roadmap-frame',
      'src' => $src,
      'title' => pht('Roadmap'),
      'style' => 'display:block;width:100%;height:640px;border:0;border-radius:10px;background:#eef0f3;',
      'allow' => 'fullscreen',
    );
    if ($is_own) {
      $frame_attrs['data-roadmap-own'] = '1';
    }
    foreach ($extra_attrs as $k => $v) {
      $frame_attrs[$k] = $v;
    }
    $out[] = phutil_tag('iframe', $frame_attrs);
    return $out;
  }

  private static function parseLine($line) {
    if (!function_exists('roadmap_parse_trigger_line')) {
      $path = RoadmapApplication::libPath('Roadmap.php');
      if (!is_file($path)) {
        return null;
      }
      require_once $path;
    }
    if (!function_exists('roadmap_parse_trigger_line')) {
      return null;
    }
    return roadmap_parse_trigger_line($line);
  }

}
