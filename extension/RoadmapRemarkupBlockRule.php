<?php

/**
 * One line, exact and case-sensitive, so ordinary prose can say "roadmap":
 *
 *   RoadmapPhabricatorRender
 *   RoadmapPhabricatorRender T123
 *   RoadmapPhabricatorRender /^2\.\d+$/
 *   RoadmapPhabricatorRender T123 /^Sprint-\d+$/ days:roadmap.fibonacci
 *
 * Everything else in the description is normal remarkup. With no task id,
 * the graph is the task whose text is being rendered.
 */
final class RoadmapRemarkupBlockRule
  extends PhabricatorRemarkupCustomBlockRule {

  public function getPriority() {
    return 350;
  }

  public function getRuleVersion() {
    return 10;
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
    $context = $engine->getConfig('contextObject');
    $is_task_context = ($context instanceof ManiphestTask);
    if (!$task_id && $is_task_context) {
      $task_id = (int)$context->getID();
    }
    if (!$task_id) {
      return pht(
        'RoadmapPhabricatorRender needs a task. Put it on a task, or add T123.');
    }

    $query = array();
    if ($explicit_task && $parsed['pattern'] !== roadmap_default_release_pattern()) {
      $query['pattern'] = $parsed['pattern'];
    }
    if ($explicit_task && $parsed['days'] !== null) {
      $query['days'] = $parsed['days'];
    }
    $src = '/roadmap/embed/'.$task_id.'/';
    if ($query) {
      $src .= '?'.http_build_query($query);
    }

    $out = array();
    // Hide the stock Related Objects task graph only when embedded on the task itself
    // (not when referenced from a comment or another object).
    if ($is_task_context && (!$explicit_task || $explicit_task === (int)$context->getID())) {
      $out[] = phutil_tag('style', array(),
        '.phui-object-box:has(table.object-graph-table){display:none !important}');
    }
    $out[] = phutil_tag('iframe', array(
      'class' => 'roadmap-frame',
      'src' => $src,
      'title' => pht('Roadmap'),
      'style' => 'display:block;width:100%;height:640px;border:0;border-radius:10px;background:#eef0f3;',
      'allowfullscreen' => 'allowfullscreen',
      'allow' => 'fullscreen',
    ));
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
