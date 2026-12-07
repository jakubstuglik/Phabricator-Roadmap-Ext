<?php

final class RoadmapConfigOptions
  extends PhabricatorApplicationConfigOptions {

  public function getKey() {
    return 'roadmap';
  }

  public function getName() {
    return pht('Roadmap');
  }

  public function getDescription() {
    return pht('Configure the Maniphest Roadmap board.');
  }

  public function getIcon() {
    return 'fa-road';
  }

  public function getGroup() {
    return 'apps';
  }

  public function getOptions() {
    return array(
      $this->newOption('roadmap.release-pattern', 'string', 'Sprint-*')
        ->setLocked(false)
        ->setSummary(pht('Default pattern matching project tags that represent releases.'))
        ->setDescription(
          pht(
            "Default pattern used to identify release project tags when a roadmap ".
            "task does not specify `releases:...` on its `RoadmapPhabricatorRender` line.\n\n".
            "Supports simple wildcards (`*` = one or more characters, `#` = digits, ".
            "`?` = single character), comma-separated lists (e.g. `2.100,2.120,2.140`), ".
            "or a slash-delimited regex (e.g. `/^2\\.\\d+$/`)."))
        ->addExample('Sprint-*', pht('Default: Sprint-1, Sprint-2, Sprint-2026-Q1'))
        ->addExample('2.#', pht('Numeric 2.xxx releases: 2.100, 2.120, 2.130'))
        ->addExample('2.100,2.120,2.140', pht('Explicit list of release tags')),
      $this->newOption('roadmap.days-field', 'string', '')
        ->setLocked(false)
        ->setSummary(pht('Default Maniphest custom field key for effort days.'))
        ->setDescription(
          pht(
            "Optional default Maniphest custom field key used for task effort days ".
            "when a roadmap task does not specify `days:...` on its trigger line. ".
            "Leave empty to auto-detect the custom field whose key or name contains ".
            "`fibonacci`."))
        ->addExample('roadmap.fibonacci', pht('Use the roadmap.fibonacci custom field')),
      $this->newOption('roadmap.roadmap-tags', 'string', '')
        ->setLocked(false)
        ->setSummary(pht('Optional project tags that render tasks as Roadmaps without description triggers.'))
        ->setDescription(
          pht(
            "Comma-separated list of Phabricator project tag names or globs ".
            "(case-insensitive; supports `*`, `#`, `?`). Tasks carrying any ".
            "matching project tag automatically receive the ROADMAP badge on ".
            "boards AND render their inline Roadmap board on /T<id> without ".
            "needing a `RoadmapPhabricatorRender` line in the description."))
        ->addExample('Roadmap, Epic', pht('Render tasks tagged Roadmap or Epic as roadmaps'))
        ->addExample('Epic-*, Milestone-*', pht('Match tag groups using wildcards')),
      $this->newOption('roadmap.done-statuses', 'string', '')
        ->setLocked(false)
        ->setSummary(pht('Optional open task statuses treated as done for roadmap planning (e.g. todeploy).'))
        ->setDescription(
          pht(
            "Comma-separated list of Maniphest status keys or display names ".
            "(case-insensitive, e.g. `todeploy, qa`) that are technically open ".
            "in Phabricator but represent completed dev work for roadmap planning.\n\n".
            "Matching tasks render dimmed without strikethrough, stay visible under ".
            "`Open only`, count toward done progress, and are excluded from spillover ".
            "risks and `Move to <current>` carryover."))
        ->addExample('todeploy', pht('Treat Todeploy tasks as done for planning'))
        ->addExample('todeploy, qa', pht('Treat Todeploy and QA statuses as done for planning')),
    );
  }

}
