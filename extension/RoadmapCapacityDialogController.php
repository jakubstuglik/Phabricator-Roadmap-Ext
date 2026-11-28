<?php

final class RoadmapCapacityDialogController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $root_id = $request->getInt('root');
    $release = $request->getStr('release');
    $root = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array($root_id))
      ->executeOne();
    if (!$root || $release === '') {
      return new Aphront404Response();
    }

    $pattern = RoadmapGraph::releasePatternFor($viewer, $root_id);
    $current = null;
    foreach (RoadmapGraph::releaseProjects($viewer, $pattern) as $row) {
      if ($row['name'] === $release) {
        $current = $row['capacity'];
      }
    }

    $errors = array();
    if ($request->isFormPost()) {
      $days = $request->getInt('days');
      if ($days < 1) {
        $errors[] = pht('Choose a number of Fibonacci days.');
      } else {
        RoadmapGraph::setReleaseCapacity($viewer, $release, $days, $pattern);
        return id(new AphrontReloadResponse())->setURI($root->getURI());
      }
    }

    $options = array();
    foreach (array(1, 2, 3, 5, 8, 13, 21, 34, 55) as $days) {
      $options[(string)$days] = pht('%s days', $days);
    }
    $selected = $current ? (string)$current : '13';

    $form = id(new AphrontFormView())
      ->setUser($viewer)
      ->appendChild(
        id(new AphrontFormSelectControl())
          ->setLabel(pht('Fibonacci days'))
          ->setName('days')
          ->setValue($selected)
          ->setOptions($options));

    return $this->newDialog()
      ->setTitle(pht('Release %s', $release))
      ->setWidth(AphrontDialogView::WIDTH_FORM)
      ->setErrors($errors)
      ->addHiddenInput('root', $root_id)
      ->addHiddenInput('release', $release)
      ->appendForm($form)
      ->addSubmitButton(pht('Save'))
      ->addCancelButton($root->getURI());
  }

}
