<?php

/**
 * Wraps Phabricator's native ManiphestEditEngine so "Add task" / "Add subtask"
 * opens the full Phabricator Create Task dialog (with all standard and custom
 * fields prefilled with parent and release tag) while keeping the user on the
 * roadmap page after creation.
 */
final class RoadmapCreateDialogController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $response = id(new ManiphestEditEngine())
      ->setController($this)
      ->buildResponse();

    if ($response instanceof AphrontRedirectResponse) {
      $uri = (string)$response->getURI();
      $created_id = 0;
      $m = array();
      if (preg_match('/\/T(\d+)/', $uri, $m)) {
        $created_id = (int)$m[1];
      }
      if ($request->isAjax()) {
        return id(new AphrontAjaxResponse())
          ->setContent(array(
            'createdId' => $created_id,
            'uri' => $uri,
          ));
      }
      $root_id = $request->getInt('root');
      if ($root_id > 0) {
        return id(new AphrontRedirectResponse())->setURI('/T'.$root_id);
      }
    }

    return $response;
  }

}
