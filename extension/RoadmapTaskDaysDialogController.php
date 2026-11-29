<?php

final class RoadmapTaskDaysDialogController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $viewer = $this->getViewer();
    $root_id = $request->getInt('root');
    $task_id = $request->getInt('task');
    $days_override = $request->getStr('days');
    $days_override = ($days_override !== '') ? $days_override : null;

    $root = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array($root_id))
      ->executeOne();
    $task = id(new ManiphestTaskQuery())
      ->setViewer($viewer)
      ->withIDs(array($task_id))
      ->executeOne();
    if (!$root || !$task) {
      return new Aphront404Response();
    }

    $days_field = RoadmapGraph::daysFieldFor($viewer, $root_id, $days_override);
    $label = RoadmapGraph::daysFieldLabel($viewer, $root_id, $days_override);
    $current = RoadmapGraph::taskFibonacci($task, $days_field);

    $errors = array();
    if ($request->isFormPost()) {
      $raw = trim($request->getStr('value'));
      if ($raw === '') {
        RoadmapGraph::setFibonacci($viewer, $task_id, null, $days_field);
      } else {
        $val = (int)$raw;
        if ($val < 1) {
          $errors[] = pht('Choose a positive number of days or None.');
        } else {
          RoadmapGraph::setFibonacci($viewer, $task_id, $val, $days_field);
        }
      }
      if (!$errors) {
        if ($request->isAjax()) {
          return id(new AphrontAjaxResponse())
            ->setContent(array('taskId' => (int)$task_id));
        }
        return id(new AphrontReloadResponse())->setURI($root->getURI());
      }
    }

    $choices = array(1, 2, 3, 5, 8, 13, 21, 34, 55);
    if ($current && !in_array((int)$current, $choices, true)) {
      $choices[] = (int)$current;
      sort($choices, SORT_NUMERIC);
    }
    $options = array('' => pht('None'));
    foreach ($choices as $d) {
      $options[(string)$d] = pht('%s days', $d);
    }
    $selected = $current ? (string)$current : '';

    $form = id(new AphrontFormView())
      ->setUser($viewer)
      ->appendChild(
        id(new AphrontFormSelectControl())
          ->setLabel($label)
          ->setName('value')
          ->setValue($selected)
          ->setOptions($options));

    $dialog = $this->newDialog()
      ->setTitle(pht('T%s · %s', $task->getID(), $label))
      ->setWidth(AphrontDialogView::WIDTH_FORM)
      ->setErrors($errors)
      ->addHiddenInput('root', $root_id)
      ->addHiddenInput('task', $task_id);
    if ($days_override !== null) {
      $dialog->addHiddenInput('days', $days_override);
    }
    return $dialog
      ->appendForm($form)
      ->addSubmitButton(pht('Save'))
      ->addCancelButton($root->getURI());
  }

}
