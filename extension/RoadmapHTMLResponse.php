<?php

final class RoadmapHTMLResponse extends AphrontHTMLResponse {

  private $content;

  public function setContent($content) {
    $this->content = $content;
    return $this;
  }

  public function buildResponseString() {
    return (string)$this->content;
  }

}
