<?php

final class RoadmapWorkboardAPIController extends PhabricatorController {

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

        $eff_pattern = idx($payload, 'pattern');
        if ($eff_pattern !== null && $eff_pattern !== '') {
          $pattern = (string)$eff_pattern;
        }
        $load_options = array(
          'closedReleases' => is_array(idx($payload, 'closedReleases')) ? $payload['closedReleases'] : array(),
          'closedColumns' => is_array(idx($payload, 'closedColumns')) ? $payload['closedColumns'] : array(),
          'visibleReleases' => is_array(idx($payload, 'visibleReleases')) ? $payload['visibleReleases'] : array(),
        );

        $action = idx($payload, 'action');
        $created_id = null;

        if ($action === 'reload') {
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
        } else if ($action === 'place') {
          $release = idx($payload, 'release');
          $graph = RoadmapWorkboardGraph::place(
            $viewer,
            $id,
            idx($payload, 'taskId'),
            idx($payload, 'parentId', 0),
            ($release !== null && $release !== '') ? $release : null,
            $pattern,
            $days,
            (bool)idx($payload, 'withSubtasks', false),
            $load_options);
        } else if ($action === 'move') {
          $release = idx($payload, 'release');
          $graph = RoadmapWorkboardGraph::move(
            $viewer,
            $id,
            idx($payload, 'taskId'),
            ($release !== null && $release !== '') ? $release : null,
            $pattern,
            $days,
            $load_options);
        } else if ($action === 'assign') {
          RoadmapGraph::assign(
            $viewer,
            (int)idx($payload, 'taskId'),
            idx($payload, 'ownerPHID'));
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
        } else if ($action === 'setStatus') {
          RoadmapGraph::setStatus(
            $viewer,
            (int)idx($payload, 'taskId'),
            idx($payload, 'status'));
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
        } else if ($action === 'setPriority') {
          RoadmapGraph::setPriority(
            $viewer,
            (int)idx($payload, 'taskId'),
            idx($payload, 'priority'));
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
        } else if ($action === 'bulk') {
          $graph = RoadmapWorkboardGraph::bulk(
            $viewer,
            $id,
            $payload,
            $pattern,
            $days,
            $load_options);
        } else if ($action === 'bulkUndo') {
          $graph = RoadmapWorkboardGraph::bulkUndo(
            $viewer,
            $id,
            $payload,
            $pattern,
            $days,
            $load_options);
        } else if ($action === 'commitBatch') {
          $graph = RoadmapWorkboardGraph::commitBatch(
            $viewer,
            $id,
            $payload,
            $pattern,
            $days,
            $load_options);
        } else if ($action === 'searchProjects') {
          $use_pat = $pattern;
          if ($use_pat === null || $use_pat === '') {
            $use_pat = RoadmapGraph::defaultReleasePattern();
          }
          $projects = RoadmapGraph::searchProjects(
            $viewer,
            (string)idx($payload, 'query', ''),
            $use_pat);
          return $this->json(array('ok' => true, 'projects' => $projects));
        } else if ($action === 'setTags') {
          $use_pat = $pattern;
          if ($use_pat === null || $use_pat === '') {
            $cur = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
            $use_pat = ($cur && !empty($cur['pattern'])) ? $cur['pattern'] : RoadmapGraph::defaultReleasePattern();
          }
          RoadmapGraph::setTags(
            $viewer,
            (int)idx($payload, 'taskId'),
            is_array(idx($payload, 'addPhids')) ? $payload['addPhids'] : array(),
            is_array(idx($payload, 'removePhids')) ? $payload['removePhids'] : array(),
            $use_pat);
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $use_pat, $days, $load_options);
        } else if ($action === 'setColumn') {
          RoadmapGraph::setColumn(
            $viewer,
            (int)idx($payload, 'taskId'),
            idx($payload, 'columnPHID'));
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
        } else if ($action === 'markRoadmap') {
          $cur = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
          $use_pat = $cur ? $cur['pattern'] : $pattern;
          RoadmapGraph::markRoadmap($viewer, (int)idx($payload, 'taskId'), $use_pat);
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $use_pat, $days, $load_options);
        } else if ($action === 'create') {
          $res = RoadmapWorkboardGraph::createTask(
            $viewer,
            $id,
            $payload,
            $pattern,
            $days,
            $load_options);
          $created_id = $res['createdId'];
          $graph = $res['graph'];
        } else if ($action === 'close') {
          $tid = (int)idx($payload, 'taskId');
          $task = RoadmapGraph::needTask($viewer, $tid);
          RoadmapGraph::apply($viewer, $task, array(
            id(new ManiphestTransaction())
              ->setTransactionType(ManiphestTaskStatusTransaction::TRANSACTIONTYPE)
              ->setNewValue('resolved'),
          ));
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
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
          $days_field = RoadmapGraph::daysFieldFor($viewer, 0, $days);
          RoadmapGraph::setFibonacci($viewer, $task_id, $days_val, $days_field);
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
        } else if ($action === 'capacity') {
          $cur = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
          $use_pat = $cur ? $cur['pattern'] : $pattern;
          $cap_days = (int)idx($payload, 'days');
          if ($cap_days < 1) {
            throw new Exception(pht('Choose a positive number of days.'));
          }
          RoadmapGraph::setReleaseCapacity(
            $viewer,
            idx($payload, 'release'),
            $cap_days,
            $use_pat);
          $graph = RoadmapWorkboardGraph::load($viewer, $id, $use_pat, $days, $load_options);
        } else if ($action === 'carryover') {
          $graph = RoadmapWorkboardGraph::carryover(
            $viewer,
            $id,
            idx($payload, 'fromRelease'),
            idx($payload, 'toRelease'),
            $pattern,
            $days,
            $load_options);
        } else {
          $graph = null;
        }

        if (!$graph) {
          return $this->json(array('error' => pht('Unknown action.')), 400);
        }
        $body = array('ok' => true, 'graph' => $graph);
        if ($created_id) {
          $body['createdId'] = $created_id;
        }
        return $this->json($body);
      }

      $closed_releases_raw = trim($request->getStr('closedReleases'));
      $closed_columns_raw = trim($request->getStr('closedColumns'));
      $load_options = array(
        'closedReleases' => ($closed_releases_raw !== '') ? explode(',', $closed_releases_raw) : array(),
        'closedColumns' => ($closed_columns_raw !== '') ? explode(',', $closed_columns_raw) : array(),
      );
      $graph = RoadmapWorkboardGraph::load($viewer, $id, $pattern, $days, $load_options);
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
