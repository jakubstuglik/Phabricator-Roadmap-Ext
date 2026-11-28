<?php

final class RoadmapAPIController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $id = (int)$request->getURIData('id');
    try {
      if ($request->isHTTPPost()) {
        $payload = phutil_json_decode((string)file_get_contents('php://input'));
        $action = idx($payload, 'action');
        if ($action === 'place') {
          $release = idx($payload, 'release');
          $graph = RoadmapGraph::place(
            $viewer,
            $id,
            idx($payload, 'taskId'),
            idx($payload, 'parentId'),
            $release ? $release : null);
        } else if ($action === 'move') {
          $graph = RoadmapGraph::move(
            $viewer,
            $id,
            idx($payload, 'taskId'),
            idx($payload, 'release'));
        } else if ($action === 'create') {
          $graph = RoadmapGraph::create(
            $viewer,
            $id,
            (string)idx($payload, 'title'),
            idx($payload, 'anchorId'),
            idx($payload, 'release'),
            idx($payload, 'fibonacci'));
        } else if ($action === 'close') {
          $graph = RoadmapGraph::close(
            $viewer,
            $id,
            idx($payload, 'taskId'));
        } else if ($action === 'duplicate') {
          $graph = RoadmapGraph::duplicate(
            $viewer,
            $id,
            idx($payload, 'taskId'),
            idx($payload, 'intoId'));
        } else {
          $graph = null;
        }
        if (!$graph) {
          return $this->json(array('error' => pht('Unknown action.')));
        }
        return $this->json(array('ok' => true, 'graph' => $graph));
      }

      $graph = RoadmapGraph::load($viewer, $id);
      if (!$graph) {
        return new Aphront404Response();
      }
      return $this->json(array('ok' => true, 'graph' => $graph));
    } catch (Exception $ex) {
      return $this->json(array('error' => $ex->getMessage()));
    }
  }

  private function json(array $body) {
    return id(new AphrontJSONResponse())
      ->setAddJSONShield(false)
      ->setContent($body);
  }

}
