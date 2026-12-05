<?php

/**
 * Adds a "Roadmap View" button in Phabricator's top navigation bar when
 * viewing any Project Workboard (/project/board/<id>/) or Project overview.
 * Zero edits to core Phabricator files.
 */
final class RoadmapWorkboardMenuBarExtension
  extends PhabricatorMainMenuBarExtension {

  const MAINMENUBARKEY = 'roadmap-workboard';

  public function isExtensionEnabledForViewer(PhabricatorUser $viewer) {
    return true;
  }

  public function getExtensionOrder() {
    return 1050;
  }

  public function buildMainMenus() {
    $controller = $this->getController();
    if (!$controller) {
      return array();
    }
    $request = $controller->getRequest();
    if (!$request) {
      return array();
    }
    $path = (string)$request->getPath();
    $m = array();
    if (!preg_match('/^\/project\/(?:board|view)\/([1-9]\d*)(?:\/|$)/', $path, $m)) {
      return array();
    }
    $project_id = (int)$m[1];

    $icon = id(new PHUIIconView())
      ->setIcon('fa-road')
      ->setStyle('color: #1d4e89; margin-right: 6px;');

    $btn = phutil_tag(
      'a',
      array(
        'href' => '/roadmap/board/'.$project_id.'/',
        'class' => 'rm-nav-roadmap-btn',
        'title' => pht('Open Roadmap View for this workboard'),
        'style' => 'display:inline-flex;align-items:center;padding:4px 11px;'
          .'margin:7px 8px 0 0;border-radius:6px;background:rgba(255,255,255,0.95);'
          .'color:#1d4e89;border:1px solid rgba(15,23,42,0.22);font-size:12px;'
          .'font-weight:700;line-height:1.4;text-decoration:none;'
          .'box-shadow:0 1px 2px rgba(0,0,0,0.22);vertical-align:top;',
      ),
      array(
        $icon,
        pht('Roadmap View'),
      ));

    return array($btn);
  }

}
