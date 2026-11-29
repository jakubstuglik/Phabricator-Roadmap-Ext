<?php

final class RoadmapAPIController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $id = (int)$request->getURIData('id');
    $pattern = $request->getStr('pattern');
    $days = $request->getStr('days');
    $pattern = ($pattern !== '') ? $pattern : null;
    $days = ($days !== '') ? $days : null;

    try {
      if ($request->isHTTPPost()) {
        try {
          $request->validateCSRF();
        } catch (AphrontMalformedRequestException $csrf_ex) {
          return $this->json(array('error' => pht('Invalid CSRF token.')), 403);
        }

        $payload = phutil_json_decode((string)file_get_contents('php://input'));
        if (!is_array($payload)) {
          return $this->json(array('error' => pht('Invalid JSON payload.')), 400);
        }
        $action = idx($payload, 'action');
        if ($action === 'place') {
          $release = idx($payload, 'release');
          $graph = RoadmapGraph::place(
            $viewer,
            $id,
            idx($payload, 'taskId'),
            idx($payload, 'parentId'),
            ($release !== null && $release !== '') ? $release : null,
            $pattern,
            $days);
        } else if ($action === 'move') {
          $release = idx($payload, 'release');
          $graph = RoadmapGraph::move(
            $viewer,
            $id,
            idx($payload, 'taskId'),
            ($release !== null && $release !== '') ? $release : null,
            $pattern,
            $days);
        } else if ($action === 'create') {
          $release = idx($payload, 'release');
          $graph = RoadmapGraph::create(
            $viewer,
            $id,
            (string)idx($payload, 'title'),
            idx($payload, 'anchorId'),
            ($release !== null && $release !== '') ? $release : null,
            idx($payload, 'fibonacci'),
            $pattern,
            $days);
        } else if ($action === 'close') {
          $graph = RoadmapGraph::close(
            $viewer,
            $id,
            idx($payload, 'taskId'),
            $pattern,
            $days);
        } else {
          $graph = null;
        }
        if (!$graph) {
          return $this->json(array('error' => pht('Unknown action.')), 400);
        }
        return $this->json(array('ok' => true, 'graph' => $graph));
      }

      $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
      if (!$graph) {
        return new Aphront404Response();
      }
      return $this->json(array('ok' => true, 'graph' => $graph));
    } catch (Exception $ex) {
      return $this->json(array('error' => $ex->getMessage()), 400);
    }
  }

  private function json(array $body, $status = 200) {
    return id(new AphrontJSONResponse())
      ->setHTTPResponseCode($status)
      ->setAddJSONShield(false)
      ->setContent($body);
  }

}
