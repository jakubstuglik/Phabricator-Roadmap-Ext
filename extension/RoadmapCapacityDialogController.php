<?php

final class RoadmapCapacityDialogController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $root_id = $request->getInt('root');
    $release = $request->getStr('release');
    $pattern_override = $request->getStr('pattern');
    $pattern_override = ($pattern_override !== '') ? $pattern_override : null;

    $root = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array($root_id))
      ->executeOne();
    if (!$root || $release === '') {
      return new Aphront404Response();
    }

    $pattern = RoadmapGraph::releasePatternFor($viewer, $root_id, $pattern_override);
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
        $errors[] = pht('Choose a number of days.');
      } else {
        RoadmapGraph::setReleaseCapacity($viewer, $release, $days, $pattern);
        if ($request->isAjax()) {
          return id(new AphrontAjaxResponse())
            ->setContent(array('release' => $release, 'days' => (int)$days));
        }
        return id(new AphrontReloadResponse())->setURI($root->getURI());
      }
    }

    $choices = array(1, 2, 3, 5, 8, 13, 21, 34, 55);
    if ($current && !in_array((int)$current, $choices, true)) {
      $choices[] = (int)$current;
      sort($choices, SORT_NUMERIC);
    }
    $options = array();
    foreach ($choices as $days) {
      $options[(string)$days] = pht('%s days', $days);
    }
    $selected = $current ? (string)$current : '13';

    $label = RoadmapGraph::daysFieldLabel($viewer, $root_id);
    $form = id(new AphrontFormView())
      ->setUser($viewer)
      ->appendChild(
        id(new AphrontFormSelectControl())
          ->setLabel($label)
          ->setName('days')
          ->setValue($selected)
          ->setOptions($options));

    $dialog = $this->newDialog()
      ->setTitle(pht('Release %s', $release))
      ->setWidth(AphrontDialogView::WIDTH_FORM)
      ->setErrors($errors)
      ->addHiddenInput('root', $root_id)
      ->addHiddenInput('release', $release);
    if ($pattern_override !== null) {
      $dialog->addHiddenInput('pattern', $pattern_override);
    }
    return $dialog
      ->appendForm($form)
      ->addSubmitButton(pht('Save'))
      ->addCancelButton($root->getURI());
  }

}
