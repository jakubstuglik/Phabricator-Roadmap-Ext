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

  public static function libPath($name) {
    $name = ltrim((string)$name, '/');
    $local = dirname(__FILE__).'/roadmap-lib/'.$name;
    if (is_file($local)) {
      return $local;
    }
    $mounted = '/opt/roadmap-lib/'.$name;
    if (is_file($mounted)) {
      return $mounted;
    }
    return $local;
  }

  public function getRoutes() {
    return array(
      '/roadmap/' => array(
        'board/embed/(?P<id>[1-9]\d*)/' => 'RoadmapWorkboardViewController',
        'board/api/(?P<id>[1-9]\d*)/' => 'RoadmapWorkboardAPIController',
        'board/(?P<id>[1-9]\d*)/' => 'RoadmapWorkboardViewController',
        'embed/(?P<id>0|[1-9]\d*)/' => 'RoadmapViewController',
        'asset/(?P<name>app\.js|app\.css)' => 'RoadmapAssetController',
        'api/(?P<id>[1-9]\d*)/' => 'RoadmapAPIController',
        'dialog/create/(?:form/(?P<formKey>[^/]+)/)?' => 'RoadmapCreateDialogController',
        'dialog/capacity/' => 'RoadmapCapacityDialogController',
        'dialog/days/' => 'RoadmapTaskDaysDialogController',
        '(?P<id>[1-9]\d*)/' => 'RoadmapViewController',
      ),
    );
  }

}
