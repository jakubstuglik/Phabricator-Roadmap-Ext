<?php

final class RoadmapApplication extends PhabricatorApplication {

  public function getName() {
    return 'Roadmap';
  }

  public function getBaseURI() {
    return '/roadmap/';
  }

  public function getShortDescription() {
    return pht('Release graph for a task and its subtasks.');
  }

  public function getIcon() {
    return 'fa-road';
  }

  public function isLaunchable() {
    return false;
  }

  public function isUnlisted() {
    return true;
  }

  public function getRoutes() {
    return array(
      '/roadmap/' => array(
        'embed/(?P<id>[1-9]\d*)/' => 'RoadmapViewController',
        'asset/(?P<name>app\.js|app\.css)' => 'RoadmapAssetController',
        'api/(?P<id>[1-9]\d*)/' => 'RoadmapAPIController',
        'dialog/create/' => 'RoadmapCreateDialogController',
        'dialog/capacity/' => 'RoadmapCapacityDialogController',
        'dialog/release/' => 'RoadmapReleaseDialogController',
        '(?P<id>[1-9]\d*)/' => 'RoadmapViewController',
      ),
    );
  }

}
