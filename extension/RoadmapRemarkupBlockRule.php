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
    return 9;
  }

  public function getMatchingLineCount(array $lines, $cursor) {
    $line = isset($lines[$cursor]) ? trim($lines[$cursor]) : '';
    if (self::matchLine($line) !== null) {
      return 1;
    }
    return 0;
  }

  public function markupText($text, $children) {
    $engine = $this->getEngine();
    if ($engine->isTextMode()) {
      return $text;
    }

    $task_id = self::matchLine(trim($text));
    if ($task_id === null) {
      return $text;
    }
    if (!$task_id) {
      $context = $engine->getConfig('contextObject');
      if ($context instanceof ManiphestTask) {
        $task_id = (int)$context->getID();
      }
    }
    if (!$task_id) {
      return pht(
        'RoadmapPhabricatorRender needs a task. Put it on a task, or add T123.');
    }

    $hide = phutil_tag('style', array(),
      '.phui-object-box:has(table.object-graph-table){display:none !important}');
    $frame = phutil_tag('iframe', array(
      'id' => 'roadmap-frame',
      'src' => '/roadmap/embed/'.$task_id.'/',
      'title' => pht('Roadmap'),
      'style' => 'display:block;width:100%;height:640px;border:0;border-radius:10px;background:#eef0f3;',
      'allowfullscreen' => 'allowfullscreen',
      'allow' => 'fullscreen',
    ));
    return array($hide, $frame);
  }

  private static function matchLine($line) {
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
    $parsed = roadmap_parse_trigger_line($line);
    if (!$parsed) {
      return null;
    }
    return $parsed['task'];
  }

}
