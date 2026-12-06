<?php

/**
 * Zero-storage ManiphestCustomField that automatically renders an inline
 * Roadmap board on /T<id> whenever the task carries a project tag matching
 * `roadmap.roadmap-tags` (and does not already have a RoadmapPhabricatorRender
 * line in its description).
 *
 * Zero database migrations and zero edits to core Phabricator files.
 * PHP 5.6 strict compatibility.
 */
final class RoadmapTagTaskField
  extends ManiphestCustomField {

  public function getFieldKey() {
    return 'roadmap:tag-embed';
  }

  public function getFieldName() {
    return pht('Roadmap');
  }

  public function getFieldDescription() {
    return pht(
      'Automatically renders an inline Roadmap board on tasks tagged with '.
      'a configured roadmap.roadmap-tags project tag.');
  }

  public function shouldUseStorage() {
    return false;
  }

  public function shouldAppearInPropertyView() {
    return true;
  }

  public function getStyleForPropertyView() {
    return 'block';
  }

  public function renderPropertyViewLabel() {
    return null;
  }

  public function renderPropertyViewValue(array $handles) {
    $raw_tags = PhabricatorEnv::getEnvConfig('roadmap.roadmap-tags');
    if (!is_string($raw_tags) || trim($raw_tags) === '') {
      return null;
    }

    RoadmapGraph::triggerLib();
    $patterns = roadmap_parse_tag_patterns($raw_tags);
    if (!$patterns) {
      return null;
    }

    $task = $this->getObject();
    if (!($task instanceof ManiphestTask) || !$task->getID()) {
      return null;
    }

    // Avoid double-rendering when the task description already contains
    // a RoadmapPhabricatorRender trigger line.
    if (roadmap_has_trigger((string)$task->getDescription())) {
      return null;
    }

    $viewer = $this->getViewer();
    if (!$viewer) {
      return null;
    }

    $project_phids = PhabricatorEdgeQuery::loadDestinationPHIDs(
      $task->getPHID(),
      PhabricatorProjectObjectHasProjectEdgeType::EDGECONST);
    if (!$project_phids) {
      return null;
    }

    $projects = id(new PhabricatorProjectQuery())
      ->setViewer($viewer)
      ->withPHIDs($project_phids)
      ->execute();

    $matched = false;
    foreach ($projects as $project) {
      if (roadmap_is_roadmap_tag($project->getName(), $patterns)) {
        $matched = true;
        break;
      }
    }
    if (!$matched) {
      return null;
    }

    return RoadmapRemarkupBlockRule::renderEmbed(
      (int)$task->getID(),
      array(),
      true,
      array('data-roadmap-source' => 'tag'));
  }

}
