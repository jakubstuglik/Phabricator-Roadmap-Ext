/* global chrome */
(function () {
  "use strict";

  var SCRIPT_TOKEN = "wb-v3:" + (chrome.runtime && chrome.runtime.id ? chrome.runtime.id : "");
  if (window.__phabRoadmapExtToken === SCRIPT_TOKEN) {
    return;
  }
  window.__phabRoadmapExtToken = SCRIPT_TOKEN;
  window.__phabRoadmapExtLoaded = true;

  var taskMatch = window.location.pathname.match(/^\/T([1-9]\d*)(?:\/|$)/);
  var boardMatch = window.location.pathname.match(/^\/project\/(?:board|view)\/([1-9]\d*)(?:\/|$)/);
  if (!taskMatch && !boardMatch) {
    return;
  }
  var PAGE_TASK_ID = taskMatch ? parseInt(taskMatch[1], 10) : 0;
  var PAGE_BOARD_ID = boardMatch ? parseInt(boardMatch[1], 10) : 0;
  var IS_WORKBOARD = PAGE_BOARD_ID > 0;
  var IS_PROJECT_VIEW = /^\/project\/view\/[1-9]\d*(?:\/|$)/.test(window.location.pathname);
  var EXT_ORIGIN = chrome.runtime.getURL("").replace(/\/+$/, "");

  function hasRoadmapHash() {
    return /^#roadmap(?:$|[?&/])/i.test(window.location.hash || "");
  }

  function clearRoadmapHash() {
    if (hasRoadmapHash() && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  var state = {
    config: null,
    serverRendered: false,
    trigger: null,
    triggerNode: null,
    active: false,
    frame: null,
    boardBtn: null,
    styleEl: null,
    timelineFolded: false
  };

  function hasServerRoadmapFrame() {
    var frames = document.querySelectorAll("iframe.roadmap-frame");
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].getAttribute("data-rm-chrome-ext") !== "1") {
        return true;
      }
    }
    return false;
  }

  function parseTriggerLineSimple(line) {
    var trimmed = String(line || "").trim();
    var m = trimmed.match(/^RoadmapPhabricatorRender(?:\s+(.*))?$/);
    if (!m) {
      return null;
    }
    var rest = m[1] ? m[1].trim() : "";
    var out = { task: 0, pattern: null, days: null };
    if (!rest) {
      return out;
    }
    var parts = rest.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
    for (var i = 0; i < parts.length; i++) {
      var tok = parts[i].replace(/^["']|["']$/g, "");
      var tm = tok.match(/^T([1-9]\d*)$/);
      if (tm && !out.task) {
        out.task = parseInt(tm[1], 10);
        continue;
      }
      if (/^releases?:/i.test(tok) && !out.pattern) {
        out.pattern = tok.slice(tok.indexOf(":") + 1).replace(/^["']|["']$/g, "").trim();
        continue;
      }
      if (/^days:/i.test(tok) && !out.days) {
        out.days = tok.slice(tok.indexOf(":") + 1).trim();
        continue;
      }
      if (tok.charAt(0) === "/" && !out.pattern) {
        out.pattern = tok;
        continue;
      }
    }
    return out;
  }

  function detectDescriptionTrigger() {
    var desc = document.querySelector(".phui-property-list-section .phabricator-remarkup");
    if (!desc) {
      return { trigger: null, node: null };
    }
    var blocks = desc.querySelectorAll("p, div, li");
    for (var i = 0; i < blocks.length; i++) {
      var el = blocks[i];
      if (el.children.length > 0 && el.tagName === "DIV") {
        continue;
      }
      var lines = (el.textContent || "").split(/\r\n|\r|\n/);
      for (var j = 0; j < lines.length; j++) {
        var parsed = parseTriggerLineSimple(lines[j]);
        if (parsed) {
          return { trigger: parsed, node: el };
        }
      }
    }
    var rawLines = (desc.textContent || "").split(/\r\n|\r|\n/);
    for (var k = 0; k < rawLines.length; k++) {
      var p2 = parseTriggerLineSimple(rawLines[k]);
      if (p2) {
        return { trigger: p2, node: null };
      }
    }
    return { trigger: null, node: null };
  }

  function injectHostStyles() {
    if (state.styleEl) {
      return;
    }
    var css = ""
      + "body.rm-chrome-active .phui-object-box:has(table.object-graph-table){display:none !important}"
      + "body.rm-chrome-workboard-active{overflow:hidden !important}"
      + ".rm-chrome-wb-btn{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;margin:2px 8px 2px 0;"
      + "border:1px solid #163d6b;border-radius:5px;background:#1d4e89;color:#fff;"
      + "font-size:12px;font-weight:700;cursor:pointer;line-height:1.4;text-decoration:none;vertical-align:middle;"
      + "box-shadow:0 1px 2px rgba(15,23,42,.18)}"
      + ".rm-chrome-wb-btn:hover{background:#163d6b;color:#fff}"
      + ".rm-chrome-wb-btn.is-active{background:#fff;color:#1d4e89;border-color:#1d4e89}"
      + ".rm-history-hidden{display:none !important}"
      + ".rm-history-shell{margin:6px 0}"
      + ".rm-history-toggle{display:inline-flex;align-items:center;gap:6px;margin-left:52px;padding:5px 11px;"
      + "border:1px solid #d5dce6;border-radius:6px;background:#f8f9fb;color:#4b5563;font-size:12px;font-weight:600;cursor:pointer}"
      + ".rm-history-toggle:hover{background:#eef1f6;color:#1f2937}"
      + ".rm-history-caret{display:inline-block;transition:transform .2s ease}"
      + ".rm-history-toggle.is-open .rm-history-caret{transform:rotate(90deg)}";
    var style = document.createElement("style");
    style.id = "rm-chrome-ext-styles";
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
    state.styleEl = style;
  }

  function foldMinorTimelineEvents() {
    if (state.timelineFolded) {
      return;
    }
    var timeline = document.querySelector(".phui-timeline-view");
    if (!timeline) {
      return;
    }
    if (timeline.querySelector(".rm-history-shell")) {
      state.timelineFolded = true;
      return;
    }
    var children = Array.prototype.slice.call(timeline.children);
    var run = [];
    var flush = function () {
      if (!run.length) {
        return;
      }
      var items = run.slice();
      run = [];
      var minorCount = 0;
      var i;
      for (i = 0; i < items.length; i++) {
        if (items[i].querySelector && items[i].querySelector(".phui-timeline-minor-event")) {
          minorCount++;
        }
      }
      if (!minorCount) {
        return;
      }
      var shell = document.createElement("div");
      shell.className = "rm-history-shell";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rm-history-toggle";
      var caret = document.createElement("span");
      caret.className = "rm-history-caret";
      caret.textContent = "\u25b8";
      var label = document.createElement("span");
      var closedText = "Show " + minorCount + " history " + (minorCount === 1 ? "update" : "updates");
      var openText = "Hide " + minorCount + " history " + (minorCount === 1 ? "update" : "updates");
      label.textContent = closedText;
      btn.appendChild(caret);
      btn.appendChild(label);
      shell.appendChild(btn);
      var open = false;
      for (i = 0; i < items.length; i++) {
        items[i].classList.add("rm-history-hidden");
      }
      btn.addEventListener("click", function () {
        open = !open;
        btn.classList.toggle("is-open", open);
        label.textContent = open ? openText : closedText;
        for (var j = 0; j < items.length; j++) {
          items[j].classList.toggle("rm-history-hidden", !open);
        }
      });
      timeline.insertBefore(shell, items[0]);
    };

    for (var idx = 0; idx < children.length; idx++) {
      var el = children[idx];
      if (el.classList.contains("phui-timeline-shell") && el.querySelector(".phui-timeline-minor-event")) {
        run.push(el);
      } else if (el.classList.contains("phui-timeline-spacer")) {
        if (run.length) {
          var nextEl = children[idx + 1];
          if (nextEl && nextEl.classList.contains("phui-timeline-shell")
              && nextEl.querySelector(".phui-timeline-minor-event")) {
            run.push(el);
          } else {
            flush();
          }
        }
      } else {
        flush();
      }
    }
    flush();
    state.timelineFolded = true;
  }

  function unfoldTimelineIfFolded() {
    var timeline = document.querySelector(".phui-timeline-view");
    if (!timeline) {
      return;
    }
    var shells = timeline.querySelectorAll(".rm-history-shell");
    for (var i = 0; i < shells.length; i++) {
      if (shells[i].parentNode) {
        shells[i].parentNode.removeChild(shells[i]);
      }
    }
    var hidden = timeline.querySelectorAll(".rm-history-hidden");
    for (var j = 0; j < hidden.length; j++) {
      hidden[j].classList.remove("rm-history-hidden");
    }
    state.timelineFolded = false;
  }

  function docFullscreenEl() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function applyEnlargedStyle(frame, pad) {
    frame.style.position = "fixed";
    frame.style.margin = "0";
    frame.style.zIndex = "9";
    frame.style.border = "0";
    frame.style.borderRadius = "12px";
    frame.style.background = "#e4e7ee";
    frame.style.boxShadow = "0 18px 60px rgba(20,24,33,.35)";
    frame.style.left = pad + "px";
    frame.style.top = pad + "px";
    frame.style.width = (window.innerWidth - pad * 2) + "px";
    frame.style.height = (window.innerHeight - pad * 2) + "px";
  }

  function notifyBoardHostState() {
    if (!state.frame || !state.frame.contentWindow) {
      return;
    }
    state.frame.contentWindow.postMessage({
      source: "rm-host",
      type: "hostState",
      enlarged: state.frame.getAttribute("data-enlarged") === "1",
      fullscreen: state.frame.getAttribute("data-fullscreen") === "1"
    }, EXT_ORIGIN);
  }

  function shrinkFrame() {
    var frame = state.frame;
    if (!frame || frame.getAttribute("data-enlarged") !== "1") {
      return;
    }
    var backdrop = document.getElementById("roadmap-enlarge-backdrop");
    var slot = document.getElementById("roadmap-frame-slot");
    if (backdrop) {
      backdrop.style.opacity = "0";
    }
    if (slot) {
      var back = slot.getBoundingClientRect();
      frame.style.left = back.left + "px";
      frame.style.top = back.top + "px";
      frame.style.width = back.width + "px";
      frame.style.height = slot.style.height || (back.height + "px");
    }
    window.setTimeout(function () {
      frame.setAttribute("style", frame.getAttribute("data-prev-style") || "");
      frame.setAttribute("data-enlarged", "0");
      if (slot && slot.parentNode) {
        slot.parentNode.removeChild(slot);
      }
      if (backdrop && backdrop.parentNode) {
        backdrop.parentNode.removeChild(backdrop);
      }
      notifyBoardHostState();
    }, 300);
  }

  function enlargeFrame() {
    var frame = state.frame;
    if (!frame) {
      return;
    }
    if (frame.getAttribute("data-fullscreen") === "1") {
      frame.setAttribute("data-prev-enlarged", "0");
      exitHostFullscreen();
      return;
    }
    if (frame.getAttribute("data-enlarged") === "1") {
      shrinkFrame();
      return;
    }
    var start = frame.getBoundingClientRect();
    var pad = 16;
    frame.setAttribute("data-prev-style", frame.getAttribute("style") || "");
    frame.setAttribute("data-enlarged", "1");
    var slot = document.createElement("div");
    slot.id = "roadmap-frame-slot";
    slot.style.height = start.height + "px";
    var backdrop = document.createElement("div");
    backdrop.id = "roadmap-enlarge-backdrop";
    backdrop.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;background:rgba(20,24,33,.45);z-index:8;opacity:0;transition:opacity .35s ease";
    backdrop.addEventListener("click", shrinkFrame);
    if (frame.parentNode) {
      frame.parentNode.insertBefore(slot, frame);
      frame.parentNode.insertBefore(backdrop, frame);
    }
    frame.style.position = "fixed";
    frame.style.margin = "0";
    frame.style.zIndex = "9";
    frame.style.border = "0";
    frame.style.borderRadius = "12px";
    frame.style.background = "#e4e7ee";
    frame.style.boxShadow = "0 18px 60px rgba(20,24,33,.35)";
    frame.style.transition = "none";
    frame.style.left = start.left + "px";
    frame.style.top = start.top + "px";
    frame.style.width = Math.max(start.width, 320) + "px";
    frame.style.height = Math.max(start.height, 240) + "px";
    frame.getBoundingClientRect();
    frame.style.transition = "left .35s cubic-bezier(.2,.75,.2,1), top .35s cubic-bezier(.2,.75,.2,1), width .35s cubic-bezier(.2,.75,.2,1), height .35s cubic-bezier(.2,.75,.2,1)";
    backdrop.style.opacity = "1";
    frame.style.left = pad + "px";
    frame.style.top = pad + "px";
    frame.style.width = (window.innerWidth - pad * 2) + "px";
    frame.style.height = (window.innerHeight - pad * 2) + "px";
    window.setTimeout(notifyBoardHostState, 360);
  }

  function restoreFromHostFullscreen() {
    var frame = state.frame;
    if (!frame || frame.getAttribute("data-fullscreen") !== "1") {
      notifyBoardHostState();
      return;
    }
    var wasEnlarged = frame.getAttribute("data-prev-enlarged") === "1"
      && frame.getAttribute("data-enlarged") === "1";
    frame.setAttribute("data-fullscreen", "0");
    frame.setAttribute("data-prev-enlarged", "0");
    var backdrop = document.getElementById("roadmap-enlarge-backdrop");
    var slot = document.getElementById("roadmap-frame-slot");
    if (wasEnlarged) {
      if (backdrop) {
        backdrop.style.display = "";
        backdrop.style.opacity = "1";
      }
      frame.style.transition = "none";
      applyEnlargedStyle(frame, 16);
    } else {
      frame.setAttribute("style", frame.getAttribute("data-prev-style") || "");
      frame.setAttribute("data-enlarged", "0");
      if (slot && slot.parentNode) {
        slot.parentNode.removeChild(slot);
      }
      if (backdrop && backdrop.parentNode) {
        backdrop.parentNode.removeChild(backdrop);
      }
    }
    window.setTimeout(notifyBoardHostState, 120);
  }

  function exitHostFullscreen() {
    var exitFn = document.exitFullscreen || document.webkitExitFullscreen;
    if (docFullscreenEl() && exitFn) {
      var res = exitFn.call(document);
      if (res && typeof res.catch === "function") {
        res.catch(restoreFromHostFullscreen);
      }
      return;
    }
    restoreFromHostFullscreen();
  }

  function toggleHostFullscreen() {
    var frame = state.frame;
    if (!frame) {
      return;
    }
    if (frame.getAttribute("data-fullscreen") === "1" || docFullscreenEl()) {
      exitHostFullscreen();
      return;
    }
    var wasEnlarged = frame.getAttribute("data-enlarged") === "1";
    frame.setAttribute("data-prev-enlarged", wasEnlarged ? "1" : "0");
    if (!wasEnlarged) {
      var start = frame.getBoundingClientRect();
      frame.setAttribute("data-prev-style", frame.getAttribute("style") || "");
      var slot = document.getElementById("roadmap-frame-slot");
      if (!slot && frame.parentNode) {
        slot = document.createElement("div");
        slot.id = "roadmap-frame-slot";
        slot.style.height = start.height + "px";
        frame.parentNode.insertBefore(slot, frame);
      }
    } else {
      var backdrop = document.getElementById("roadmap-enlarge-backdrop");
      if (backdrop) {
        backdrop.style.display = "none";
      }
    }
    frame.setAttribute("data-fullscreen", "1");
    frame.style.position = "fixed";
    frame.style.margin = "0";
    frame.style.left = "0px";
    frame.style.top = "0px";
    frame.style.width = "100vw";
    frame.style.height = "100vh";
    frame.style.border = "0";
    frame.style.borderRadius = "0";
    frame.style.boxShadow = "none";
    frame.style.background = "#e4e7ee";
    frame.style.zIndex = "9";
    frame.style.transition = "none";
    notifyBoardHostState();
    var root = document.documentElement;
    var req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (req) {
      var res = req.call(root);
      if (res && typeof res.catch === "function") {
        res.catch(restoreFromHostFullscreen);
      }
    }
  }

  document.addEventListener("fullscreenchange", function () {
    if (!docFullscreenEl() && state.frame && state.frame.getAttribute("data-fullscreen") === "1") {
      restoreFromHostFullscreen();
    } else {
      notifyBoardHostState();
    }
  });

  window.addEventListener("message", function (event) {
    if (event.origin !== EXT_ORIGIN) {
      return;
    }
    var data = event.data;
    if (!data || data.source !== "rm-board") {
      return;
    }
    if (data.type === "enlarge") {
      enlargeFrame();
    } else if (data.type === "shrink") {
      shrinkFrame();
    } else if (data.type === "toggleFullscreen") {
      toggleHostFullscreen();
    } else if (data.type === "closeWorkboardOverlay") {
      if (IS_WORKBOARD) {
        clearRoadmapHash();
        unmountRoadmap();
        chrome.runtime.sendMessage({
          type: "setBoardRender",
          origin: window.location.origin,
          boardId: PAGE_BOARD_ID,
          enabled: false
        });
      }
    }
  });

  function updateWorkboardButton() {
    if (!state.boardBtn) {
      return;
    }
    state.boardBtn.textContent = state.active
      ? (IS_PROJECT_VIEW ? "\u2190 Project" : "\u2190 Workboard")
      : "Roadmap View";
    state.boardBtn.classList.toggle("is-active", state.active);
  }

  function injectWorkboardButton() {
    if (!IS_WORKBOARD || state.boardBtn) {
      return;
    }
    injectHostStyles();
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "rm-chrome-workboard-btn";
    btn.className = "rm-chrome-wb-btn";
    btn.textContent = "Roadmap View";
    btn.addEventListener("click", function () {
      var next = !state.active;
      if (next) {
        mountWorkboardRoadmap();
      } else {
        clearRoadmapHash();
        unmountRoadmap();
      }
      chrome.runtime.sendMessage({
        type: "setBoardRender",
        origin: window.location.origin,
        boardId: PAGE_BOARD_ID,
        enabled: next
      });
    });

    var actions = document.querySelector(".phui-crumb-actions")
      || document.querySelector(".phui-header-action-links")
      || document.querySelector(".phui-crumbs-view");
    if (actions) {
      actions.insertBefore(btn, actions.firstChild);
    } else {
      btn.style.position = "fixed";
      btn.style.right = "16px";
      btn.style.top = "52px";
      btn.style.zIndex = "10";
      document.body.appendChild(btn);
    }
    state.boardBtn = btn;
    updateWorkboardButton();
  }

  function mountWorkboardRoadmap() {
    if (state.frame || !state.config || !IS_WORKBOARD) {
      return;
    }
    var qs = new URLSearchParams();
    qs.set("board", String(PAGE_BOARD_ID));
    qs.set("origin", window.location.origin);

    var menu = document.querySelector(".phabricator-main-menu");
    var topOffset = menu ? Math.max(40, Math.round(menu.getBoundingClientRect().bottom)) : 44;

    var frame = document.createElement("iframe");
    frame.className = "roadmap-frame";
    frame.setAttribute("data-rm-chrome-ext", "1");
    frame.setAttribute("data-rm-workboard", "1");
    frame.setAttribute("data-roadmap-own", "1");
    frame.title = "Workboard Roadmap";
    frame.allow = "fullscreen";
    frame.style.cssText = "position:fixed;left:0;top:" + topOffset + "px;width:100vw;height:calc(100vh - " + topOffset + "px);border:0;background:#e4e7ee;z-index:9;";
    frame.src = chrome.runtime.getURL("board.html") + "?" + qs.toString();

    document.body.appendChild(frame);
    state.frame = frame;
    state.active = true;
    injectHostStyles();
    document.body.classList.add("rm-chrome-workboard-active");
    updateWorkboardButton();
  }

  function mountRoadmap() {
    if (IS_WORKBOARD) {
      mountWorkboardRoadmap();
      return;
    }
    if (state.frame || state.serverRendered || !state.config) {
      return;
    }
    var targetTaskId = (state.trigger && state.trigger.task) ? state.trigger.task : PAGE_TASK_ID;
    var qs = new URLSearchParams();
    qs.set("task", String(targetTaskId));
    qs.set("origin", window.location.origin);
    if (state.trigger && state.trigger.pattern) {
      qs.set("triggerPattern", state.trigger.pattern);
    }
    if (state.trigger && state.trigger.days) {
      qs.set("triggerDays", state.trigger.days);
    }

    var frame = document.createElement("iframe");
    frame.className = "roadmap-frame";
    frame.setAttribute("data-rm-chrome-ext", "1");
    frame.setAttribute("data-roadmap-own", "1");
    frame.title = "Roadmap";
    frame.allow = "fullscreen";
    frame.style.cssText = "display:block;width:100%;height:640px;border:0;border-radius:10px;background:#eef0f3;margin:8px 0;";
    frame.src = chrome.runtime.getURL("board.html") + "?" + qs.toString();

    var host = document.querySelector(".phui-property-list-section .phabricator-remarkup");
    if (state.triggerNode && state.triggerNode.parentNode) {
      state.triggerNode.setAttribute("data-rm-trigger-hidden", "1");
      state.triggerNode.style.display = "none";
      state.triggerNode.parentNode.insertBefore(frame, state.triggerNode.nextSibling);
    } else if (host) {
      host.appendChild(frame);
    } else {
      // Task has no Description section (e.g. only Details + Timeline):
      // mount inside a clean box right above the timeline/comment form so it renders above the fold.
      var wrapper = document.createElement("div");
      wrapper.className = "phui-box phui-box-border phui-object-box mlt mll mlr";
      wrapper.setAttribute("data-rm-chrome-box", "1");
      wrapper.style.padding = "12px";
      frame.style.margin = "0";
      wrapper.appendChild(frame);

      var timeline = document.querySelector(".phui-timeline-view");
      var commentBox = document.querySelector(".phui-comment-form-view");
      var anchor = (timeline && timeline.parentNode)
        ? timeline
        : ((commentBox && commentBox.parentNode) ? commentBox : null);
      if (anchor && anchor.parentNode) {
        anchor.parentNode.insertBefore(wrapper, anchor);
      } else {
        var propSection = document.querySelector(".phui-property-list-section");
        var col = document.querySelector(".phui-two-column-content");
        var fallback = propSection || col;
        if (!fallback) {
          return;
        }
        fallback.appendChild(wrapper);
      }
    }

    state.frame = frame;
    state.active = true;
    injectHostStyles();
    if (!state.trigger || !state.trigger.task) {
      document.body.classList.add("rm-chrome-active");
      if (state.config.foldTimeline !== false) {
        foldMinorTimelineEvents();
      }
    }
  }

  function unmountRoadmap() {
    if (state.frame) {
      if (state.frame.getAttribute("data-fullscreen") === "1") {
        exitHostFullscreen();
      }
      var slot = document.getElementById("roadmap-frame-slot");
      if (slot && slot.parentNode) {
        slot.parentNode.removeChild(slot);
      }
      var backdrop = document.getElementById("roadmap-enlarge-backdrop");
      if (backdrop && backdrop.parentNode) {
        backdrop.parentNode.removeChild(backdrop);
      }
      if (state.frame.parentNode) {
        var wrap = state.frame.parentNode;
        wrap.removeChild(state.frame);
        if (wrap.getAttribute && wrap.getAttribute("data-rm-chrome-box") === "1" && wrap.parentNode) {
          wrap.parentNode.removeChild(wrap);
        }
      }
      state.frame = null;
    }
    if (state.triggerNode && state.triggerNode.getAttribute("data-rm-trigger-hidden") === "1") {
      state.triggerNode.style.display = "";
      state.triggerNode.removeAttribute("data-rm-trigger-hidden");
    }
    document.body.classList.remove("rm-chrome-active");
    document.body.classList.remove("rm-chrome-workboard-active");
    unfoldTimelineIfFolded();
    state.active = false;
    updateWorkboardButton();
  }

  function matchesTagPatternSimple(tagName, patterns) {
    var name = String(tagName || "").trim();
    if (!name || !Array.isArray(patterns) || !patterns.length) {
      return false;
    }
    for (var i = 0; i < patterns.length; i++) {
      var pat = String(patterns[i] || "").trim();
      if (!pat) {
        continue;
      }
      var reBody = "";
      for (var j = 0; j < pat.length; j++) {
        var ch = pat.charAt(j);
        if (ch === "*") {
          reBody += ".+";
        } else if (ch === "#") {
          reBody += "\\d+";
        } else if (ch === "?") {
          reBody += ".";
        } else {
          reBody += ch.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
        }
      }
      try {
        if (new RegExp("^" + reBody + "$", "i").test(name)) {
          return true;
        }
      } catch (err) {
        // Ignore invalid pattern.
      }
    }
    return false;
  }

  function hasMatchingRoadmapTagOnPage(patterns) {
    if (!Array.isArray(patterns) || !patterns.length) {
      return false;
    }
    var tags = document.querySelectorAll(".phui-property-list-section .phui-tag-view");
    for (var i = 0; i < tags.length; i++) {
      var txt = (tags[i].textContent || "").trim();
      if (txt && matchesTagPatternSimple(txt, patterns)) {
        return true;
      }
    }
    return false;
  }

  function shouldAutoRender() {
    if (!state.config || state.serverRendered) {
      return false;
    }
    if (hasRoadmapHash()) {
      return true;
    }
    if (IS_WORKBOARD) {
      return state.config.pinnedPref === true;
    }
    if (state.config.pinnedPref === true) {
      return true;
    }
    if (state.config.pinnedPref === false) {
      return false;
    }
    return !!((state.trigger || hasMatchingRoadmapTagOnPage(state.config.roadmapTags)) && state.config.autoRender);
  }

  window.addEventListener("hashchange", function () {
    if (!state.config || state.serverRendered) {
      return;
    }
    if (hasRoadmapHash() && !state.active) {
      mountRoadmap();
    }
  });

  function init() {
    state.serverRendered = hasServerRoadmapFrame();
    if (!IS_WORKBOARD) {
      var det = detectDescriptionTrigger();
      state.trigger = det.trigger;
      state.triggerNode = det.node;
    }

    chrome.runtime.sendMessage({
      type: "getConfigForPage",
      url: window.location.href,
      taskId: PAGE_TASK_ID,
      boardId: PAGE_BOARD_ID
    }, function (resp) {
      if (chrome.runtime.lastError || !resp || !resp.matched) {
        return;
      }
      state.config = resp;
      if (IS_WORKBOARD) {
        injectWorkboardButton();
      }
      if (shouldAutoRender()) {
        mountRoadmap();
      }
    });
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg) {
      return;
    }
    if (msg.type === "getTabStatus") {
      sendResponse({
        taskId: PAGE_TASK_ID,
        boardId: PAGE_BOARD_ID,
        isWorkboard: IS_WORKBOARD,
        origin: window.location.origin,
        serverRendered: state.serverRendered,
        hasTrigger: !!state.trigger,
        active: state.active,
        config: state.config
      });
      return;
    }
    if (msg.type === "renderSettingChanged") {
      if (state.config) {
        state.config.pinnedPref = msg.enabled;
      }
      if (msg.enabled) {
        if (!state.config) {
          init();
        } else {
          mountRoadmap();
        }
      } else {
        unmountRoadmap();
      }
      sendResponse({ ok: true, active: state.active });
      return;
    }
    if (msg.type === "refreshBoard") {
      if (state.frame && state.frame.contentWindow) {
        state.frame.contentWindow.postMessage({
          source: "rm-host",
          type: "refresh",
          overridePattern: msg.overridePattern
        }, EXT_ORIGIN);
      }
      sendResponse({ ok: true });
    }
  });

  // Auto-refresh when returning from an "Edit task" tab
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && state.active && state.frame && state.frame.contentWindow) {
      state.frame.contentWindow.postMessage({
        source: "rm-host",
        type: "visibilityReturn"
      }, EXT_ORIGIN);
    }
  });

  init();
})();
