<?php

function roadmap_js_source($include_edit) {
  $js = file_get_contents(dirname(__FILE__).'/roadmap.js');
  if ($include_edit) {
    return $js;
  }
  return preg_replace(
    '/^[ \t]*\/\/<edit>\r?\n.*?^[ \t]*\/\/<\/edit>\r?\n/ms',
    '',
    $js);
}

function roadmap_board_html($json, $inline, $editable = false) {
  $css_path = dirname(__FILE__).'/roadmap.css';
  $js_path = dirname(__FILE__).'/roadmap.js';
  if ($inline) {
    $style = '<style>'.file_get_contents($css_path).'</style>';
    $script = '<script>'.roadmap_js_source($editable).'</script>';
  } else {
    $css_v = is_file($css_path) ? (int)filemtime($css_path) : 1;
    $js_v = is_file($js_path) ? (int)filemtime($js_path) : 1;
    $style = '<link rel="stylesheet" href="/roadmap/asset/app.css?v='.$css_v.'">';
    $script = '<script src="/roadmap/asset/app.js?v='.$js_v.'"></script>';
  }
  if (!is_string($json) || $json === '') {
    $json = '{}';
  }
  $json = str_replace('<', '\\u003c', $json);

  return '<!DOCTYPE html>'
    .'<html><head><meta charset="utf-8">'
    .'<meta name="viewport" content="width=device-width, initial-scale=1">'
    .'<title>Roadmap</title>'.$style.'</head><body>'
    .'<div class="rm-app" id="rm-app">'
    .'<header class="rm-top"><div>'
    .'<div class="rm-kicker">Roadmap</div>'
    .'<h1><a id="rm-title-link" href="#"><span id="rm-title">Roadmap</span></a></h1>'
    .'</div><div class="rm-tools">'
    .'<button type="button" id="rm-fold" class="rm-text" title="Show the first level only">First level</button>'
    .'<button type="button" id="rm-unfold" class="rm-text" title="Show every level. Past releases stay folded.">Unfold all</button>'
    .'<button type="button" id="rm-enlarge" class="rm-icon" title="Enlarge">'
    .'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 2H2v4M10 2h4v4M6 14H2v-4M10 14h4v-4"/></svg>'
    .'</button>'
    .'<button type="button" id="rm-fullscreen" class="rm-text" title="Fullscreen (F11)" hidden>F11</button>'
    .'</div></header>'
    .'<div class="rm-scroll"><div class="rm-board" id="rm-board"></div></div>'
    .'<div class="rm-menu" id="rm-menu" hidden></div>'
    .'<div class="rm-panel" id="rm-panel" hidden></div>'
    .'<div class="rm-toast" id="rm-toast" hidden></div>'
    .'<iframe name="rm-sink" id="rm-sink" hidden></iframe>'
    .'</div>'
    .'<script type="application/json" id="roadmap-data">'.$json.'</script>'
    .$script
    .'</body></html>';
}
