<?php

final class RoadmapAssetController extends PhabricatorController {

  public function handleRequest(AphrontRequest $request) {
    $name = $request->getURIData('name');
    $map = array(
      'app.js' => array(RoadmapApplication::libPath('roadmap.js'), 'text/javascript; charset=UTF-8'),
      'app.css' => array(RoadmapApplication::libPath('roadmap.css'), 'text/css; charset=UTF-8'),
    );
    if (empty($map[$name]) || !is_file($map[$name][0])) {
      return new Aphront404Response();
    }
    return id(new AphrontFileResponse())
      ->setMimeType($map[$name][1])
      ->setCacheDurationInSeconds(86400 * 30)
      ->setContent(file_get_contents($map[$name][0]));
  }

}
