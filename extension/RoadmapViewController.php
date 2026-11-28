<?php

final class RoadmapViewController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $id = (int)$request->getURIData('id');
    $graph = RoadmapGraph::load($viewer, $id);
    if (!$graph) {
      return new Aphront404Response();
    }
    $graph['mode'] = 'phabricator';
    $graph['api'] = '/roadmap/api/'.$id.'/';
    $graph['csrf'] = $viewer->getCSRFToken();
    $graph['conduit'] = null;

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
      ->setContent($html);
  }

}
