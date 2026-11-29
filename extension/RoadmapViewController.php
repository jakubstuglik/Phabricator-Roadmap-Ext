<?php

final class RoadmapViewController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $id = (int)$request->getURIData('id');
    $pattern = $request->getStr('pattern');
    $days = $request->getStr('days');
    $pattern = ($pattern !== '') ? $pattern : null;
    $days = ($days !== '') ? $days : null;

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

}
