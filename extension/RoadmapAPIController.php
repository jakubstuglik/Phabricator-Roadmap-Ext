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
            $days,
            (bool)idx($payload, 'withSubtasks', false));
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
        } else if ($action === 'taskDays') {
          $task_id = (int)idx($payload, 'taskId');
          $raw_days = idx($payload, 'days');
          $days_val = null;
          if ($raw_days !== null && $raw_days !== '') {
            $days_val = (int)$raw_days;
            if ($days_val < 1) {
              throw new Exception(pht('Choose a positive number of days or None.'));
            }
          }
          $days_field = RoadmapGraph::daysFieldFor($viewer, $id, $days);
          RoadmapGraph::setFibonacci($viewer, $task_id, $days_val, $days_field);
          $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
        } else if ($action === 'capacity') {
          $release = idx($payload, 'release');
          $cap_days = (int)idx($payload, 'days');
          if ($cap_days < 1) {
            throw new Exception(pht('Choose a positive number of days.'));
          }
          RoadmapGraph::setReleaseCapacity(
            $viewer,
            $release,
            $cap_days,
            RoadmapGraph::releasePatternFor($viewer, $id, $pattern));
          $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
        } else if ($action === 'carryover') {
          $graph = RoadmapGraph::carryover(
            $viewer,
            $id,
            idx($payload, 'fromRelease'),
            idx($payload, 'toRelease'),
            $pattern,
            $days);
        } else if ($action === 'bulk') {
          $graph = RoadmapGraph::bulk(
            $viewer,
            $id,
            $payload,
            $pattern,
            $days);
        } else if ($action === 'bulkUndo') {
          $graph = RoadmapGraph::bulkUndo(
            $viewer,
            $id,
            $payload,
            $pattern,
            $days);
        } else if ($action === 'commitBatch') {
          $graph = RoadmapGraph::commitBatch(
            $viewer,
            $id,
            $payload,
            $pattern,
            $days);
        } else if ($action === 'searchProjects') {
          $eff_pattern = RoadmapGraph::releasePatternFor($viewer, $id, $pattern);
          $projects = RoadmapGraph::searchProjects(
            $viewer,
            (string)idx($payload, 'query', ''),
            $eff_pattern);
          return $this->json(array('ok' => true, 'projects' => $projects));
        } else if ($action === 'setTags') {
          $eff_pattern = RoadmapGraph::releasePatternFor($viewer, $id, $pattern);
          RoadmapGraph::setTags(
            $viewer,
            (int)idx($payload, 'taskId'),
            is_array(idx($payload, 'addPhids')) ? $payload['addPhids'] : array(),
            is_array(idx($payload, 'removePhids')) ? $payload['removePhids'] : array(),
            $eff_pattern);
          $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
        } else if ($action === 'assign') {
          RoadmapGraph::assign(
            $viewer,
            (int)idx($payload, 'taskId'),
            idx($payload, 'ownerPHID'));
          $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
        } else if ($action === 'setStatus') {
          RoadmapGraph::setStatus(
            $viewer,
            (int)idx($payload, 'taskId'),
            idx($payload, 'status'));
          $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
        } else if ($action === 'setPriority') {
          RoadmapGraph::setPriority(
            $viewer,
            (int)idx($payload, 'taskId'),
            idx($payload, 'priority'));
          $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
        } else if ($action === 'markRoadmap') {
          $eff_pattern = RoadmapGraph::releasePatternFor($viewer, $id, $pattern);
          RoadmapGraph::markRoadmap(
            $viewer,
            (int)idx($payload, 'taskId'),
            $eff_pattern);
          $graph = RoadmapGraph::load($viewer, $id, $pattern, $days);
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
