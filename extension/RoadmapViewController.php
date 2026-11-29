<?php

final class RoadmapViewController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $id = (int)$request->getURIData('id');
    $pattern = $request->getStr('pattern');
    $days = $request->getStr('days');
    $pattern = ($pattern !== '') ? $pattern : null;
    $days = ($days !== '') ? $days : null;

    if ($id === 0) {
      $id = self::taskIdFromReferer($request);
      if ($id <= 0) {
        return id(new RoadmapHTMLResponse())
          ->setFrameable(true)
          ->addHeader('X-Frame-Options', 'SAMEORIGIN')
          ->addHeader('Content-Security-Policy', "frame-ancestors 'self'")
          ->setContent(self::previewOrRedirectHTML());
      }
    }

    $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
    if (!$graph) {
      return new Aphront404Response();
    }

    $query = array();
    if ($pattern !== null) {
      $query['pattern'] = $pattern;
    }
    if ($days !== null) {
      $query['days'] = $days;
    }
    $qs = $query ? '?'.http_build_query($query) : '';

    $graph['mode'] = 'phabricator';
    $graph['api'] = '/roadmap/api/'.$id.'/'.$qs;
    $graph['csrf'] = $viewer->getCSRFToken();
    $graph['conduit'] = null;
    $graph['pattern'] = $pattern;
    $graph['daysField'] = $days;

    $page = RoadmapApplication::libPath('page.php');
    if (!is_file($page)) {
      return new Aphront404Response();
    }
    require_once $page;
    $html = roadmap_board_html(
      json_encode($graph),
      false);

    return id(new RoadmapHTMLResponse())
      ->setFrameable(true)
      ->addHeader('X-Frame-Options', 'SAMEORIGIN')
      ->addHeader('Content-Security-Policy', "frame-ancestors 'self'")
      ->setContent($html);
  }

  private static function taskIdFromReferer(AphrontRequest $request) {
    $referer = (string)$request->getHTTPHeader('Referer');
    if ($referer === '') {
      return 0;
    }
    $path = parse_url($referer, PHP_URL_PATH);
    if (!is_string($path)) {
      return 0;
    }
    $m = array();
    if (preg_match('/^\/T([1-9]\d*)(?:\/|$)/', $path, $m)) {
      return (int)$m[1];
    }
    return 0;
  }

  private static function previewOrRedirectHTML() {
    $js_path = RoadmapApplication::libPath('roadmap.js');
    $js_v = is_file($js_path) ? (int)filemtime($js_path) : 1;
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Roadmap</title>'
      .'<style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;'
      .'background:#f3f5f8;color:#64748b;font:14px/1.4 "Segoe UI",system-ui,sans-serif;}</style></head><body>'
      .'<div id="rm-msg">RoadmapPhabricatorRender (saves and renders on this task).</div>'
      .'<script type="application/json" id="roadmap-data">{"mode":"resolve"}</script>'
      .'<script src="/roadmap/asset/app.js?v='.$js_v.'"></script></body></html>';
  }

}
