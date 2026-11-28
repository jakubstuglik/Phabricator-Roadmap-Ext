<?php

/**
 * Phabricator's own dialog for adding a roadmap task.
 * Opened with JX.Workflow from the graph, not a browser prompt.
 */
final class RoadmapCreateDialogController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $root_id = $request->getInt('root');
    $anchor_id = $request->getInt('anchor');
    $release = $request->getStr('release');

    $root = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array($root_id))
      ->executeOne();
    if (!$root) {
      return new Aphront404Response();
    }

    $errors = array();
    if ($request->isFormPost()) {
      $title = trim($request->getStr('title'));
      $release = $request->getStr('release');
      $fibonacci = $request->getInt('fibonacci');
      if ($title === '') {
        $errors[] = pht('A title is required.');
      } else {
        RoadmapGraph::create(
          $viewer,
          $root_id,
          $title,
          $anchor_id ? $anchor_id : null,
          $release !== '' ? $release : null,
          $fibonacci ? $fibonacci : null);
        return id(new AphrontReloadResponse())->setURI($root->getURI());
      }
    }

    $release_options = array('' => pht('Unplanned'));
    foreach (RoadmapGraph::releaseProjects(
      $viewer,
      RoadmapGraph::releasePatternFor($viewer, $root_id)) as $row) {
      $label = $row['name'];
      if (!empty($row['capacity'])) {
        $label .= ' · '.$row['capacity'].' days';
      }
      $release_options[$row['name']] = $label;
    }

    $fib_options = array('' => pht('None'));
    foreach (array(1, 2, 3, 5, 8, 13, 21) as $days) {
      $fib_options[(string)$days] = pht('%s days', $days);
    }

    $form = id(new AphrontFormView())
      ->setUser($viewer)
      ->appendChild(
        id(new AphrontFormTextControl())
          ->setLabel(pht('Title'))
          ->setName('title')
          ->setValue($request->getStr('title')))
      ->appendChild(
        id(new AphrontFormSelectControl())
          ->setLabel(pht('Release'))
          ->setName('release')
          ->setValue($release)
          ->setOptions($release_options))
      ->appendChild(
        id(new AphrontFormSelectControl())
          ->setLabel(pht('Fibonacci days'))
          ->setName('fibonacci')
          ->setValue($request->getInt('fibonacci') ? (string)$request->getInt('fibonacci') : '')
          ->setOptions($fib_options));

    return $this->newDialog()
      ->setTitle(pht('Add Task'))
      ->setWidth(AphrontDialogView::WIDTH_FORM)
      ->setErrors($errors)
      ->addHiddenInput('root', $root_id)
      ->addHiddenInput('anchor', $anchor_id)
      ->appendForm($form)
      ->addSubmitButton(pht('Create Task'))
      ->addCancelButton($root->getURI());
  }

}
