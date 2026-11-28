<?php

final class RoadmapReleaseDialogController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $root_id = $request->getInt('root');
    $task_id = $request->getInt('task');
    $root = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array($root_id))
      ->executeOne();
    $task = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array($task_id))
      ->needProjectPHIDs(true)
      ->executeOne();
    if (!$root || !$task) {
      return new Aphront404Response();
    }

    $releases = RoadmapGraph::releaseProjects(
      $viewer,
      RoadmapGraph::releasePatternFor($viewer, $root_id));
    usort($releases, array(__CLASS__, 'byName'));
    $by_phid = array();
    $allowed = array();
    foreach ($releases as $row) {
      $by_phid[$row['phid']] = $row['name'];
      $allowed[$row['name']] = true;
    }
    $current_names = array();
    foreach ($task->getProjectPHIDs() as $phid) {
      if (isset($by_phid[$phid])) {
        $current_names[] = $by_phid[$phid];
      }
    }
    usort($current_names, 'strnatcmp');
    $current = $current_names ? $current_names[0] : '';

    $errors = array();
    if ($request->isFormPost()) {
      $chosen = (string)$request->getStr('release');
      if ($chosen !== 'none' && empty($allowed[$chosen])) {
        $errors[] = pht('Choose a release.');
      } else {
        $next = $chosen === 'none' ? null : $chosen;
        if (($next ? $next : '') !== $current) {
          RoadmapGraph::move($viewer, $root_id, $task_id, $next);
        }
        return id(new AphrontReloadResponse())->setURI($root->getURI());
      }
    }

    $options = array('none' => pht('No release'));
    foreach ($releases as $row) {
      $options[$row['name']] = $row['name'];
    }

    $form = id(new AphrontFormView())
      ->setUser($viewer)
      ->appendChild(
        id(new AphrontFormSelectControl())
          ->setLabel(pht('Release'))
          ->setName('release')
          ->setValue($current ? $current : 'none')
          ->setOptions($options));

    return $this->newDialog()
      ->setTitle(pht('Set release for T%s', $task->getID()))
      ->setWidth(AphrontDialogView::WIDTH_FORM)
      ->setErrors($errors)
      ->addHiddenInput('root', $root_id)
      ->addHiddenInput('task', $task_id)
      ->appendForm($form)
      ->addSubmitButton(pht('Save'))
      ->addCancelButton($root->getURI());
  }

  public static function byName($a, $b) {
    return strnatcmp($a['name'], $b['name']);
  }

}
