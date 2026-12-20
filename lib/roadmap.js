(function () {
  var dataEl = document.getElementById("roadmap-data");
  if (!dataEl) {
    return;
  }
  var DATA = JSON.parse(dataEl.textContent);
  if (DATA && DATA.mode === "resolve") {
    try {
      var parentPath = window.parent && window.parent.location && window.parent.location.pathname;
      var taskMatch = parentPath && parentPath.match(/^\/T([1-9]\d*)(?:\/|$)/);
      if (taskMatch) {
        window.location.replace("/roadmap/embed/" + taskMatch[1] + "/" + window.location.search);
      }
    } catch (error) {
      // Preview or cross-origin: keep placeholder message visible.
    }
    return;
  }
  var taskIndex = {};
  var dragging = false;
  var collapsedColumns = {};
  var collapsedNodes = {};
  var openOnly = {};
  var dragId = null;
  var dragHeight = 72;
  var dropPlan = null;
  var pendingFlash = 0;
  var placeholder = null;
  var tempRevealedNests = [];
  var filterState = {
    query: "",
    owner: "",
    tag: "",
    columns: {},
    triage: false,
    unassigned: false,
    roadmaps: false,
    unestimated: false,
    hot: false,
    stale: false,
    risks: false
  };
  var selectedCurrentRelease = "";
  var unplannedSort = "priority";
  var columnRenderLimit = {};
  var showCommonTags = false;
  var scrollDrawRaf = 0;
  var hasCrossColumnWires = false;
  var activeFilterMatches = null;
  var filterOpenAncestors = {};
  var filterOpenColumns = {};
  var compactMode = false;
  var workloadOpen = false;
  var helpPop = null;
  var layoutMode = false;
  var customColWidths = null;
  var resizeTipEl = null;
  //<edit>
  var dragCancelled = false;
  var dragShift = false;
  var lastDragX = 0;
  var lastDragY = 0;
  var dragHint = null;
  var suppressContextUntil = 0;
  var fibPop = null;
  var quickPop = null;
  var quickPopAnchor = null;
  var dropWireSvg = null;
  var dropParentEl = null;
  var ptrPending = null;
  var ptrDragging = false;
  var ptrGhost = null;
  var ptrCardEl = null;
  var writeSeq = 0;
  var selectMode = false;
  var selectedIds = {};
  var lastSelectedId = 0;
  var bulkBusy = false;
  var bulkUndoStack = [];
  var stagingMode = false;
  var stagingViewMode = "staged";
  var stagingDrawerOpen = false;
  var focusedBatchId = "";
  var liveGraphSnap = null;
  var stagingStore = null;
  var lastPushedRollback = null;
  var stagingBusy = false;
  //</edit>

  rebuildIndex();

  var app = document.getElementById("rm-app");
  var board = document.getElementById("rm-board");
  var menu = document.getElementById("rm-menu");
  var panel = document.getElementById("rm-panel");
  var toast = document.getElementById("rm-toast");
  var toastTimer = null;
  var closedLoading = false;

  var enlargeBtn = document.getElementById("rm-enlarge");
  var fullscreenBtn = document.getElementById("rm-fullscreen");
  if (enlargeBtn) {
    enlargeBtn.addEventListener("click", enlarge);
  }
  if (fullscreenBtn) {
    fullscreenBtn.addEventListener("click", toggleFullscreen);
  }
  bindFullscreenListener();
  document.getElementById("rm-fold").addEventListener("click", function () {
    var i;
    collapsedNodes = {};
    for (i = 0; i < DATA.tasks.length; i++) {
      if (!DATA.tasks[i].isRoot && sameColumnKids(DATA.tasks[i])) {
        collapsedNodes[DATA.tasks[i].id] = true;
      }
    }
    persistFolds();
    animateKnownNests();
    window.setTimeout(render, 360);
  });
  document.getElementById("rm-unfold").addEventListener("click", function () {
    var names = releaseNames();
    var kept = {};
    var i;
    collapsedNodes = {};
    for (i = 0; i < names.length; i++) {
      if (releaseKind(names[i]) === "past" && collapsedColumns[names[i]]) {
        kept[names[i]] = true;
      }
    }
    collapsedColumns = kept;
    persistFolds();
    animateKnownNests();
    window.setTimeout(render, 360);
  });
  initWorkboardCurrentRelease();
  seedFolds();
  initV2Controls();
  var editFocus = applyEditFocus();
  document.addEventListener("click", function (event) {
    if (helpPop && !helpPop.contains(event.target) && event.target.id !== "rm-help") {
      closeHelpPop();
    }
    //<edit>
    if (fibPop && !fibPop.contains(event.target)) {
      closeFibPop();
    }
    if (quickPop && !quickPop.contains(event.target) && !(quickPopAnchor && (quickPopAnchor === event.target || (quickPopAnchor.contains && quickPopAnchor.contains(event.target))))) {
      closeQuickPop();
    }
    //</edit>
    if (menu.hidden || menu.contains(event.target)) {
      return;
    }
    menu.hidden = true;
    event.stopPropagation();
    event.preventDefault();
  }, true);
  document.addEventListener("keydown", function (event) {
    var tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : "";
    var typing = tag === "input" || tag === "textarea" || tag === "select";
    if (event.key === "Escape" || event.keyCode === 27) {
      closeHelpPop();
      //<edit>
      var hadPop = !!(fibPop || quickPop);
      closeFibPop();
      closeQuickPop();
      if (hadPop) {
        return;
      }
      //</edit>
      if (typing && event.target.className && event.target.className.indexOf("rm-search") !== -1) {
        if (filterState.query) {
          filterState.query = "";
          event.target.value = "";
          render();
          return;
        }
        event.target.blur();
        return;
      }
      menu.hidden = true;
      panel.hidden = true;
      var modal = document.querySelector(".rm-modal-backdrop");
      if (modal && modal.parentNode) {
        modal.parentNode.removeChild(modal);
        return;
      }
      //<edit>
      if (stagingDrawerOpen) {
        stagingDrawerOpen = false;
        renderStagingUi();
        return;
      }
      if (selectMode) {
        exitSelectMode();
        return;
      }
      //</edit>
      if (layoutMode) {
        toggleLayoutMode(false);
        return;
      }
      shrink();
      return;
    }
    //<edit>
    if (!typing
        && stagingMode
        && !stagingBusy
        && (event.ctrlKey || event.metaKey)
        && !event.altKey) {
      if (!event.shiftKey && (event.key === "z" || event.key === "Z") && getDraftUndoStack().length > 0) {
        event.preventDefault();
        undoDraftChange();
        return;
      }
      if (((event.key === "y" || event.key === "Y") || (event.shiftKey && (event.key === "z" || event.key === "Z")))
          && getDraftRedoStack().length > 0) {
        event.preventDefault();
        redoDraftChange();
        return;
      }
    }
    if (!typing
        && selectMode
        && !stagingMode
        && !bulkBusy
        && bulkUndoStack.length > 0
        && (event.ctrlKey || event.metaKey)
        && !event.shiftKey
        && !event.altKey
        && (event.key === "z" || event.key === "Z")) {
      event.preventDefault();
      undoLastBulkOp();
      return;
    }
    //</edit>
    if (typing || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.key === "/") {
      var searchInput = document.querySelector(".rm-search");
      if (searchInput) {
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    } else if (event.key === "f" || event.key === "F") {
      var foldBtn = document.getElementById("rm-fold");
      if (foldBtn) {
        foldBtn.click();
      }
    } else if (event.key === "u" || event.key === "U") {
      var unfoldBtn = document.getElementById("rm-unfold");
      if (unfoldBtn) {
        unfoldBtn.click();
      }
    } else if (event.key === "c" || event.key === "C") {
      toggleCompactMode();
    } else if (event.key === "w" || event.key === "W") {
      toggleWorkloadDrawer();
    //<edit>
    } else if ((event.key === "s" || event.key === "S") && canEdit()) {
      toggleSelectMode();
    //</edit>
    } else if (event.key === "?") {
      var hBtn = document.getElementById("rm-help");
      if (hBtn) {
        toggleHelpPop(hBtn);
      }
    }
  });
  window.addEventListener("resize", drawLines);

  render();
  foldParentTimeline();
  if (DATA.truncated) {
    ping("Showing the first " + DATA.tasks.length + " tasks of this roadmap.");
  }
  if (editFocus) {
    window.setTimeout(function () {
      flashCard(editFocus);
    }, 80);
  }

  //<edit>
  function canEdit() {
    if (DATA.mode === "phabricator" || DATA.mode === "extension") {
      return true;
    }
    return !!(DATA.conduit && DATA.conduit.token);
  }
  //</edit>

  function rebuildIndex() {
    taskIndex = {};
    var i;
    var list = DATA.tasks || [];
    for (i = 0; i < list.length; i++) {
      taskIndex[list[i].id] = list[i];
    }
  }

  function taskById(id) {
    return taskIndex[id] || null;
  }

  function daysLabel() {
    return DATA.daysLabel || "Fibonacci days";
  }

  function daysUnitShort() {
    return DATA.daysUnit === "pts" ? "pts" : "d";
  }

  function daysUnitLong() {
    return DATA.daysUnit === "pts" ? "pts" : "days";
  }

  function formatEffort(val) {
    return DATA.daysUnit === "pts" ? (val + " pts") : (val + "d");
  }

  function releaseCapacitySource(name) {
    var list = DATA.releases || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === name) {
        return list[i].capacitySource || "server";
      }
    }
    return "server";
  }

  function rootTask() {
    return taskById(DATA.rootId);
  }

  function hasKids(task) {
    return task.subtaskIds && task.subtaskIds.length > 0;
  }

  function sameColumnKids(task) {
    var release = primaryRelease(task);
    var ids = task.subtaskIds || [];
    var i;
    var child;
    for (i = 0; i < ids.length; i++) {
      child = taskById(ids[i]);
      if (child && !child.isRoot && primaryRelease(child) === release) {
        return true;
      }
    }
    return false;
  }

  function depthOf(task) {
    var depth = 0;
    var current = task;
    var guard = 0;
    var seen = {};
    while (current && guard < 30) {
      guard++;
      if (current.isRoot) {
        return depth;
      }
      if (seen[current.id]) {
        return depth;
      }
      seen[current.id] = true;
      var parents = current.parentIds || [];
      if (!parents.length) {
        return depth;
      }
      var parent = taskById(parents[0]);
      if (!parent) {
        return depth;
      }
      depth++;
      current = parent;
    }
    return depth;
  }

  function sameReleaseParent(task) {
    var release = primaryRelease(task);
    var ids = task.parentIds || [];
    var i;
    var parent;
    for (i = 0; i < ids.length; i++) {
      parent = taskById(ids[i]);
      if (!parent || parent.isRoot) {
        continue;
      }
      if (primaryRelease(parent) === release) {
        return parent;
      }
    }
    return null;
  }

  function isHidden(task) {
    var parent = sameReleaseParent(task);
    var guard = 0;
    var seen = {};
    while (parent && guard < 20) {
      guard++;
      if (seen[parent.id]) {
        return false;
      }
      seen[parent.id] = true;
      if (hiddenByOpenFilter(parent)) {
        return false;
      }
      if (collapsedNodes[parent.id]) {
        return true;
      }
      parent = sameReleaseParent(parent);
    }
    return false;
  }

  function isWorkboard() {
    return DATA.boardType === "workboard";
  }

  function boardKey() {
    return isWorkboard() ? ("wb-" + (DATA.projectId || 0)) : String(DATA.rootId || 0);
  }

  function initWorkboardCurrentRelease() {
    if (!isWorkboard()) {
      selectedCurrentRelease = "";
      return;
    }
    var saved = "";
    try {
      saved = localStorage.getItem("rm-wb-cur-" + (DATA.projectId || 0)) || "";
    } catch (error) {
      saved = "";
    }
    var valid = false;
    var rels = DATA.releases || [];
    for (var i = 0; i < rels.length; i++) {
      if (rels[i].name === saved) {
        valid = true;
        break;
      }
    }
    selectedCurrentRelease = valid ? saved : (DATA.currentRelease || "");
  }

  function setWorkboardCurrentRelease(name) {
    selectedCurrentRelease = name || "";
    try {
      if (selectedCurrentRelease) {
        localStorage.setItem("rm-wb-cur-" + (DATA.projectId || 0), selectedCurrentRelease);
      } else {
        localStorage.removeItem("rm-wb-cur-" + (DATA.projectId || 0));
      }
    } catch (error) {
      // Ignore storage error.
    }
    // Re-sync past column folds so past releases fold neatly and current/future stay open
    var names = releaseNames();
    for (var i = 0; i < names.length; i++) {
      if (releaseKind(names[i]) === "past") {
        collapsedColumns[names[i]] = true;
      } else {
        delete collapsedColumns[names[i]];
      }
    }
    persistFolds();
    render();
  }

  function foldKey() {
    return "rm-fold3-" + boardKey();
  }

  function keepKey() {
    return "rm-keep-" + boardKey();
  }

  function editKey() {
    return "rm-edit-" + boardKey();
  }

  function readFoldBlob() {
    try {
      var raw = sessionStorage.getItem(foldKey());
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function seedFolds() {
    var keep = false;
    var stamp = 0;
    try {
      stamp = parseInt(sessionStorage.getItem(keepKey()) || "0", 10);
      keep = (stamp && (Date.now() - stamp) < 8000)
        || !!sessionStorage.getItem(editKey());
      sessionStorage.removeItem(keepKey());
    } catch (error) {
      keep = false;
    }
    var saved = readFoldBlob();
    var i;
    if (keep && saved) {
      collapsedNodes = saved.nodes || {};
      collapsedColumns = saved.columns || {};
      openOnly = saved.openOnly || {};
      return;
    }
    // Fresh load defaults: First level (all same-release nests collapsed),
    // past releases folded, and Open only enabled on every release band.
    collapsedNodes = {};
    for (i = 0; i < DATA.tasks.length; i++) {
      if (!DATA.tasks[i].isRoot && sameColumnKids(DATA.tasks[i])) {
        collapsedNodes[DATA.tasks[i].id] = true;
      }
    }
    var names = releaseNames();
    collapsedColumns = {};
    openOnly = {};
    if (!isWorkboard()) {
      openOnly[""] = true;
    }
    for (i = 0; i < names.length; i++) {
      if (!isWorkboard()) {
        openOnly[names[i]] = true;
      }
      if (releaseKind(names[i]) === "past") {
        collapsedColumns[names[i]] = true;
      }
    }
  }

  function persistFolds() {
    try {
      sessionStorage.setItem(foldKey(), JSON.stringify({
        nodes: collapsedNodes,
        columns: collapsedColumns,
        openOnly: openOnly
      }));
    } catch (error) {
      return;
    }
  }

  function keepFoldsAcrossReload() {
    persistFolds();
    try {
      sessionStorage.setItem(keepKey(), String(Date.now()));
    } catch (error) {
      return;
    }
  }

  function releaseCapacity(name) {
    var i;
    for (i = 0; i < DATA.releases.length; i++) {
      if (DATA.releases[i].name === name) {
        return DATA.releases[i].capacity || null;
      }
    }
    return null;
  }

  function currentReleases() {
    if (isWorkboard()) {
      var pick = selectedCurrentRelease || DATA.currentRelease || "";
      return pick ? [pick] : [];
    }
    var root = rootTask();
    if (!root || !root.releases) {
      return [];
    }
    return root.releases.slice().sort(cmpRel);
  }

  function releaseKind(name) {
    if (!name) {
      return "none";
    }
    var current = currentReleases();
    if (!current.length) {
      return "plain";
    }
    var i;
    for (i = 0; i < current.length; i++) {
      if (current[i] === name) {
        return "current";
      }
    }
    if (cmpRel(name, current[0]) < 0) {
      return "past";
    }
    if (cmpRel(name, current[current.length - 1]) > 0) {
      return "future";
    }
    return "plain";
  }

  function maxPastReleases() {
    return 2;
  }

  function maxFutureReleases() {
    return 10;
  }

  function allKnownReleases() {
    var names = [];
    var seen = {};
    var i;
    var rel;
    var relRows = DATA.releases || [];
    for (i = 0; i < relRows.length; i++) {
      rel = relRows[i] && relRows[i].name;
      if (rel && !seen[rel]) {
        seen[rel] = true;
        names.push(rel);
      }
    }
    for (i = 0; i < DATA.tasks.length; i++) {
      rel = primaryRelease(DATA.tasks[i]);
      if (rel && !seen[rel]) {
        seen[rel] = true;
        names.push(rel);
      }
    }
    names.sort(cmpRel);
    return names;
  }

  function releaseWindowAnchor(sortedNames) {
    var cur = currentReleases();
    if (cur.length) {
      return { first: cur[0], last: cur[cur.length - 1] };
    }
    var latestOpen = "";
    for (var i = 0; i < DATA.tasks.length; i++) {
      var t = DATA.tasks[i];
      if (!t || t.isRoot || t.locked || isDoneForPlan(t)) {
        continue;
      }
      var r = primaryRelease(t);
      if (r && (!latestOpen || cmpRel(r, latestOpen) > 0)) {
        latestOpen = r;
      }
    }
    if (latestOpen) {
      return { first: latestOpen, last: latestOpen };
    }
    if (sortedNames.length) {
      var last = sortedNames[sortedNames.length - 1];
      return { first: last, last: last };
    }
    return null;
  }

  function windowedReleases(allNames, extraKeepMap) {
    var sorted = (allNames || []).slice().sort(cmpRel);
    if (!sorted.length) {
      return [];
    }
    var anchor = releaseWindowAnchor(sorted);
    if (!anchor) {
      return sorted;
    }
    var past = [];
    var mid = [];
    var future = [];
    var i;
    for (i = 0; i < sorted.length; i++) {
      var nm = sorted[i];
      if (cmpRel(nm, anchor.first) < 0) {
        past.push(nm);
      } else if (cmpRel(nm, anchor.last) > 0) {
        future.push(nm);
      } else {
        mid.push(nm);
      }
    }
    var keep = {};
    var keptPast = past.slice(Math.max(0, past.length - maxPastReleases()));
    var keptFuture = future.slice(0, maxFutureReleases());
    var combined = keptPast.concat(mid, keptFuture);
    for (i = 0; i < combined.length; i++) {
      keep[combined[i]] = true;
    }
    if (extraKeepMap && typeof extraKeepMap === "object") {
      Object.keys(extraKeepMap).forEach(function (k) {
        if (k && extraKeepMap[k]) {
          keep[k] = true;
        }
      });
    }
    var out = Object.keys(keep);
    out.sort(cmpRel);
    return out;
  }

  function releaseNames() {
    var openRelSet = {};
    var taskRels = [];
    var taskRelSeen = {};
    var i;
    var t;
    var rel;
    for (i = 0; i < DATA.tasks.length; i++) {
      t = DATA.tasks[i];
      rel = primaryRelease(t);
      if (!rel) {
        continue;
      }
      if (!taskRelSeen[rel]) {
        taskRelSeen[rel] = true;
        taskRels.push(rel);
      }
      if (!t.isRoot && !t.locked && !isDoneForPlan(t)) {
        openRelSet[rel] = true;
      }
    }
    var all = allKnownReleases();
    var winList = windowedReleases(all, openRelSet);
    if (isWorkboard()) {
      var extra = Object.assign({}, openRelSet);
      var loadedR = (DATA.closedLoaded && Array.isArray(DATA.closedLoaded.releases)) ? DATA.closedLoaded.releases : [];
      for (i = 0; i < loadedR.length; i++) {
        if (loadedR[i]) {
          extra[loadedR[i]] = true;
        }
      }
      return windowedReleases(all, extra);
    }
    var winSet = {};
    for (i = 0; i < winList.length; i++) {
      winSet[winList[i]] = true;
    }
    var filtered = [];
    for (i = 0; i < taskRels.length; i++) {
      if (winSet[taskRels[i]] || openRelSet[taskRels[i]]) {
        filtered.push(taskRels[i]);
      }
    }
    filtered.sort(cmpRel);
    return filtered;
  }

  function cmpRel(a, b) {
    var as = String(a);
    var bs = String(b);
    var ap = as.split(".");
    var bp = bs.split(".");
    var n = Math.max(ap.length, bp.length);
    var i;
    var d;
    var an;
    var bn;
    var numeric = true;
    for (i = 0; i < n; i++) {
      an = ap[i] || "";
      bn = bp[i] || "";
      if (!/^\d+$/.test(an) || !/^\d+$/.test(bn)) {
        numeric = false;
        break;
      }
      d = parseInt(an, 10) - parseInt(bn, 10);
      if (d) {
        return d;
      }
    }
    if (numeric || as === bs) {
      return 0;
    }
    return cmpNatural(as, bs);
  }

  function cmpNatural(a, b) {
    var re = /(\d+)|(\D+)/g;
    var am = a.match(re) || [];
    var bm = b.match(re) || [];
    var n = Math.max(am.length, bm.length);
    var i;
    var d;
    for (i = 0; i < n; i++) {
      if (am[i] === undefined) {
        return -1;
      }
      if (bm[i] === undefined) {
        return 1;
      }
      if (/^\d+$/.test(am[i]) && /^\d+$/.test(bm[i])) {
        d = parseInt(am[i], 10) - parseInt(bm[i], 10);
        if (d) {
          return d;
        }
      } else if (am[i] !== bm[i]) {
        return am[i] < bm[i] ? -1 : 1;
      }
    }
    return 0;
  }

  function primaryRelease(task) {
    var rels = (task.releases || []).slice().sort(cmpRel);
    return rels.length ? rels[0] : null;
  }

  function isClosed(task) {
    return !!task.closed;
  }

  function normStatusToken(s) {
    return String(s || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  }

  function isSoftClosed(task) {
    if (!task || task.locked || isClosed(task)) {
      return false;
    }
    var list = Array.isArray(DATA.doneStatuses) ? DATA.doneStatuses : [];
    if (!list.length) {
      return false;
    }
    var st = String(task.status || "").trim().toLowerCase();
    var nm = String(task.statusName || "").trim().toLowerCase();
    var stNorm = normStatusToken(task.status);
    var nmNorm = normStatusToken(task.statusName);
    for (var i = 0; i < list.length; i++) {
      var cand = String(list[i] || "").trim().toLowerCase();
      var candNorm = normStatusToken(cand);
      if (cand && (cand === st || cand === nm || (candNorm && (candNorm === stNorm || candNorm === nmNorm)))) {
        return true;
      }
    }
    return false;
  }

  function isDoneForPlan(task) {
    return isClosed(task) || isSoftClosed(task);
  }

  function statusTone(task) {
    if (!task) {
      return "open";
    }
    if (isClosed(task)) {
      return "closed";
    }
    if (isSoftClosed(task)) {
      return "soft-closed";
    }
    var s = (String(task.status || "") + " " + String(task.statusName || "")).toLowerCase();
    if (/block|hold|wait|stuck|pause/.test(s)) {
      return "blocked";
    }
    if (/progress|doing|active|wip|review|test/.test(s)) {
      return "progress";
    }
    if (/sprint|todo|to\s*do|ready|plan|sched|deploy|qa/.test(s)) {
      return "planned";
    }
    return "open";
  }

  function computeCommonTags() {
    if (isWorkboard()) {
      return { map: {}, list: [] };
    }
    var eligible = [];
    var i;
    var t;
    for (i = 0; i < DATA.tasks.length; i++) {
      t = DATA.tasks[i];
      if (!t || t.isRoot || t.locked) {
        continue;
      }
      eligible.push(t);
    }
    if (!eligible.length) {
      return { map: {}, list: [] };
    }
    var common = {};
    var firstTags = Array.isArray(eligible[0].tags) ? eligible[0].tags : [];
    for (i = 0; i < firstTags.length; i++) {
      common[firstTags[i]] = true;
    }
    if (eligible.length === 1) {
      var root = rootTask();
      var rTags = (root && Array.isArray(root.tags)) ? root.tags : [];
      if (!rTags.length) {
        return { map: {}, list: [] };
      }
      var rSet = {};
      for (i = 0; i < rTags.length; i++) {
        rSet[rTags[i]] = true;
      }
      Object.keys(common).forEach(function (k) {
        if (!rSet[k]) {
          delete common[k];
        }
      });
    } else {
      for (var ti = 1; ti < eligible.length; ti++) {
        var tTags = Array.isArray(eligible[ti].tags) ? eligible[ti].tags : [];
        var tSet = {};
        for (var j = 0; j < tTags.length; j++) {
          tSet[tTags[j]] = true;
        }
        Object.keys(common).forEach(function (k) {
          if (!tSet[k]) {
            delete common[k];
          }
        });
      }
    }
    var list = Object.keys(common).sort(cmpNatural);
    return { map: common, list: list };
  }

  function openSubtasks(task) {
    var out = [];
    var i;
    var child;
    var ids = task.subtaskIds || [];
    for (i = 0; i < ids.length; i++) {
      child = taskById(ids[i]);
      if (child && !isDoneForPlan(child)) {
        out.push(child);
      }
    }
    return out;
  }

  function isBlocked(task) {
    return !isDoneForPlan(task) && openSubtasks(task).length > 0;
  }

  function isLate(task) {
    if (isDoneForPlan(task) || !task.dueEpoch) {
      return false;
    }
    var due = new Date(task.dueEpoch * 1000);
    var today = new Date();
    var dueDay = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
    var nowDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    return dueDay < nowDay;
  }

  function borderClass(task) {
    if (task.status === "duplicate" || task.status === "wontfix" || task.status === "invalid") {
      return "rm-dull";
    }
    if (isClosed(task)) {
      return "rm-closed";
    }
    if (isSoftClosed(task)) {
      return "rm-soft-closed";
    }
    if (statusTone(task) === "progress") {
      return "rm-progress";
    }
    return "";
  }

  function initials(name) {
    if (!name) {
      return "?";
    }
    var parts = String(name).split(/[^A-Za-z0-9]+/);
    if (parts.length > 1 && parts[0] && parts[1]) {
      return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    }
    return String(name).substr(0, 2).toUpperCase();
  }

  function parentIn(task, idSet) {
    var i;
    var ids = task.parentIds || [];
    for (i = 0; i < ids.length; i++) {
      if (idSet[ids[i]] && ids[i] !== DATA.rootId) {
        return ids[i];
      }
    }
    return null;
  }

  function formatGeneratedAt(raw) {
    if (!raw) {
      return "";
    }
    var d = new Date(raw);
    if (isNaN(d.getTime())) {
      return String(raw);
    }
    var pad = function (n) {
      return n < 10 ? "0" + n : String(n);
    };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate())
      + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function isStaticSnapshot() {
    return DATA.mode === "standalone" && !(DATA.conduit && DATA.conduit.token);
  }

  function compactStorageKey() {
    return "roadmap-compact:" + boardKey();
  }

  function applyCompactClass() {
    if (!app) {
      return;
    }
    if (compactMode) {
      if (app.className.indexOf("is-compact") === -1) {
        app.className += " is-compact";
      }
    } else {
      app.className = app.className.replace(/\bis-compact\b/g, "").replace(/\s+/g, " ").trim();
    }
    var btn = document.getElementById("rm-compact");
    if (btn) {
      btn.className = compactMode ? "rm-text on" : "rm-text";
    }
  }

  function toggleCompactMode() {
    compactMode = !compactMode;
    try {
      sessionStorage.setItem(compactStorageKey(), compactMode ? "1" : "0");
    } catch (error) {
      // Ignore storage error.
    }
    applyCompactClass();
    window.setTimeout(drawLines, 40);
  }

  function closeHelpPop() {
    if (helpPop && helpPop.parentNode) {
      helpPop.parentNode.removeChild(helpPop);
    }
    helpPop = null;
  }

  function toggleHelpPop(anchor) {
    if (helpPop) {
      closeHelpPop();
      return;
    }
    var pop = document.createElement("div");
    pop.className = "rm-help-pop";
    var h = document.createElement("h3");
    h.textContent = "Keyboard & Drag Shortcuts";
    pop.appendChild(h);
    var rows = [
      ["Focus search", "/"],
      ["First level", "F"],
      ["Unfold all", "U"],
      ["Owner workload", "W"],
      ["Compact density", "C"],
      ["Bulk select mode", "S"],
      ["Undo bulk edit", "Ctrl + Z"],
      ["Move open subtree", "Shift + Drag"],
      ["Cancel drag", "Right-click / Ctrl / Esc"],
      ["Close / clear", "Esc"]
    ];
    for (var i = 0; i < rows.length; i++) {
      var r = document.createElement("div");
      r.className = "rm-help-row";
      var lbl = document.createElement("span");
      lbl.textContent = rows[i][0];
      var key = document.createElement("kbd");
      key.textContent = rows[i][1];
      r.appendChild(lbl);
      r.appendChild(key);
      pop.appendChild(r);
    }
    (app || document.body).appendChild(pop);
    var rect = anchor.getBoundingClientRect();
    var left = Math.max(12, Math.min(window.innerWidth - 262, rect.right - 250));
    var top = Math.min(window.innerHeight - 200, rect.bottom + 8);
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    helpPop = pop;
  }

  function allColumnKeys() {
    var keys = releaseNames();
    if (isWorkboard() || tasksIn(null).length > 0) {
      keys.unshift("");
    }
    return keys;
  }

  function anyColumnOpenOnly() {
    var keys = allColumnKeys();
    for (var i = 0; i < keys.length; i++) {
      if (openOnly[keys[i]]) {
        return true;
      }
    }
    return false;
  }

  function hasAnyClosedTasks() {
    var list = DATA.tasks || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && !list[i].isRoot && !list[i].locked && isDoneForPlan(list[i])) {
        return true;
      }
    }
    return false;
  }

  function syncShowAllGlobalBtn() {
    var btn = document.getElementById("rm-show-all-global");
    if (!btn) {
      return;
    }
    if (!hasAnyClosedTasks()) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    var anyHidden = anyColumnOpenOnly();
    btn.textContent = anyHidden ? "Show all" : "Open only";
    btn.title = anyHidden
      ? "Show closed tasks in all releases"
      : "Show only open tasks in all releases";
  }

  function initV2Controls() {
    if (app && isWorkboard() && app.className.indexOf("is-workboard") === -1) {
      app.className += (app.className ? " " : "") + "is-workboard";
    }
    try {
      compactMode = sessionStorage.getItem(compactStorageKey()) === "1";
    } catch (error) {
      compactMode = false;
    }
    var tools = document.querySelector(".rm-tools");
    if (tools && !document.getElementById("rm-compact")) {
      //<edit>
      if (isWorkboard() && canEdit()) {
        var newRmBtn = document.createElement("button");
        newRmBtn.type = "button";
        newRmBtn.id = "rm-new-roadmap";
        newRmBtn.className = "rm-text rm-btn-accent";
        newRmBtn.textContent = "+ New Roadmap";
        newRmBtn.title = "Create a new roadmap epic task on this workboard";
        newRmBtn.addEventListener("click", function () {
          openWorkboardCreateModal(null, currentReleases()[0] || "", true);
        });
        tools.insertBefore(newRmBtn, tools.firstChild);

        var closedBtn = document.createElement("button");
        closedBtn.type = "button";
        closedBtn.id = "rm-closed-btn";
        closedBtn.className = "rm-text";
        closedBtn.textContent = "+ Closed";
        closedBtn.hidden = true;
        closedBtn.title = "Load closed/archived tasks for specific releases or columns";
        closedBtn.addEventListener("click", function (event) {
          event.stopPropagation();
          openClosedLoaderPop(closedBtn);
        });
        tools.insertBefore(closedBtn, newRmBtn.nextSibling);
      }
      //</edit>
      var showAllBtn = document.createElement("button");
      showAllBtn.type = "button";
      showAllBtn.id = "rm-show-all-global";
      showAllBtn.className = "rm-text";
      showAllBtn.textContent = "Show all";
      showAllBtn.title = "Show closed tasks in all releases";
      showAllBtn.addEventListener("click", function () {
        var anyHidden = anyColumnOpenOnly();
        if (anyHidden) {
          openOnly = {};
        } else {
          var keys = allColumnKeys();
          openOnly = {};
          for (var k = 0; k < keys.length; k++) {
            openOnly[keys[k]] = true;
          }
        }
        persistFolds();
        render();
      });
      var foldRef = document.getElementById("rm-fold");
      //<edit>
      if (canEdit() && !document.getElementById("rm-draft-toggle")) {
        snapshotLiveGraph();
        loadStagingStore();
        var draftBtn = document.createElement("button");
        draftBtn.type = "button";
        draftBtn.id = "rm-draft-toggle";
        draftBtn.className = "rm-text";
        draftBtn.textContent = "Draft";
        draftBtn.title = "Enter Staging / Draft Mode to stage, review, and batch-push changes with zero premature notifications";
        draftBtn.addEventListener("click", function () {
          toggleStagingMode();
        });
        if (foldRef && foldRef.parentNode === tools) {
          tools.insertBefore(draftBtn, foldRef);
        } else {
          tools.insertBefore(draftBtn, tools.firstChild);
        }
      }
      if (canEdit() && !document.getElementById("rm-select-mode")) {
        var selBtn = document.createElement("button");
        selBtn.type = "button";
        selBtn.id = "rm-select-mode";
        selBtn.className = "rm-text";
        selBtn.textContent = "Select";
        selBtn.title = "Toggle bulk select mode to update multiple tasks at once (S)";
        selBtn.addEventListener("click", function () {
          toggleSelectMode();
        });
        if (foldRef && foldRef.parentNode === tools) {
          tools.insertBefore(selBtn, foldRef);
        } else {
          tools.insertBefore(selBtn, tools.firstChild);
        }
      }
      //</edit>
      if (foldRef && foldRef.parentNode === tools) {
        tools.insertBefore(showAllBtn, foldRef);
      } else {
        tools.insertBefore(showAllBtn, tools.firstChild);
      }

      var wBtn = document.createElement("button");
      wBtn.type = "button";
      wBtn.id = "rm-workload";
      wBtn.className = "rm-text";
      wBtn.textContent = "Workload";
      wBtn.title = "Toggle owner workload breakdown by release (W)";
      wBtn.addEventListener("click", toggleWorkloadDrawer);

      var cBtn = document.createElement("button");
      cBtn.type = "button";
      cBtn.id = "rm-compact";
      cBtn.className = "rm-text";
      cBtn.textContent = "Compact";
      cBtn.title = "Toggle compact card density (C)";
      cBtn.addEventListener("click", toggleCompactMode);

      loadCustomColWidths();
      var lBtn = document.createElement("button");
      lBtn.type = "button";
      lBtn.id = "rm-layout-toggle";
      lBtn.className = "rm-icon";
      lBtn.title = "Resize release column widths (Layout mode)";
      lBtn.setAttribute("aria-label", "Resize columns");
      lBtn.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.5v11"/><path d="M5 5.5L2.5 8 5 10.5"/><path d="M11 5.5L13.5 8 11 10.5"/></svg>';
      lBtn.addEventListener("click", function () {
        toggleLayoutMode();
      });

      var hBtn = document.createElement("button");
      hBtn.type = "button";
      hBtn.id = "rm-help";
      hBtn.className = "rm-text";
      hBtn.textContent = "?";
      hBtn.title = "Keyboard & drag shortcuts (?)";
      hBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        toggleHelpPop(hBtn);
      });

      var ref = document.getElementById("rm-enlarge");
      if (ref && ref.parentNode === tools) {
        tools.insertBefore(wBtn, ref);
        tools.insertBefore(cBtn, ref);
        tools.insertBefore(lBtn, ref);
        tools.insertBefore(hBtn, ref);
      } else {
        tools.appendChild(wBtn);
        tools.appendChild(cBtn);
        tools.appendChild(lBtn);
        tools.appendChild(hBtn);
      }
      syncShowAllGlobalBtn();
    }
    applyCompactClass();

    var header = document.querySelector(".rm-top");
    var scrollEl = document.querySelector(".rm-scroll");
    if (header && scrollEl && !document.getElementById("rm-filterbar")) {
      if (isWorkboard() && !document.getElementById("rm-colbar")) {
        var colBar = document.createElement("div");
        colBar.className = "rm-colbar";
        colBar.id = "rm-colbar";
        header.parentNode.insertBefore(colBar, scrollEl);
      }

      var bar = document.createElement("div");
      bar.className = "rm-filterbar";
      bar.id = "rm-filterbar";

      var search = document.createElement("input");
      search.type = "search";
      search.className = "rm-search";
      search.id = "rm-search";
      search.placeholder = isWorkboard()
        ? "Filter by ID, title, owner, tag\u2026  ( / )"
        : "Filter by ID, title, owner\u2026  ( / )";
      search.addEventListener("input", function () {
        filterState.query = search.value || "";
        render();
      });
      bar.appendChild(search);

      var ownerSel = document.createElement("select");
      ownerSel.className = "rm-owner-filter";
      ownerSel.id = "rm-owner-filter";
      ownerSel.title = "Filter by assigned owner";
      ownerSel.addEventListener("change", function () {
        filterState.owner = ownerSel.value || "";
        render();
        if (filterState.owner) {
          window.setTimeout(scrollToFirstFilterMatch, 20);
        }
      });
      bar.appendChild(ownerSel);

      var tagSel = document.createElement("select");
      tagSel.className = "rm-owner-filter";
      tagSel.id = "rm-tag-filter";
      tagSel.title = "Filter by project tag";
      tagSel.hidden = true;
      tagSel.addEventListener("change", function () {
        filterState.tag = tagSel.value || "";
        render();
        if (filterState.tag) {
          window.setTimeout(scrollToFirstFilterMatch, 20);
        }
      });
      bar.appendChild(tagSel);

      function makeChip(id, key, label) {
        var b = document.createElement("button");
        b.type = "button";
        b.id = id;
        b.className = "rm-fchip";
        b.textContent = label;
        b.addEventListener("click", function () {
          filterState[key] = !filterState[key];
          render();
          if (filterState[key]) {
            window.setTimeout(scrollToFirstFilterMatch, 20);
          }
        });
        bar.appendChild(b);
        return b;
      }
      if (isWorkboard()) {
        makeChip("rm-chip-triage", "triage", "Needs Triage");
        makeChip("rm-chip-unassigned", "unassigned", "Unassigned");
        makeChip("rm-chip-roadmaps", "roadmaps", "Roadmaps");
      }
      makeChip("rm-chip-unest", "unestimated", "Unestimated");
      makeChip("rm-chip-hot", "hot", "Hot / Blocked");
      makeChip("rm-chip-stale", "stale", "Stale");
      makeChip("rm-chip-risks", "risks", "Risks");

      if (!isWorkboard()) {
        var commonTagsBtn = document.createElement("button");
        commonTagsBtn.type = "button";
        commonTagsBtn.id = "rm-common-tags-btn";
        commonTagsBtn.className = "rm-fchip";
        commonTagsBtn.hidden = true;
        commonTagsBtn.addEventListener("click", function () {
          showCommonTags = !showCommonTags;
          render();
        });
        bar.appendChild(commonTagsBtn);
      }

      var countEl = document.createElement("span");
      countEl.className = "rm-filter-count";
      countEl.id = "rm-filter-count";
      bar.appendChild(countEl);

      var clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "rm-filter-clear";
      clearBtn.id = "rm-filter-clear";
      clearBtn.textContent = "Clear";
      clearBtn.hidden = true;
      clearBtn.addEventListener("click", function () {
        filterState.query = "";
        filterState.owner = "";
        filterState.tag = "";
        filterState.columns = {};
        filterState.triage = false;
        filterState.unassigned = false;
        filterState.roadmaps = false;
        filterState.unestimated = false;
        filterState.hot = false;
        filterState.stale = false;
        filterState.risks = false;
        search.value = "";
        ownerSel.value = "";
        tagSel.value = "";
        render();
      });
      bar.appendChild(clearBtn);

      header.parentNode.insertBefore(bar, scrollEl);

      var drawer = document.createElement("section");
      drawer.className = "rm-workload";
      drawer.id = "rm-workload-drawer";
      drawer.hidden = true;
      header.parentNode.insertBefore(drawer, scrollEl);
    }
  }

  function backwardDepsForTask(task) {
    var out = [];
    if (!task || task.isRoot || task.locked || isDoneForPlan(task)) {
      return out;
    }
    var taskRel = primaryRelease(task);
    if (!taskRel) {
      return out;
    }
    var i;
    var p;
    var c;
    var pRel;
    var cRel;
    // In Phabricator, subtasks block their parents:
    // subtask (blocker) should finish BEFORE or IN the same release as parent (blocked).
    // A backward dependency exists when an open subtask is scheduled LATER than its open parent.
    var pids = task.parentIds || [];
    for (i = 0; i < pids.length; i++) {
      p = taskById(pids[i]);
      if (!p || p.isRoot || p.locked || isDoneForPlan(p)) {
        continue;
      }
      pRel = primaryRelease(p);
      if (pRel && cmpRel(taskRel, pRel) > 0) {
        out.push({
          kind: "later-than-parent",
          other: p,
          otherRel: pRel,
          taskRel: taskRel,
          text: "Blocks " + p.monogram + " (" + pRel + ") but scheduled later in " + taskRel
        });
      }
    }
    var cids = task.subtaskIds || [];
    for (i = 0; i < cids.length; i++) {
      c = taskById(cids[i]);
      if (!c || c.isRoot || c.locked || isDoneForPlan(c)) {
        continue;
      }
      cRel = primaryRelease(c);
      if (cRel && cmpRel(cRel, taskRel) > 0) {
        out.push({
          kind: "earlier-than-child",
          other: c,
          otherRel: cRel,
          taskRel: taskRel,
          text: "Blocked by " + c.monogram + " (" + cRel + ") scheduled after " + taskRel
        });
      }
    }
    return out;
  }

  function subtreeStats(task) {
    var total = 0;
    var done = 0;
    var openDays = 0;
    var seen = {};
    var stack = (task && task.subtaskIds) ? task.subtaskIds.slice() : [];
    var guard = 0;
    while (stack.length && guard < 600) {
      guard++;
      var id = stack.pop();
      if (!id || seen[id] || id === task.id) {
        continue;
      }
      seen[id] = true;
      var child = taskById(id);
      if (!child || child.isRoot || child.locked) {
        continue;
      }
      total++;
      if (isDoneForPlan(child)) {
        done++;
      } else if (child.fibonacci && !child.hasRoadmap) {
        openDays += Number(child.fibonacci);
      }
      var kids = child.subtaskIds || [];
      for (var i = 0; i < kids.length; i++) {
        if (!seen[kids[i]]) {
          stack.push(kids[i]);
        }
      }
    }
    return { total: total, done: done, openDays: openDays };
  }

  function formatUtcDay(epochSec) {
    var d = new Date(Number(epochSec) * 1000);
    if (isNaN(d.getTime())) {
      return "";
    }
    var mm = String(d.getUTCMonth() + 1);
    var dd = String(d.getUTCDate());
    return d.getUTCFullYear() + "-" + (mm.length < 2 ? "0" + mm : mm) + "-" + (dd.length < 2 ? "0" + dd : dd);
  }

  function staleDaysForTask(task) {
    if (!task || task.isRoot || task.locked || isDoneForPlan(task) || task.hasRoadmap) {
      return 0;
    }
    var mod = Number(task.dateModified || 0);
    if (!mod || !isFinite(mod)) {
      return 0;
    }
    var ageDays = Math.floor((Date.now() / 1000 - mod) / 86400);
    return ageDays >= 14 ? ageDays : 0;
  }

  function isTaskStale(task) {
    return staleDaysForTask(task) >= 14;
  }

  function isTaskUnestimated(task) {
    return !!task && !task.isRoot && !task.locked && !isDoneForPlan(task) && !task.hasRoadmap && !task.fibonacci;
  }

  function isTaskHot(task) {
    if (!task || task.isRoot || task.locked || isDoneForPlan(task)) {
      return false;
    }
    return isLate(task) || isBlocked(task) || (typeof task.priorityValue === "number" && task.priorityValue >= 80);
  }

  function isTaskRisk(task) {
    if (!task || task.isRoot || task.locked) {
      return false;
    }
    if (backwardDepsForTask(task).length > 0) {
      return true;
    }
    if (isDoneForPlan(task)) {
      return false;
    }
    return isLate(task) || releaseKind(primaryRelease(task)) === "past";
  }

  function isTaskTriage(task) {
    return !!task && !task.isRoot && !task.locked && !isDoneForPlan(task) && task.priorityValue === 90;
  }

  function isTaskUnassigned(task) {
    return !!task && !task.isRoot && !task.locked && !isDoneForPlan(task) && !task.owner;
  }

  function columnTone(name, phid) {
    var n = String(name || "").toLowerCase();
    if (/incoming|inbox|triage|new|request|intake/.test(n)) { return "violet"; }
    if (/backlog|to\s*do|queue|icebox/.test(n)) { return "slate"; }
    if (/sprint|ready|planned|next/.test(n)) { return "blue"; }
    if (/doing|progress|active|wip|dev/.test(n)) { return "amber"; }
    if (/hold|block|wait|pause|stuck/.test(n)) { return "red"; }
    if (/deploy|review|qa|test|staging|verify/.test(n)) { return "teal"; }
    if (/done|complete|ship|closed|archiv|resolved/.test(n)) { return "green"; }
    var palette = ["indigo", "blue", "teal", "amber", "violet", "red", "green", "slate"];
    var idx = columnOrderIndex(phid);
    if (idx < 9999) {
      return palette[idx % palette.length];
    }
    var h = 0;
    for (var i = 0; i < n.length; i++) {
      h = (h * 31 + n.charCodeAt(i)) & 0x7fffffff;
    }
    return palette[h % palette.length];
  }

  function hasColumnFilter() {
    return Object.keys(filterState.columns || {}).length > 0;
  }

  function hasActiveFilter() {
    return !!(
      (filterState.query && filterState.query.trim())
      || filterState.owner
      || filterState.tag
      || hasColumnFilter()
      || filterState.triage
      || filterState.unassigned
      || filterState.roadmaps
      || filterState.unestimated
      || filterState.hot
      || filterState.stale
      || filterState.risks
    );
  }

  function taskMatchesFilter(task) {
    if (!task || task.isRoot) {
      return false;
    }
    var q = (filterState.query || "").trim().toLowerCase();
    if (q) {
      var hay = [
        task.monogram || "",
        task.title || "",
        task.owner || "(none)",
        task.statusName || "",
        task.columnName || "",
        (task.tags || []).join(" "),
        (task.releases || []).join(" ")
      ].join(" ").toLowerCase();
      if (hay.indexOf(q) === -1) {
        return false;
      }
    }
    if (filterState.owner === "__none__") {
      if (task.owner) {
        return false;
      }
    } else if (filterState.owner) {
      if (task.owner !== filterState.owner) {
        return false;
      }
    }
    if (filterState.tag) {
      var tags = task.tags || [];
      if (tags.indexOf(filterState.tag) === -1) {
        return false;
      }
    }
    if (hasColumnFilter()) {
      var cPhid = task.columnPHID || "__none__";
      if (!filterState.columns[cPhid]) {
        return false;
      }
    }
    if (filterState.triage && !isTaskTriage(task)) {
      return false;
    }
    if (filterState.unassigned && !isTaskUnassigned(task)) {
      return false;
    }
    if (filterState.roadmaps && !task.hasRoadmap) {
      return false;
    }
    if (filterState.unestimated && !isTaskUnestimated(task)) {
      return false;
    }
    if (filterState.hot && !isTaskHot(task)) {
      return false;
    }
    if (filterState.stale && !isTaskStale(task)) {
      return false;
    }
    if (filterState.risks && !isTaskRisk(task)) {
      return false;
    }
    return true;
  }

  function computeBoardHealthAndFilters() {
    var total = 0;
    var done = 0;
    var openDays = 0;
    var unest = 0;
    var hot = 0;
    var staleCount = 0;
    var riskTasks = 0;
    var backTasks = 0;
    var overdue = 0;
    var spillover = 0;
    var triageCount = 0;
    var unassignedCount = 0;
    var roadmapCount = 0;
    var owners = {};
    var tagCounts = {};
    var colCounts = {};
    var i;
    var t;
    for (i = 0; i < DATA.tasks.length; i++) {
      t = DATA.tasks[i];
      if (t.isRoot || t.locked) {
        continue;
      }
      total++;
      if (isDoneForPlan(t)) {
        done++;
      } else {
        if (t.fibonacci && !t.hasRoadmap) {
          openDays += Number(t.fibonacci);
        }
        if (isLate(t)) {
          overdue++;
        }
        if (releaseKind(primaryRelease(t)) === "past") {
          spillover++;
        }
      }
      if (t.owner) {
        owners[t.owner] = true;
      }
      if (t.columnPHID) {
        colCounts[t.columnPHID] = (colCounts[t.columnPHID] || 0) + 1;
      }
      if (t.tags && t.tags.length) {
        for (var ti = 0; ti < t.tags.length; ti++) {
          tagCounts[t.tags[ti]] = (tagCounts[t.tags[ti]] || 0) + 1;
        }
      }
      if (isTaskTriage(t)) {
        triageCount++;
      }
      if (isTaskUnassigned(t)) {
        unassignedCount++;
      }
      if (t.hasRoadmap) {
        roadmapCount++;
      }
      if (isTaskUnestimated(t)) {
        unest++;
      }
      if (isTaskHot(t)) {
        hot++;
      }
      if (isTaskStale(t)) {
        staleCount++;
      }
      if (backwardDepsForTask(t).length > 0) {
        backTasks++;
      }
      if (isTaskRisk(t)) {
        riskTasks++;
      }
    }

    // Update dynamic workboard column filter strip
    var colBar = document.getElementById("rm-colbar");
    if (colBar && isWorkboard()) {
      colBar.innerHTML = "";
      var cols = DATA.columns || [];
      if (cols.length) {
        colBar.hidden = false;
        var allSelected = !hasColumnFilter();
        var allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = "rm-col-chip" + (allSelected ? " on" : "");
        allBtn.textContent = "All columns (" + total + ")";
        allBtn.addEventListener("click", function () {
          filterState.columns = {};
          render();
        });
        colBar.appendChild(allBtn);
        for (var ci = 0; ci < cols.length; ci++) {
          (function (colDef) {
            var cnt = colCounts[colDef.phid] || 0;
            var isOn = !!filterState.columns[colDef.phid];
            var tone = columnTone(colDef.name, colDef.phid);
            var cb = document.createElement("button");
            cb.type = "button";
            cb.className = "rm-col-chip rm-ctone-" + tone + (isOn ? " on" : "") + (cnt === 0 ? " is-zero" : "");
            cb.setAttribute("data-col-phid", colDef.phid);
            var dot = document.createElement("span");
            dot.className = "rm-col-dot";
            cb.appendChild(dot);
            cb.appendChild(document.createTextNode(colDef.name + " (" + cnt + ")"));
            cb.addEventListener("click", function () {
              if (filterState.columns[colDef.phid]) {
                delete filterState.columns[colDef.phid];
                render();
                return;
              }
              filterState.columns[colDef.phid] = true;
              var hasHiddenDoneInCol = false;
              for (var hi = 0; hi < DATA.tasks.length; hi++) {
                var ht = DATA.tasks[hi];
                if (ht && !ht.isRoot && ht.columnPHID === colDef.phid && hiddenByOpenFilter(ht)) {
                  hasHiddenDoneInCol = true;
                  break;
                }
              }
              if (hasHiddenDoneInCol) {
                openOnly = {};
                persistFolds();
              }
              //<edit>
              var curLoadedCols = (DATA.closedLoaded && Array.isArray(DATA.closedLoaded.columns))
                ? DATA.closedLoaded.columns
                : [];
              var curLoadedRels = (DATA.closedLoaded && Array.isArray(DATA.closedLoaded.releases))
                ? DATA.closedLoaded.releases
                : [];
              if (cnt === 0
                  && canEdit()
                  && Number(DATA.closedAvailableCount || 0) > 0
                  && curLoadedCols.indexOf(colDef.phid) === -1) {
                openOnly = {};
                persistFolds();
                closedLoading = true;
                render();
                ping("Loading closed tasks in " + colDef.name + "\u2026", true);
                write({
                  action: "reload",
                  pattern: DATA.pattern || "",
                  closedReleases: curLoadedRels.slice(),
                  closedColumns: curLoadedCols.concat([colDef.phid]),
                  visibleReleases: releaseNames()
                }, function () {});
                return;
              }
              //</edit>
              render();
            });
            colBar.appendChild(cb);
          })(cols[ci]);
        }
      } else {
        colBar.hidden = true;
      }
    }

    var active = hasActiveFilter();
    activeFilterMatches = active ? {} : null;
    filterOpenAncestors = {};
    filterOpenColumns = {};
    var matchCount = 0;
    if (active) {
      for (i = 0; i < DATA.tasks.length; i++) {
        t = DATA.tasks[i];
        if (t.isRoot) {
          continue;
        }
        if (taskMatchesFilter(t)) {
          activeFilterMatches[t.id] = true;
          matchCount++;
          filterOpenColumns[primaryRelease(t) || ""] = true;
          var anc = sameReleaseParent(t);
          var guard = 0;
          while (anc && guard < 12) {
            guard++;
            filterOpenAncestors[anc.id] = true;
            anc = sameReleaseParent(anc);
          }
        }
      }
    }

    // Update header health strip
    var topLeft = document.querySelector(".rm-top > div:first-child");
    if (topLeft) {
      var healthEl = document.getElementById("rm-health");
      if (!healthEl) {
        healthEl = document.createElement("div");
        healthEl.id = "rm-health";
        healthEl.className = "rm-health";
        topLeft.appendChild(healthEl);
      }
      healthEl.innerHTML = "";
      var displayDone = done;
      var displayTotal = total;
      var displayOpen = total - done;
      if (isWorkboard()) {
        displayDone = Math.max(done, Number(DATA.closedAvailableCount || 0));
        displayTotal = displayOpen + displayDone;
      }
      var pct = displayTotal ? Math.round(100 * displayDone / displayTotal) : 0;
      var bar = document.createElement("span");
      bar.className = "rm-health-bar";
      var barFill = document.createElement("i");
      barFill.style.width = pct + "%";
      bar.appendChild(barFill);
      healthEl.appendChild(bar);

      var txt = document.createElement("span");
      txt.className = "rm-health-text";
      txt.textContent = displayDone + " / " + displayTotal + " done (" + pct + "%)"
        + (isWorkboard() ? (" \u00b7 " + displayOpen + " open") : "")
        + (openDays ? " \u00b7 " + formatEffort(openDays) + " open" : "");
      healthEl.appendChild(txt);

      if (riskTasks > 0) {
        var rPill = document.createElement("button");
        rPill.type = "button";
        rPill.className = "rm-risk-pill" + (filterState.risks ? " on" : "");
        rPill.textContent = "\u26a0 " + riskTasks + (riskTasks === 1 ? " risk" : " risks");
        var parts = [];
        if (backTasks) { parts.push(backTasks + " backward dep"); }
        if (overdue) { parts.push(overdue + " overdue"); }
        if (spillover) { parts.push(spillover + " open in past release"); }
        rPill.title = parts.join(" \u00b7 ") + " (click to filter)";
        rPill.addEventListener("click", function () {
          filterState.risks = !filterState.risks;
          render();
          if (filterState.risks) {
            window.setTimeout(scrollToFirstFilterMatch, 20);
          }
        });
        healthEl.appendChild(rPill);
      }
    }

    // Update filter bar chips & owner options
    var ownerSel = document.getElementById("rm-owner-filter");
    if (ownerSel) {
      var prevOwner = filterState.owner;
      var ownerNames = Object.keys(owners).sort();
      ownerSel.innerHTML = "";
      var optAll = document.createElement("option");
      optAll.value = "";
      optAll.textContent = "All owners";
      ownerSel.appendChild(optAll);
      var optNone = document.createElement("option");
      optNone.value = "__none__";
      optNone.textContent = "(unassigned)";
      ownerSel.appendChild(optNone);
      for (i = 0; i < ownerNames.length; i++) {
        var o = document.createElement("option");
        o.value = ownerNames[i];
        o.textContent = "@" + ownerNames[i];
        ownerSel.appendChild(o);
      }
      ownerSel.value = prevOwner;
    }

    var commonTagsInfo = computeCommonTags();
    var tagSel = document.getElementById("rm-tag-filter");
    if (tagSel) {
      var tagNames = Object.keys(tagCounts).filter(function (tg) {
        return isWorkboard() || showCommonTags || !commonTagsInfo.map[tg];
      }).sort(cmpNatural);
      if (tagNames.length) {
        tagSel.hidden = false;
        var prevTag = filterState.tag;
        tagSel.innerHTML = "";
        var optAllTags = document.createElement("option");
        optAllTags.value = "";
        optAllTags.textContent = "All tags";
        tagSel.appendChild(optAllTags);
        for (i = 0; i < tagNames.length; i++) {
          var to = document.createElement("option");
          to.value = tagNames[i];
          to.textContent = tagNames[i] + " (" + tagCounts[tagNames[i]] + ")";
          tagSel.appendChild(to);
        }
        tagSel.value = prevTag;
      } else {
        tagSel.hidden = true;
      }
    }

    var commonTagsBtn = document.getElementById("rm-common-tags-btn");
    syncShowAllGlobalBtn();
    if (commonTagsBtn) {
      if (!isWorkboard() && commonTagsInfo.list.length > 0) {
        commonTagsBtn.hidden = false;
        commonTagsBtn.className = "rm-fchip" + (showCommonTags ? " on" : "");
        commonTagsBtn.textContent = (showCommonTags ? "Hide common tags (" : "Show common tags (") + commonTagsInfo.list.length + ")";
        commonTagsBtn.title = "Shared on all tasks: " + commonTagsInfo.list.join(", ");
      } else {
        commonTagsBtn.hidden = true;
      }
    }

    var chipTriage = document.getElementById("rm-chip-triage");
    if (chipTriage) {
      chipTriage.textContent = "Needs Triage (" + triageCount + ")";
      chipTriage.className = "rm-fchip" + (triageCount > 0 ? " is-triage" : "") + (filterState.triage ? " on" : "");
    }
    var chipUnassigned = document.getElementById("rm-chip-unassigned");
    if (chipUnassigned) {
      chipUnassigned.textContent = "Unassigned (" + unassignedCount + ")";
      chipUnassigned.className = "rm-fchip" + (filterState.unassigned ? " on" : "");
    }
    var chipRoadmaps = document.getElementById("rm-chip-roadmaps");
    if (chipRoadmaps) {
      chipRoadmaps.textContent = "Roadmaps (" + roadmapCount + ")";
      chipRoadmaps.className = "rm-fchip" + (filterState.roadmaps ? " on" : "");
    }

    var chipUnest = document.getElementById("rm-chip-unest");
    if (chipUnest) {
      chipUnest.textContent = "Unestimated (" + unest + ")";
      chipUnest.className = "rm-fchip" + (filterState.unestimated ? " on" : "");
    }
    var chipHot = document.getElementById("rm-chip-hot");
    if (chipHot) {
      chipHot.textContent = "Hot / Blocked (" + hot + ")";
      chipHot.className = "rm-fchip" + (filterState.hot ? " on" : "");
    }
    var chipStale = document.getElementById("rm-chip-stale");
    if (chipStale) {
      chipStale.textContent = "Stale (" + staleCount + ")";
      chipStale.className = "rm-fchip" + (staleCount > 0 ? " is-stale" : "") + (filterState.stale ? " on" : "");
      chipStale.title = "Open tasks with no updates in 14+ days";
    }
    var chipRisks = document.getElementById("rm-chip-risks");
    if (chipRisks) {
      chipRisks.textContent = "Risks (" + riskTasks + ")";
      chipRisks.className = "rm-fchip" + (riskTasks > 0 ? " is-risk" : "") + (filterState.risks ? " on" : "");
    }
    var countEl = document.getElementById("rm-filter-count");
    if (countEl) {
      countEl.textContent = active ? ("Matching " + matchCount + " / " + total) : "";
    }
    var clearBtn = document.getElementById("rm-filter-clear");
    if (clearBtn) {
      clearBtn.hidden = !active;
    }
  }

  function toggleWorkloadDrawer() {
    workloadOpen = !workloadOpen;
    var btn = document.getElementById("rm-workload");
    if (btn) {
      btn.className = "rm-text" + (workloadOpen ? " is-active" : "");
    }
    var drawer = document.getElementById("rm-workload-drawer");
    if (drawer) {
      drawer.hidden = !workloadOpen;
    }
    if (workloadOpen) {
      renderWorkloadDrawer();
    }
    window.setTimeout(drawLines, 40);
  }

  function renderWorkloadDrawer() {
    var drawer = document.getElementById("rm-workload-drawer");
    if (!drawer || !workloadOpen) {
      return;
    }
    var names = releaseNames();
    var relCols = [];
    var hasUnplannedOpen = false;
    var openByRel = {};
    var i;
    var t;
    for (i = 0; i < DATA.tasks.length; i++) {
      t = DATA.tasks[i];
      if (t.isRoot || t.locked || isDoneForPlan(t) || t.hasRoadmap) {
        continue;
      }
      var r = primaryRelease(t) || "";
      if (!r) {
        hasUnplannedOpen = true;
      }
      openByRel[r] = (openByRel[r] || 0) + 1;
    }
    if (hasUnplannedOpen) {
      relCols.push({ key: "", label: "No release", kind: "none", capacity: null });
    }
    for (i = 0; i < names.length; i++) {
      var rName = names[i];
      var rKind = releaseKind(rName);
      if (rKind === "current" || rKind === "future" || openByRel[rName]) {
        relCols.push({ key: rName, label: rName, kind: rKind, capacity: releaseCapacity(rName) });
      }
    }

    var rowsByOwner = {};
    var relTotals = {};
    var grandOpen = 0;
    var grandDays = 0;
    var grandUnest = 0;
    for (i = 0; i < DATA.tasks.length; i++) {
      t = DATA.tasks[i];
      if (t.isRoot || t.locked || isDoneForPlan(t) || t.hasRoadmap) {
        continue;
      }
      var oKey = t.owner ? t.owner : "__none__";
      if (!rowsByOwner[oKey]) {
        rowsByOwner[oKey] = {
          key: oKey,
          label: t.owner ? ("@" + t.owner) : "(unassigned)",
          unassigned: !t.owner,
          open: 0,
          days: 0,
          unest: 0,
          byRel: {}
        };
      }
      var oRow = rowsByOwner[oKey];
      var rk = primaryRelease(t) || "";
      if (!oRow.byRel[rk]) {
        oRow.byRel[rk] = { open: 0, days: 0, unest: 0 };
      }
      var dVal = t.fibonacci ? Number(t.fibonacci) : 0;
      oRow.open++;
      oRow.days += dVal;
      oRow.byRel[rk].open++;
      oRow.byRel[rk].days += dVal;
      grandOpen++;
      grandDays += dVal;
      if (!relTotals[rk]) {
        relTotals[rk] = { open: 0, days: 0, unest: 0 };
      }
      relTotals[rk].open++;
      relTotals[rk].days += dVal;
      if (!dVal) {
        oRow.unest++;
        oRow.byRel[rk].unest++;
        relTotals[rk].unest++;
        grandUnest++;
      }
    }

    var ownerRows = Object.keys(rowsByOwner).map(function (k) { return rowsByOwner[k]; });
    ownerRows.sort(function (a, b) {
      if (b.days !== a.days) {
        return b.days - a.days;
      }
      if (b.open !== a.open) {
        return b.open - a.open;
      }
      if (a.unassigned !== b.unassigned) {
        return a.unassigned ? -1 : 1;
      }
      return a.label < b.label ? -1 : (a.label > b.label ? 1 : 0);
    });

    drawer.innerHTML = "";
    var head = document.createElement("div");
    head.className = "rm-wl-head";
    var title = document.createElement("div");
    title.className = "rm-wl-title";
    title.textContent = "Owner Workload \u00b7 open days by release";
    var hint = document.createElement("span");
    hint.className = "rm-wl-hint";
    hint.textContent = "Click any owner to filter the board";
    title.appendChild(hint);
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "rm-wl-close";
    closeBtn.textContent = "\u00d7";
    closeBtn.title = "Close workload breakdown (W)";
    closeBtn.addEventListener("click", toggleWorkloadDrawer);
    head.appendChild(title);
    head.appendChild(closeBtn);
    drawer.appendChild(head);

    if (!ownerRows.length) {
      var noneMsg = document.createElement("div");
      noneMsg.className = "rm-wl-empty";
      noneMsg.textContent = "No open tasks on this roadmap.";
      drawer.appendChild(noneMsg);
      return;
    }

    var wrap = document.createElement("div");
    wrap.className = "rm-wl-table-wrap";
    var tbl = document.createElement("table");
    tbl.className = "rm-wl-table";
    var thead = document.createElement("thead");
    var hr = document.createElement("tr");
    var thOwner = document.createElement("th");
    thOwner.textContent = "Owner";
    hr.appendChild(thOwner);
    var thOpen = document.createElement("th");
    thOpen.className = "num";
    thOpen.textContent = "Open";
    hr.appendChild(thOpen);
    var thTotal = document.createElement("th");
    thTotal.className = "num";
    thTotal.textContent = DATA.daysUnit === "pts" ? "Total Points" : "Total Days";
    hr.appendChild(thTotal);
    for (i = 0; i < relCols.length; i++) {
      var thR = document.createElement("th");
      thR.className = "num rm-wl-rel-" + relCols[i].kind;
      thR.textContent = relCols[i].label;
      if (relCols[i].capacity) {
        var capSub = document.createElement("span");
        capSub.className = "rm-wl-cap";
        capSub.textContent = "/" + formatEffort(relCols[i].capacity);
        if (releaseCapacitySource(relCols[i].key) === "local") {
          capSub.title = "Local browser capacity budget (saved in Chrome extension)";
        }
        thR.appendChild(capSub);
      }
      hr.appendChild(thR);
    }
    thead.appendChild(hr);
    tbl.appendChild(thead);

    var tbody = document.createElement("tbody");
    for (i = 0; i < ownerRows.length; i++) {
      (function (o) {
        var tr = document.createElement("tr");
        var isSel = filterState.owner === o.key;
        if (o.unassigned) {
          tr.className = "is-unassigned" + (isSel ? " is-selected" : "");
        } else if (isSel) {
          tr.className = "is-selected";
        }
        tr.setAttribute("data-owner", o.key);

        var tdName = document.createElement("td");
        var ownerBtn = document.createElement("button");
        ownerBtn.type = "button";
        ownerBtn.className = "rm-wl-owner" + (o.unassigned ? " is-unassigned" : "") + (isSel ? " is-selected" : "");
        ownerBtn.textContent = o.label;
        ownerBtn.title = isSel ? "Clear owner filter" : ("Filter board to " + o.label);
        ownerBtn.addEventListener("click", function () {
          filterState.owner = (filterState.owner === o.key) ? "" : o.key;
          var sel = document.getElementById("rm-owner-filter");
          if (sel) {
            sel.value = filterState.owner;
          }
          render();
          if (filterState.owner) {
            window.setTimeout(scrollToFirstFilterMatch, 20);
          }
        });
        tdName.appendChild(ownerBtn);
        tr.appendChild(tdName);

        var tdOpen = document.createElement("td");
        tdOpen.className = "num";
        tdOpen.textContent = String(o.open);
        tr.appendChild(tdOpen);

        var tdDays = document.createElement("td");
        tdDays.className = "num rm-wl-strong";
        tdDays.textContent = formatEffort(o.days);
        if (o.unest > 0) {
          var uTag = document.createElement("span");
          uTag.className = "rm-wl-unest";
          uTag.textContent = " +" + o.unest + "?";
          uTag.title = o.unest + " unestimated open " + (o.unest === 1 ? "task" : "tasks");
          tdDays.appendChild(uTag);
        }
        tr.appendChild(tdDays);

        for (var c = 0; c < relCols.length; c++) {
          var colDef = relCols[c];
          var cell = o.byRel[colDef.key];
          var td = document.createElement("td");
          td.className = "num";
          if (!cell || (!cell.days && !cell.open)) {
            td.className += " is-empty";
            td.textContent = "\u2014";
          } else {
            var cap = colDef.capacity;
            var ratio = cap ? (cell.days / cap) : 0;
            if (cap && cell.days > cap) {
              td.className += " is-over";
            } else if (cap && ratio >= 0.6) {
              td.className += " is-heavy";
            }
            var mainSpan = document.createElement("span");
            mainSpan.textContent = formatEffort(cell.days || 0);
            td.appendChild(mainSpan);
            if (cell.unest > 0) {
              var cu = document.createElement("span");
              cu.className = "rm-wl-unest";
              cu.textContent = " +" + cell.unest + "?";
              cu.title = cell.unest + " unestimated in " + colDef.label;
              td.appendChild(cu);
            }
            if (cap && cell.days > 0) {
              var bar = document.createElement("span");
              bar.className = "rm-wl-bar";
              var fill = document.createElement("i");
              fill.style.width = Math.min(100, Math.round(ratio * 100)) + "%";
              bar.appendChild(fill);
              td.appendChild(bar);
            }
          }
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      })(ownerRows[i]);
    }
    tbl.appendChild(tbody);

    var tfoot = document.createElement("tfoot");
    var fr = document.createElement("tr");
    var ftLabel = document.createElement("th");
    ftLabel.textContent = "Total";
    fr.appendChild(ftLabel);
    var ftOpen = document.createElement("th");
    ftOpen.className = "num";
    ftOpen.textContent = String(grandOpen);
    fr.appendChild(ftOpen);
    var ftDays = document.createElement("th");
    ftDays.className = "num";
    ftDays.textContent = formatEffort(grandDays) + (grandUnest ? (" (+" + grandUnest + "?)") : "");
    fr.appendChild(ftDays);
    for (i = 0; i < relCols.length; i++) {
      var colD = relCols[i];
      var tot = relTotals[colD.key] || { open: 0, days: 0, unest: 0 };
      var ft = document.createElement("th");
      ft.className = "num";
      var overAmt = (colD.capacity && tot.days > colD.capacity) ? (tot.days - colD.capacity) : 0;
      if (overAmt > 0) {
        ft.className += " is-over";
      }
      ft.textContent = formatEffort(tot.days) + (overAmt > 0 ? (" (+" + formatEffort(overAmt) + ")") : "");
      fr.appendChild(ft);
    }
    tfoot.appendChild(fr);
    tbl.appendChild(tfoot);

    wrap.appendChild(tbl);
    drawer.appendChild(wrap);
  }

  function clearSpotlight() {
    var svg = document.getElementById("rm-wires");
    if (svg) {
      var paths = svg.querySelectorAll("path");
      for (var i = 0; i < paths.length; i++) {
        paths[i].classList.remove("is-lit");
        paths[i].classList.remove("is-dim-wire");
      }
    }
    var linked = board.querySelectorAll(".rm-card.is-linked");
    for (var j = 0; j < linked.length; j++) {
      linked[j].classList.remove("is-linked");
    }
  }

  function spotlightTask(taskId) {
    if (dragging) {
      return;
    }
    var svg = document.getElementById("rm-wires");
    if (!svg) {
      return;
    }
    var idStr = String(taskId);
    var paths = svg.querySelectorAll("path[data-from]");
    if (!paths.length) {
      return;
    }
    var touchedIds = {};
    var anyHit = false;
    var i;
    for (i = 0; i < paths.length; i++) {
      var p = paths[i];
      var fromId = p.getAttribute("data-from");
      var toId = p.getAttribute("data-to");
      if (fromId === idStr || toId === idStr) {
        anyHit = true;
        touchedIds[fromId] = true;
        touchedIds[toId] = true;
      }
    }
    if (!anyHit) {
      return;
    }
    for (i = 0; i < paths.length; i++) {
      var pt = paths[i];
      var hit = pt.getAttribute("data-from") === idStr || pt.getAttribute("data-to") === idStr;
      pt.classList.toggle("is-lit", hit);
      pt.classList.toggle("is-dim-wire", !hit);
    }
    Object.keys(touchedIds).forEach(function (cid) {
      if (cid === idStr) {
        return;
      }
      var el = cardNode(Number(cid));
      if (el) {
        el.classList.add("is-linked");
      }
    });
  }

  function scheduleDrawLines() {
    if (!hasCrossColumnWires || scrollDrawRaf) {
      return;
    }
    scrollDrawRaf = window.requestAnimationFrame(function () {
      scrollDrawRaf = 0;
      drawLines();
    });
  }

  function render() {
    var root = rootTask();
    var baseTitle = isWorkboard()
      ? (DATA.projectName || "Workboard Roadmap")
      : (root ? root.monogram + " " + root.title : "Roadmap");
    document.getElementById("rm-title").textContent = baseTitle;
    var titleLink = document.getElementById("rm-title-link");
    if (isWorkboard() && titleLink) {
      titleLink.href = DATA.projectUri || "#";
      titleLink.target = "_blank";
      titleLink.rel = "noopener";
    } else if (root && titleLink) {
      titleLink.href = root.uri;
      titleLink.target = "_blank";
      titleLink.rel = "noopener";
    }
    var h1 = titleLink ? titleLink.parentNode : null;
    var oldBadge = h1 ? h1.querySelector(".rm-static-badge") : null;
    if (oldBadge && oldBadge.parentNode) {
      oldBadge.parentNode.removeChild(oldBadge);
    }
    var oldBack = h1 ? h1.querySelector(".rm-back-wb") : null;
    if (oldBack && oldBack.parentNode) {
      oldBack.parentNode.removeChild(oldBack);
    }
    if (isWorkboard() && h1) {
      var backEl;
      if (window.__rmExtensionBridge && window.__rmExtensionBridge.closeOverlay) {
        backEl = document.createElement("button");
        backEl.type = "button";
        backEl.className = "rm-back-wb";
        backEl.textContent = "\u2190 Workboard";
        backEl.title = "Return to native Phabricator workboard";
        backEl.addEventListener("click", function () {
          window.__rmExtensionBridge.closeOverlay();
        });
      } else if (DATA.projectUri) {
        backEl = document.createElement("a");
        backEl.className = "rm-back-wb";
        backEl.href = DATA.projectUri;
        backEl.target = "_top";
        backEl.textContent = "\u2190 Workboard";
        backEl.title = "Back to Phabricator workboard";
      }
      if (backEl) {
        h1.appendChild(backEl);
      }
    }
    if (isStaticSnapshot()) {
      var stamp = formatGeneratedAt(DATA.generatedAt);
      var suffix = stamp ? "Static \u00b7 Generated " + stamp : "Static snapshot";
      document.title = baseTitle + " \u2014 " + suffix;
      if (h1) {
        var badge = document.createElement("span");
        badge.className = "rm-static-badge";
        badge.textContent = suffix;
        h1.appendChild(badge);
      }
    } else {
      document.title = baseTitle;
    }
    var kick = document.querySelector(".rm-kicker");
    if (kick) {
      if (isWorkboard()) {
        kick.innerHTML = "";
        var curLbl = document.createElement("span");
        curLbl.textContent = "Workboard Roadmap \u00b7 Current ";
        kick.appendChild(curLbl);
        var curActive = currentReleases()[0] || "";
        var curOpts = windowedReleases(allKnownReleases(), curActive ? (function () { var m = {}; m[curActive] = true; return m; })() : null);
        if (curOpts.length) {
          var curSel = document.createElement("select");
          curSel.id = "rm-current-rel";
          curSel.className = "rm-kicker-select";
          curSel.title = "Select the active current release band";
          for (var ri = 0; ri < curOpts.length; ri++) {
            var ro = document.createElement("option");
            ro.value = curOpts[ri];
            ro.textContent = curOpts[ri];
            if (curOpts[ri] === curActive) {
              ro.selected = true;
            }
            curSel.appendChild(ro);
          }
          curSel.addEventListener("change", function () {
            setWorkboardCurrentRelease(curSel.value);
          });
          kick.appendChild(curSel);
        } else {
          var noRelSpan = document.createElement("span");
          noRelSpan.textContent = "none";
          kick.appendChild(noRelSpan);
        }
        var patSpan = document.createElement("button");
        patSpan.type = "button";
        patSpan.id = "rm-pattern-btn";
        patSpan.className = "rm-kicker-pill";
        patSpan.textContent = "Pattern: " + (DATA.pattern || "none");
        patSpan.title = "Release tag pattern for this workboard";
        //<edit>
        if (canEdit()) {
          patSpan.title = "Click to change release tag pattern";
          patSpan.addEventListener("click", function () {
            openPatternModal();
          });
        }
        //</edit>
        kick.appendChild(patSpan);
      } else {
        var current = currentReleases();
        kick.textContent = current.length
          ? "Current " + current.join(", ")
          : "No release tag on this roadmap";
      }
    }
    //<edit>
    var closedBtn = document.getElementById("rm-closed-btn");
    if (closedBtn && isWorkboard()) {
      var avail = Number(DATA.closedAvailableCount || 0);
      var loadedRels = (DATA.closedLoaded && DATA.closedLoaded.releases) ? DATA.closedLoaded.releases : [];
      var loadedCols = (DATA.closedLoaded && DATA.closedLoaded.columns) ? DATA.closedLoaded.columns : [];
      var loadedAny = loadedRels.length > 0 || loadedCols.length > 0;
      if (avail > 0 || loadedAny || closedLoading) {
        closedBtn.hidden = false;
        closedBtn.disabled = !!closedLoading;
        closedBtn.className = "rm-text" + (loadedAny ? " on" : "") + (closedLoading ? " is-loading" : "");
        closedBtn.textContent = closedLoading
          ? "Loading closed\u2026"
          : (loadedAny
            ? ("Closed (" + (loadedRels.length + loadedCols.length) + " scope" + ((loadedRels.length + loadedCols.length) === 1 ? "" : "s") + ")")
            : ("+ Closed (" + avail + ")"));
      } else {
        closedBtn.hidden = true;
      }
    }
    //</edit>
    computeBoardHealthAndFilters();
    renderWorkloadDrawer();
    var savedColScrolls = {};
    var prevCols = board.querySelectorAll(".rm-col");
    var pi;
    for (pi = 0; pi < prevCols.length; pi++) {
      var prevNest = prevCols[pi].querySelector(".rm-col-nest");
      if (prevNest && prevNest.scrollTop > 0) {
        savedColScrolls[prevCols[pi].getAttribute("data-release") || ""] = prevNest.scrollTop;
      }
    }
    board.innerHTML = "";
    var names = releaseNames();
    var unplanned = tasksIn(null);
    if (unplanned.length || dragging || isWorkboard()) {
      board.appendChild(columnEl(null, "No release", unplanned));
    }
    var i;
    for (i = 0; i < names.length; i++) {
      board.appendChild(columnEl(names[i], names[i], tasksIn(names[i])));
    }
    if (isWorkboard()) {
      var newCols = board.querySelectorAll(".rm-col");
      for (pi = 0; pi < newCols.length; pi++) {
        var rKey = newCols[pi].getAttribute("data-release") || "";
        if (savedColScrolls[rKey]) {
          var nextNest = newCols[pi].querySelector(".rm-col-nest");
          if (nextNest) {
            nextNest.scrollTop = savedColScrolls[rKey];
          }
        }
      }
    }
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "rm-wires");
    svg.setAttribute("id", "rm-wires");
    board.appendChild(svg);
    //<edit>
    renderBulkBar();
    renderStagingUi();
    //</edit>
    renderLayoutBar();
    window.setTimeout(drawLines, 0);
  }

  function tasksIn(release) {
    var out = [];
    var i;
    var task;
    for (i = 0; i < DATA.tasks.length; i++) {
      task = DATA.tasks[i];
      if (task.isRoot) {
        continue;
      }
      if (primaryRelease(task) === release) {
        out.push(task);
      }
    }
    return out;
  }

  function columnEl(release, label, tasks) {
    var kind = releaseKind(release);
    var col = document.createElement("section");
    var assigned = 0;
    var open = 0;
    var closedInCol = 0;
    var unestimated = 0;
    var i;
    for (i = 0; i < tasks.length; i++) {
      if (isDoneForPlan(tasks[i])) {
        closedInCol++;
      }
      if (!isDoneForPlan(tasks[i])) {
        open++;
      }
      if (tasks[i].fibonacci && !tasks[i].hasRoadmap) {
        assigned += Number(tasks[i].fibonacci);
      }
      if (isTaskUnestimated(tasks[i])) {
        unestimated++;
      }
    }
    var capacity = releaseCapacity(release);
    var over = capacity && assigned > capacity;
    var wide = kind === "current" || release === nextReleaseName();
    var foldedColumn = !!collapsedColumns[release || ""] && !filterOpenColumns[release || ""];
    var width = columnWidth(release, tasks, foldedColumn);
    col.className = "rm-col rm-" + kind + (over ? " rm-over" : "") + (wide && !foldedColumn ? " rm-wide" : "") + (foldedColumn ? " is-folded" : "");
    col.style.width = width + "px";
    col.style.flex = "0 0 " + width + "px";
    col.setAttribute("data-release", release || "");
    col.setAttribute("data-kind", kind);
    var head = document.createElement("div");
    head.className = "rm-col-head";
    var row = document.createElement("div");
    row.className = "rm-col-row";
    var name = document.createElement("div");
    name.className = "rm-col-name";
    name.textContent = label;
    var kindEl = document.createElement("div");
    kindEl.className = "rm-kind";
    kindEl.textContent = kind === "none" ? "no matching tag" : kind;
    var openDot = null;
    openDot = document.createElement("span");
    openDot.className = "rm-open-dot" + (open ? "" : " is-zero");
    openDot.textContent = String(open);
    openDot.title = open + " open in this release";
    var chev = document.createElement("button");
    chev.type = "button";
    chev.className = "rm-chev" + (foldedColumn ? " is-shut" : "");
    chev.setAttribute("data-fold", "col:" + (release || ""));
    chev.innerHTML = '<span class="rm-caret">▾</span>';
    chev.title = "Fold this release";
    chev.addEventListener("click", function (event) {
      event.stopPropagation();
      var key = release || "";
      var isCurrentlyFolded = col.className.indexOf("is-folded") !== -1;
      var foldedNow = !isCurrentlyFolded;
      if (foldedNow) {
        collapsedColumns[key] = true;
        delete filterOpenColumns[key];
      } else {
        delete collapsedColumns[key];
      }
      applyColumnWidth(col, release, tasks, foldedNow);
      chev.className = "rm-chev" + (foldedNow ? " is-shut" : "");
      persistFolds();
      var box = col.querySelector(".rm-col-nest");
      if (box) {
        animateNest(box, foldedNow);
      }
      window.setTimeout(drawLines, 360);
    });
    var onlyBtn = null;
    if (!isWorkboard() || closedInCol > 0) {
      onlyBtn = document.createElement("button");
      onlyBtn.type = "button";
      onlyBtn.className = "rm-text";
      onlyBtn.textContent = openOnly[release || ""] ? "Show all" : "Open only";
      onlyBtn.title = "Show only open tasks in this release";
      onlyBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        var key = release || "";
        openOnly[key] = !openOnly[key];
        persistFolds();
        render();
      });
    }
    row.appendChild(name);
    row.appendChild(kindEl);
    if (openDot) {
      row.appendChild(openDot);
    }
    if (onlyBtn) {
      row.appendChild(onlyBtn);
    }
    //<edit>
    if (selectMode && canEdit()) {
      var colVisIds = visibleSelectableIdsInColumn(release, tasks);
      if (colVisIds.length) {
        var allColSel = true;
        for (var csi = 0; csi < colVisIds.length; csi++) {
          if (!selectedIds[colVisIds[csi]]) {
            allColSel = false;
            break;
          }
        }
        var colSelBtn = document.createElement("button");
        colSelBtn.type = "button";
        colSelBtn.className = "rm-col-sel-btn";
        colSelBtn.textContent = allColSel ? "Deselect" : ("Select all (" + colVisIds.length + ")");
        colSelBtn.title = allColSel
          ? "Deselect all visible tasks in this release"
          : "Select all " + colVisIds.length + " visible tasks in this release";
        colSelBtn.addEventListener("click", function (event) {
          event.stopPropagation();
          if (allColSel) {
            for (var dsi = 0; dsi < colVisIds.length; dsi++) {
              delete selectedIds[colVisIds[dsi]];
            }
          } else {
            for (var asi = 0; asi < colVisIds.length; asi++) {
              selectedIds[colVisIds[asi]] = true;
            }
          }
          render();
        });
        row.appendChild(colSelBtn);
      }
    }
    //</edit>
    row.appendChild(chev);
    head.appendChild(row);
    var meta = document.createElement("div");
    meta.className = "rm-col-meta";
    meta.textContent = (!release ? "Tasks with no matching tag \u00b7 " : "")
      + open + " open \u00b7 " + assigned
      + (capacity ? " / " + capacity : "") + " " + daysUnitLong();
    if (capacity && release && releaseCapacitySource(release) === "local") {
      var locTag = document.createElement("span");
      locTag.className = "rm-meta-pill";
      locTag.textContent = "local";
      locTag.title = "Release capacity saved locally in your Chrome extension";
      meta.appendChild(locTag);
    }
    if (over) {
      var overTag = document.createElement("span");
      overTag.className = "rm-over-tag";
      overTag.textContent = "+" + formatEffort(assigned - capacity) + " over";
      meta.appendChild(overTag);
    }
    if (unestimated > 0) {
      var unestBtn = document.createElement("button");
      unestBtn.type = "button";
      unestBtn.className = "rm-meta-pill";
      unestBtn.textContent = unestimated + " unest.";
      unestBtn.title = "Filter to unestimated open tasks";
      unestBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        filterState.unestimated = !filterState.unestimated;
        render();
        if (filterState.unestimated) {
          window.setTimeout(scrollToFirstFilterMatch, 20);
        }
      });
      meta.appendChild(unestBtn);
    }
    //<edit>
    if (canEdit() && release && kind === "past" && open > 0) {
      var carryTarget = carryoverTargetRelease();
      if (carryTarget && carryTarget !== release) {
        var carryBtn = document.createElement("button");
        carryBtn.type = "button";
        carryBtn.className = "rm-carry-pill";
        carryBtn.textContent = "\u21aa Move " + open + " to " + carryTarget;
        carryBtn.title = "Move all " + open + " open " + (open === 1 ? "task" : "tasks")
          + " from " + release + " to current release " + carryTarget;
        carryBtn.addEventListener("click", function (event) {
          event.stopPropagation();
          carryoverRelease(release, carryTarget);
        });
        meta.appendChild(carryBtn);
      }
    }
    //</edit>
    head.appendChild(meta);
    if (isWorkboard() && !release) {
      var sortRow = document.createElement("div");
      sortRow.className = "rm-sort-row";
      var sortLbl = document.createElement("span");
      sortLbl.textContent = "Sort:";
      var sortSel = document.createElement("select");
      sortSel.className = "rm-sort-select";
      sortSel.id = "rm-unplanned-sort";
      var sortOpts = [
        ["priority", "Priority"],
        ["column", "Workboard column"],
        ["unassigned", "Unassigned first"],
        ["newest", "Newest"]
      ];
      for (var si = 0; si < sortOpts.length; si++) {
        var so = document.createElement("option");
        so.value = sortOpts[si][0];
        so.textContent = sortOpts[si][1];
        if (sortOpts[si][0] === unplannedSort) {
          so.selected = true;
        }
        sortSel.appendChild(so);
      }
      sortSel.addEventListener("change", function () {
        unplannedSort = sortSel.value || "priority";
        render();
      });
      sortRow.appendChild(sortLbl);
      sortRow.appendChild(sortSel);
      head.appendChild(sortRow);
    }
    if (capacity) {
      var meter = document.createElement("div");
      meter.className = "rm-meter";
      var fill = document.createElement("div");
      fill.className = "rm-meter-fill";
      var pct = Math.min(100, Math.round(100 * assigned / capacity));
      fill.style.width = pct + "%";
      meter.appendChild(fill);
      head.appendChild(meter);
    }
    col.appendChild(head);
    var nest = document.createElement("div");
    nest.className = "rm-nest rm-col-nest" + (foldedColumn ? " is-closed" : "");
    nest.setAttribute("data-fold", "col:" + (release || ""));
    if (isWorkboard()) {
      nest.addEventListener("scroll", scheduleDrawLines);
    }
    var cards = document.createElement("div");
    cards.className = "rm-cards rm-nest-inner";
    var idSet = {};
    for (i = 0; i < tasks.length; i++) {
      if (hiddenByOpenFilter(tasks[i])) {
        continue;
      }
      idSet[tasks[i].id] = true;
    }
    var tops = [];
    for (i = 0; i < tasks.length; i++) {
      if (hiddenByOpenFilter(tasks[i]) || isHidden(tasks[i])) {
        continue;
      }
      if (!parentIn(tasks[i], idSet)) {
        if (isWorkboard() && activeFilterMatches && !activeFilterMatches[tasks[i].id] && !filterOpenAncestors[tasks[i].id]) {
          continue;
        }
        tops.push(tasks[i]);
      }
    }
    if (isWorkboard() && !release) {
      tops.sort(byUnplannedSort);
    } else {
      tops.sort(byPriority);
    }
    if (!tops.length) {
      var empty = document.createElement("div");
      empty.className = "rm-empty";
      empty.textContent = (isWorkboard() && activeFilterMatches) ? "No matching tasks" : "Empty";
      cards.appendChild(empty);
    }
    var colKey = release || "";
    var renderCap = (isWorkboard() && !activeFilterMatches)
      ? (columnRenderLimit[colKey] || 50)
      : tops.length;
    var showCount = Math.min(tops.length, renderCap);
    for (i = 0; i < showCount; i++) {
      renderBranch(cards, tops[i], tasks, idSet, true);
    }
    if (tops.length > showCount) {
      var rem = tops.length - showCount;
      var moreWrap = document.createElement("div");
      moreWrap.className = "rm-show-more-row";
      var moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "rm-show-more";
      moreBtn.textContent = "Show " + Math.min(50, rem) + " more (" + rem + " left)";
      moreBtn.addEventListener("click", function () {
        columnRenderLimit[colKey] = showCount + 50;
        render();
      });
      var allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "rm-show-more";
      allBtn.textContent = "All (" + tops.length + ")";
      allBtn.addEventListener("click", function () {
        columnRenderLimit[colKey] = tops.length;
        render();
      });
      moreWrap.appendChild(moreBtn);
      moreWrap.appendChild(allBtn);
      cards.appendChild(moreWrap);
    }
    //<edit>
    if (canEdit()) {
      var addFoot = document.createElement("button");
      addFoot.type = "button";
      addFoot.className = "rm-col-add";
      addFoot.textContent = "+ Add task";
      addFoot.title = release ? ("Add task to " + release) : "Add task with no release";
      addFoot.addEventListener("click", function (event) {
        event.stopPropagation();
        openAddTask(null, release);
      });
      cards.appendChild(addFoot);
    }
    //</edit>
    nest.appendChild(cards);
    col.appendChild(nest);
    col.appendChild(buildColResizer(col, release, tasks));
    //<edit>
    if (canEdit()) {
    col.addEventListener("contextmenu", function (event) {
      var hit = event.target;
      if (hit && hit.nodeType !== 1) {
        hit = hit.parentNode;
      }
      if (hit && hit.closest && hit.closest(".rm-card")) {
        return;
      }
      event.preventDefault();
      openMenu(event.clientX, event.clientY, null, release);
    });
    }
    //</edit>
    return col;
  }

  function colWidthsStorageKey() {
    var originPart = (DATA.conduit && DATA.conduit.endpoint)
      ? DATA.conduit.endpoint.replace(/\/+$/, "")
      : (window.location ? window.location.origin : "");
    var boardPart = isWorkboard()
      ? ("wb:" + Number(DATA.projectId || 0))
      : ("task:" + Number(DATA.rootId || 0));
    return "rm-col-widths-v1:" + originPart + ":" + boardPart;
  }

  function loadCustomColWidths() {
    if (customColWidths) {
      return customColWidths;
    }
    var loaded = { byCol: {}, byRole: {} };
    try {
      var raw = localStorage.getItem(colWidthsStorageKey());
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (parsed.byCol && typeof parsed.byCol === "object") { loaded.byCol = parsed.byCol; }
          if (parsed.byRole && typeof parsed.byRole === "object") { loaded.byRole = parsed.byRole; }
        }
      }
    } catch (err) {
      loaded = { byCol: {}, byRole: {} };
    }
    customColWidths = loaded;
    return customColWidths;
  }

  function saveCustomColWidths() {
    if (!customColWidths) { return; }
    try {
      localStorage.setItem(colWidthsStorageKey(), JSON.stringify(customColWidths));
    } catch (err) {
      // Ignore storage quota errors.
    }
  }

  function hasAnyCustomColWidths() {
    var cw = loadCustomColWidths();
    return Object.keys(cw.byCol || {}).length > 0 || Object.keys(cw.byRole || {}).length > 0;
  }

  function columnRole(release) {
    if (!release) {
      return "unplanned";
    }
    var kind = releaseKind(release);
    if (kind === "past") { return "past"; }
    if (kind === "current") { return "current"; }
    if (release === nextReleaseName()) { return "next"; }
    return "future";
  }

  function columnRoleLabel(role) {
    if (role === "unplanned") { return "No release"; }
    if (role === "past") { return "Past"; }
    if (role === "current") { return "Current"; }
    if (role === "next") { return "Next"; }
    return "Future";
  }

  function columnWidthKey(release) {
    return release ? String(release) : "__unplanned__";
  }

  function clampColWidth(px) {
    return Math.max(220, Math.min(680, Math.round(px)));
  }

  function toggleLayoutMode(forceVal) {
    layoutMode = (forceVal !== undefined) ? !!forceVal : !layoutMode;
    renderLayoutBar();
    if (layoutMode) {
      ping("Layout mode ON \u2014 drag column borders (Shift = all columns)");
    }
  }

  function resetAllColWidths() {
    customColWidths = { byCol: {}, byRole: {} };
    saveCustomColWidths();
    render();
    ping("Reset all column widths to default");
  }

  function showResizeTip(x, y, text) {
    if (!resizeTipEl) {
      resizeTipEl = document.createElement("div");
      resizeTipEl.className = "rm-resize-tip";
      (app || document.body).appendChild(resizeTipEl);
    }
    resizeTipEl.textContent = text;
    resizeTipEl.style.left = Math.min(window.innerWidth - 180, Math.max(8, x + 14)) + "px";
    resizeTipEl.style.top = Math.max(8, y - 30) + "px";
  }

  function hideResizeTip() {
    if (resizeTipEl && resizeTipEl.parentNode) {
      resizeTipEl.parentNode.removeChild(resizeTipEl);
    }
    resizeTipEl = null;
  }

  function buildColResizer(col, release, tasks) {
    var handle = document.createElement("div");
    handle.className = "rm-col-resizer";
    var colKey = columnWidthKey(release);
    var role = columnRole(release);
    handle.setAttribute("data-col-key", colKey);
    handle.setAttribute("data-col-role", role);
    handle.title = "Drag to resize column (Shift+Drag: all columns \u00b7 Double-click: reset)";

    handle.addEventListener("dblclick", function (event) {
      event.stopPropagation();
      event.preventDefault();
      if (event.shiftKey) {
        resetAllColWidths();
        return;
      }
      var cw = loadCustomColWidths();
      delete cw.byCol[colKey];
      delete cw.byRole[role];
      saveCustomColWidths();
      render();
      ping("Reset width for " + (release || "No release"));
    });

    handle.addEventListener("mousedown", function (event) {
      if (!layoutMode || event.button !== 0) {
        return;
      }
      event.stopPropagation();
      event.preventDefault();
      var startX = event.clientX;
      var lastX = event.clientX;
      var lastY = event.clientY;
      var startW = col.getBoundingClientRect().width || columnWidth(release, tasks, false);
      var lastW = clampColWidth(startW);
      var lastShift = !!event.shiftKey;
      var moved = false;
      var rafId = 0;

      function applyPreview(widthPx, applyAll) {
        var allCols = board.querySelectorAll(".rm-col:not(.is-folded)");
        if (applyAll) {
          for (var i = 0; i < allCols.length; i++) {
            allCols[i].style.width = widthPx + "px";
            allCols[i].style.flex = "0 0 " + widthPx + "px";
          }
        } else {
          // Restore other columns to their saved/default width if user released Shift mid-drag
          for (var k = 0; k < allCols.length; k++) {
            if (allCols[k] === col) {
              col.style.width = widthPx + "px";
              col.style.flex = "0 0 " + widthPx + "px";
            } else {
              var origW = allCols[k].getAttribute("data-orig-w");
              if (origW) {
                allCols[k].style.width = origW + "px";
                allCols[k].style.flex = "0 0 " + origW + "px";
              }
            }
          }
        }
        if (!rafId) {
          rafId = window.requestAnimationFrame(function () {
            rafId = 0;
            drawLines();
          });
        }
      }

      function snapshotOrigWidths() {
        var allCols = board.querySelectorAll(".rm-col:not(.is-folded)");
        for (var i = 0; i < allCols.length; i++) {
          allCols[i].setAttribute("data-orig-w", String(Math.round(allCols[i].getBoundingClientRect().width)));
        }
      }

      function clearOrigWidths() {
        var allCols = board.querySelectorAll(".rm-col[data-orig-w]");
        for (var i = 0; i < allCols.length; i++) {
          allCols[i].removeAttribute("data-orig-w");
        }
      }

      function tipText() {
        return lastW + "px" + (lastShift ? " \u00b7 all columns" : " \u00b7 Shift: all columns");
      }

      function onMove(ev) {
        lastX = ev.clientX;
        lastY = ev.clientY;
        if (!moved && Math.abs(ev.clientX - startX) < 3) {
          return;
        }
        if (!moved) {
          moved = true;
          snapshotOrigWidths();
          handle.classList.add("is-active");
          if (app) { app.classList.add("is-col-resizing"); }
        }
        lastW = clampColWidth(startW + (ev.clientX - startX));
        lastShift = !!ev.shiftKey;
        applyPreview(lastW, lastShift);
        showResizeTip(ev.clientX, ev.clientY, tipText());
      }

      function onKey(ev) {
        if (!moved) { return; }
        if (ev.key === "Shift") {
          lastShift = !!ev.shiftKey;
          applyPreview(lastW, lastShift);
          showResizeTip(lastX, lastY, tipText());
        }
      }

      function onUp() {
        document.removeEventListener("mousemove", onMove, true);
        document.removeEventListener("mouseup", onUp, true);
        document.removeEventListener("keydown", onKey, true);
        document.removeEventListener("keyup", onKey, true);
        handle.classList.remove("is-active");
        if (app) { app.classList.remove("is-col-resizing"); }
        hideResizeTip();
        clearOrigWidths();
        if (!moved) {
          return;
        }
        var cw = loadCustomColWidths();
        if (lastShift) {
          cw.byCol = {};
          cw.byRole = {
            unplanned: lastW,
            past: lastW,
            current: lastW,
            next: lastW,
            future: lastW
          };
        } else {
          cw.byCol[colKey] = lastW;
        }
        saveCustomColWidths();
        render();
      }

      document.addEventListener("mousemove", onMove, true);
      document.addEventListener("mouseup", onUp, true);
      document.addEventListener("keydown", onKey, true);
      document.addEventListener("keyup", onKey, true);
    });

    return handle;
  }

  function renderLayoutBar() {
    if (app) {
      app.classList.toggle("is-layout-mode", !!layoutMode);
    }
    var btn = document.getElementById("rm-layout-toggle");
    if (btn) {
      btn.classList.toggle("on", !!layoutMode);
    }
    var bar = document.getElementById("rm-layout-bar");
    if (!layoutMode) {
      if (bar) { bar.hidden = true; }
      return;
    }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "rm-layout-bar";
      bar.className = "rm-layout-bar";
      (app || document.body).appendChild(bar);
    }
    bar.hidden = false;
    bar.innerHTML = "";

    var badge = document.createElement("span");
    badge.className = "rm-layout-badge";
    badge.textContent = "Layout mode";
    bar.appendChild(badge);

    var hint = document.createElement("span");
    hint.className = "rm-layout-hint";
    hint.textContent = "Drag column borders (Shift = all columns) \u00b7 Double-click border to reset";
    bar.appendChild(hint);

    var resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.id = "rm-layout-reset";
    resetBtn.textContent = "Reset all";
    resetBtn.disabled = !hasAnyCustomColWidths();
    resetBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      resetAllColWidths();
    });
    bar.appendChild(resetBtn);

    var doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.id = "rm-layout-done";
    doneBtn.textContent = "Done";
    doneBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      toggleLayoutMode(false);
    });
    bar.appendChild(doneBtn);
  }

  function columnWidth(release, tasks, folded) {
    if (folded) {
      return 40;
    }
    var cw = loadCustomColWidths();
    var colKey = columnWidthKey(release);
    if (cw.byCol && cw.byCol[colKey] > 0) {
      return clampColWidth(cw.byCol[colKey]);
    }
    var role = columnRole(release);
    if (cw.byRole && cw.byRole[role] > 0) {
      return clampColWidth(cw.byRole[role]);
    }
    var base = (role === "unplanned") ? 340 : ((role === "current" || role === "next") ? 380 : 320);
    var levels = columnLevels(tasks);
    return base + Math.min(6, Math.max(0, levels - 1)) * 24;
  }

  function applyColumnWidth(col, release, tasks, folded) {
    var width = columnWidth(release, tasks, folded);
    col.style.width = width + "px";
    col.style.flex = "0 0 " + width + "px";
    col.className = col.className.replace(" is-folded", "");
    if (folded && col.className.indexOf("is-folded") === -1) {
      col.className += " is-folded";
    }
  }

  function priorityRail(task) {
    var value = typeof task.priorityValue === "number" ? task.priorityValue : 50;
    if (value >= 100) {
      return {width: 8, color: "#db2777"};
    }
    if (value >= 90) {
      return {width: 6, color: "#7c3aed"};
    }
    if (value >= 80) {
      return {width: 5, color: "#dc2626"};
    }
    if (value >= 50) {
      return {width: 4, color: "#ea580c"};
    }
    if (value >= 25) {
      return {width: 3, color: "#eab308"};
    }
    return {width: 2, color: "#0284c7"};
  }

  function byPriority(a, b) {
    return (b.priorityValue || 0) - (a.priorityValue || 0) || a.id - b.id;
  }

  function columnOrderIndex(phid) {
    if (!phid || !DATA.columns) {
      return 9999;
    }
    for (var i = 0; i < DATA.columns.length; i++) {
      if (DATA.columns[i].phid === phid) {
        return i;
      }
    }
    return 9999;
  }

  function byUnplannedSort(a, b) {
    if (unplannedSort === "column") {
      var ca = columnOrderIndex(a.columnPHID);
      var cb = columnOrderIndex(b.columnPHID);
      if (ca !== cb) {
        return ca - cb;
      }
      return byPriority(a, b);
    }
    if (unplannedSort === "unassigned") {
      var ua = a.owner ? 1 : 0;
      var ub = b.owner ? 1 : 0;
      if (ua !== ub) {
        return ua - ub;
      }
      return byPriority(a, b);
    }
    if (unplannedSort === "newest") {
      return (b.id || 0) - (a.id || 0);
    }
    return byPriority(a, b);
  }

  function renderBranch(cards, task, tasks, idSet, atColumnTop) {
    var branch = document.createElement("div");
    branch.className = "rm-branch";
    branch.appendChild(cardEl(task, 0));
    var i;
    var child;
    var kids = [];
    for (i = 0; i < tasks.length; i++) {
      child = tasks[i];
      if (hiddenByOpenFilter(child)) {
        continue;
      }
      if (parentIn(child, idSet) === task.id) {
        if (isWorkboard() && activeFilterMatches && !activeFilterMatches[child.id] && !filterOpenAncestors[child.id]) {
          continue;
        }
        kids.push(child);
      }
    }
    kids.sort(byPriority);
    if (kids.length) {
      var nest = document.createElement("div");
      var isShut = !!collapsedNodes[task.id] && !filterOpenAncestors[task.id];
      nest.className = "rm-nest" + (isShut ? " is-closed" : "");
      nest.setAttribute("data-fold", "task:" + task.id);
      var inner = document.createElement("div");
      inner.className = "rm-nest-inner";
      for (i = 0; i < kids.length; i++) {
        renderBranch(inner, kids[i], tasks, idSet, false);
      }
      nest.appendChild(inner);
      branch.appendChild(nest);
    }
    cards.appendChild(branch);
  }

  function cardEl(task, depth) {
    var card = document.createElement("article");
    var cls = "rm-card " + borderClass(task);
    if (task.locked) {
      cls += " rm-locked";
    }
    if (task.hasRoadmap && !task.locked) {
      cls += " rm-roadmap";
    }
    if (isLate(task) || isBlocked(task)) {
      cls += " rm-hot";
    }
    var backDeps = backwardDepsForTask(task);
    if (backDeps.length) {
      cls += " rm-back-dep";
    }
    var staleDays = staleDaysForTask(task);
    if (staleDays >= 30) {
      cls += " rm-stale rm-stale-old";
    } else if (staleDays >= 14) {
      cls += " rm-stale";
    }
    if (activeFilterMatches) {
      cls += activeFilterMatches[task.id] ? " is-match" : " is-dim";
    }
    card.className = cls;
    card.setAttribute("data-id", String(task.id));
    var rail = task.locked ? {width: 3, color: "#9ca3af"} : priorityRail(task);
    card.style.borderLeftWidth = rail.width + "px";
    card.style.borderLeftColor = rail.color;
    card.style.setProperty("--rail", rail.width + "px");
    var level = Math.max(0, depth);
    if (level) {
      card.style.marginLeft = "0";
    }
    //<edit>
    card.draggable = canEdit() && !selectMode && !task.locked && task.status !== "duplicate";
    if (selectMode && isTaskSelectable(task) && selectedIds[task.id]) {
      card.className += " is-selected";
    }
    //</edit>
    var meta = document.createElement("div");
    meta.className = "rm-meta";
    var avatar = document.createElement("span");
    avatar.className = "rm-avatar";
    avatar.textContent = initials(task.owner);
    avatar.title = task.owner || "Unassigned";
    meta.appendChild(avatar);
    if (!task.locked) {
      var ownerEl = document.createElement("span");
      ownerEl.className = "rm-owner" + (task.owner ? "" : " is-none");
      ownerEl.textContent = task.owner ? task.owner : "(none)";
      ownerEl.title = task.owner ? ("Assigned to " + task.owner) : "Unassigned";
      //<edit>
      if (canEdit()) {
        ownerEl.className += " is-editable";
        ownerEl.title = (task.owner ? ("Assigned to " + task.owner) : "Unassigned") + " (click to assign)";
        ownerEl.addEventListener("mousedown", function (event) {
          event.stopPropagation();
        });
        ownerEl.addEventListener("click", function (event) {
          event.stopPropagation();
          event.preventDefault();
          openAssignPop(task, ownerEl);
        });
        avatar.style.cursor = "pointer";
        avatar.addEventListener("mousedown", function (event) {
          event.stopPropagation();
        });
        avatar.addEventListener("click", function (event) {
          event.stopPropagation();
          event.preventDefault();
          openAssignPop(task, ownerEl);
        });
      }
      //</edit>
      meta.appendChild(ownerEl);
    }
    var spacer = document.createElement("span");
    spacer.className = "rm-spacer";
    meta.appendChild(spacer);
    if (isLate(task)) {
      var date = document.createElement("span");
      date.className = "rm-chip";
      date.textContent = task.due;
      meta.appendChild(date);
    } else if (isBlocked(task)) {
      var chip = document.createElement("span");
      chip.className = "rm-chip";
      chip.textContent = "Blocked";
      meta.appendChild(chip);
    } else if (task.points && DATA.daysUnit !== "pts") {
      var pts = document.createElement("span");
      pts.textContent = task.points + " pts";
      meta.appendChild(pts);
    }
    var idrow = document.createElement("div");
    idrow.className = "rm-idrow";
    //<edit>
    if (selectMode && canEdit() && isTaskSelectable(task)) {
      var selCb = document.createElement("input");
      selCb.type = "checkbox";
      selCb.className = "rm-sel-check";
      selCb.checked = !!selectedIds[task.id];
      selCb.setAttribute("aria-label", "Select " + task.monogram);
      selCb.addEventListener("mousedown", function (event) {
        event.stopPropagation();
      });
      selCb.addEventListener("click", function (event) {
        event.stopPropagation();
        toggleTaskSelected(task.id, !!event.shiftKey);
      });
      idrow.appendChild(selCb);
    }
    if (!task.locked && canEdit() && DATA.priorities && DATA.priorities.length) {
      var prioBtn = document.createElement("button");
      prioBtn.type = "button";
      prioBtn.className = "rm-prio-btn";
      prioBtn.style.setProperty("--prio-color", rail.color);
      prioBtn.title = "Priority: " + (task.priority || "Normal") + " (click to change)";
      prioBtn.setAttribute("aria-label", "Change priority for " + task.monogram);
      prioBtn.innerHTML = '<span class="rm-prio-dot"></span>';
      prioBtn.addEventListener("mousedown", function (event) {
        event.stopPropagation();
      });
      prioBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        event.preventDefault();
        openPriorityPop(task, prioBtn);
      });
      idrow.appendChild(prioBtn);
    }
    //</edit>
    idrow.appendChild(taskLink(task));
    if (task.hasRoadmap) {
      var badge = document.createElement("span");
      badge.className = "rm-badge";
      badge.textContent = "Roadmap";
      idrow.appendChild(badge);
    }
    if (!task.locked && (task.statusName || task.status)) {
      var stTone = statusTone(task);
      var stLabel = task.statusName || task.status;
      var stPill = document.createElement("span");
      stPill.className = "rm-status-pill rm-status-" + stTone;
      stPill.textContent = stLabel;
      stPill.title = "Status: " + stLabel;
      //<edit>
      if (canEdit() && DATA.statuses && DATA.statuses.length) {
        stPill.className += " is-editable";
        stPill.title = "Status: " + stLabel + " (click to change)";
        stPill.addEventListener("mousedown", function (event) {
          event.stopPropagation();
        });
        stPill.addEventListener("click", function (event) {
          event.stopPropagation();
          event.preventDefault();
          openStatusPop(task, stPill);
        });
      }
      //</edit>
      idrow.appendChild(stPill);
    }
    if (isWorkboard() && task.columnName && !task.locked) {
      var colBadge = document.createElement("span");
      colBadge.className = "rm-col-badge rm-ctone-" + columnTone(task.columnName, task.columnPHID);
      colBadge.textContent = task.columnName;
      colBadge.title = "Workboard column: " + task.columnName;
      //<edit>
      if (canEdit()) {
        colBadge.className += " is-editable";
        colBadge.title = "Column: " + task.columnName + " (click to move column)";
        colBadge.addEventListener("mousedown", function (event) {
          event.stopPropagation();
        });
        colBadge.addEventListener("click", function (event) {
          event.stopPropagation();
          event.preventDefault();
          openColumnPop(task, colBadge);
        });
      }
      //</edit>
      idrow.appendChild(colBadge);
    }
    if (backDeps.length) {
      var bBadge = document.createElement("span");
      bBadge.className = "rm-back-badge";
      bBadge.textContent = "\u26a0 Back dep";
      bBadge.title = backDeps.map(function (d) { return d.text; }).join("\n");
      idrow.appendChild(bBadge);
    }
    if (staleDays >= 14) {
      var sBadge = document.createElement("span");
      sBadge.className = "rm-stale-badge" + (staleDays >= 30 ? " is-old" : "");
      sBadge.textContent = "\u23f3 " + staleDays + "d";
      sBadge.title = "No updates for " + staleDays + " days (last modified " + formatUtcDay(task.dateModified) + ")";
      idrow.appendChild(sBadge);
    }
    var fold = null;
    if (sameColumnKids(task)) {
      var nodeFolded = !!collapsedNodes[task.id] && !filterOpenAncestors[task.id];
      fold = document.createElement("button");
      fold.type = "button";
      fold.className = "rm-chev" + (nodeFolded ? " is-shut" : "");
      fold.setAttribute("data-fold", "task:" + task.id);
      fold.innerHTML = '<span class="rm-caret">▾</span>';
      fold.title = nodeFolded ? "Unfold" : "Fold";
      fold.addEventListener("mousedown", function (event) {
        event.stopPropagation();
      });
      fold.addEventListener("click", function (event) {
        event.stopPropagation();
        var isShutNow = fold.className.indexOf("is-shut") !== -1;
        var nextShut = !isShutNow;
        if (nextShut) {
          collapsedNodes[task.id] = true;
          delete filterOpenAncestors[task.id];
        } else {
          delete collapsedNodes[task.id];
        }
        persistFolds();
        var branch = card.parentNode;
        var nest = branch ? branch.querySelector(".rm-nest") : null;
        if (nest && nest.parentNode === branch) {
          animateNest(nest, nextShut);
          fold.className = "rm-chev" + (nextShut ? " is-shut" : "");
          window.setTimeout(drawLines, 360);
          return;
        }
        render();
      });
    }
    var title = document.createElement("div");
    title.className = "rm-title";
    title.textContent = task.locked ? "LOCKED" : (task.title || "");
    var titleRow = document.createElement("div");
    titleRow.className = "rm-title-row";
    titleRow.appendChild(title);
    var upParent = sameReleaseParent(task);
    if (upParent) {
      var up = document.createElement("button");
      up.type = "button";
      up.className = "rm-up";
      up.title = "Parent " + upParent.monogram + " " + upParent.title;
      up.textContent = "↑";
      up.addEventListener("mousedown", function (event) {
        event.stopPropagation();
      });
      up.addEventListener("click", function (event) {
        event.stopPropagation();
        event.preventDefault();
        focusTask(upParent.id);
      });
      titleRow.appendChild(up);
    }
    card.appendChild(idrow);
    var crumb = crumbParts(task);
    if (crumb) {
      card.appendChild(crumbEl(crumb));
    }
    if (isWorkboard() && task.externalParents && task.externalParents.length && !task.locked) {
      var extRow = document.createElement("div");
      extRow.className = "rm-ext-links";
      var extLbl = document.createElement("span");
      extLbl.textContent = "Parent outside board: ";
      extRow.appendChild(extLbl);
      for (var ei = 0; ei < task.externalParents.length; ei++) {
        if (ei) {
          extRow.appendChild(document.createTextNode(", "));
        }
        var extA = document.createElement("a");
        extA.href = task.externalParents[ei].uri;
        extA.target = "_blank";
        extA.rel = "noopener";
        extA.textContent = "\u2197 " + task.externalParents[ei].monogram;
        extA.title = task.externalParents[ei].monogram + " " + (task.externalParents[ei].title || "");
        extA.addEventListener("click", function (event) {
          event.stopPropagation();
        });
        extRow.appendChild(extA);
      }
      card.appendChild(extRow);
    }
    card.appendChild(titleRow);
    if (!task.locked) {
      var cTagsMap = (!isWorkboard() && !showCommonTags) ? computeCommonTags().map : null;
      var seenTag = {};
      var visibleTags = [];
      var taskTagsList = task.tags || [];
      for (var tvi = 0; tvi < taskTagsList.length; tvi++) {
        var tgn = taskTagsList[tvi];
        if (!tgn || seenTag[tgn]) {
          continue;
        }
        seenTag[tgn] = true;
        if (cTagsMap && cTagsMap[tgn]) {
          continue;
        }
        visibleTags.push(tgn);
      }
      var editableTags = false;
      //<edit>
      editableTags = canEdit();
      //</edit>
      if (visibleTags.length || editableTags) {
        var tagRow = document.createElement("div");
        tagRow.className = "rm-tag-row"
          + (editableTags ? " is-editable" : "")
          + (!visibleTags.length ? " is-empty-hint" : "");
        if (visibleTags.length) {
          var maxTags = Math.min(3, visibleTags.length);
          for (var tgi = 0; tgi < maxTags; tgi++) {
            var tp = document.createElement("span");
            tp.className = "rm-tag-pill";
            tp.textContent = visibleTags[tgi];
            tagRow.appendChild(tp);
          }
          if (visibleTags.length > maxTags) {
            var tMore = document.createElement("span");
            tMore.className = "rm-tag-pill is-more";
            tMore.textContent = "+" + (visibleTags.length - maxTags);
            tMore.title = visibleTags.join(", ");
            tagRow.appendChild(tMore);
          }
        } else if (editableTags) {
          var addHint = document.createElement("span");
          addHint.className = "rm-tag-add-hint";
          addHint.textContent = "+ tag";
          tagRow.appendChild(addHint);
        }
        //<edit>
        if (editableTags) {
          tagRow.title = "Click to edit tags";
          tagRow.tabIndex = 0;
          tagRow.addEventListener("mousedown", function (event) {
            event.stopPropagation();
          });
          tagRow.addEventListener("click", function (event) {
            event.stopPropagation();
            event.preventDefault();
            openTagsPop(task, tagRow);
          });
          tagRow.addEventListener("keydown", function (event) {
            if (event.key === "Enter" || event.key === " ") {
              event.stopPropagation();
              event.preventDefault();
              openTagsPop(task, tagRow);
            }
          });
        }
        //</edit>
        card.appendChild(tagRow);
      }
    }
    //<edit>
    if (stagingMode && !task.locked) {
      decorateStagedCard(card, task);
    }
    //</edit>
    if (!task.locked && task.subtaskIds && task.subtaskIds.length) {
      var subStats = subtreeStats(task);
      if (subStats.total > 0) {
        var subEl = document.createElement("div");
        var subPct = Math.round(100 * subStats.done / subStats.total);
        subEl.className = "rm-subprog" + (subStats.done === subStats.total ? " is-done" : "");
        subEl.title = subStats.done + " of " + subStats.total + " subtasks done"
          + (subStats.openDays ? " \u00b7 " + subStats.openDays + " open days in subtree" : "");
        var subBar = document.createElement("span");
        subBar.className = "rm-subprog-bar";
        var subFill = document.createElement("i");
        subFill.style.width = subPct + "%";
        subBar.appendChild(subFill);
        var subTxt = document.createElement("span");
        subTxt.textContent = subStats.done + "/" + subStats.total
          + (subStats.openDays ? " \u00b7 " + formatEffort(subStats.openDays) : "");
        subEl.appendChild(subBar);
        subEl.appendChild(subTxt);
        card.appendChild(subEl);
      }
    }
    if (task.fibonacci) {
      var days = document.createElement("span");
      days.className = "rm-days" + (isLate(task) ? " rm-late" : "");
      days.textContent = formatEffort(task.fibonacci);
      //<edit>
      if (canEdit() && !task.locked) {
        days.className += " is-editable";
        days.title = "Click for quick " + daysLabel() + " estimate";
        days.addEventListener("mousedown", function (event) {
          event.stopPropagation();
        });
        days.addEventListener("click", function (event) {
          event.stopPropagation();
          event.preventDefault();
          openFibPop(task, days);
        });
      }
      //</edit>
      meta.insertBefore(days, spacer);
    } else {
      //<edit>
      if (canEdit() && !task.locked && !isClosed(task) && !task.hasRoadmap) {
        var addDays = document.createElement("button");
        addDays.type = "button";
        addDays.className = "rm-days-add";
        addDays.textContent = DATA.daysUnit === "pts" ? "+pts" : "+d";
        addDays.title = "Quick-set " + daysLabel();
        addDays.addEventListener("mousedown", function (event) {
          event.stopPropagation();
        });
        addDays.addEventListener("click", function (event) {
          event.stopPropagation();
          event.preventDefault();
          openFibPop(task, addDays);
        });
        meta.insertBefore(addDays, spacer);
      }
      //</edit>
    }
    card.appendChild(meta);
    card.addEventListener("mouseenter", function () {
      spotlightTask(task.id);
    });
    card.addEventListener("mouseleave", clearSpotlight);
    card.title = hoverText(task);
    var more = document.createElement("button");
    more.type = "button";
    more.className = "rm-more";
    more.title = "Details";
    more.textContent = "+";
    more.addEventListener("mousedown", function (event) {
      event.stopPropagation();
    });
    more.addEventListener("click", function (event) {
      event.stopPropagation();
      event.preventDefault();
      if (!menu.hidden) {
        menu.hidden = true;
        return;
      }
      openPanel(task);
    });
    var actions = document.createElement("div");
    actions.className = "rm-card-actions";
    if (fold) {
      actions.appendChild(fold);
    }
    actions.appendChild(more);
    card.appendChild(actions);
    //<edit>
    if (canEdit()) {
    card.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      event.stopPropagation();
      openMenu(event.clientX, event.clientY, task, primaryRelease(task));
    });
    card.addEventListener("click", function (event) {
      if (!selectMode || !isTaskSelectable(task)) {
        return;
      }
      if (closestEl(event.target, "a, button, input, .rm-days.is-editable, .rm-owner.is-editable, .rm-col-badge.is-editable, .rm-status-pill.is-editable")) {
        return;
      }
      event.stopPropagation();
      event.preventDefault();
      toggleTaskSelected(task.id, !!event.shiftKey);
    });
    card.addEventListener("mousedown", function (event) {
      if (selectMode) {
        return;
      }
      if (event.button !== 0 || !event.shiftKey) {
        return;
      }
      if (closestEl(event.target, "a, button, .rm-days.is-editable, .rm-owner.is-editable, .rm-col-badge.is-editable, .rm-status-pill.is-editable")) {
        return;
      }
      // Blink suppresses native HTML5 dragstart when Shift is already held on mousedown;
      // take over with pointer-drag so Shift+Drag starts immediately with subtree mode.
      event.preventDefault();
      ptrPending = {
        card: card,
        task: task,
        startX: event.clientX,
        startY: event.clientY
      };
    });
    card.addEventListener("dragstart", function (event) {
      menu.hidden = true;
      closeFibPop();
      clearSpotlight();
      dragging = true;
      dragCancelled = false;
      dragShift = !!event.shiftKey;
      lastDragX = event.clientX || 0;
      lastDragY = event.clientY || 0;
      dragId = task.id;
      dragHeight = card.offsetHeight;
      dropPlan = null;
      event.dataTransfer.setData("text/plain", String(task.id));
      event.dataTransfer.effectAllowed = "all";
      showDragHint(event.clientX, event.clientY, false);
    });
    card.addEventListener("dragend", function () {
      dragging = false;
      dragCancelled = false;
      dragShift = false;
      dragId = null;
      clearPlaceholder();
      restoreRevealedNests();
      clearDropHighlight();
      hideDragHint();
    });
    }
    //</edit>
    return card;
  }

  function hoverText(task) {
    return [
      task.monogram + " " + task.title,
      task.statusName,
      task.priority || "",
      task.owner || "Unassigned",
      task.points ? task.points + " pts" : "",
      task.due || "",
      (task.releases || []).join(", ")
    ].filter(Boolean).join("\n");
  }

  function hasAnyCrossReleaseEdge() {
    var i;
    var j;
    var t;
    var c;
    for (i = 0; i < DATA.tasks.length; i++) {
      t = DATA.tasks[i];
      if (!t || t.isRoot || !t.subtaskIds || !t.subtaskIds.length) {
        continue;
      }
      var pRel = primaryRelease(t);
      for (j = 0; j < t.subtaskIds.length; j++) {
        c = taskById(t.subtaskIds[j]);
        if (!c || c.isRoot) {
          continue;
        }
        if (primaryRelease(c) !== pRel) {
          return true;
        }
      }
    }
    return false;
  }

  function drawLines() {
    var svg = document.getElementById("rm-wires");
    if (!svg) {
      return;
    }
    hasCrossColumnWires = hasAnyCrossReleaseEdge();
    svg.innerHTML = "";
    if (!hasCrossColumnWires) {
      svg.style.display = "none";
      svg.setAttribute("width", "0");
      svg.setAttribute("height", "0");
      svg.style.width = "0px";
      svg.style.height = "0px";
      return;
    }
    var pairs = [];
    var i;
    var j;
    var task;
    var child;
    var from;
    var to;
    var fromCol;
    var toCol;
    for (i = 0; i < DATA.tasks.length; i++) {
      task = DATA.tasks[i];
      if (task.isRoot) {
        continue;
      }
      var ids = task.subtaskIds || [];
      for (j = 0; j < ids.length; j++) {
        child = taskById(ids[j]);
        if (!child || child.isRoot) {
          continue;
        }
        from = cardNode(child.id);
        to = cardNode(task.id);
        if (!from || !to || !cardShown(from) || !cardShown(to)) {
          continue;
        }
        fromCol = columnIndex(primaryRelease(child));
        toCol = columnIndex(primaryRelease(task));
        if (fromCol < 0 || toCol < 0 || fromCol === toCol) {
          continue;
        }
        var pRel = primaryRelease(task);
        var cRel = primaryRelease(child);
        // Subtask (child) blocks Parent (task): arrow flows subtask -> parent.
        // Backward risk only when both are open (not done/soft-closed) and blocker is scheduled LATER than parent.
        var isWrong = !!(pRel && cRel && !isDoneForPlan(child) && !isDoneForPlan(task) && cmpRel(cRel, pRel) > 0);
        if (!isWrong && !neighborBands(closestEl(to, ".rm-col"), closestEl(from, ".rm-col"))) {
          continue;
        }
        pairs.push({from: from, to: to, wrong: isWrong, fromId: child.id, toId: task.id});
      }
    }
    if (!pairs.length) {
      svg.style.display = "none";
      svg.setAttribute("width", "0");
      svg.setAttribute("height", "0");
      svg.style.width = "0px";
      svg.style.height = "0px";
      return;
    }
    svg.style.display = "";
    for (i = 0; i < pairs.length; i++) {
      curveWire(svg, pairs[i].from, pairs[i].to, pairs[i].wrong, pairs[i].fromId, pairs[i].toId);
    }
    sizeWires(svg);
  }

  function sizeWires(svg) {
    var w = board.scrollWidth;
    var h = board.scrollHeight;
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.style.width = w + "px";
    svg.style.height = h + "px";
  }

  function neighborBands(colA, colB) {
    if (!colA || !colB || colA === colB) {
      return false;
    }
    var cols = board.querySelectorAll(".rm-col");
    var ia = -1;
    var ib = -1;
    var i;
    for (i = 0; i < cols.length; i++) {
      if (cols[i] === colA) {
        ia = i;
      }
      if (cols[i] === colB) {
        ib = i;
      }
    }
    if (ia < 0 || ib < 0) {
      return false;
    }
    var lo = Math.min(ia, ib);
    var hi = Math.max(ia, ib);
    for (i = lo + 1; i < hi; i++) {
      if (cols[i].className.indexOf("is-folded") === -1) {
        return false;
      }
    }
    return true;
  }

  function curveWire(svg, parentEl, childEl, isWrong, fromId, toId) {
    var ns = "http://www.w3.org/2000/svg";
    if (!svg.querySelector("marker")) {
      var defs = document.createElementNS(ns, "defs");
      function addMarker(id, fillColor) {
        var m = document.createElementNS(ns, "marker");
        m.setAttribute("id", id);
        m.setAttribute("viewBox", "0 0 10 10");
        m.setAttribute("refX", "0");
        m.setAttribute("refY", "5");
        m.setAttribute("markerWidth", "10");
        m.setAttribute("markerHeight", "10");
        m.setAttribute("markerUnits", "userSpaceOnUse");
        m.setAttribute("orient", "auto");
        var h = document.createElementNS(ns, "path");
        h.setAttribute("d", "M0,1 L9,5 L0,9 Z");
        h.setAttribute("fill", fillColor);
        m.appendChild(h);
        defs.appendChild(m);
      }
      addMarker("rm-arrow", "#5c6b82");
      addMarker("rm-arrow-back", "#dc2626");
      svg.appendChild(defs);
    }
    var a = boxOf(parentEl);
    var b = boxOf(childEl);
    var ltr = (a.left + a.right) <= (b.left + b.right);
    var dir = ltr ? 1 : -1;
    var x1 = ltr ? a.right : a.left;
    var arrowLen = 9;
    var tip = (ltr ? b.left : b.right) - dir * 2;
    var x2 = tip - dir * arrowLen;
    var y1 = (a.top + a.bottom) / 2;
    var y2 = (b.top + b.bottom) / 2;
    var pull = Math.max(28, Math.abs(x2 - x1) * 0.45);
    var arcLift = isWrong ? -28 : 0;
    var d = "M" + x1 + "," + y1
      + " C" + (x1 + dir * pull) + "," + (y1 + arcLift)
      + " " + (x2 - dir * pull) + "," + (y2 + arcLift)
      + " " + x2 + "," + y2;
    var path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", isWrong ? "#dc2626" : "#5c6b82");
    path.setAttribute("stroke-width", isWrong ? "2.2" : "1.6");
    if (isWrong) {
      path.setAttribute("stroke-dasharray", "6 4");
      path.setAttribute("data-wrong", "1");
    }
    if (fromId) {
      path.setAttribute("data-from", String(fromId));
    }
    if (toId) {
      path.setAttribute("data-to", String(toId));
    }
    path.setAttribute("marker-end", isWrong ? "url(#rm-arrow-back)" : "url(#rm-arrow)");
    svg.appendChild(path);
  }

  function cardShown(el) {
    var node = el;
    while (node && node !== board) {
      if (node.className && node.className.indexOf("is-folded") !== -1) {
        return false;
      }
      if (node.className && node.className.indexOf("is-closed") !== -1) {
        return false;
      }
      node = node.parentNode;
    }
    if (isWorkboard()) {
      var colNest = closestEl(el, ".rm-col-nest");
      if (colNest) {
        var nr = colNest.getBoundingClientRect();
        var er = el.getBoundingClientRect();
        var mid = (er.top + er.bottom) / 2;
        if (mid < nr.top || mid > nr.bottom) {
          return false;
        }
      }
    }
    return true;
  }

  function cardNode(id) {
    return board.querySelector('.rm-card[data-id="' + id + '"]');
  }

  function columnIndex(release) {
    var cols = board.querySelectorAll(".rm-col");
    var i;
    var name = release || "";
    for (i = 0; i < cols.length; i++) {
      if (cols[i].getAttribute("data-release") === name) {
        return i;
      }
    }
    return -1;
  }

  function boxOf(el) {
    var r = el.getBoundingClientRect();
    var b = board.getBoundingClientRect();
    var style = window.getComputedStyle(board);
    var edgeX = parseFloat(style.borderLeftWidth) || 0;
    var edgeY = parseFloat(style.borderTopWidth) || 0;
    return {
      left: r.left - b.left - edgeX,
      right: r.right - b.left - edgeX,
      top: r.top - b.top - edgeY,
      bottom: r.bottom - b.top - edgeY
    };
  }

  //<edit>
  function iconDays() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>';
  }

  function openMenu(x, y, task, release) {
    menu.innerHTML = "";
    menu.hidden = false;
    menu.style.left = x + "px";
    menu.style.top = y + "px";
    if (task && !task.locked) {
      addItem(iconUser(), "Assign to\u2026", function () {
        var card = cardNode(task.id);
        openAssignPop(task, card || menu);
      });
      addItem(iconRelease(), "Set release", function () {
        openReleasePicker(task);
      });
      if (DATA.statuses && DATA.statuses.length) {
        addItem(iconStatus(), "Set status", function () {
          var card = cardNode(task.id);
          openStatusPop(task, card || menu);
        });
      }
      if (DATA.priorities && DATA.priorities.length) {
        addItem(iconPriority(), "Set priority", function () {
          var card = cardNode(task.id);
          openPriorityPop(task, card || menu);
        });
      }
      if (isWorkboard() && DATA.columns && DATA.columns.length) {
        addItem(iconColumn(), "Set column", function () {
          openColumnPicker(task);
        });
      }
      addItem(iconTag(), "Edit tags", function () {
        var cNode = cardNode(task.id);
        var anchorEl = (cNode && cNode.querySelector(".rm-tag-row")) || cNode || menu;
        openTagsPop(task, anchorEl);
      });
      addItem(iconParent(), "Set parent\u2026", function () {
        openSetParentModal(task);
      });
      if (!task.hasRoadmap) {
        addItem(iconRoadmap(), "Mark as Roadmap", function () {
          markTaskRoadmap(task);
        });
      } else if (task.canUnmarkRoadmap && DATA.mode === "extension") {
        addItem(iconRoadmap(), "Unmark Roadmap", function () {
          unmarkTaskRoadmap(task);
        });
      }
      addItem(iconEdit(), "Edit task", function () {
        editTask(task);
      });
      addItem(iconDays(), "Set " + daysLabel(), function () {
        if (DATA.mode !== "phabricator" || isWorkboard()) {
          openTaskDaysModal(task);
          return;
        }
        var qs = "root=" + encodeURIComponent(DATA.rootId)
          + "&task=" + encodeURIComponent(task.id);
        if (DATA.daysField) {
          qs += "&days=" + encodeURIComponent(DATA.daysField);
        }
        openPhabricator("/roadmap/dialog/days/?" + qs);
      });
      addItem(iconPlus(), "Add subtask", function () {
        openAddTask(task, primaryRelease(task));
      });
    } else {
      if (release) {
        addItem(iconDays(), "Set " + daysLabel(), function () {
          if (DATA.mode !== "phabricator" || isWorkboard()) {
            openCapacityModal(release);
            return;
          }
          var qs = "root=" + encodeURIComponent(DATA.rootId)
            + "&release=" + encodeURIComponent(release);
          if (DATA.pattern) {
            qs += "&pattern=" + encodeURIComponent(DATA.pattern);
          }
          openPhabricator("/roadmap/dialog/capacity/?" + qs);
        });
      }
      if (release && releaseKind(release) === "past") {
        var spill = openSpilloverTasks(release);
        var carryTarget = carryoverTargetRelease();
        if (spill.length && carryTarget && carryTarget !== release) {
          addItem(
            iconRelease(),
            "Move " + spill.length + " open " + (spill.length === 1 ? "task" : "tasks") + " to " + carryTarget,
            function () {
              carryoverRelease(release, carryTarget);
            });
        }
      }
      addItem(iconPlus(), "Add task", function () {
        openAddTask(null, release);
      });
      addItem(iconCheck(), "Select tasks in " + (release || "No release"), function () {
        enterSelectModeForRelease(release);
      });
      addItem(iconColumn(), layoutMode ? "Exit column resize mode" : "Resize columns", function () {
        toggleLayoutMode();
      });
      if (hasAnyCustomColWidths()) {
        addItem(iconColumn(), "Reset column widths", function () {
          resetAllColWidths();
        });
      }
    }
    if (task && !task.locked && !task.closed && task.status !== "duplicate") {
      addItem(iconClose(), "Close", function () {
        closeTask(task);
      });
    }
    if (task && !task.locked && task.status !== "duplicate" && (DATA.mode === "phabricator" || DATA.mode === "extension")) {
      addItem(iconCopy(), "Close as duplicate", function () {
        if (DATA.mode === "phabricator") {
          openPhabricator("/search/rel/task.close-as-duplicate/" + task.phid + "/");
          return;
        }
        var base = (DATA.conduit && DATA.conduit.endpoint)
          ? DATA.conduit.endpoint.replace(/\/+$/, "")
          : "";
        if (window.__rmExtensionBridge) {
          window.__rmExtensionBridge.markEditOpened();
        }
        window.open(base + "/search/rel/task.close-as-duplicate/" + task.phid + "/", "roadmap-dup-" + task.id);
      });
    }
    if (task && task.monogram) {
      addItem(iconOpen(), "Open " + task.monogram, function () {
        window.open(task.uri, "_blank");
      });
    }
    var box = menu.getBoundingClientRect();
    if (box.right > window.innerWidth - 8) {
      menu.style.left = Math.max(8, window.innerWidth - box.width - 8) + "px";
    }
    if (box.bottom > window.innerHeight - 8) {
      menu.style.top = Math.max(8, window.innerHeight - box.height - 8) + "px";
    }
  }

  function editTask(task) {
    var base = (DATA.mode !== "phabricator" && DATA.conduit && DATA.conduit.endpoint)
      ? DATA.conduit.endpoint.replace(/\/+$/, "")
      : "";
    var editUrl = base + "/maniphest/task/edit/" + task.id + "/";
    if (DATA.mode === "phabricator") {
      try {
        sessionStorage.setItem(editKey(), JSON.stringify({
          id: task.id,
          from: primaryRelease(task) || ""
        }));
      } catch (error) {
        // Storage unavailable; still allow opening the edit page.
      }
      keepFoldsAcrossReload();
    }
    if (DATA.mode === "extension" && window.__rmExtensionBridge) {
      window.__rmExtensionBridge.markEditOpened();
    }
    var popup = window.open(editUrl, "roadmap-edit-" + task.id);
    if (!popup) {
      try {
        sessionStorage.removeItem(editKey());
      } catch (error) {
        // Ignore storage cleanup error.
      }
      ping("Allow pop-up windows to edit the task.");
      return;
    }
    if (DATA.mode !== "phabricator") {
      return;
    }
    var timer = window.setInterval(function () {
      var saved = false;
      if (popup.closed) {
        saved = true;
      } else {
        try {
          var path = popup.location.pathname || "";
          if (/^\/T\d+/.test(path)) {
            saved = true;
          }
        } catch (error) {
          saved = false;
        }
      }
      if (!saved) {
        return;
      }
      window.clearInterval(timer);
      window.location.reload();
    }, 400);
  }

  function iconRelease() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 8V3.5h5L13 9l-4.5 4.5L2.5 8z"/><circle cx="5.2" cy="6" r="0.8" fill="currentColor" stroke="none"/></svg>';
  }
  function iconClose() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3.5 8.2l3 3 6-7"/></svg>';
  }
  function iconPlus() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 3v10M3 8h10"/></svg>';
  }
  function iconCopy() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="6" y="6" width="8" height="8" rx="1.5"/><path d="M10 6V3.5A1.5 1.5 0 0 0 8.5 2H3.5A1.5 1.5 0 0 0 2 3.5v5A1.5 1.5 0 0 0 3.5 10H6"/></svg>';
  }
  function iconEdit() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9.2 3.2l3.6 3.6M2.8 13.2l1-3.5 7.4-7.4 2.5 2.5-7.4 7.4-3.5 1z"/></svg>';
  }
  function iconOpen() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 3.5 14h8a1.5 1.5 0 0 0 1.5-1.5V10"/><path d="M9 2h5v5"/><path d="M14 2L7 9"/></svg>';
  }
  function iconUser() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="5.5" r="2.7"/><path d="M3 13.5c.8-2.4 2.6-3.7 5-3.7s4.2 1.3 5 3.7"/></svg>';
  }
  function iconColumn() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="2.5" width="3.2" height="11" rx="0.8"/><rect x="6.4" y="2.5" width="3.2" height="8" rx="0.8"/><rect x="10.8" y="2.5" width="3.2" height="11" rx="0.8"/></svg>';
  }
  function iconParent() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2.5" y="2" width="5" height="3.5" rx="0.8"/><rect x="8.5" y="10.5" width="5" height="3.5" rx="0.8"/><path d="M5 5.5V12h3.5"/></svg>';
  }
  function iconRoadmap() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.5 13L5.5 3h5l3 10"/><path d="M8 5v2M8 9v2.5"/></svg>';
  }
  function iconStatus() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none"/></svg>';
  }
  function iconPriority() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2.5v11"/><path d="M3.5 3h8.5l-2 3 2 3H3.5"/></svg>';
  }
  function iconCheck() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5.5 8.2l1.8 1.8 3.4-3.8"/></svg>';
  }
  function iconTag() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8.2V3.2h5l6 6-5 5-6-6z"/><circle cx="5.4" cy="5.8" r="1" fill="currentColor" stroke="none"/></svg>';
  }

  function closeQuickPop() {
    if (quickPop && quickPop.parentNode) {
      quickPop.parentNode.removeChild(quickPop);
    }
    quickPop = null;
    quickPopAnchor = null;
  }

  function toggleQuickPopAnchor(anchor) {
    if (quickPop && anchor && quickPopAnchor === anchor) {
      closeQuickPop();
      return true;
    }
    return false;
  }

  function positionQuickPop(pop, anchor) {
    quickPopAnchor = anchor || null;
    var r = (anchor && anchor.getBoundingClientRect) ? anchor.getBoundingClientRect() : { left: 100, top: 100, bottom: 120, right: 200 };
    var bulkParent = (anchor && anchor.nodeType === 1) ? closestEl(anchor, "#rm-bulk-bar") : null;
    var topRef = bulkParent ? Math.min(r.top, bulkParent.getBoundingClientRect().top) : r.top;
    var pw = pop.offsetWidth || 240;
    var ph = pop.offsetHeight || 220;
    var left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.left));
    var top = bulkParent ? (topRef - ph - 8) : (r.bottom + 6);
    if (top + ph + 8 > window.innerHeight) {
      top = topRef - ph - 8;
    }
    if (top < 8) {
      top = 8;
    }
    if (top + ph + 8 > window.innerHeight) {
      top = Math.max(8, window.innerHeight - ph - 8);
    }
    pop.style.left = left + "px";
    pop.style.top = top + "px";
  }

  function knownUsersList() {
    if (DATA.users && DATA.users.length) {
      return DATA.users.slice();
    }
    var seen = {};
    var out = [];
    for (var i = 0; i < (DATA.tasks || []).length; i++) {
      var t = DATA.tasks[i];
      if (t.owner && t.ownerPHID && !seen[t.ownerPHID]) {
        seen[t.ownerPHID] = true;
        out.push({ phid: t.ownerPHID, username: t.owner, realName: "" });
      }
    }
    out.sort(function (a, b) { return a.username < b.username ? -1 : 1; });
    return out;
  }

  function openAssignPop(task, anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Assign " + task.monogram;
    pop.appendChild(hdr);
    var search = document.createElement("input");
    search.type = "search";
    search.className = "rm-quick-search";
    search.placeholder = "Filter users\u2026";
    pop.appendChild(search);
    var list = document.createElement("div");
    list.className = "rm-quick-list";
    pop.appendChild(list);

    var users = knownUsersList();
    function renderUserRows() {
      list.innerHTML = "";
      var q = (search.value || "").trim().toLowerCase();
      var unBtn = document.createElement("button");
      unBtn.type = "button";
      unBtn.className = "rm-quick-item" + (!task.owner ? " is-current" : "");
      unBtn.textContent = "(Unassigned)";
      unBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        closeQuickPop();
        assignTask(task, null);
      });
      if (!q || "unassigned".indexOf(q) !== -1) {
        list.appendChild(unBtn);
      }
      var shown = 0;
      for (var i = 0; i < users.length; i++) {
        var u = users[i];
        var hay = (u.username + " " + (u.realName || "")).toLowerCase();
        if (q && hay.indexOf(q) === -1) {
          continue;
        }
        shown++;
        (function (user) {
          var b = document.createElement("button");
          b.type = "button";
          var isCur = task.owner === user.username;
          b.className = "rm-quick-item" + (isCur ? " is-current" : "");
          b.textContent = "@" + user.username + (user.realName ? (" \u00b7 " + user.realName) : "");
          b.addEventListener("click", function (event) {
            event.stopPropagation();
            closeQuickPop();
            assignTask(task, user);
          });
          list.appendChild(b);
        })(u);
      }
      if (!shown && q) {
        var empty = document.createElement("div");
        empty.className = "rm-quick-empty";
        empty.textContent = "No matching users";
        list.appendChild(empty);
      }
    }
    search.addEventListener("input", renderUserRows);
    renderUserRows();
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
    search.focus();

    if (!users.length && window.__rmExtensionBridge && window.__rmExtensionBridge.listUsers) {
      window.__rmExtensionBridge.listUsers().then(function (fetched) {
        users = fetched || [];
        DATA.users = users;
        if (quickPop === pop) {
          renderUserRows();
        }
      }).catch(function () {});
    }
  }

  function assignTask(task, user) {
    if (!task) {
      return;
    }
    var nextOwner = user ? user.username : null;
    var nextPhid = user ? user.phid : null;
    if (task.owner === nextOwner) {
      return;
    }
    var prevOwner = task.owner;
    var prevPhid = task.ownerPHID || null;
    task.owner = nextOwner;
    task.ownerPHID = nextPhid;
    pendingFlash = task.id;
    render();
    window.setTimeout(function () { flashCard(task.id); }, 60);
    write({ action: "assign", taskId: task.id, taskPhid: task.phid, ownerPHID: nextPhid }, function () {
      pendingFlash = 0;
      task.owner = prevOwner;
      task.ownerPHID = prevPhid;
      render();
    });
  }

  function openStatusPop(task, anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var listData = DATA.statuses || [];
    if (!listData.length) {
      return;
    }
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Set status \u00b7 " + task.monogram;
    pop.appendChild(hdr);
    var list = document.createElement("div");
    list.className = "rm-quick-list";
    for (var i = 0; i < listData.length; i++) {
      (function (stDef) {
        var b = document.createElement("button");
        b.type = "button";
        var isCur = String(task.status || "") === String(stDef.value);
        var tone = statusTone({ status: stDef.value, statusName: stDef.name, closed: !!stDef.closed });
        b.className = "rm-quick-item" + (isCur ? " is-current" : "");
        var dot = document.createElement("span");
        dot.className = "rm-status-dot rm-status-" + tone;
        b.appendChild(dot);
        b.appendChild(document.createTextNode((stDef.name || stDef.value) + (isCur ? "  \u00b7 current" : "")));
        b.disabled = isCur;
        b.addEventListener("click", function (event) {
          event.stopPropagation();
          closeQuickPop();
          setTaskStatus(task, stDef);
        });
        list.appendChild(b);
      })(listData[i]);
    }
    pop.appendChild(list);
    if (DATA.mode === "extension"
        && window.__rmExtensionBridge
        && typeof window.__rmExtensionBridge.toggleDoneStatus === "function"
        && !isClosed(task)
        && task.status) {
      var softNow = isSoftClosed(task);
      var statusDisp = task.statusName || task.status;
      var foot = document.createElement("div");
      foot.className = "rm-quick-foot";
      var tBtn = document.createElement("button");
      tBtn.type = "button";
      tBtn.className = "rm-quick-item rm-quick-toggle" + (softNow ? " is-active" : "");
      tBtn.textContent = (softNow ? "\u2611 " : "\u2610 ") + 'Treat "' + statusDisp + '" as done for planning';
      tBtn.title = "Soft-closed statuses render grey without strikethrough and are excluded from spillover & carryover";
      tBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        closeQuickPop();
        window.__rmExtensionBridge.toggleDoneStatus(task.status, task.statusName).then(function (resp) {
          if (resp && Array.isArray(resp.doneStatuses)) {
            DATA.doneStatuses = resp.doneStatuses;
          }
          render();
          ping(softNow
            ? ('"' + statusDisp + '" restored to active open status')
            : ('"' + statusDisp + '" now treated as done for planning'));
        }).catch(function (err) {
          ping((err && err.message) ? err.message : "Could not update done statuses");
        });
      });
      foot.appendChild(tBtn);
      pop.appendChild(foot);
    }
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
  }

  function setTaskStatus(task, stDef) {
    if (!task || !stDef || task.status === stDef.value) {
      return;
    }
    var prevStatus = task.status;
    var prevName = task.statusName;
    var prevClosed = !!task.closed;
    task.status = stDef.value;
    task.statusName = stDef.name || stDef.value;
    task.closed = !!stDef.closed;
    pendingFlash = task.id;
    render();
    window.setTimeout(function () { flashCard(task.id); }, 60);
    write({ action: "setStatus", taskId: task.id, taskPhid: task.phid, status: stDef.value }, function () {
      pendingFlash = 0;
      task.status = prevStatus;
      task.statusName = prevName;
      task.closed = prevClosed;
      render();
    });
  }

  function openPriorityPop(task, anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var listData = DATA.priorities || [];
    if (!listData.length) {
      return;
    }
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Set priority \u00b7 " + task.monogram;
    pop.appendChild(hdr);
    var list = document.createElement("div");
    list.className = "rm-quick-list";
    var curVal = typeof task.priorityValue === "number" ? task.priorityValue : 50;
    for (var i = 0; i < listData.length; i++) {
      (function (pDef) {
        var b = document.createElement("button");
        b.type = "button";
        var isCur = Number(pDef.value) === Number(curVal);
        b.className = "rm-quick-item" + (isCur ? " is-current" : "");
        var dot = document.createElement("span");
        dot.className = "rm-prio-dot";
        dot.style.background = priorityRail({ priorityValue: Number(pDef.value) }).color;
        b.appendChild(dot);
        b.appendChild(document.createTextNode((pDef.name || pDef.keyword) + (isCur ? "  \u00b7 current" : "")));
        b.disabled = isCur;
        b.addEventListener("click", function (event) {
          event.stopPropagation();
          closeQuickPop();
          setTaskPriority(task, pDef);
        });
        list.appendChild(b);
      })(listData[i]);
    }
    pop.appendChild(list);
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
  }

  function setTaskPriority(task, pDef) {
    if (!task || !pDef || !pDef.keyword) {
      return;
    }
    var prevName = task.priority;
    var prevVal = task.priorityValue;
    task.priority = pDef.name || pDef.keyword;
    task.priorityValue = Number(pDef.value);
    pendingFlash = task.id;
    render();
    window.setTimeout(function () { flashCard(task.id); }, 60);
    write({ action: "setPriority", taskId: task.id, taskPhid: task.phid, priority: pDef.keyword }, function () {
      pendingFlash = 0;
      task.priority = prevName;
      task.priorityValue = prevVal;
      render();
    });
  }

  function openColumnPop(task, anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var cols = DATA.columns || [];
    if (!cols.length) {
      return;
    }
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Move column \u00b7 " + task.monogram;
    pop.appendChild(hdr);
    var list = document.createElement("div");
    list.className = "rm-quick-list";
    for (var i = 0; i < cols.length; i++) {
      (function (colDef) {
        var b = document.createElement("button");
        b.type = "button";
        var isCur = task.columnPHID === colDef.phid;
        var tone = columnTone(colDef.name, colDef.phid);
        b.className = "rm-quick-item" + (isCur ? " is-current" : "");
        var dot = document.createElement("span");
        dot.className = "rm-col-dot rm-ctone-" + tone;
        b.appendChild(dot);
        b.appendChild(document.createTextNode(colDef.name + (isCur ? "  \u00b7 current" : "")));
        b.disabled = isCur;
        b.addEventListener("click", function (event) {
          event.stopPropagation();
          closeQuickPop();
          setTaskColumn(task, colDef);
        });
        list.appendChild(b);
      })(cols[i]);
    }
    pop.appendChild(list);
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
  }

  function openColumnPicker(task) {
    var cols = DATA.columns || [];
    menu.innerHTML = "";
    menu.hidden = false;
    var label = document.createElement("div");
    label.className = "rm-menu-label";
    label.textContent = "Column for " + task.monogram;
    menu.appendChild(label);
    for (var i = 0; i < cols.length; i++) {
      (function (colDef) {
        var b = document.createElement("button");
        b.type = "button";
        var isCur = task.columnPHID === colDef.phid;
        b.textContent = colDef.name + (isCur ? "  \u00b7 current" : "");
        if (isCur) {
          b.disabled = true;
        }
        b.addEventListener("click", function (event) {
          event.stopPropagation();
          menu.hidden = true;
          setTaskColumn(task, colDef);
        });
        menu.appendChild(b);
      })(cols[i]);
    }
  }

  function setTaskColumn(task, colDef) {
    if (!task || !colDef || task.columnPHID === colDef.phid) {
      return;
    }
    var prevPhid = task.columnPHID || null;
    var prevName = task.columnName || null;
    task.columnPHID = colDef.phid;
    task.columnName = colDef.name;
    pendingFlash = task.id;
    render();
    window.setTimeout(function () { flashCard(task.id); }, 60);
    write({ action: "setColumn", taskId: task.id, taskPhid: task.phid, columnPHID: colDef.phid }, function () {
      pendingFlash = 0;
      task.columnPHID = prevPhid;
      task.columnName = prevName;
      render();
    });
  }

  function openSetParentModal(task) {
    closeModals();
    var body = document.createElement("div");
    var search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Search roadmap or task by ID or title\u2026";
    body.appendChild(modalField("Find parent task", search));

    var list = document.createElement("div");
    list.className = "rm-parent-picker-list";
    body.appendChild(list);

    var currentParent = (task.parentIds && task.parentIds.length) ? task.parentIds[0] : (isWorkboard() ? 0 : DATA.rootId);
    var selectedParentId = currentParent;

    var candidates = [];
    for (var i = 0; i < DATA.tasks.length; i++) {
      var cand = DATA.tasks[i];
      if (!cand || cand.isRoot || cand.locked || cand.id === task.id) {
        continue;
      }
      if (underTask(cand.id, task.id)) {
        continue;
      }
      candidates.push(cand);
    }
    candidates.sort(function (a, b) {
      var ar = a.hasRoadmap ? 0 : 1;
      var br = b.hasRoadmap ? 0 : 1;
      if (ar !== br) { return ar - br; }
      return (b.priorityValue || 0) - (a.priorityValue || 0) || a.id - b.id;
    });

    var parentLimit = 50;
    function renderCandidates() {
      list.innerHTML = "";
      var q = (search.value || "").trim().toLowerCase();
      var detachId = isWorkboard() ? 0 : DATA.rootId;
      var detachBtn = document.createElement("button");
      detachBtn.type = "button";
      detachBtn.className = "rm-parent-opt" + (selectedParentId === detachId ? " is-selected" : "");
      detachBtn.textContent = isWorkboard() ? "Top level (no parent on board)" : "Top level (direct subtask of roadmap root)";
      detachBtn.addEventListener("click", function () {
        selectedParentId = detachId;
        renderCandidates();
      });
      if (!q || "top level detach none".indexOf(q) !== -1) {
        list.appendChild(detachBtn);
      }
      var matched = [];
      for (var j = 0; j < candidates.length; j++) {
        var c = candidates[j];
        var hay = (c.monogram + " " + c.title + " " + (c.releases || []).join(" ")).toLowerCase();
        if (q && hay.indexOf(q) === -1) {
          continue;
        }
        matched.push(c);
      }
      var cap = q ? matched.length : Math.min(matched.length, parentLimit);
      for (var k = 0; k < cap; k++) {
        (function (candTask) {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "rm-parent-opt" + (selectedParentId === candTask.id ? " is-selected" : "");
          b.textContent = (candTask.hasRoadmap ? "[Roadmap] " : "")
            + candTask.monogram + " " + candTask.title
            + (primaryRelease(candTask) ? (" (" + primaryRelease(candTask) + ")") : "");
          b.addEventListener("click", function () {
            selectedParentId = candTask.id;
            renderCandidates();
          });
          list.appendChild(b);
        })(matched[k]);
      }
      if (matched.length > cap) {
        var moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "rm-parent-opt rm-parent-more";
        moreBtn.textContent = "Showing " + cap + " of " + matched.length + " \u2014 type to filter, or click to show all";
        moreBtn.addEventListener("click", function () {
          parentLimit = matched.length;
          renderCandidates();
        });
        list.appendChild(moreBtn);
      }
    }
    search.addEventListener("input", renderCandidates);
    renderCandidates();

    openModal("Set Parent for " + task.monogram, body, "Save Parent", function () {
      placeTask(task.id, primaryRelease(task) || "", selectedParentId, false);
      return null;
    });
  }

  function markTaskRoadmap(task) {
    if (!task || task.hasRoadmap || task.locked) {
      return;
    }
    var prevSources = Array.isArray(task.roadmapSources) ? task.roadmapSources.slice() : [];
    var prevCan = !!task.canUnmarkRoadmap;
    task.hasRoadmap = true;
    if (DATA.mode === "extension" && DATA.roadmapMarkMode === "pin") {
      task.roadmapSources = prevSources.concat(["pin"]);
      task.canUnmarkRoadmap = true;
    } else if (DATA.mode === "extension" && DATA.roadmapMarkMode === "tag") {
      task.roadmapSources = prevSources.concat(["tag"]);
      task.canUnmarkRoadmap = true;
    } else {
      task.roadmapSources = prevSources.concat(["trigger"]);
    }
    pendingFlash = task.id;
    render();
    window.setTimeout(function () { flashCard(task.id); }, 60);
    write({ action: "markRoadmap", taskId: task.id, pattern: DATA.pattern || "" }, function () {
      pendingFlash = 0;
      task.hasRoadmap = false;
      task.roadmapSources = prevSources;
      task.canUnmarkRoadmap = prevCan;
      render();
    });
  }

  function unmarkTaskRoadmap(task) {
    if (!task || !task.hasRoadmap || task.locked) {
      return;
    }
    var prevHas = task.hasRoadmap;
    var prevCan = task.canUnmarkRoadmap;
    task.hasRoadmap = false;
    task.canUnmarkRoadmap = false;
    render();
    write({ action: "unmarkRoadmap", taskId: task.id }, function () {
      task.hasRoadmap = prevHas;
      task.canUnmarkRoadmap = prevCan;
      render();
    });
  }

  function roadmapMarkHint() {
    if (DATA.mode === "extension") {
      if (DATA.roadmapMarkMode === "pin") {
        return " Mark as Roadmap (pins locally in Chrome extension)";
      }
      if (DATA.roadmapMarkMode === "tag" && DATA.primaryRoadmapTag) {
        return " Mark as Roadmap (adds #" + DATA.primaryRoadmapTag + " tag)";
      }
    }
    return " Mark as Roadmap (adds RoadmapPhabricatorRender trigger)";
  }

  function openPatternModal() {
    var body = document.createElement("div");
    var input = document.createElement("input");
    input.type = "text";
    input.value = DATA.pattern || "";
    input.placeholder = "e.g. REL (2.#) or 2.# or /^v2\\.\\d+$/";
    body.appendChild(modalField("Release tag pattern", input));
    openModal("Workboard Release Pattern", body, "Apply Pattern", function () {
      var pat = input.value.trim();
      var loadedRels = (DATA.closedLoaded && DATA.closedLoaded.releases) ? DATA.closedLoaded.releases : [];
      var loadedCols = (DATA.closedLoaded && DATA.closedLoaded.columns) ? DATA.closedLoaded.columns : [];
      ping("Reloading with pattern " + (pat || "auto") + "\u2026");
      write({
        action: "reload",
        pattern: pat,
        closedReleases: loadedRels,
        closedColumns: loadedCols
      }, function () {});
      return null;
    });
  }

  function openClosedLoaderPop(anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop rm-closed-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Load Closed Tasks (" + (DATA.closedAvailableCount || 0) + " on board)";
    pop.appendChild(hdr);
    var hint = document.createElement("div");
    hint.className = "rm-quick-hint";
    hint.textContent = "Select release(s) or column(s) to load closed tasks without slowing down the board:";
    pop.appendChild(hint);

    var loadedRels = {};
    var loadedCols = {};
    var i;
    if (DATA.closedLoaded) {
      for (i = 0; i < (DATA.closedLoaded.releases || []).length; i++) {
        loadedRels[DATA.closedLoaded.releases[i]] = true;
      }
      for (i = 0; i < (DATA.closedLoaded.columns || []).length; i++) {
        loadedCols[DATA.closedLoaded.columns[i]] = true;
      }
    }

    var relChecks = [];
    var colChecks = [];

    var closedRelChoices = windowedReleases(allKnownReleases(), loadedRels);
    if (closedRelChoices.length) {
      var rl = document.createElement("div");
      rl.className = "rm-quick-sub";
      rl.textContent = "By Release";
      pop.appendChild(rl);
      var rWrap = document.createElement("div");
      rWrap.className = "rm-check-grid";
      for (i = 0; i < closedRelChoices.length; i++) {
        var rName = closedRelChoices[i];
        var lab = document.createElement("label");
        lab.className = "rm-check-item";
        var cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = rName;
        cb.checked = !!loadedRels[rName];
        relChecks.push(cb);
        lab.appendChild(cb);
        lab.appendChild(document.createTextNode(rName));
        rWrap.appendChild(lab);
      }
      pop.appendChild(rWrap);
    }

    if (DATA.columns && DATA.columns.length) {
      var cl = document.createElement("div");
      cl.className = "rm-quick-sub";
      cl.textContent = "By Column";
      pop.appendChild(cl);
      var cWrap = document.createElement("div");
      cWrap.className = "rm-check-grid";
      for (i = 0; i < DATA.columns.length; i++) {
        var cDef = DATA.columns[i];
        var clab = document.createElement("label");
        clab.className = "rm-check-item";
        var ccb = document.createElement("input");
        ccb.type = "checkbox";
        ccb.value = cDef.phid;
        ccb.checked = !!loadedCols[cDef.phid];
        colChecks.push(ccb);
        clab.appendChild(ccb);
        clab.appendChild(document.createTextNode(cDef.name));
        cWrap.appendChild(clab);
      }
      pop.appendChild(cWrap);
    }

    var foot = document.createElement("div");
    foot.className = "rm-quick-foot";
    var clrBtn = document.createElement("button");
    clrBtn.type = "button";
    clrBtn.textContent = "Hide closed";
    clrBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      closeQuickPop();
      closedLoading = true;
      render();
      ping("Hiding closed tasks\u2026", true);
      write({ action: "reload", pattern: DATA.pattern || "", closedReleases: [], closedColumns: [] }, function () {});
    });
    var applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "rm-btn-primary";
    applyBtn.textContent = "Load selected";
    applyBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      var rOut = [];
      var cOut = [];
      for (var k = 0; k < relChecks.length; k++) {
        if (relChecks[k].checked) { rOut.push(relChecks[k].value); }
      }
      for (var m = 0; m < colChecks.length; m++) {
        if (colChecks[m].checked) { cOut.push(colChecks[m].value); }
      }
      closeQuickPop();
      if (cOut.length) {
        openOnly = {};
        persistFolds();
      } else if (rOut.length) {
        for (var ro = 0; ro < rOut.length; ro++) {
          delete openOnly[rOut[ro]];
        }
        persistFolds();
      }
      closedLoading = true;
      render();
      ping(rOut.length || cOut.length ? "Loading closed tasks\u2026" : "Hiding closed tasks\u2026", true);
      write({
        action: "reload",
        pattern: DATA.pattern || "",
        closedReleases: rOut,
        closedColumns: cOut,
        visibleReleases: releaseNames()
      }, function () {});
    });
    foot.appendChild(clrBtn);
    foot.appendChild(applyBtn);
    pop.appendChild(foot);

    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
  }

  function openWorkboardCreateModal(parentTask, release, asRoadmap) {
    if (stagingMode) {
      ping("Creating new tasks is live-only in Draft v1 \u2014 exit Draft or Push first.");
      return;
    }
    closeModals();
    var backdrop = document.createElement("div");
    backdrop.className = "rm-modal-backdrop";
    var form = document.createElement("form");
    form.className = "rm-modal rm-phab-dialog";

    var head = document.createElement("div");
    head.className = "rm-phab-dialog-head";
    head.textContent = asRoadmap
      ? "Create Roadmap on " + (DATA.projectName || "Workboard")
      : (parentTask ? ("Create Subtask of " + parentTask.monogram) : ("Create Task on " + (DATA.projectName || "Workboard")));
    form.appendChild(head);

    var body = document.createElement("div");
    body.className = "rm-phab-dialog-body";
    var errEl = document.createElement("div");
    errEl.className = "rm-modal-error";
    errEl.hidden = true;
    body.appendChild(errEl);

    function wbRow(labelText, control) {
      var row = document.createElement("div");
      row.className = "rm-modal-field rm-phab-row";
      var lab = document.createElement("label");
      lab.textContent = labelText;
      var wrap = document.createElement("div");
      wrap.appendChild(control);
      row.appendChild(lab);
      row.appendChild(wrap);
      body.appendChild(row);
    }

    if (parentTask) {
      var pPill = document.createElement("span");
      pPill.className = "rm-phab-pill";
      pPill.textContent = parentTask.monogram + " " + parentTask.title;
      wbRow("Parent Task", pPill);
    }

    var titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.name = "title";
    titleInput.placeholder = asRoadmap ? "Roadmap epic title" : "Task title";
    titleInput.required = true;
    wbRow("Title", titleInput);

    var relSelect = document.createElement("select");
    var optNoRel = document.createElement("option");
    optNoRel.value = "";
    optNoRel.textContent = "No release";
    relSelect.appendChild(optNoRel);
    var rels = releaseChoices();
    for (var ri = 0; ri < rels.length; ri++) {
      var ro = document.createElement("option");
      ro.value = rels[ri];
      ro.textContent = rels[ri];
      if (release && rels[ri] === release) { ro.selected = true; }
      relSelect.appendChild(ro);
    }
    wbRow("Release", relSelect);

    var colSelect = document.createElement("select");
    var cols = DATA.columns || [];
    for (var ci = 0; ci < cols.length; ci++) {
      var co = document.createElement("option");
      co.value = cols[ci].phid;
      co.textContent = cols[ci].name;
      if (parentTask && parentTask.columnPHID === cols[ci].phid) { co.selected = true; }
      colSelect.appendChild(co);
    }
    if (cols.length) {
      wbRow("Column", colSelect);
    }

    var ownerSelect = document.createElement("select");
    var optUn = document.createElement("option");
    optUn.value = "";
    optUn.textContent = "(Unassigned)";
    ownerSelect.appendChild(optUn);
    var users = knownUsersList();
    for (var ui = 0; ui < users.length; ui++) {
      var uo = document.createElement("option");
      uo.value = users[ui].phid;
      uo.textContent = users[ui].realName ? (users[ui].username + " (" + users[ui].realName + ")") : users[ui].username;
      ownerSelect.appendChild(uo);
    }
    wbRow("Assigned To", ownerSelect);

    var prioSelect = document.createElement("select");
    var prios = [
      { value: "unbreak", label: "Unbreak Now!" },
      { value: "triage", label: "Needs Triage" },
      { value: "high", label: "High" },
      { value: "normal", label: "Normal" },
      { value: "low", label: "Low" },
      { value: "wish", label: "Wishlist" }
    ];
    for (var pi = 0; pi < prios.length; pi++) {
      var po = document.createElement("option");
      po.value = prios[pi].value;
      po.textContent = prios[pi].label;
      if (prios[pi].value === (asRoadmap ? "high" : "normal")) { po.selected = true; }
      prioSelect.appendChild(po);
    }
    wbRow("Priority", prioSelect);

    var daysSelect = document.createElement("select");
    var optNd = document.createElement("option");
    optNd.value = "";
    optNd.textContent = "None";
    daysSelect.appendChild(optNd);
    var fibs = [1, 2, 3, 5, 8, 13, 21, 34, 55];
    for (var fi = 0; fi < fibs.length; fi++) {
      var fo = document.createElement("option");
      fo.value = String(fibs[fi]);
      fo.textContent = fibs[fi] + " " + daysUnitLong();
      daysSelect.appendChild(fo);
    }
    wbRow(daysLabel(), daysSelect);

    var rmCheckWrap = document.createElement("label");
    rmCheckWrap.className = "rm-check-inline";
    var rmCheck = document.createElement("input");
    rmCheck.type = "checkbox";
    rmCheck.checked = !!asRoadmap;
    rmCheckWrap.appendChild(rmCheck);
    rmCheckWrap.appendChild(document.createTextNode(roadmapMarkHint()));
    wbRow("Roadmap", rmCheckWrap);

    var descInput = document.createElement("textarea");
    descInput.rows = 3;
    descInput.placeholder = "Optional description";
    wbRow("Description", descInput);

    form.appendChild(body);
    var actions = document.createElement("div");
    actions.className = "rm-modal-actions rm-phab-dialog-foot";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", closeModals);
    var submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "rm-btn-primary";
    submitBtn.textContent = asRoadmap ? "Create Roadmap" : "Create Task";
    actions.appendChild(cancelBtn);
    actions.appendChild(submitBtn);
    form.appendChild(actions);

    backdrop.appendChild(form);
    backdrop.addEventListener("click", function (event) {
      if (event.target === backdrop) { closeModals(); }
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var titleVal = titleInput.value.trim();
      if (!titleVal) {
        errEl.textContent = "Title is required.";
        errEl.hidden = false;
        titleInput.focus();
        return;
      }
      errEl.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating\u2026";
      var payload = {
        action: "create",
        parentId: parentTask ? parentTask.id : 0,
        title: titleVal,
        description: descInput.value,
        priority: prioSelect.value,
        ownerPHID: ownerSelect.value || null,
        release: relSelect.value || "",
        columnPHID: cols.length ? (colSelect.value || null) : null,
        days: daysSelect.value ? Number(daysSelect.value) : null,
        asRoadmap: rmCheck.checked,
        pattern: DATA.pattern || ""
      };
      var handleDone = function (resp) {
        closeModals();
        if (resp && resp.graph) {
          if (resp.createdId) { pendingFlash = resp.createdId; }
          adopt(resp.graph);
          if (resp.createdId) {
            var created = taskById(resp.createdId);
            if (created && revealTaskPath(created)) {
              persistFolds();
              render();
              window.setTimeout(function () { flashCard(resp.createdId); }, 60);
            }
          }
        }
        ping(resp && resp.createdId ? "Created T" + resp.createdId : "Created");
      };
      var handleFail = function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = asRoadmap ? "Create Roadmap" : "Create Task";
        errEl.textContent = (err && err.message) ? err.message : "Could not create task.";
        errEl.hidden = false;
      };
      if (DATA.mode === "extension" && window.__rmExtensionBridge) {
        window.__rmExtensionBridge.mutate(payload).then(handleDone).catch(handleFail);
      } else if (DATA.mode === "phabricator") {
        fetch(DATA.api, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-Phabricator-Csrf": DATA.csrf },
          body: JSON.stringify(payload)
        }).then(function (r) { return r.json(); }).then(function (b) {
          if (!b || b.error) { throw new Error((b && b.error) || "Create failed"); }
          handleDone(b);
        }).catch(handleFail);
      }
    });

    (app || document.body).appendChild(backdrop);
    titleInput.focus();
  }

  function releaseChoices(includeAll, extraKeep) {
    var all = allKnownReleases();
    if (includeAll) {
      return all;
    }
    var extra = {};
    if (extraKeep) {
      extra[extraKeep] = true;
    }
    return windowedReleases(all, extra);
  }

  function clampMenuToViewport() {
    if (!menu || menu.hidden) {
      return;
    }
    var pad = 8;
    var curLeft = parseFloat(menu.style.left) || pad;
    var curTop = parseFloat(menu.style.top) || pad;
    menu.style.left = Math.max(pad, curLeft) + "px";
    menu.style.top = Math.max(pad, curTop) + "px";
    var box = menu.getBoundingClientRect();
    if (box.right > window.innerWidth - pad) {
      menu.style.left = Math.max(pad, window.innerWidth - box.width - pad) + "px";
    }
    if (box.bottom > window.innerHeight - pad) {
      menu.style.top = Math.max(pad, window.innerHeight - box.height - pad) + "px";
    }
  }

  function openReleasePicker(task, showAll) {
    var current = primaryRelease(task) || "";
    var all = allKnownReleases();
    var names = releaseChoices(!!showAll, current);
    menu.innerHTML = "";
    menu.hidden = false;
    var label = document.createElement("div");
    label.className = "rm-menu-label";
    label.textContent = "Release for " + task.monogram;
    menu.appendChild(label);

    var filterInput = null;
    if (showAll && all.length > 14) {
      filterInput = document.createElement("input");
      filterInput.type = "text";
      filterInput.placeholder = "Filter releases\u2026";
      filterInput.style.cssText = "width:calc(100% - 12px);margin:4px 6px 6px;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font:inherit;font-size:12px;";
      filterInput.addEventListener("click", function (ev) { ev.stopPropagation(); });
      menu.appendChild(filterInput);
    }

    var listWrap = document.createElement("div");
    menu.appendChild(listWrap);

    function renderList(query) {
      listWrap.innerHTML = "";
      var q = String(query || "").trim().toLowerCase();
      if (!q) {
        addReleaseChoiceInto(listWrap, task, current, "", "No release");
      }
      var curBtn = null;
      for (var i = 0; i < names.length; i++) {
        if (q && names[i].toLowerCase().indexOf(q) === -1) {
          continue;
        }
        var btn = addReleaseChoiceInto(listWrap, task, current, names[i], names[i]);
        if (names[i] === current) {
          curBtn = btn;
        }
      }
      if (!showAll && all.length > names.length) {
        var moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "rm-menu-more";
        moreBtn.style.cssText = "color:#1d4e89;font-size:12px;border-top:1px solid #e5e7eb;margin-top:4px;padding-top:8px;";
        moreBtn.textContent = "Show all releases (" + all.length + ")\u2026";
        moreBtn.addEventListener("click", function (event) {
          event.stopPropagation();
          openReleasePicker(task, true);
        });
        listWrap.appendChild(moreBtn);
      }
      clampMenuToViewport();
      if (curBtn && curBtn.scrollIntoView) {
        curBtn.scrollIntoView({ block: "nearest" });
      }
    }

    if (filterInput) {
      filterInput.addEventListener("input", function () {
        renderList(filterInput.value);
      });
    }
    renderList("");
    if (filterInput) {
      filterInput.focus();
    }
  }

  function addReleaseChoiceInto(container, task, current, value, text) {
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = text + (value === current ? "  \u00b7 current" : "");
    if (value === current) {
      button.disabled = true;
    }
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      menu.hidden = true;
      setTaskRelease(task, value);
    });
    container.appendChild(button);
    return button;
  }

  function setTaskRelease(task, release) {
    var from = primaryRelease(task) || "";
    var next = release || "";
    if (!task || from === next) {
      return;
    }
    var previous = (task.releases || []).slice();
    task.releases = next ? [next] : [];
    delete collapsedColumns[next];
    var current = task;
    var guard = 0;
    var parent;
    while (current && guard < 12) {
      guard++;
      delete collapsedNodes[current.id];
      parent = sameReleaseParent(current);
      if (!parent) {
        break;
      }
      delete collapsedNodes[parent.id];
      current = parent;
    }
    persistFolds();
    pendingFlash = task.id;
    render();
    window.setTimeout(function () {
      flashCard(task.id);
    }, 60);
    write({action: "move", taskId: task.id, release: next}, function () {
      pendingFlash = 0;
      task.releases = previous;
      render();
    });
  }

  function openAddTask(task, release) {
    if (stagingMode) {
      ping("Creating new tasks is live-only in Draft v1 \u2014 exit Draft or Push first.");
      return;
    }
    if (isWorkboard() && (DATA.mode === "phabricator" || (DATA.mode === "extension" && window.__rmExtensionBridge))) {
      openWorkboardCreateModal(task, release, false);
      return;
    }
    var parentId = task ? task.id : DATA.rootId;
    var relPhid = release ? releasePhid(release) : null;
    var qs = "parent=" + encodeURIComponent(parentId) + "&status=open";
    if (relPhid) {
      qs += "&projects=" + encodeURIComponent(relPhid);
    }
    if (DATA.mode === "phabricator") {
      openPhabricator(
        "/roadmap/dialog/create/form/default/?root=" + encodeURIComponent(DATA.rootId) + "&" + qs,
        function (resp) {
          if (resp && resp.createdId) {
            try {
              sessionStorage.setItem(editKey(), JSON.stringify({
                id: resp.createdId,
                from: "__new__"
              }));
            } catch (error) {
              // Ignore storage error.
            }
          }
        });
      return;
    }
    if (DATA.mode === "extension" && window.__rmExtensionBridge) {
      openExtensionCreateModal(task, release);
      return;
    }
    var base = (DATA.conduit && DATA.conduit.endpoint)
      ? DATA.conduit.endpoint.replace(/\/+$/, "")
      : "";
    var url = base + "/maniphest/task/edit/form/default/?" + qs;
    var popup = window.open(url, "roadmap-create-" + parentId);
    if (!popup) {
      ping("Allow pop-up windows to create a task.");
    }
  }

  function openPhabricator(path, onResponse) {
    var JXlib = null;
    try {
      if (window.parent && window.parent.JX && window.parent.JX.Workflow) {
        JXlib = window.parent.JX;
      }
    } catch (error) {
      JXlib = null;
    }
    if (!JXlib && window.JX && window.JX.Workflow) {
      JXlib = window.JX;
    }
    if (JXlib) {
      var submitted = false;
      var handled = false;
      var wf = new JXlib.Workflow(path);
      wf.setHandler(function (resp) {
        handled = true;
        keepFoldsAcrossReload();
        if (onResponse) {
          onResponse(resp);
        }
        window.location.reload();
      });
      wf.listen("submit", function () {
        submitted = true;
        keepFoldsAcrossReload();
      });
      wf.listen("finally", function () {
        if (submitted && !handled) {
          window.location.reload();
        }
      });
      wf.start();
      return;
    }
    var base = (DATA.conduit && DATA.conduit.endpoint) ? DATA.conduit.endpoint : "";
    window.open(base + path, "_blank");
  }

  function addItem(icon, label, fn) {
    var button = document.createElement("button");
    button.type = "button";
    button.innerHTML = icon;
    button.appendChild(document.createTextNode(label));
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      menu.hidden = true;
      fn();
    });
    menu.appendChild(button);
  }

  function closeModals() {
    var existing = document.querySelectorAll(".rm-modal-backdrop");
    var i;
    for (i = 0; i < existing.length; i++) {
      if (existing[i].parentNode) {
        existing[i].parentNode.removeChild(existing[i]);
      }
    }
  }

  function openModal(titleText, fieldsEl, submitLabel, onSubmit) {
    closeModals();
    var backdrop = document.createElement("div");
    backdrop.className = "rm-modal-backdrop";
    var box = document.createElement("form");
    box.className = "rm-modal";
    var heading = document.createElement("h2");
    heading.textContent = titleText;
    box.appendChild(heading);
    var errEl = document.createElement("div");
    errEl.className = "rm-modal-error";
    errEl.hidden = true;
    box.appendChild(errEl);
    box.appendChild(fieldsEl);
    var actions = document.createElement("div");
    actions.className = "rm-modal-actions";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", closeModals);
    var submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "rm-btn-primary";
    submitBtn.textContent = submitLabel;
    actions.appendChild(cancelBtn);
    actions.appendChild(submitBtn);
    box.appendChild(actions);
    backdrop.appendChild(box);
    backdrop.addEventListener("click", function (event) {
      if (event.target === backdrop) {
        closeModals();
      }
    });
    box.addEventListener("submit", function (event) {
      event.preventDefault();
      var problem = onSubmit();
      if (problem) {
        errEl.textContent = problem;
        errEl.hidden = false;
        return;
      }
      closeModals();
    });
    (app || document.body).appendChild(backdrop);
    var firstInput = box.querySelector("input, select");
    if (firstInput) {
      firstInput.focus();
    }
  }

  function modalField(labelText, control) {
    var wrap = document.createElement("div");
    wrap.className = "rm-modal-field";
    var lab = document.createElement("label");
    lab.textContent = labelText;
    wrap.appendChild(lab);
    wrap.appendChild(control);
    return wrap;
  }

  function openTaskDaysModal(task) {
    var current = task.fibonacci ? Number(task.fibonacci) : null;
    var body = document.createElement("div");
    var select = document.createElement("select");
    select.name = "days";
    var optNone = document.createElement("option");
    optNone.value = "";
    optNone.textContent = "None";
    if (!current) {
      optNone.selected = true;
    }
    select.appendChild(optNone);
    var values = [1, 2, 3, 5, 8, 13, 21, 34, 55];
    if (current && values.indexOf(current) === -1) {
      values.push(current);
      values.sort(function (a, b) { return a - b; });
    }
    var i;
    var opt;
    for (i = 0; i < values.length; i++) {
      opt = document.createElement("option");
      opt.value = String(values[i]);
      opt.textContent = values[i] + " " + daysUnitLong();
      if (values[i] === current) {
        opt.selected = true;
      }
      select.appendChild(opt);
    }
    body.appendChild(modalField(daysLabel(), select));

    openModal(task.monogram + " · " + daysLabel(), body, "Save", function () {
      var val = select.value === "" ? null : parseInt(select.value, 10);
      setTaskDays(task, val);
      return null;
    });
  }

  function closeFibPop() {
    if (fibPop && fibPop.parentNode) {
      fibPop.parentNode.removeChild(fibPop);
    }
    fibPop = null;
  }

  function openFibPop(task, anchor) {
    closeFibPop();
    var pop = document.createElement("div");
    pop.className = "rm-fib-pop";
    var choices = [null, 1, 2, 3, 5, 8, 13, 21];
    var current = task.fibonacci ? Number(task.fibonacci) : null;
    for (var i = 0; i < choices.length; i++) {
      (function (val) {
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = val === null ? "\u2014" : String(val);
        b.title = val === null ? "Clear estimate" : (val + " " + daysUnitLong());
        if (val === current) {
          b.className = "is-current";
        }
        b.addEventListener("click", function (event) {
          event.stopPropagation();
          closeFibPop();
          setTaskDays(task, val);
        });
        pop.appendChild(b);
      })(choices[i]);
    }
    (app || document.body).appendChild(pop);
    var r = anchor.getBoundingClientRect();
    var pw = pop.offsetWidth || 260;
    var ph = pop.offsetHeight || 40;
    var left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.left));
    var top = r.bottom + 6;
    if (top + ph + 8 > window.innerHeight) {
      top = Math.max(8, r.top - ph - 6);
    }
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    fibPop = pop;
  }

  function setTaskDays(task, days) {
    var previous = task.fibonacci || null;
    task.fibonacci = days;
    render();
    write({action: "taskDays", taskId: task.id, days: days}, function () {
      task.fibonacci = previous;
      render();
    });
  }

  function openCapacityModal(release) {
    var current = releaseCapacity(release);
    var isLocalOnly = DATA.mode === "extension" && DATA.conduit && DATA.conduit.hasServerCapacityField === false;
    var body = document.createElement("div");
    var select = document.createElement("select");
    select.name = "days";
    if (isLocalOnly) {
      var optClear = document.createElement("option");
      optClear.value = "0";
      optClear.textContent = "None (clear budget)";
      if (!current) {
        optClear.selected = true;
      }
      select.appendChild(optClear);
    }
    var values = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
    if (current && values.indexOf(Number(current)) === -1) {
      values.push(Number(current));
      values.sort(function (a, b) { return a - b; });
    }
    var selected = current ? Number(current) : (isLocalOnly ? 21 : 13);
    var i;
    var opt;
    for (i = 0; i < values.length; i++) {
      opt = document.createElement("option");
      opt.value = String(values[i]);
      opt.textContent = values[i] + " " + daysUnitLong();
      if (values[i] === selected) {
        opt.selected = true;
      }
      select.appendChild(opt);
    }
    body.appendChild(modalField(daysLabel(), select));
    if (isLocalOnly) {
      var hint = document.createElement("div");
      hint.className = "rm-modal-hint";
      hint.style.cssText = "font-size:12px;color:#64748b;margin-top:6px;";
      hint.textContent = "No server capacity field detected on Phabricator — budget is saved locally in your Chrome extension.";
      body.appendChild(hint);
    }

    openModal("Release " + release, body, "Save", function () {
      var days = parseInt(select.value, 10);
      if (isLocalOnly && (!days || days < 1)) {
        setReleaseCapacity(release, null);
        return null;
      }
      if (!days || days < 1) {
        return "Choose a positive capacity budget.";
      }
      setReleaseCapacity(release, days);
      return null;
    });
  }

  function openExtensionCreateModal(parentTask, release) {
    closeModals();
    var targetParent = parentTask || rootTask();
    var parentId = targetParent ? targetParent.id : DATA.rootId;

    var backdrop = document.createElement("div");
    backdrop.className = "rm-modal-backdrop";
    var form = document.createElement("form");
    form.className = "rm-modal rm-phab-dialog";

    var head = document.createElement("div");
    head.className = "rm-phab-dialog-head";
    head.textContent = parentTask
      ? "Create Subtask of " + parentTask.monogram
      : "Create Task";
    form.appendChild(head);

    var body = document.createElement("div");
    body.className = "rm-phab-dialog-body";

    var errEl = document.createElement("div");
    errEl.className = "rm-modal-error";
    errEl.hidden = true;
    body.appendChild(errEl);

    function phabRow(labelText, control) {
      var row = document.createElement("div");
      row.className = "rm-modal-field rm-phab-row";
      var lab = document.createElement("label");
      lab.textContent = labelText;
      var wrap = document.createElement("div");
      wrap.appendChild(control);
      row.appendChild(lab);
      row.appendChild(wrap);
      body.appendChild(row);
    }

    var parentPill = document.createElement("span");
    parentPill.className = "rm-phab-pill";
    parentPill.textContent = targetParent
      ? targetParent.monogram + " " + targetParent.title
      : "T" + parentId;
    phabRow("Parent Task", parentPill);

    var titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.name = "title";
    titleInput.placeholder = "Task title";
    titleInput.required = true;
    phabRow("Title", titleInput);

    var ownerSelect = document.createElement("select");
    ownerSelect.name = "ownerPHID";
    var optNoneOwner = document.createElement("option");
    optNoneOwner.value = "";
    optNoneOwner.textContent = "(Unassigned)";
    ownerSelect.appendChild(optNoneOwner);
    phabRow("Assigned To", ownerSelect);

    var prioSelect = document.createElement("select");
    prioSelect.name = "priority";
    var prios = [
      { value: "unbreak", label: "Unbreak Now!" },
      { value: "triage", label: "Needs Triage" },
      { value: "high", label: "High" },
      { value: "normal", label: "Normal" },
      { value: "low", label: "Low" },
      { value: "wish", label: "Wishlist" }
    ];
    for (var pi = 0; pi < prios.length; pi++) {
      var po = document.createElement("option");
      po.value = prios[pi].value;
      po.textContent = prios[pi].label;
      if (prios[pi].value === "normal") {
        po.selected = true;
      }
      prioSelect.appendChild(po);
    }
    phabRow("Priority", prioSelect);

    var relSelect = document.createElement("select");
    relSelect.name = "release";
    var optNoRel = document.createElement("option");
    optNoRel.value = "";
    optNoRel.textContent = "No release";
    relSelect.appendChild(optNoRel);
    var rels = releaseChoices(false, release || "");
    for (var ri = 0; ri < rels.length; ri++) {
      var ro = document.createElement("option");
      ro.value = rels[ri];
      ro.textContent = rels[ri];
      if (release && rels[ri] === release) {
        ro.selected = true;
      }
      relSelect.appendChild(ro);
    }
    phabRow("Release", relSelect);

    var daysSelect = document.createElement("select");
    daysSelect.name = "days";
    var optNoDays = document.createElement("option");
    optNoDays.value = "";
    optNoDays.textContent = "None";
    daysSelect.appendChild(optNoDays);
    var fibs = [1, 2, 3, 5, 8, 13, 21, 34, 55];
    for (var fi = 0; fi < fibs.length; fi++) {
      var fo = document.createElement("option");
      fo.value = String(fibs[fi]);
      fo.textContent = fibs[fi] + " " + daysUnitLong();
      daysSelect.appendChild(fo);
    }
    phabRow(daysLabel(), daysSelect);

    var descInput = document.createElement("textarea");
    descInput.name = "description";
    descInput.rows = 3;
    descInput.placeholder = "Optional description (Remarkup supported)";
    phabRow("Description", descInput);

    form.appendChild(body);

    var actions = document.createElement("div");
    actions.className = "rm-modal-actions rm-phab-dialog-foot";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", closeModals);
    var submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "rm-btn-primary";
    submitBtn.textContent = "Create Task";
    actions.appendChild(cancelBtn);
    actions.appendChild(submitBtn);
    form.appendChild(actions);

    backdrop.appendChild(form);
    backdrop.addEventListener("click", function (event) {
      if (event.target === backdrop) {
        closeModals();
      }
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var titleVal = titleInput.value.trim();
      if (!titleVal) {
        errEl.textContent = "Title is required.";
        errEl.hidden = false;
        titleInput.focus();
        return;
      }
      errEl.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating\u2026";
      var daysVal = daysSelect.value ? Number(daysSelect.value) : null;
      window.__rmExtensionBridge.mutate({
        action: "create",
        parentId: parentId,
        title: titleVal,
        description: descInput.value,
        priority: prioSelect.value,
        ownerPHID: ownerSelect.value || null,
        release: relSelect.value || "",
        days: daysVal
      }).then(function (resp) {
        closeModals();
        if (resp && resp.graph) {
          if (resp.createdId) {
            pendingFlash = resp.createdId;
          }
          adopt(resp.graph);
          if (resp.createdId) {
            var created = taskById(resp.createdId);
            if (created && revealTaskPath(created)) {
              persistFolds();
              render();
              window.setTimeout(function () {
                flashCard(resp.createdId);
              }, 60);
            }
          }
        }
        ping(resp && resp.createdId ? "Created T" + resp.createdId : "Created");
      }).catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Task";
        errEl.textContent = (err && err.message) ? err.message : "Could not create task.";
        errEl.hidden = false;
      });
    });

    (app || document.body).appendChild(backdrop);
    titleInput.focus();

    if (window.__rmExtensionBridge && window.__rmExtensionBridge.listUsers) {
      window.__rmExtensionBridge.listUsers().then(function (users) {
        for (var ui = 0; ui < users.length; ui++) {
          var u = users[ui];
          var opt = document.createElement("option");
          opt.value = u.phid;
          opt.textContent = u.realName ? (u.username + " (" + u.realName + ")") : u.username;
          ownerSelect.appendChild(opt);
        }
      }).catch(function () {});
    }
  }

  function setReleaseCapacity(release, days) {
    var i;
    var row = null;
    for (i = 0; i < (DATA.releases || []).length; i++) {
      if (DATA.releases[i].name === release) {
        row = DATA.releases[i];
        break;
      }
    }
    if (!row) {
      return;
    }
    var previous = row.capacity || null;
    row.capacity = days;
    render();
    write({action: "capacity", release: release, days: days}, function () {
      row.capacity = previous;
      render();
    });
  }

  function carryoverTargetRelease() {
    var cur = currentReleases();
    return cur.length ? cur[0] : null;
  }

  function openSpilloverTasks(release) {
    var out = [];
    if (!release) {
      return out;
    }
    var i;
    var t;
    for (i = 0; i < DATA.tasks.length; i++) {
      t = DATA.tasks[i];
      if (t.isRoot || t.locked || isDoneForPlan(t)) {
        continue;
      }
      if (primaryRelease(t) === release) {
        out.push(t);
      }
    }
    return out;
  }

  function carryoverRelease(fromRelease, toRelease) {
    if (!fromRelease || !toRelease || fromRelease === toRelease) {
      return;
    }
    var moving = openSpilloverTasks(fromRelease);
    if (!moving.length) {
      return;
    }
    var snapshots = [];
    var i;
    for (i = 0; i < moving.length; i++) {
      snapshots.push({
        task: moving[i],
        previousReleases: (moving[i].releases || []).slice()
      });
      moving[i].releases = [toRelease];
    }
    delete collapsedColumns[toRelease];
    pendingFlash = moving[0].id;
    persistFolds();
    render();
    ping("Moving " + moving.length + (moving.length === 1 ? " open task" : " open tasks") + " to " + toRelease + "\u2026");
    write({
      action: "carryover",
      fromRelease: fromRelease,
      toRelease: toRelease,
      items: snapshots.map(function (s) {
        return { taskId: s.task.id, previousReleases: s.previousReleases };
      })
    }, function () {
      for (var j = 0; j < snapshots.length; j++) {
        snapshots[j].task.releases = snapshots[j].previousReleases;
      }
      render();
    });
    window.setTimeout(function () {
      for (var k = 0; k < moving.length; k++) {
        flashCard(moving[k].id);
      }
    }, 80);
  }

  function isTaskSelectable(task) {
    return !!task && !task.isRoot && !task.locked && task.status !== "duplicate";
  }

  function visibleSelectableIdsInColumn(release, tasks) {
    var out = [];
    var list = tasks || tasksIn(release);
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      if (!isTaskSelectable(t)) {
        continue;
      }
      if (hiddenByOpenFilter(t) || isHidden(t)) {
        continue;
      }
      if (activeFilterMatches && !activeFilterMatches[t.id]) {
        continue;
      }
      out.push(t.id);
    }
    return out;
  }

  function selectedTasksList() {
    var out = [];
    var ids = Object.keys(selectedIds);
    for (var i = 0; i < ids.length; i++) {
      if (!selectedIds[ids[i]]) { continue; }
      var t = taskById(Number(ids[i]));
      if (t && isTaskSelectable(t)) {
        out.push(t);
      }
    }
    return out;
  }

  function syncSelectModeUi() {
    if (app) {
      if (selectMode) {
        if (app.className.indexOf("is-select-mode") === -1) {
          app.className += (app.className ? " " : "") + "is-select-mode";
        }
      } else {
        app.className = app.className.replace(/\bis-select-mode\b/g, "").replace(/\s{2,}/g, " ").trim();
      }
    }
    var btn = document.getElementById("rm-select-mode");
    if (btn) {
      btn.className = "rm-text" + (selectMode ? " on" : "");
      btn.textContent = selectMode ? "Done selecting" : "Select";
    }
  }

  function toggleSelectMode() {
    if (selectMode) {
      exitSelectMode();
      return;
    }
    selectMode = true;
    selectedIds = {};
    lastSelectedId = 0;
    bulkUndoStack = [];
    syncSelectModeUi();
    render();
  }

  function exitSelectMode() {
    selectMode = false;
    selectedIds = {};
    lastSelectedId = 0;
    bulkBusy = false;
    bulkUndoStack = [];
    closeQuickPop();
    syncSelectModeUi();
    render();
  }

  function enterSelectModeForRelease(release) {
    selectMode = true;
    selectedIds = {};
    lastSelectedId = 0;
    bulkUndoStack = [];
    var relKey = release || "";
    if (collapsedColumns[relKey]) {
      delete collapsedColumns[relKey];
      persistFolds();
    }
    var ids = visibleSelectableIdsInColumn(release || null, tasksIn(release || null));
    for (var i = 0; i < ids.length; i++) {
      selectedIds[ids[i]] = true;
    }
    syncSelectModeUi();
    render();
  }

  function toggleTaskSelected(taskId, isShift) {
    var tid = Number(taskId);
    if (!tid) { return; }
    var targetVal = !selectedIds[tid];
    if (isShift && lastSelectedId && lastSelectedId !== tid) {
      var curCard = cardNode(tid);
      var prevCard = cardNode(lastSelectedId);
      var curCol = curCard ? closestEl(curCard, ".rm-col") : null;
      var prevCol = prevCard ? closestEl(prevCard, ".rm-col") : null;
      if (curCol && prevCol && curCol === prevCol) {
        var colCards = curCol.querySelectorAll(".rm-card");
        var idsOrder = [];
        for (var ci = 0; ci < colCards.length; ci++) {
          var cid = Number(colCards[ci].getAttribute("data-id") || 0);
          var ct = taskById(cid);
          if (ct && isTaskSelectable(ct)) {
            idsOrder.push(cid);
          }
        }
        var a = idsOrder.indexOf(lastSelectedId);
        var b = idsOrder.indexOf(tid);
        if (a !== -1 && b !== -1) {
          var lo = Math.min(a, b);
          var hi = Math.max(a, b);
          for (var r = lo; r <= hi; r++) {
            if (targetVal) {
              selectedIds[idsOrder[r]] = true;
            } else {
              delete selectedIds[idsOrder[r]];
            }
          }
          lastSelectedId = tid;
          render();
          return;
        }
      }
    }
    if (targetVal) {
      selectedIds[tid] = true;
    } else {
      delete selectedIds[tid];
    }
    lastSelectedId = tid;
    render();
  }

  function renderBulkBar() {
    syncSelectModeUi();
    var bar = document.getElementById("rm-bulk-bar");
    if (!selectMode || !canEdit()) {
      if (bar) { bar.hidden = true; }
      return;
    }
    var list = selectedTasksList();
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "rm-bulk-bar";
      bar.className = "rm-bulk-bar";
      (app || document.body).appendChild(bar);
    }
    if (!list.length && !bulkUndoStack.length) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    bar.innerHTML = "";

    function addBulkBtn(label, cls, fn, title) {
      var b = document.createElement("button");
      b.type = "button";
      if (cls) { b.className = cls; }
      b.textContent = label;
      if (title) { b.title = title; }
      b.disabled = !!bulkBusy;
      b.addEventListener("click", function (event) {
        event.stopPropagation();
        fn(b);
      });
      bar.appendChild(b);
      return b;
    }

    if (list.length) {
      var cnt = document.createElement("span");
      cnt.className = "rm-bulk-count";
      cnt.textContent = list.length + " selected";
      bar.appendChild(cnt);

      addBulkBtn("Release \u25be", "", function (btn) { openBulkReleasePop(btn); });
      if (DATA.statuses && DATA.statuses.length) {
        addBulkBtn("Status \u25be", "", function (btn) { openBulkStatusPop(btn); });
      }
      if (DATA.priorities && DATA.priorities.length) {
        addBulkBtn("Priority \u25be", "", function (btn) { openBulkPriorityPop(btn); });
      }
      addBulkBtn("Assign \u25be", "", function (btn) { openBulkAssignPop(btn); });
      addBulkBtn("Tags \u25be", "", function (btn) { openBulkTagsPop(btn); });
      if (isWorkboard() && DATA.columns && DATA.columns.length) {
        addBulkBtn("Column \u25be", "", function (btn) { openBulkColumnPop(btn); });
      }
      addBulkBtn("Close", "rm-bulk-danger", function () {
        openBulkCloseConfirm();
      });

      var sep = document.createElement("span");
      sep.className = "rm-bulk-sep";
      bar.appendChild(sep);
    }

    if (bulkUndoStack.length) {
      var topUndo = bulkUndoStack[bulkUndoStack.length - 1];
      var undoLbl = "\u21b6 Undo"
        + (bulkUndoStack.length > 1 ? (" (" + bulkUndoStack.length + ")") : (list.length ? "" : (": " + topUndo.label)))
        + (list.length ? "" : "  \u00b7 Ctrl+Z");
      var uBtn = addBulkBtn(
        undoLbl,
        "rm-bulk-undo",
        function () { undoLastBulkOp(); },
        "Undo: " + topUndo.label + " (Ctrl+Z)"
      );
      uBtn.id = "rm-bulk-undo";
    }

    if (list.length) {
      addBulkBtn("Clear", "rm-bulk-ghost", function () {
        selectedIds = {};
        lastSelectedId = 0;
        closeQuickPop();
        render();
      });
    }
    addBulkBtn("Done", "rm-bulk-ghost", function () {
      exitSelectMode();
    });
  }

  function openBulkCloseConfirm() {
    var sel = selectedTasksList();
    if (!sel.length || bulkBusy) {
      return;
    }
    closeQuickPop();
    closeFibPop();
    var body = document.createElement("div");
    body.className = "rm-confirm-body";
    var lead = document.createElement("p");
    lead.textContent = "Close " + sel.length + (sel.length === 1 ? " selected task" : " selected tasks") + " as Resolved?";
    body.appendChild(lead);

    var preview = [];
    for (var i = 0; i < sel.length && i < 8; i++) {
      preview.push(sel[i].monogram);
    }
    var sub = document.createElement("div");
    sub.className = "rm-confirm-list";
    sub.textContent = preview.join(", ") + (sel.length > 8 ? (" and " + (sel.length - 8) + " more") : "");
    body.appendChild(sub);

    var tip = document.createElement("div");
    tip.className = "rm-confirm-tip";
    tip.textContent = "You can undo this with Ctrl+Z while Select Mode stays open.";
    body.appendChild(tip);

    openModal(
      "Close " + sel.length + (sel.length === 1 ? " task?" : " tasks?"),
      body,
      "Close " + sel.length + (sel.length === 1 ? " task" : " tasks"),
      function () {
        applyBulkOp("close", {}, "Closing");
        return null;
      }
    );
  }

  function priorityKeywordForValue(val) {
    var num = typeof val === "number" ? val : 50;
    var list = DATA.priorities || [];
    for (var i = 0; i < list.length; i++) {
      if (Number(list[i].value) === Number(num) && list[i].keyword) {
        return list[i].keyword;
      }
    }
    if (num >= 100) { return "unbreak"; }
    if (num >= 90) { return "triage"; }
    if (num >= 80) { return "high"; }
    if (num >= 50) { return "normal"; }
    if (num >= 25) { return "low"; }
    return "wish";
  }

  function ownerPhidForUsername(username) {
    if (!username) {
      return null;
    }
    var users = DATA.users || [];
    for (var i = 0; i < users.length; i++) {
      if (users[i] && users[i].username === username && users[i].phid) {
        return users[i].phid;
      }
    }
    return null;
  }

  function describeBulkOp(op, extra, count) {
    var noun = count + (count === 1 ? " task" : " tasks");
    if (op === "move") {
      return "Move " + noun + " to " + (extra.release || "No release");
    }
    if (op === "close") {
      return "Close " + noun;
    }
    if (op === "setStatus") {
      return "Set status on " + noun;
    }
    if (op === "setPriority") {
      return "Set priority on " + noun;
    }
    if (op === "assign") {
      return (extra.ownerPHID ? "Assign " : "Unassign ") + noun;
    }
    if (op === "setColumn") {
      return "Move column for " + noun;
    }
    if (op === "editTags") {
      return "Edit tags on " + noun;
    }
    return "Update " + noun;
  }

  function openBulkReleasePop(anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var sel = selectedTasksList();
    if (!sel.length) { return; }
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Move " + sel.length + (sel.length === 1 ? " task" : " tasks") + " to release";
    pop.appendChild(hdr);
    var list = document.createElement("div");
    list.className = "rm-quick-list";

    var allRels = allKnownReleases();
    var winRels = windowedReleases(allRels, {});
    var expanded = false;

    function buildItems(relList, query) {
      list.innerHTML = "";
      var q = String(query || "").trim().toLowerCase();
      if (!q || "no release".indexOf(q) !== -1) {
        var noneBtn = document.createElement("button");
        noneBtn.type = "button";
        noneBtn.className = "rm-quick-item";
        noneBtn.textContent = "No release";
        noneBtn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          closeQuickPop();
          applyBulkOp("move", { release: "" }, "Moving");
        });
        list.appendChild(noneBtn);
      }
      for (var i = 0; i < relList.length; i++) {
        (function (rName) {
          if (q && rName.toLowerCase().indexOf(q) === -1) { return; }
          var b = document.createElement("button");
          b.type = "button";
          b.className = "rm-quick-item";
          var rk = releaseKind(rName);
          b.textContent = rName + (rk === "current" ? "  \u00b7 current" : "");
          b.addEventListener("click", function (ev) {
            ev.stopPropagation();
            closeQuickPop();
            applyBulkOp("move", { release: rName }, "Moving");
          });
          list.appendChild(b);
        })(relList[i]);
      }
      if (!expanded && allRels.length > winRels.length) {
        var moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "rm-quick-item rm-quick-toggle";
        moreBtn.textContent = "Show all releases (" + allRels.length + ")\u2026";
        moreBtn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          expanded = true;
          var sIn = document.createElement("input");
          sIn.type = "search";
          sIn.className = "rm-quick-search";
          sIn.placeholder = "Filter releases\u2026";
          sIn.addEventListener("input", function () { buildItems(allRels, sIn.value); });
          pop.insertBefore(sIn, list);
          buildItems(allRels, "");
          positionQuickPop(pop, anchor);
          sIn.focus();
        });
        list.appendChild(moreBtn);
      }
    }

    buildItems(winRels, "");
    pop.appendChild(list);
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
  }

  function openBulkStatusPop(anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var sel = selectedTasksList();
    var listData = DATA.statuses || [];
    if (!sel.length || !listData.length) { return; }
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Set status (" + sel.length + ")";
    pop.appendChild(hdr);
    var list = document.createElement("div");
    list.className = "rm-quick-list";
    for (var i = 0; i < listData.length; i++) {
      (function (stDef) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "rm-quick-item";
        var tone = statusTone({ status: stDef.value, statusName: stDef.name, closed: !!stDef.closed });
        var dot = document.createElement("span");
        dot.className = "rm-status-dot rm-status-" + tone;
        b.appendChild(dot);
        b.appendChild(document.createTextNode(stDef.name || stDef.value));
        b.addEventListener("click", function (ev) {
          ev.stopPropagation();
          closeQuickPop();
          applyBulkOp("setStatus", { status: stDef.value }, "Updating status of");
        });
        list.appendChild(b);
      })(listData[i]);
    }
    pop.appendChild(list);
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
  }

  function openBulkPriorityPop(anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var sel = selectedTasksList();
    var listData = DATA.priorities || [];
    if (!sel.length || !listData.length) { return; }
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Set priority (" + sel.length + ")";
    pop.appendChild(hdr);
    var list = document.createElement("div");
    list.className = "rm-quick-list";
    for (var i = 0; i < listData.length; i++) {
      (function (pDef) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "rm-quick-item";
        var dot = document.createElement("span");
        dot.className = "rm-prio-dot";
        dot.style.background = priorityRail({ priorityValue: Number(pDef.value) }).color;
        b.appendChild(dot);
        b.appendChild(document.createTextNode(pDef.name || pDef.keyword));
        b.addEventListener("click", function (ev) {
          ev.stopPropagation();
          closeQuickPop();
          applyBulkOp("setPriority", { priority: pDef.keyword }, "Updating priority of");
        });
        list.appendChild(b);
      })(listData[i]);
    }
    pop.appendChild(list);
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
  }

  function openBulkAssignPop(anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var sel = selectedTasksList();
    if (!sel.length) { return; }
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Assign " + sel.length + (sel.length === 1 ? " task" : " tasks");
    pop.appendChild(hdr);
    var search = document.createElement("input");
    search.type = "search";
    search.className = "rm-quick-search";
    search.placeholder = "Filter users\u2026";
    pop.appendChild(search);
    var list = document.createElement("div");
    list.className = "rm-quick-list";
    pop.appendChild(list);

    function drawUsers(users) {
      list.innerHTML = "";
      var q = (search.value || "").trim().toLowerCase();
      if (!q || "unassigned".indexOf(q) !== -1 || "none".indexOf(q) !== -1) {
        var noneB = document.createElement("button");
        noneB.type = "button";
        noneB.className = "rm-quick-item";
        noneB.textContent = "(unassigned)";
        noneB.addEventListener("click", function (ev) {
          ev.stopPropagation();
          closeQuickPop();
          applyBulkOp("assign", { ownerPHID: null }, "Unassigning");
        });
        list.appendChild(noneB);
      }
      var rows = users || [];
      for (var i = 0; i < rows.length; i++) {
        (function (u) {
          var hay = ((u.username || "") + " " + (u.realName || "")).toLowerCase();
          if (q && hay.indexOf(q) === -1) { return; }
          var b = document.createElement("button");
          b.type = "button";
          b.className = "rm-quick-item";
          b.textContent = "@" + u.username + (u.realName ? " (" + u.realName + ")" : "");
          b.addEventListener("click", function (ev) {
            ev.stopPropagation();
            closeQuickPop();
            applyBulkOp("assign", { ownerPHID: u.phid }, "Assigning");
          });
          list.appendChild(b);
        })(rows[i]);
      }
    }

    var cached = Array.isArray(DATA.users) ? DATA.users : [];
    drawUsers(cached);
    search.addEventListener("input", function () { drawUsers(Array.isArray(DATA.users) ? DATA.users : cached); });
    if (!cached.length && DATA.mode === "extension" && window.__rmExtensionBridge && window.__rmExtensionBridge.listUsers) {
      window.__rmExtensionBridge.listUsers().then(function (u) {
        DATA.users = u || [];
        drawUsers(DATA.users);
      }).catch(function () {});
    }
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
    search.focus();
  }

  function openBulkColumnPop(anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var sel = selectedTasksList();
    var cols = DATA.columns || [];
    if (!sel.length || !cols.length) { return; }
    var pop = document.createElement("div");
    pop.className = "rm-quick-pop";
    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Move column (" + sel.length + ")";
    pop.appendChild(hdr);
    var list = document.createElement("div");
    list.className = "rm-quick-list";
    for (var i = 0; i < cols.length; i++) {
      (function (colDef) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "rm-quick-item";
        var dot = document.createElement("span");
        dot.className = "rm-col-dot rm-ctone-" + columnTone(colDef.name, colDef.phid);
        b.appendChild(dot);
        b.appendChild(document.createTextNode(colDef.name));
        b.addEventListener("click", function (ev) {
          ev.stopPropagation();
          closeQuickPop();
          applyBulkOp("setColumn", { columnPHID: colDef.phid }, "Moving column for");
        });
        list.appendChild(b);
      })(cols[i]);
    }
    pop.appendChild(list);
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
  }

  function registerTagPhid(name, phid) {
    if (!name || !phid) { return; }
    if (!DATA.tagPhids || typeof DATA.tagPhids !== "object") {
      DATA.tagPhids = {};
    }
    DATA.tagPhids[String(name)] = String(phid);
    if (!Array.isArray(DATA.tags)) { DATA.tags = []; }
    if (DATA.tags.indexOf(String(name)) === -1) {
      DATA.tags.push(String(name));
      DATA.tags.sort(cmpRel);
    }
  }

  function tagPhidForName(name) {
    if (!name || !DATA.tagPhids || typeof DATA.tagPhids !== "object") {
      return null;
    }
    return DATA.tagPhids[String(name)] || null;
  }

  function isReleaseTagName(name) {
    var rels = DATA.releases || [];
    for (var i = 0; i < rels.length; i++) {
      if (rels[i] && rels[i].name === name) {
        return true;
      }
    }
    return false;
  }

  function localTagCandidates(query) {
    var q = String(query || "").trim().toLowerCase();
    var out = [];
    var seen = {};
    var names = (DATA.tags || []).slice();
    if (DATA.tagPhids && typeof DATA.tagPhids === "object") {
      Object.keys(DATA.tagPhids).forEach(function (k) {
        if (names.indexOf(k) === -1) { names.push(k); }
      });
    }
    names.sort(cmpRel);
    for (var i = 0; i < names.length; i++) {
      var nm = names[i];
      if (!nm || seen[nm] || isReleaseTagName(nm)) { continue; }
      if (q && nm.toLowerCase().indexOf(q) === -1) { continue; }
      seen[nm] = true;
      out.push({ name: nm, phid: tagPhidForName(nm) || "" });
      if (out.length >= 25) { break; }
    }
    return out;
  }

  function searchProjectTags(query) {
    var q = String(query || "").trim();
    var local = localTagCandidates(q);
    var mergeRemote = function (rows) {
      var byName = {};
      var res = [];
      var i;
      for (i = 0; i < local.length; i++) {
        if (local[i].phid) {
          byName[local[i].name] = local[i];
          res.push(local[i]);
        }
      }
      var list = Array.isArray(rows) ? rows : [];
      for (i = 0; i < list.length; i++) {
        var r = list[i];
        if (!r || !r.name || !r.phid || isReleaseTagName(r.name)) { continue; }
        registerTagPhid(r.name, r.phid);
        if (!byName[r.name]) {
          byName[r.name] = { name: r.name, phid: r.phid };
          res.push(byName[r.name]);
        }
      }
      res.sort(function (a, b) { return cmpRel(a.name, b.name); });
      return res.slice(0, 25);
    };
    if (DATA.mode === "extension" && window.__rmExtensionBridge && window.__rmExtensionBridge.searchProjects) {
      return window.__rmExtensionBridge.searchProjects(q, DATA.pattern || "").then(mergeRemote).catch(function () {
        return local;
      });
    }
    if (DATA.mode === "phabricator" && DATA.api) {
      return fetch(DATA.api, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-Phabricator-Csrf": DATA.csrf
        },
        body: JSON.stringify({
          action: "searchProjects",
          query: q,
          pattern: DATA.pattern || ""
        })
      }).then(function (r) { return r.json(); }).then(function (b) {
        return mergeRemote(b && b.projects ? b.projects : []);
      }).catch(function () {
        return local;
      });
    }
    if (DATA.conduit && DATA.conduit.endpoint && DATA.conduit.token) {
      var cParams = { constraints: { isArchived: false }, limit: 30 };
      if (q) { cParams.constraints.query = q; }
      return conduit("project.search", cParams).then(function (res) {
        var rows = (res && Array.isArray(res.data)) ? res.data : [];
        return mergeRemote(rows.map(function (row) {
          return { name: row && row.fields ? row.fields.name : "", phid: row ? row.phid : "" };
        }));
      }).catch(function () {
        return local;
      });
    }
    return Promise.resolve(local);
  }

  function openTagsPop(task, anchor) {
    if (!task || task.locked || !canEdit()) { return; }
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();

    var origTags = (task.tags || []).slice();
    var working = origTags.slice();
    var addedPhids = {};
    var acResults = [];
    var acHi = 0;
    var acTimer = null;
    var searchSeq = 0;

    var pop = document.createElement("div");
    pop.className = "rm-quick-pop rm-tag-pop";
    pop.addEventListener("click", function (ev) { ev.stopPropagation(); });

    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Tags for " + task.monogram;
    pop.appendChild(hdr);

    var tokensEl = document.createElement("div");
    tokensEl.className = "rm-tag-tokens";
    pop.appendChild(tokensEl);

    var wrap = document.createElement("div");
    wrap.className = "rm-tag-input-wrap";
    var input = document.createElement("input");
    input.type = "text";
    input.className = "rm-quick-search";
    input.placeholder = "Type to add tag\u2026";
    wrap.appendChild(input);

    var acList = document.createElement("div");
    acList.className = "rm-tag-ac-list";
    acList.hidden = true;
    wrap.appendChild(acList);
    pop.appendChild(wrap);

    var foot = document.createElement("div");
    foot.className = "rm-tag-pop-foot";
    var hint = document.createElement("span");
    hint.className = "rm-tag-pop-hint";
    hint.textContent = "Release tags stay in Release picker";
    var saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "rm-tag-save-btn";
    saveBtn.textContent = stagingMode ? "Stage tags" : "Save";
    foot.appendChild(hint);
    foot.appendChild(saveBtn);
    pop.appendChild(foot);

    function hasChanged() {
      if (working.length !== origTags.length) { return true; }
      for (var i = 0; i < working.length; i++) {
        if (origTags.indexOf(working[i]) === -1) { return true; }
      }
      return false;
    }

    function renderTokens() {
      tokensEl.innerHTML = "";
      if (!working.length) {
        var empty = document.createElement("span");
        empty.className = "rm-tag-pop-hint";
        empty.textContent = "No tags yet";
        tokensEl.appendChild(empty);
      } else {
        for (var i = 0; i < working.length; i++) {
          (function (name) {
            var isNew = origTags.indexOf(name) === -1;
            var chip = document.createElement("span");
            chip.className = "rm-tag-chip" + (isNew ? " is-add" : "");
            var sp = document.createElement("span");
            sp.textContent = name;
            chip.appendChild(sp);
            var x = document.createElement("button");
            x.type = "button";
            x.className = "rm-tag-chip-x";
            x.textContent = "\u00d7";
            x.title = "Remove " + name;
            x.addEventListener("click", function (ev) {
              ev.stopPropagation();
              var idx = working.indexOf(name);
              if (idx !== -1) { working.splice(idx, 1); }
              renderTokens();
              renderAc();
            });
            chip.appendChild(x);
            tokensEl.appendChild(chip);
          })(working[i]);
        }
      }
      saveBtn.disabled = !hasChanged();
      if (pop.parentNode) {
        positionQuickPop(pop, anchor);
      }
    }

    function addTagChoice(item) {
      if (!item || !item.name) { return; }
      if (item.phid) {
        registerTagPhid(item.name, item.phid);
        addedPhids[item.name] = item.phid;
      }
      if (working.indexOf(item.name) === -1) {
        working.push(item.name);
        working.sort(cmpRel);
      }
      input.value = "";
      acHi = 0;
      renderTokens();
      triggerSearch("");
      input.focus();
    }

    function renderAc() {
      acList.innerHTML = "";
      var filtered = [];
      for (var i = 0; i < acResults.length; i++) {
        if (working.indexOf(acResults[i].name) === -1) {
          filtered.push(acResults[i]);
        }
      }
      if (!filtered.length) {
        acList.hidden = true;
        if (pop.parentNode) { positionQuickPop(pop, anchor); }
        return;
      }
      if (acHi >= filtered.length) { acHi = 0; }
      acList.hidden = false;
      for (var j = 0; j < filtered.length; j++) {
        (function (item, idx) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "rm-tag-ac-item" + (idx === acHi ? " is-hi" : "");
          btn.textContent = item.name;
          btn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            addTagChoice(item);
          });
          acList.appendChild(btn);
        })(filtered[j], j);
      }
      if (pop.parentNode) { positionQuickPop(pop, anchor); }
    }

    function triggerSearch(q) {
      var myS = ++searchSeq;
      acResults = localTagCandidates(q);
      renderAc();
      searchProjectTags(q).then(function (rows) {
        if (myS !== searchSeq || quickPop !== pop) { return; }
        acResults = rows || [];
        renderAc();
      });
    }

    input.addEventListener("input", function () {
      acHi = 0;
      if (acTimer) { window.clearTimeout(acTimer); }
      acResults = localTagCandidates(input.value);
      renderAc();
      acTimer = window.setTimeout(function () {
        triggerSearch(input.value);
      }, 150);
    });

    input.addEventListener("keydown", function (ev) {
      var visible = [];
      for (var i = 0; i < acResults.length; i++) {
        if (working.indexOf(acResults[i].name) === -1) { visible.push(acResults[i]); }
      }
      if (ev.key === "ArrowDown" && visible.length) {
        ev.preventDefault();
        acHi = (acHi + 1) % visible.length;
        renderAc();
      } else if (ev.key === "ArrowUp" && visible.length) {
        ev.preventDefault();
        acHi = (acHi - 1 + visible.length) % visible.length;
        renderAc();
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (visible.length && (input.value.trim() || !hasChanged())) {
          addTagChoice(visible[acHi] || visible[0]);
        } else if (hasChanged()) {
          saveBtn.click();
        }
      } else if (ev.key === "Backspace" && !input.value && working.length) {
        working.pop();
        renderTokens();
        renderAc();
      }
    });

    saveBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (!hasChanged()) {
        closeQuickPop();
        return;
      }
      var addNames = [];
      var removeNames = [];
      var addPhids = [];
      var removePhids = [];
      var i;
      for (i = 0; i < working.length; i++) {
        if (origTags.indexOf(working[i]) === -1) {
          addNames.push(working[i]);
          var ap = addedPhids[working[i]] || tagPhidForName(working[i]);
          if (ap) { addPhids.push(ap); }
        }
      }
      for (i = 0; i < origTags.length; i++) {
        if (working.indexOf(origTags[i]) === -1) {
          removeNames.push(origTags[i]);
          var rp = tagPhidForName(origTags[i]);
          if (rp) { removePhids.push(rp); }
        }
      }
      closeQuickPop();
      var prevTags = origTags.slice();
      task.tags = working.slice();
      render();
      write({
        action: "setTags",
        taskId: task.id,
        taskPhid: task.phid,
        addPhids: addPhids,
        removePhids: removePhids,
        addNames: addNames,
        removeNames: removeNames,
        prevTags: prevTags,
        nextTags: working.slice()
      }, function () {
        task.tags = prevTags;
        render();
      });
    });

    renderTokens();
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
    triggerSearch("");
    input.focus();
  }

  function openBulkTagsPop(anchor) {
    if (toggleQuickPopAnchor(anchor)) { return; }
    closeQuickPop();
    closeFibPop();
    var sel = selectedTasksList();
    if (!sel.length) { return; }

    var counts = {};
    var i;
    var j;
    for (i = 0; i < sel.length; i++) {
      var seen = {};
      var tlist = sel[i].tags || [];
      for (j = 0; j < tlist.length; j++) {
        var tn = tlist[j];
        if (!tn || seen[tn] || isReleaseTagName(tn)) { continue; }
        seen[tn] = true;
        counts[tn] = (counts[tn] || 0) + 1;
      }
    }
    // State per tag: "keep" (all have, no change), "mixed" (some have, no change), "add" (add to all), "remove" (remove from all)
    var tagState = {};
    var orderedTags = Object.keys(counts).sort(cmpRel);
    for (i = 0; i < orderedTags.length; i++) {
      tagState[orderedTags[i]] = (counts[orderedTags[i]] === sel.length) ? "keep" : "mixed";
    }
    var acResults = [];
    var acHi = 0;
    var acTimer = null;
    var searchSeq = 0;

    var pop = document.createElement("div");
    pop.className = "rm-quick-pop rm-tag-pop";
    pop.addEventListener("click", function (ev) { ev.stopPropagation(); });

    var hdr = document.createElement("div");
    hdr.className = "rm-quick-head";
    hdr.textContent = "Edit tags (" + sel.length + " selected)";
    pop.appendChild(hdr);

    var tokensEl = document.createElement("div");
    tokensEl.className = "rm-tag-tokens";
    pop.appendChild(tokensEl);

    var wrap = document.createElement("div");
    wrap.className = "rm-tag-input-wrap";
    var input = document.createElement("input");
    input.type = "text";
    input.className = "rm-quick-search";
    input.placeholder = "Add tag to all selected\u2026";
    wrap.appendChild(input);

    var acList = document.createElement("div");
    acList.className = "rm-tag-ac-list";
    acList.hidden = true;
    wrap.appendChild(acList);
    pop.appendChild(wrap);

    var foot = document.createElement("div");
    foot.className = "rm-tag-pop-foot";
    var hint = document.createElement("span");
    hint.className = "rm-tag-pop-hint";
    hint.textContent = "Click chip to toggle Add / Remove";
    var applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "rm-tag-save-btn";
    applyBtn.textContent = stagingMode ? "Stage tags" : "Apply tags";
    foot.appendChild(hint);
    foot.appendChild(applyBtn);
    pop.appendChild(foot);

    function computeDelta() {
      var addNames = [];
      var remNames = [];
      var keys = Object.keys(tagState);
      for (var k = 0; k < keys.length; k++) {
        if (tagState[keys[k]] === "add") { addNames.push(keys[k]); }
        else if (tagState[keys[k]] === "remove") { remNames.push(keys[k]); }
      }
      return { addNames: addNames, remNames: remNames };
    }

    function renderChips() {
      tokensEl.innerHTML = "";
      var names = Object.keys(tagState).sort(cmpRel);
      if (!names.length) {
        var emp = document.createElement("span");
        emp.className = "rm-tag-pop-hint";
        emp.textContent = "No tags on selected tasks yet";
        tokensEl.appendChild(emp);
      } else {
        for (var k = 0; k < names.length; k++) {
          (function (name) {
            var st = tagState[name];
            var cnt = counts[name] || 0;
            var chip = document.createElement("button");
            chip.type = "button";
            chip.className = "rm-tag-chip is-tri"
              + (st === "add" ? " is-add" : (st === "remove" ? " is-remove" : (st === "mixed" ? " is-mixed" : "")));
            var prefix = st === "add" ? "+ " : (st === "remove" ? "\u2212 " : (st === "mixed" ? "~ " : "\u2713 "));
            chip.textContent = prefix + name + (cnt > 0 && cnt < sel.length ? (" (" + cnt + "/" + sel.length + ")") : "");
            chip.title = st === "add"
              ? "Will add to all selected (click to change)"
              : (st === "remove"
                ? "Will remove from all selected (click to change)"
                : (st === "mixed"
                  ? "On " + cnt + " of " + sel.length + " tasks (click to Add to all)"
                  : "On all selected (click to Remove from all)"));
            chip.addEventListener("click", function (ev) {
              ev.stopPropagation();
              if (cnt === sel.length) {
                tagState[name] = (st === "keep") ? "remove" : "keep";
              } else if (cnt > 0) {
                tagState[name] = (st === "mixed") ? "add" : (st === "add" ? "remove" : "mixed");
              } else {
                delete tagState[name];
              }
              renderChips();
              renderAc();
            });
            tokensEl.appendChild(chip);
          })(names[k]);
        }
      }
      var d = computeDelta();
      applyBtn.disabled = !d.addNames.length && !d.remNames.length;
      if (pop.parentNode) {
        positionQuickPop(pop, anchor);
      }
    }

    function addBulkChoice(item) {
      if (!item || !item.name) { return; }
      if (item.phid) { registerTagPhid(item.name, item.phid); }
      tagState[item.name] = "add";
      input.value = "";
      acHi = 0;
      renderChips();
      triggerSearch("");
      input.focus();
    }

    function renderAc() {
      acList.innerHTML = "";
      var filtered = [];
      for (var k = 0; k < acResults.length; k++) {
        if (tagState[acResults[k].name] !== "add") {
          filtered.push(acResults[k]);
        }
      }
      if (!filtered.length) {
        acList.hidden = true;
        if (pop.parentNode) { positionQuickPop(pop, anchor); }
        return;
      }
      if (acHi >= filtered.length) { acHi = 0; }
      acList.hidden = false;
      for (var m = 0; m < filtered.length; m++) {
        (function (item, idx) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "rm-tag-ac-item" + (idx === acHi ? " is-hi" : "");
          btn.textContent = "+ " + item.name;
          btn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            addBulkChoice(item);
          });
          acList.appendChild(btn);
        })(filtered[m], m);
      }
      if (pop.parentNode) { positionQuickPop(pop, anchor); }
    }

    function triggerSearch(q) {
      var myS = ++searchSeq;
      acResults = localTagCandidates(q);
      renderAc();
      searchProjectTags(q).then(function (rows) {
        if (myS !== searchSeq || quickPop !== pop) { return; }
        acResults = rows || [];
        renderAc();
      });
    }

    input.addEventListener("input", function () {
      acHi = 0;
      if (acTimer) { window.clearTimeout(acTimer); }
      acResults = localTagCandidates(input.value);
      renderAc();
      acTimer = window.setTimeout(function () {
        triggerSearch(input.value);
      }, 150);
    });

    input.addEventListener("keydown", function (ev) {
      var visible = [];
      for (var k = 0; k < acResults.length; k++) {
        if (tagState[acResults[k].name] !== "add") { visible.push(acResults[k]); }
      }
      if (ev.key === "ArrowDown" && visible.length) {
        ev.preventDefault();
        acHi = (acHi + 1) % visible.length;
        renderAc();
      } else if (ev.key === "ArrowUp" && visible.length) {
        ev.preventDefault();
        acHi = (acHi - 1 + visible.length) % visible.length;
        renderAc();
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (visible.length && input.value.trim()) {
          addBulkChoice(visible[acHi] || visible[0]);
        } else if (!applyBtn.disabled) {
          applyBtn.click();
        }
      }
    });

    applyBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      var d = computeDelta();
      if (!d.addNames.length && !d.remNames.length) {
        closeQuickPop();
        return;
      }
      var addPhids = [];
      var remPhids = [];
      var k;
      for (k = 0; k < d.addNames.length; k++) {
        var ap = tagPhidForName(d.addNames[k]);
        if (ap) { addPhids.push(ap); }
      }
      for (k = 0; k < d.remNames.length; k++) {
        var rp = tagPhidForName(d.remNames[k]);
        if (rp) { remPhids.push(rp); }
      }
      closeQuickPop();
      applyBulkOp("editTags", {
        addPhids: addPhids,
        removePhids: remPhids,
        addNames: d.addNames,
        removeNames: d.remNames
      }, "Updating tags for");
    });

    renderChips();
    (app || document.body).appendChild(pop);
    positionQuickPop(pop, anchor);
    quickPop = pop;
    triggerSearch("");
    input.focus();
  }

  function applyBulkOp(op, extra, verb) {
    var sel = selectedTasksList();
    if (!sel.length || bulkBusy) {
      return;
    }
    var ids = [];
    var phids = [];
    var snapshots = [];
    var i;
    for (i = 0; i < sel.length; i++) {
      ids.push(sel[i].id);
      if (sel[i].phid) {
        phids.push(sel[i].phid);
      }
      snapshots.push({
        task: sel[i],
        taskId: sel[i].id,
        taskPhid: sel[i].phid || "",
        releases: (sel[i].releases || []).slice(),
        release: primaryRelease(sel[i]) || "",
        status: sel[i].status,
        statusName: sel[i].statusName,
        closed: !!sel[i].closed,
        priority: sel[i].priority,
        priorityValue: sel[i].priorityValue,
        priorityKeyword: priorityKeywordForValue(sel[i].priorityValue),
        owner: sel[i].owner,
        ownerPHID: ownerPhidForUsername(sel[i].owner),
        columnPHID: sel[i].columnPHID || "",
        columnName: sel[i].columnName || "",
        tags: (sel[i].tags || []).slice()
      });
    }
    var undoEntry = {
      label: describeBulkOp(op, extra || {}, ids.length),
      op: op,
      items: snapshots.map(function (s) {
        var undoAddPhids = [];
        var undoRemPhids = [];
        if (op === "editTags") {
          var aNames = Array.isArray(extra && extra.addNames) ? extra.addNames : [];
          var rNames = Array.isArray(extra && extra.removeNames) ? extra.removeNames : [];
          for (var ai = 0; ai < aNames.length; ai++) {
            if (s.tags.indexOf(aNames[ai]) === -1) {
              var ap = tagPhidForName(aNames[ai]);
              if (ap) { undoRemPhids.push(ap); }
            }
          }
          for (var ri = 0; ri < rNames.length; ri++) {
            if (s.tags.indexOf(rNames[ri]) !== -1) {
              var rp = tagPhidForName(rNames[ri]);
              if (rp) { undoAddPhids.push(rp); }
            }
          }
        }
        return {
          taskId: s.taskId,
          taskPhid: s.taskPhid,
          release: s.release,
          releases: s.releases.slice(),
          status: s.status,
          statusName: s.statusName,
          closed: s.closed,
          priority: s.priorityKeyword,
          priorityName: s.priority,
          priorityValue: s.priorityValue,
          owner: s.owner,
          ownerPHID: s.ownerPHID,
          columnPHID: s.columnPHID,
          columnName: s.columnName,
          tags: s.tags.slice(),
          addPhids: undoAddPhids,
          removePhids: undoRemPhids
        };
      })
    };
    // Optimistic preview
    for (i = 0; i < sel.length; i++) {
      if (op === "move") {
        sel[i].releases = extra.release ? [extra.release] : [];
      } else if (op === "setStatus") {
        var stMatch = null;
        for (var si = 0; si < (DATA.statuses || []).length; si++) {
          if (String(DATA.statuses[si].value) === String(extra.status)) {
            stMatch = DATA.statuses[si];
            break;
          }
        }
        sel[i].status = String(extra.status);
        sel[i].statusName = stMatch ? stMatch.name : String(extra.status);
        sel[i].closed = stMatch ? !!stMatch.closed : false;
      } else if (op === "close") {
        sel[i].status = "resolved";
        sel[i].statusName = "Resolved";
        sel[i].closed = true;
      } else if (op === "setPriority") {
        for (var pi = 0; pi < (DATA.priorities || []).length; pi++) {
          if (DATA.priorities[pi].keyword === extra.priority) {
            sel[i].priority = DATA.priorities[pi].name;
            sel[i].priorityValue = Number(DATA.priorities[pi].value);
            break;
          }
        }
      } else if (op === "assign") {
        var uname = null;
        if (extra.ownerPHID) {
          for (var ui = 0; ui < (DATA.users || []).length; ui++) {
            if (DATA.users[ui].phid === extra.ownerPHID) {
              uname = DATA.users[ui].username;
              break;
            }
          }
        }
        sel[i].owner = uname;
      } else if (op === "setColumn") {
        for (var ci = 0; ci < (DATA.columns || []).length; ci++) {
          if (DATA.columns[ci].phid === extra.columnPHID) {
            sel[i].columnPHID = DATA.columns[ci].phid;
            sel[i].columnName = DATA.columns[ci].name;
            break;
          }
        }
      } else if (op === "editTags") {
        var curT = (sel[i].tags || []).slice();
        var addN = Array.isArray(extra && extra.addNames) ? extra.addNames : [];
        var remN = Array.isArray(extra && extra.removeNames) ? extra.removeNames : [];
        var ti;
        for (ti = 0; ti < remN.length; ti++) {
          var rIdx = curT.indexOf(remN[ti]);
          if (rIdx !== -1) { curT.splice(rIdx, 1); }
        }
        for (ti = 0; ti < addN.length; ti++) {
          if (curT.indexOf(addN[ti]) === -1) { curT.push(addN[ti]); }
        }
        curT.sort(cmpRel);
        sel[i].tags = curT;
      }
    }
    bulkBusy = true;
    if (!stagingMode) {
      bulkUndoStack.push(undoEntry);
    }
    selectedIds = {};
    lastSelectedId = 0;
    render();
    if (!stagingMode) {
      ping((verb || "Updating") + " " + ids.length + (ids.length === 1 ? " task\u2026" : " tasks\u2026"), true);
    }

    var reqPayload = Object.assign({
      action: "bulk",
      op: op,
      taskIds: ids,
      taskPhids: phids,
      items: snapshots.map(function (s) {
        return { taskId: s.task.id, previousReleases: s.releases };
      })
    }, extra || {});

    write(reqPayload, function () {
      bulkBusy = false;
      var popIdx = bulkUndoStack.lastIndexOf(undoEntry);
      if (popIdx !== -1) {
        bulkUndoStack.splice(popIdx, 1);
      }
      for (var rb = 0; rb < snapshots.length; rb++) {
        var sn = snapshots[rb];
        sn.task.releases = sn.releases;
        sn.task.status = sn.status;
        sn.task.statusName = sn.statusName;
        sn.task.closed = sn.closed;
        sn.task.priority = sn.priority;
        sn.task.priorityValue = sn.priorityValue;
        sn.task.owner = sn.owner;
        sn.task.columnPHID = sn.columnPHID;
        sn.task.columnName = sn.columnName;
        sn.task.tags = sn.tags;
        selectedIds[sn.task.id] = true;
      }
      render();
    });
  }

  function undoLastBulkOp() {
    if (!selectMode || bulkBusy || !bulkUndoStack.length) {
      return;
    }
    closeQuickPop();
    closeFibPop();
    var entry = bulkUndoStack.pop();
    var items = entry.items || [];
    if (!items.length) {
      render();
      return;
    }
    var curSnaps = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var tk = taskById(it.taskId);
      if (!tk) { continue; }
      curSnaps.push({
        task: tk,
        releases: (tk.releases || []).slice(),
        status: tk.status,
        statusName: tk.statusName,
        closed: !!tk.closed,
        priority: tk.priority,
        priorityValue: tk.priorityValue,
        owner: tk.owner,
        columnPHID: tk.columnPHID,
        columnName: tk.columnName,
        tags: (tk.tags || []).slice()
      });
      if (entry.op === "move") {
        tk.releases = it.releases ? it.releases.slice() : (it.release ? [it.release] : []);
      } else if (entry.op === "setStatus" || entry.op === "close") {
        tk.status = it.status;
        tk.statusName = it.statusName;
        tk.closed = !!it.closed;
      } else if (entry.op === "setPriority") {
        tk.priority = it.priorityName;
        tk.priorityValue = it.priorityValue;
      } else if (entry.op === "assign") {
        tk.owner = it.owner;
      } else if (entry.op === "setColumn") {
        tk.columnPHID = it.columnPHID;
        tk.columnName = it.columnName;
      } else if (entry.op === "editTags") {
        tk.tags = Array.isArray(it.tags) ? it.tags.slice() : [];
      }
    }
    bulkBusy = true;
    render();
    ping("Undoing " + entry.label + "\u2026", true);

    var undoItems = items.map(function (it) {
      var live = taskById(it.taskId);
      return {
        taskId: it.taskId,
        taskPhid: it.taskPhid || (live ? live.phid : ""),
        release: it.release || "",
        status: it.status || "",
        priority: it.priority || "",
        ownerPHID: it.ownerPHID || null,
        columnPHID: it.columnPHID || "",
        addPhids: it.addPhids || [],
        removePhids: it.removePhids || [],
        currentReleases: curSnaps.filter(function (s) { return s.task.id === it.taskId; }).map(function (s) { return s.releases; })[0] || []
      };
    });

    write({
      action: "bulkUndo",
      op: entry.op,
      items: undoItems
    }, function () {
      bulkBusy = false;
      bulkUndoStack.push(entry);
      for (var rb = 0; rb < curSnaps.length; rb++) {
        var cs = curSnaps[rb];
        cs.task.releases = cs.releases;
        cs.task.status = cs.status;
        cs.task.statusName = cs.statusName;
        cs.task.closed = cs.closed;
        cs.task.priority = cs.priority;
        cs.task.priorityValue = cs.priorityValue;
        cs.task.owner = cs.owner;
        cs.task.columnPHID = cs.columnPHID;
        cs.task.columnName = cs.columnName;
        cs.task.tags = cs.tags;
      }
      render();
    });
  }

  /* ===== Named Staging / Draft Mode Engine ===== */

  function cloneJson(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function snapshotLiveGraph() {
    liveGraphSnap = {
      tasks: cloneJson(DATA.tasks || []),
      tags: (DATA.tags || []).slice(),
      tagPhids: Object.assign({}, DATA.tagPhids || {})
    };
  }

  function liveTaskById(id) {
    if (!liveGraphSnap || !liveGraphSnap.tasks) {
      return taskById(id);
    }
    var n = Number(id);
    for (var i = 0; i < liveGraphSnap.tasks.length; i++) {
      if (Number(liveGraphSnap.tasks[i].id) === n) {
        return liveGraphSnap.tasks[i];
      }
    }
    return null;
  }

  function stagingStorageKey() {
    var originPart = (DATA.conduit && DATA.conduit.endpoint)
      ? DATA.conduit.endpoint.replace(/\/+$/, "")
      : (window.location ? window.location.origin : "");
    var boardPart = isWorkboard()
      ? ("wb:" + Number(DATA.projectId || 0))
      : ("task:" + Number(DATA.rootId || 0));
    return "rm-staging-v1:" + originPart + ":" + boardPart;
  }

  function makePlanId() {
    return "plan-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function defaultPlanName() {
    var base = isWorkboard() ? (DATA.projectName || "Board") : ("T" + (DATA.rootId || ""));
    var d = new Date();
    var m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
    return base + " Draft (" + m + " " + d.getDate() + ")";
  }

  function makeEmptyPlan(name) {
    var nowIso = new Date().toISOString();
    return {
      id: makePlanId(),
      name: String(name || defaultPlanName()).trim() || defaultPlanName(),
      createdAt: nowIso,
      updatedAt: nowIso,
      batches: [],
      undoStack: [],
      redoStack: []
    };
  }

  function loadStagingStore() {
    if (stagingStore) {
      return stagingStore;
    }
    var loaded = null;
    try {
      var raw = localStorage.getItem(stagingStorageKey());
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.plans) && parsed.plans.length) {
          loaded = parsed;
        }
      }
    } catch (err) {
      loaded = null;
    }
    if (!loaded) {
      var first = makeEmptyPlan(defaultPlanName());
      loaded = { activePlanId: first.id, plans: [first] };
    }
    for (var i = 0; i < loaded.plans.length; i++) {
      var pl = loaded.plans[i];
      if (!Array.isArray(pl.batches)) { pl.batches = []; }
      if (!Array.isArray(pl.undoStack)) {
        pl.undoStack = pl.batches.length ? [[]] : [];
      }
      if (!Array.isArray(pl.redoStack)) {
        pl.redoStack = [];
      }
    }
    stagingStore = loaded;
    return stagingStore;
  }

  function saveStagingStore() {
    if (!stagingStore) { return; }
    try {
      localStorage.setItem(stagingStorageKey(), JSON.stringify(stagingStore));
    } catch (err) {
      // Ignore storage quota errors.
    }
  }

  function activeStagingPlan() {
    var st = loadStagingStore();
    for (var i = 0; i < st.plans.length; i++) {
      if (st.plans[i].id === st.activePlanId) {
        return st.plans[i];
      }
    }
    st.activePlanId = st.plans[0].id;
    return st.plans[0];
  }

  function ensureManualBatch(plan) {
    for (var i = 0; i < plan.batches.length; i++) {
      if (plan.batches[i].id === "manual") {
        return plan.batches[i];
      }
    }
    var b = {
      id: "manual",
      title: "Manual edits",
      source: "manual",
      rationale: "",
      enabled: true,
      items: {}
    };
    plan.batches.push(b);
    return b;
  }

  function isStageableAction(action) {
    return action === "move"
      || action === "place"
      || action === "setPriority"
      || action === "setStatus"
      || action === "close"
      || action === "assign"
      || action === "setColumn"
      || action === "taskDays"
      || action === "setTags"
      || action === "carryover"
      || action === "bulk";
  }

  function liveFieldValue(lt, field) {
    if (!lt) { return null; }
    if (field === "release") {
      return primaryRelease(lt) || "";
    }
    if (field === "priority") {
      return {
        keyword: priorityKeywordForValue(lt.priorityValue),
        name: lt.priority || "Normal",
        value: Number(lt.priorityValue || 50)
      };
    }
    if (field === "status") {
      return {
        value: lt.status || "open",
        name: lt.statusName || lt.status || "Open",
        closed: !!lt.closed
      };
    }
    if (field === "owner") {
      return {
        username: lt.owner || null,
        phid: ownerPhidForUsername(lt.owner) || null
      };
    }
    if (field === "column") {
      return {
        phid: lt.columnPHID || "",
        name: lt.columnName || ""
      };
    }
    if (field === "days") {
      return lt.fibonacci !== null && lt.fibonacci !== undefined ? Number(lt.fibonacci) : null;
    }
    if (field === "parentId") {
      var pids = lt.parentIds || [];
      return pids.length ? Number(pids[0]) : 0;
    }
    if (field === "tags") {
      return (lt.tags || []).slice().sort(cmpRel);
    }
    return null;
  }

  function fieldValuesEqual(field, a, b) {
    if (field === "release") {
      return String(a || "") === String(b || "");
    }
    if (field === "priority") {
      return a && b && String(a.keyword) === String(b.keyword);
    }
    if (field === "status") {
      return a && b && String(a.value) === String(b.value);
    }
    if (field === "owner") {
      return String((a && a.username) || "") === String((b && b.username) || "")
        && String((a && a.phid) || "") === String((b && b.phid) || "");
    }
    if (field === "column") {
      return String((a && a.phid) || "") === String((b && b.phid) || "");
    }
    if (field === "days") {
      var na = (a === null || a === undefined || a === "") ? null : Number(a);
      var nb = (b === null || b === undefined || b === "") ? null : Number(b);
      return na === nb;
    }
    if (field === "parentId") {
      return Number(a || 0) === Number(b || 0);
    }
    if (field === "tags") {
      var la = Array.isArray(a) ? a.slice().sort(cmpRel) : [];
      var lb = Array.isArray(b) ? b.slice().sort(cmpRel) : [];
      if (la.length !== lb.length) { return false; }
      for (var i = 0; i < la.length; i++) {
        if (la[i] !== lb[i]) { return false; }
      }
      return true;
    }
    return a === b;
  }

  function resolvePriorityObj(keywordOrName) {
    var raw = String(keywordOrName || "").trim();
    var low = raw.toLowerCase();
    var list = DATA.priorities || [];
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].keyword || "").toLowerCase() === low
          || String(list[i].name || "").toLowerCase() === low
          || String(list[i].value) === raw) {
        return {
          keyword: list[i].keyword || low,
          name: list[i].name || raw,
          value: Number(list[i].value)
        };
      }
    }
    return { keyword: low || "normal", name: raw || "Normal", value: 50 };
  }

  function resolveStatusObj(valOrName) {
    var raw = String(valOrName || "").trim();
    var low = raw.toLowerCase();
    var list = DATA.statuses || [];
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].value || "").toLowerCase() === low
          || String(list[i].name || "").toLowerCase() === low) {
        return {
          value: list[i].value,
          name: list[i].name,
          closed: !!list[i].closed
        };
      }
    }
    return { value: low || "open", name: raw || "Open", closed: low === "resolved" };
  }

  function resolveOwnerObj(phidOrUsername) {
    if (phidOrUsername === null || phidOrUsername === undefined || phidOrUsername === "") {
      return { username: null, phid: null };
    }
    var raw = String(phidOrUsername).trim();
    var users = DATA.users || [];
    for (var i = 0; i < users.length; i++) {
      if (users[i].phid === raw || users[i].username === raw) {
        return { username: users[i].username, phid: users[i].phid };
      }
    }
    if (raw.indexOf("PHID-USER-") === 0) {
      return { username: raw, phid: raw };
    }
    return { username: raw, phid: ownerPhidForUsername(raw) || null };
  }

  function resolveColumnObj(phidOrName) {
    var raw = String(phidOrName || "").trim();
    var low = raw.toLowerCase();
    var cols = DATA.columns || [];
    for (var i = 0; i < cols.length; i++) {
      if (cols[i].phid === raw || String(cols[i].name || "").toLowerCase() === low) {
        return { phid: cols[i].phid, name: cols[i].name };
      }
    }
    return { phid: raw, name: raw };
  }

  function computeCoalescedPlan(plan) {
    var byTask = {};
    var taskOrder = [];
    var rawEditCount = 0;
    var conflictCount = 0;
    var skippedMatchCount = 0;
    if (!plan || !Array.isArray(plan.batches)) {
      return { byTask: byTask, taskOrder: taskOrder, rawEditCount: 0, conflictCount: 0, skippedMatchCount: 0 };
    }
    for (var bi = 0; bi < plan.batches.length; bi++) {
      var batch = plan.batches[bi];
      if (!batch || batch.enabled === false || !batch.items) { continue; }
      var tids = Object.keys(batch.items);
      for (var ti = 0; ti < tids.length; ti++) {
        var rec = batch.items[tids[ti]];
        if (!rec || rec.enabled === false || !rec.changes) { continue; }
        var tid = Number(rec.taskId || tids[ti]);
        var lt = liveTaskById(tid);
        if (!lt || lt.locked) { continue; }
        var fields = Object.keys(rec.changes);
        for (var fi = 0; fi < fields.length; fi++) {
          var fk = fields[fi];
          var delta = rec.changes[fk];
          if (!delta) { continue; }
          rawEditCount++;
          if (!byTask[tid]) {
            byTask[tid] = {
              taskId: tid,
              monogram: lt.monogram || ("T" + tid),
              title: lt.title || "",
              phid: lt.phid || "",
              changes: {},
              batchIds: [],
              rationales: [],
              conflicts: {}
            };
            taskOrder.push(tid);
          }
          if (byTask[tid].batchIds.indexOf(batch.id) === -1) {
            byTask[tid].batchIds.push(batch.id);
          }
          if (rec.rationale && byTask[tid].rationales.indexOf(rec.rationale) === -1) {
            byTask[tid].rationales.push(rec.rationale);
          }
          var existingFrom = byTask[tid].changes[fk] ? byTask[tid].changes[fk].from : delta.from;
          var nextTo = delta.to;
          // Special merge for tags: accumulate deltas cleanly across batches
          if (fk === "tags" && byTask[tid].changes.tags && Array.isArray(delta.tagsAddNames || delta.tagsRemoveNames)) {
            var baseT = byTask[tid].changes.tags.to.slice();
            var tRem = delta.tagsRemoveNames || [];
            var tAdd = delta.tagsAddNames || [];
            var k;
            for (k = 0; k < tRem.length; k++) {
              var rx = baseT.indexOf(tRem[k]);
              if (rx !== -1) { baseT.splice(rx, 1); }
            }
            for (k = 0; k < tAdd.length; k++) {
              if (baseT.indexOf(tAdd[k]) === -1) { baseT.push(tAdd[k]); }
            }
            baseT.sort(cmpRel);
            nextTo = baseT;
          }
          byTask[tid].changes[fk] = {
            from: existingFrom,
            to: nextTo,
            tagPhids: Object.assign({}, (byTask[tid].changes[fk] && byTask[tid].changes[fk].tagPhids) || {}, delta.tagPhids || {})
          };
        }
      }
    }
    // Prune no-ops (where net `to` equals live) and flag conflicts (where live diverged from expected `from`)
    var cleanOrder = [];
    for (var oi = 0; oi < taskOrder.length; oi++) {
      var id = taskOrder[oi];
      var entry = byTask[id];
      var liveT = liveTaskById(id);
      var fks = Object.keys(entry.changes);
      var remaining = 0;
      for (var j = 0; j < fks.length; j++) {
        var f = fks[j];
        var ch = entry.changes[f];
        var curLive = liveFieldValue(liveT, f);
        if (fieldValuesEqual(f, curLive, ch.to)) {
          delete entry.changes[f];
          skippedMatchCount++;
          continue;
        }
        remaining++;
        if (ch.from !== undefined && !fieldValuesEqual(f, curLive, ch.from)) {
          entry.conflicts[f] = { expectedFrom: ch.from, currentLive: curLive, stagedTo: ch.to };
          conflictCount++;
        }
      }
      if (remaining > 0) {
        cleanOrder.push(id);
      } else {
        delete byTask[id];
      }
    }
    return {
      byTask: byTask,
      taskOrder: cleanOrder,
      rawEditCount: rawEditCount,
      conflictCount: conflictCount,
      skippedMatchCount: skippedMatchCount
    };
  }

  function applyStagingProjection() {
    if (!liveGraphSnap) {
      snapshotLiveGraph();
    }
    DATA.tasks = cloneJson(liveGraphSnap.tasks || []);
    DATA.tags = (liveGraphSnap.tags || []).slice();
    DATA.tagPhids = Object.assign({}, liveGraphSnap.tagPhids || {}, DATA.tagPhids || {});
    rebuildIndex();
    if (!stagingMode || stagingViewMode !== "staged") {
      return;
    }
    var plan = activeStagingPlan();
    var coal = computeCoalescedPlan(plan);
    var parentRewires = [];
    for (var i = 0; i < coal.taskOrder.length; i++) {
      var tid = coal.taskOrder[i];
      var entry = coal.byTask[tid];
      var tk = taskById(tid);
      if (!tk || tk.locked) { continue; }
      var ch = entry.changes;
      if (ch.release) {
        tk.releases = ch.release.to ? [ch.release.to] : [];
      }
      if (ch.priority && ch.priority.to) {
        tk.priority = ch.priority.to.name;
        tk.priorityValue = Number(ch.priority.to.value);
      }
      if (ch.status && ch.status.to) {
        tk.status = ch.status.to.value;
        tk.statusName = ch.status.to.name;
        tk.closed = !!ch.status.to.closed;
      }
      if (ch.owner && ch.owner.to) {
        tk.owner = ch.owner.to.username || null;
      }
      if (ch.column && ch.column.to) {
        tk.columnPHID = ch.column.to.phid || null;
        tk.columnName = ch.column.to.name || null;
      }
      if (ch.days) {
        tk.fibonacci = ch.days.to;
      }
      if (ch.tags && Array.isArray(ch.tags.to)) {
        tk.tags = ch.tags.to.slice();
        if (ch.tags.tagPhids) {
          Object.keys(ch.tags.tagPhids).forEach(function (tn) {
            registerTagPhid(tn, ch.tags.tagPhids[tn]);
          });
        }
        for (var ti = 0; ti < tk.tags.length; ti++) {
          if (DATA.tags.indexOf(tk.tags[ti]) === -1) {
            DATA.tags.push(tk.tags[ti]);
          }
        }
        DATA.tags.sort(cmpRel);
      }
      if (ch.parentId) {
        parentRewires.push({ task: tk, newParentId: Number(ch.parentId.to || 0) });
      }
    }
    for (var pi = 0; pi < parentRewires.length; pi++) {
      var rw = parentRewires[pi];
      if (rw.newParentId > 0 && wouldCreateCycle(rw.task.id, rw.newParentId)) {
        continue;
      }
      var oldP = (rw.task.parentIds || []).slice();
      var nextP = rw.newParentId > 0 ? [rw.newParentId] : [];
      syncParentChildLists(rw.task.id, oldP, nextP);
      rw.task.parentIds = nextP;
    }
    rebuildIndex();
  }

  function wouldCreateCycle(taskId, newParentId) {
    var tid = Number(taskId || 0);
    var pid = Number(newParentId || 0);
    if (!tid || !pid) {
      return false;
    }
    if (tid === pid) {
      return true;
    }
    var seen = {};
    seen[tid] = true;
    var queue = [pid];
    var guard = 0;
    while (queue.length && guard < 400) {
      guard++;
      var curId = queue.shift();
      if (!curId) { continue; }
      if (curId === tid) { return true; }
      if (seen[curId]) { continue; }
      seen[curId] = true;
      var cur = taskById(curId);
      if (!cur) { continue; }
      var pars = cur.parentIds || [];
      for (var i = 0; i < pars.length; i++) {
        if (Number(pars[i]) === tid) { return true; }
        if (!seen[pars[i]]) { queue.push(Number(pars[i])); }
      }
    }
    return false;
  }

  function getDraftUndoStack(plan) {
    var p = plan || activeStagingPlan();
    if (!Array.isArray(p.undoStack)) {
      p.undoStack = [];
    }
    return p.undoStack;
  }

  function getDraftRedoStack(plan) {
    var p = plan || activeStagingPlan();
    if (!Array.isArray(p.redoStack)) {
      p.redoStack = [];
    }
    return p.redoStack;
  }

  function pushDraftUndoCheckpoint() {
    var plan = activeStagingPlan();
    var uStack = getDraftUndoStack(plan);
    uStack.push(cloneJson(plan.batches));
    if (uStack.length > 25) {
      uStack.shift();
    }
    plan.redoStack = [];
  }

  function recordStagedField(batch, taskId, field, nextVal, extraMeta) {
    var lt = liveTaskById(taskId);
    if (!lt || lt.locked) { return; }
    var key = String(taskId);
    if (!batch.items[key]) {
      batch.items[key] = {
        taskId: Number(taskId),
        monogram: lt.monogram || ("T" + taskId),
        rationale: (extraMeta && extraMeta.rationale) || "",
        enabled: true,
        changes: {}
      };
    }
    var item = batch.items[key];
    item.enabled = true;
    var liveVal = liveFieldValue(lt, field);
    if (fieldValuesEqual(field, liveVal, nextVal)) {
      delete item.changes[field];
      if (!Object.keys(item.changes).length) {
        delete batch.items[key];
      }
      return;
    }
    item.changes[field] = Object.assign({
      from: liveVal,
      to: nextVal
    }, extraMeta || {});
  }

  function stageWritePayload(payload) {
    if (!liveGraphSnap) { snapshotLiveGraph(); }
    if (stagingViewMode === "live") {
      stagingViewMode = "staged";
    }
    var plan = activeStagingPlan();
    pushDraftUndoCheckpoint();
    var batch = ensureManualBatch(plan);
    var act = payload.action;

    if (act === "move") {
      recordStagedField(batch, payload.taskId, "release", String(payload.release || ""));
    } else if (act === "place") {
      recordStagedField(batch, payload.taskId, "release", String(payload.release || ""));
      if (payload.parentId !== undefined) {
        var nextPid = Number(payload.parentId || 0);
        if (nextPid > 0 && wouldCreateCycle(payload.taskId, nextPid)) {
          ping("That would put a task inside its own subtask.");
          applyStagingProjection();
          render();
          return;
        }
        recordStagedField(batch, payload.taskId, "parentId", nextPid);
      }
      if (payload.withSubtasks && Array.isArray(payload.subtreeItems)) {
        for (var si = 0; si < payload.subtreeItems.length; si++) {
          recordStagedField(batch, payload.subtreeItems[si].taskId, "release", String(payload.release || ""));
        }
      }
    } else if (act === "setPriority") {
      recordStagedField(batch, payload.taskId, "priority", resolvePriorityObj(payload.priority));
    } else if (act === "setStatus") {
      recordStagedField(batch, payload.taskId, "status", resolveStatusObj(payload.status));
    } else if (act === "close") {
      recordStagedField(batch, payload.taskId, "status", resolveStatusObj("resolved"));
    } else if (act === "assign") {
      recordStagedField(batch, payload.taskId, "owner", resolveOwnerObj(payload.ownerPHID));
    } else if (act === "setColumn") {
      recordStagedField(batch, payload.taskId, "column", resolveColumnObj(payload.columnPHID));
    } else if (act === "taskDays") {
      var dVal = (payload.days === null || payload.days === "" || payload.days === undefined) ? null : Number(payload.days);
      recordStagedField(batch, payload.taskId, "days", dVal);
    } else if (act === "setTags") {
      var nextT = Array.isArray(payload.nextTags) ? payload.nextTags.slice().sort(cmpRel) : [];
      var tpMap = {};
      for (var tpi = 0; tpi < nextT.length; tpi++) {
        var ph = tagPhidForName(nextT[tpi]);
        if (ph) { tpMap[nextT[tpi]] = ph; }
      }
      var remN = Array.isArray(payload.removeNames) ? payload.removeNames : [];
      for (var rpi = 0; rpi < remN.length; rpi++) {
        var rph = tagPhidForName(remN[rpi]);
        if (rph) { tpMap[remN[rpi]] = rph; }
      }
      recordStagedField(batch, payload.taskId, "tags", nextT, { tagPhids: tpMap });
    } else if (act === "carryover") {
      var fromRel = String(payload.fromRelease || "");
      var toRel = String(payload.toRelease || "");
      if (fromRel && toRel && fromRel !== toRel) {
        var coalBefore = computeCoalescedPlan(plan);
        for (var ci = 0; ci < (liveGraphSnap.tasks || []).length; ci++) {
          var ct = liveGraphSnap.tasks[ci];
          if (ct.isRoot || ct.locked) { continue; }
          var eff = taskById(ct.id) || ct;
          if (!isDoneForPlan(eff) && primaryRelease(eff) === fromRel) {
            recordStagedField(batch, ct.id, "release", toRel);
          }
        }
        void coalBefore;
      }
    } else if (act === "bulk") {
      var op = payload.op;
      var ids = Array.isArray(payload.taskIds) ? payload.taskIds : [];
      for (var bi = 0; bi < ids.length; bi++) {
        var bid = Number(ids[bi]);
        if (op === "move") {
          recordStagedField(batch, bid, "release", String(payload.release || ""));
        } else if (op === "setPriority") {
          recordStagedField(batch, bid, "priority", resolvePriorityObj(payload.priority));
        } else if (op === "setStatus") {
          recordStagedField(batch, bid, "status", resolveStatusObj(payload.status));
        } else if (op === "close") {
          recordStagedField(batch, bid, "status", resolveStatusObj("resolved"));
        } else if (op === "assign") {
          recordStagedField(batch, bid, "owner", resolveOwnerObj(payload.ownerPHID));
        } else if (op === "setColumn") {
          recordStagedField(batch, bid, "column", resolveColumnObj(payload.columnPHID));
        } else if (op === "editTags") {
          var curProj = taskById(bid) || liveTaskById(bid);
          var curTags = (curProj && curProj.tags ? curProj.tags : []).slice();
          var bAdd = Array.isArray(payload.addNames) ? payload.addNames : [];
          var bRem = Array.isArray(payload.removeNames) ? payload.removeNames : [];
          var bMap = {};
          var k;
          for (k = 0; k < bRem.length; k++) {
            var idxR = curTags.indexOf(bRem[k]);
            if (idxR !== -1) { curTags.splice(idxR, 1); }
            var rph2 = tagPhidForName(bRem[k]);
            if (rph2) { bMap[bRem[k]] = rph2; }
          }
          for (k = 0; k < bAdd.length; k++) {
            if (curTags.indexOf(bAdd[k]) === -1) { curTags.push(bAdd[k]); }
            var aph2 = tagPhidForName(bAdd[k]);
            if (aph2) { bMap[bAdd[k]] = aph2; }
          }
          curTags.sort(cmpRel);
          recordStagedField(batch, bid, "tags", curTags, { tagPhids: bMap });
        }
      }
      bulkBusy = false;
    }

    plan.updatedAt = new Date().toISOString();
    saveStagingStore();
    applyStagingProjection();
    render();
    ping("Staged locally (0 Phabricator writes)");
  }

  function undoDraftChange() {
    if (!stagingMode) { return; }
    var plan = activeStagingPlan();
    var uStack = getDraftUndoStack(plan);
    if (!uStack.length) { return; }
    getDraftRedoStack(plan).push(cloneJson(plan.batches));
    plan.batches = uStack.pop();
    plan.updatedAt = new Date().toISOString();
    saveStagingStore();
    applyStagingProjection();
    render();
    ping("Undid local draft change");
  }

  function redoDraftChange() {
    if (!stagingMode) { return; }
    var plan = activeStagingPlan();
    var rStack = getDraftRedoStack(plan);
    if (!rStack.length) { return; }
    getDraftUndoStack(plan).push(cloneJson(plan.batches));
    plan.batches = rStack.pop();
    plan.updatedAt = new Date().toISOString();
    saveStagingStore();
    applyStagingProjection();
    render();
    ping("Redid local draft change");
  }

  function toggleStagingMode() {
    if (!canEdit()) { return; }
    closeQuickPop();
    closeFibPop();
    stagingMode = !stagingMode;
    if (stagingMode) {
      if (!liveGraphSnap) { snapshotLiveGraph(); }
      loadStagingStore();
      stagingViewMode = "staged";
      applyStagingProjection();
      render();
      ping("Draft Mode ON \u2014 edits stay local until you Push");
    } else {
      stagingDrawerOpen = false;
      focusedBatchId = "";
      applyStagingProjection();
      render();
      var coal = computeCoalescedPlan(activeStagingPlan());
      ping(coal.taskOrder.length
        ? ("Exited Draft Mode (" + coal.taskOrder.length + " staged " + (coal.taskOrder.length === 1 ? "task" : "tasks") + " kept saved)")
        : "Exited Draft Mode");
    }
  }

  function setStagingViewMode(mode) {
    if (!stagingMode) { return; }
    stagingViewMode = (mode === "live") ? "live" : "staged";
    applyStagingProjection();
    render();
  }

  function formatDiffSummaryChips(entry) {
    var chips = [];
    var ch = entry.changes || {};
    var conf = entry.conflicts || {};
    if (ch.release) {
      chips.push({
        cls: "is-move",
        text: (ch.release.from || "None") + " \u2192 " + (ch.release.to || "None"),
        conflict: !!conf.release
      });
    }
    if (ch.priority) {
      chips.push({
        cls: "is-prio",
        text: (ch.priority.from ? ch.priority.from.name : "?") + " \u2192 " + ch.priority.to.name,
        conflict: !!conf.priority
      });
    }
    if (ch.status) {
      chips.push({
        cls: ch.status.to.closed ? "is-close" : "",
        text: (ch.status.from ? ch.status.from.name : "?") + " \u2192 " + ch.status.to.name,
        conflict: !!conf.status
      });
    }
    if (ch.owner) {
      chips.push({
        cls: "",
        text: "\u2192 " + (ch.owner.to.username ? ("@" + ch.owner.to.username) : "Unassigned"),
        conflict: !!conf.owner
      });
    }
    if (ch.column) {
      chips.push({
        cls: "",
        text: "Col: " + ch.column.to.name,
        conflict: !!conf.column
      });
    }
    if (ch.days) {
      chips.push({
        cls: "",
        text: "Est: " + (ch.days.to !== null ? formatEffort(ch.days.to) : "None"),
        conflict: !!conf.days
      });
    }
    if (ch.parentId) {
      chips.push({
        cls: "is-move",
        text: ch.parentId.to ? ("Parent: T" + ch.parentId.to) : "Top level",
        conflict: !!conf.parentId
      });
    }
    if (ch.tags) {
      var fromT = Array.isArray(ch.tags.from) ? ch.tags.from : [];
      var toT = Array.isArray(ch.tags.to) ? ch.tags.to : [];
      var i;
      for (i = 0; i < toT.length; i++) {
        if (fromT.indexOf(toT[i]) === -1) {
          chips.push({ cls: "is-tag", text: "+" + toT[i], conflict: !!conf.tags });
        }
      }
      for (i = 0; i < fromT.length; i++) {
        if (toT.indexOf(fromT[i]) === -1) {
          chips.push({ cls: "is-close", text: "\u2212" + fromT[i], conflict: !!conf.tags });
        }
      }
    }
    return chips;
  }

  function decorateStagedCard(card, task) {
    var plan = activeStagingPlan();
    var coal = computeCoalescedPlan(plan);
    var entry = coal.byTask[task.id];
    if (focusedBatchId) {
      var inFocus = !!(entry && entry.batchIds.indexOf(focusedBatchId) !== -1);
      if (!inFocus) {
        card.className += " is-stage-dim";
      }
    }
    if (!entry) {
      return;
    }
    card.className += " is-staged";
    var chips = formatDiffSummaryChips(entry);
    if (!chips.length) {
      return;
    }
    var rowEl = document.createElement("div");
    rowEl.className = "rm-stage-diffs";
    for (var i = 0; i < chips.length; i++) {
      var sp = document.createElement("span");
      sp.className = "rm-stage-diff-chip"
        + (chips[i].conflict ? " is-conflict" : (chips[i].cls ? (" " + chips[i].cls) : ""));
      sp.textContent = (chips[i].conflict ? "\u26a0 " : "") + chips[i].text;
      if (entry.rationales.length) {
        sp.title = entry.rationales.join(" \u00b7 ");
      }
      rowEl.appendChild(sp);
    }
    card.appendChild(rowEl);
  }

  function renderStagingUi() {
    if (!canEdit()) { return; }
    var st = loadStagingStore();
    var plan = activeStagingPlan();
    var coal = computeCoalescedPlan(plan);
    var count = coal.taskOrder.length;

    if (app) {
      app.classList.toggle("is-draft-mode", !!stagingMode);
    }
    var draftBtn = document.getElementById("rm-draft-toggle");
    if (draftBtn) {
      draftBtn.classList.toggle("on", !!stagingMode);
      draftBtn.innerHTML = "";
      draftBtn.appendChild(document.createTextNode(stagingMode ? "Draft ON" : "Draft"));
      if (count > 0) {
        var dot = document.createElement("span");
        dot.className = "rm-draft-dot";
        dot.textContent = String(count);
        draftBtn.appendChild(dot);
      }
    }

    // Distinct amber post-push rollback banner (never triggered by bare Ctrl+Z)
    var rbBanner = document.getElementById("rm-rollback-banner");
    if (!rbBanner && app) {
      rbBanner = document.createElement("div");
      rbBanner.id = "rm-rollback-banner";
      rbBanner.className = "rm-rollback-banner";
      rbBanner.hidden = true;
      var topEl = app.querySelector(".rm-top");
      if (topEl && topEl.nextSibling) {
        app.insertBefore(rbBanner, topEl.nextSibling);
      } else {
        app.insertBefore(rbBanner, app.firstChild);
      }
    }
    if (rbBanner) {
      if (lastPushedRollback && lastPushedRollback.items && lastPushedRollback.items.length) {
        rbBanner.hidden = false;
        rbBanner.innerHTML = "";
        var rbTxt = document.createElement("span");
        rbTxt.textContent = '\u26a0 Pushed "' + lastPushedRollback.planName + '" ('
          + lastPushedRollback.items.length + (lastPushedRollback.items.length === 1 ? " task" : " tasks")
          + ") to Phabricator.";
        var rbBtn = document.createElement("button");
        rbBtn.type = "button";
        rbBtn.id = "rm-rollback-push-btn";
        rbBtn.className = "rm-rollback-btn";
        rbBtn.disabled = !!stagingBusy;
        rbBtn.textContent = "Rollback last push";
        rbBtn.addEventListener("click", function () { openRollbackPushModal(); });
        var rbX = document.createElement("button");
        rbX.type = "button";
        rbX.className = "rm-rollback-dismiss";
        rbX.textContent = "\u00d7";
        rbX.title = "Dismiss rollback banner";
        rbX.addEventListener("click", function () {
          lastPushedRollback = null;
          renderStagingUi();
        });
        rbBanner.appendChild(rbTxt);
        rbBanner.appendChild(rbBtn);
        rbBanner.appendChild(rbX);
      } else {
        rbBanner.hidden = true;
      }
    }

    // Draft Mode Ribbon
    var bar = document.getElementById("rm-draft-bar");
    if (!bar && app) {
      bar = document.createElement("div");
      bar.id = "rm-draft-bar";
      bar.className = "rm-draft-bar";
      bar.hidden = true;
      var anchorAfter = rbBanner || app.querySelector(".rm-top");
      if (anchorAfter && anchorAfter.nextSibling) {
        app.insertBefore(bar, anchorAfter.nextSibling);
      } else {
        app.insertBefore(bar, app.firstChild);
      }
    }
    if (bar) {
      bar.hidden = !stagingMode;
      if (stagingMode) {
        bar.innerHTML = "";
        var pill = document.createElement("span");
        pill.className = "rm-draft-pill" + (stagingViewMode === "live" ? " is-live-view" : "");
        pill.textContent = stagingViewMode === "live" ? "Live View" : "Draft Mode";
        bar.appendChild(pill);

        // Named Plan Switcher
        var sel = document.createElement("select");
        sel.id = "rm-draft-plan-sel";
        sel.className = "rm-draft-plan-sel";
        sel.title = "Switch active staging plan";
        for (var pi = 0; pi < st.plans.length; pi++) {
          var opt = document.createElement("option");
          opt.value = st.plans[pi].id;
          var pCoal = computeCoalescedPlan(st.plans[pi]);
          opt.textContent = st.plans[pi].name + (pCoal.taskOrder.length ? (" (" + pCoal.taskOrder.length + ")") : "");
          if (st.plans[pi].id === plan.id) { opt.selected = true; }
          sel.appendChild(opt);
        }
        sel.addEventListener("change", function () {
          st.activePlanId = sel.value;
          focusedBatchId = "";
          saveStagingStore();
          applyStagingProjection();
          render();
        });
        bar.appendChild(sel);

        function addDBtn(lbl, cls, fn, title, disabled, idAttr) {
          var b = document.createElement("button");
          b.type = "button";
          b.className = "rm-draft-btn" + (cls ? (" " + cls) : "");
          if (idAttr) { b.id = idAttr; }
          b.textContent = lbl;
          if (title) { b.title = title; }
          b.disabled = !!disabled || !!stagingBusy;
          b.addEventListener("click", function (ev) {
            ev.stopPropagation();
            fn();
          });
          bar.appendChild(b);
          return b;
        }

        addDBtn("Rename", "", function () { openPlanNameModal("rename"); }, "Rename current plan", false, "rm-draft-rename");
        addDBtn("+ Plan", "", function () { openPlanNameModal("create"); }, "Create a new named plan", false, "rm-draft-new");
        addDBtn(
          "Delete",
          "is-danger",
          function () { deleteActiveStagingPlan(); },
          st.plans.length > 1 ? "Delete current plan" : "Clear and reset current plan",
          st.plans.length <= 1 && !plan.batches.length,
          "rm-draft-delete"
        );

        // Simulated vs Live toggle
        var seg = document.createElement("div");
        seg.className = "rm-draft-seg";
        var bSim = document.createElement("button");
        bSim.type = "button";
        bSim.id = "rm-draft-view-staged";
        bSim.className = stagingViewMode === "staged" ? "on" : "";
        bSim.textContent = "Staged";
        bSim.addEventListener("click", function () { setStagingViewMode("staged"); });
        var bLive = document.createElement("button");
        bLive.type = "button";
        bLive.id = "rm-draft-view-live";
        bLive.className = stagingViewMode === "live" ? "on" : "";
        bLive.textContent = "Live";
        bLive.addEventListener("click", function () { setStagingViewMode("live"); });
        seg.appendChild(bSim);
        seg.appendChild(bLive);
        bar.appendChild(seg);

        addDBtn("\u21b6", "", undoDraftChange, "Silent local Undo (Ctrl+Z)", !getDraftUndoStack(plan).length, "rm-draft-undo");
        addDBtn("\u21b7", "", redoDraftChange, "Silent local Redo (Ctrl+Y)", !getDraftRedoStack(plan).length, "rm-draft-redo");

        var sumEl = document.createElement("span");
        sumEl.className = "rm-draft-summary";
        sumEl.id = "rm-draft-summary";
        sumEl.textContent = count
          ? (count + (count === 1 ? " task" : " tasks") + " \u00b7 " + coal.rawEditCount + " edits \u2192 " + count + " push" + (count === 1 ? "" : "es")
            + (coal.conflictCount ? (" \u00b7 \u26a0 " + coal.conflictCount + " conflict" + (coal.conflictCount === 1 ? "" : "s")) : ""))
          : "No staged changes yet";
        bar.appendChild(sumEl);

        var sp = document.createElement("span");
        sp.className = "rm-draft-spacer";
        bar.appendChild(sp);

        addDBtn("Review" + (count ? (" (" + count + ")") : ""), "", function () {
          stagingDrawerOpen = !stagingDrawerOpen;
          renderStagingUi();
        }, "Open staging review drawer", false, "rm-draft-review");
        addDBtn("Import", "", function () { openImportPlanModal(); }, "Import staging plan JSON", false, "rm-draft-import");
        addDBtn("Export", "", function () { exportActivePlanJson(); }, "Export current plan as JSON", false, "rm-draft-export");
        addDBtn(
          count ? ("Push " + count + (count === 1 ? " task" : " tasks")) : "Push",
          "is-primary",
          function () { openStagingPushModal(); },
          "Review conflicts and push coalesced updates to Phabricator",
          count === 0,
          "rm-draft-push"
        );
        addDBtn("Exit", "", toggleStagingMode, "Exit Draft Mode (plan remains saved in browser)");
      }
    }

    renderStagingDrawer(plan, coal);
  }

  function renderStagingDrawer(plan, coal) {
    var drawer = document.getElementById("rm-stage-drawer");
    if (!drawer && app) {
      drawer = document.createElement("aside");
      drawer.id = "rm-stage-drawer";
      drawer.className = "rm-stage-drawer";
      drawer.hidden = true;
      app.appendChild(drawer);
    }
    if (!drawer) { return; }
    if (!stagingMode || !stagingDrawerOpen) {
      drawer.hidden = true;
      if (app) { app.classList.remove("is-stage-drawer-open"); }
      return;
    }
    drawer.hidden = false;
    if (app) { app.classList.add("is-stage-drawer-open"); }
    drawer.innerHTML = "";

    var head = document.createElement("div");
    head.className = "rm-stage-drawer-head";
    var h3 = document.createElement("h3");
    h3.textContent = "Review: " + plan.name;
    var xBtn = document.createElement("button");
    xBtn.type = "button";
    xBtn.className = "rm-draft-btn";
    xBtn.textContent = "Close";
    xBtn.addEventListener("click", function () {
      stagingDrawerOpen = false;
      focusedBatchId = "";
      render();
    });
    head.appendChild(h3);
    head.appendChild(xBtn);
    drawer.appendChild(head);

    var body = document.createElement("div");
    body.className = "rm-stage-drawer-body";

    // Release load impact comparison (Live vs Staged)
    var liveCounts = {};
    var stagedCounts = {};
    var liveTList = (liveGraphSnap && liveGraphSnap.tasks) ? liveGraphSnap.tasks : [];
    var i;
    for (i = 0; i < liveTList.length; i++) {
      if (liveTList[i].isRoot || liveTList[i].locked || isDoneForPlan(liveTList[i])) { continue; }
      var lr = primaryRelease(liveTList[i]) || "No release";
      liveCounts[lr] = (liveCounts[lr] || 0) + 1;
    }
    var projRelSet = {};
    Object.keys(liveCounts).forEach(function (r) { projRelSet[r] = true; });
    for (i = 0; i < DATA.tasks.length; i++) {
      if (DATA.tasks[i].isRoot || DATA.tasks[i].locked || isDoneForPlan(DATA.tasks[i])) { continue; }
      var sr = primaryRelease(DATA.tasks[i]) || "No release";
      stagedCounts[sr] = (stagedCounts[sr] || 0) + 1;
      projRelSet[sr] = true;
    }
    var changedRels = Object.keys(projRelSet).filter(function (r) {
      return (liveCounts[r] || 0) !== (stagedCounts[r] || 0);
    }).sort(cmpRel);
    if (changedRels.length && stagingViewMode === "staged") {
      var imp = document.createElement("div");
      imp.className = "rm-stage-impact";
      var impT = document.createElement("div");
      impT.className = "rm-stage-impact-title";
      impT.textContent = "Open Task Release Impact";
      imp.appendChild(impT);
      for (i = 0; i < changedRels.length; i++) {
        var rName = changedRels[i];
        var beforeN = liveCounts[rName] || 0;
        var afterN = stagedCounts[rName] || 0;
        var diffN = afterN - beforeN;
        var rowDiv = document.createElement("div");
        rowDiv.className = "rm-stage-impact-row";
        var sL = document.createElement("span");
        sL.textContent = rName;
        var sR = document.createElement("span");
        sR.textContent = beforeN + " \u2192 " + afterN + " ";
        var dSp = document.createElement("span");
        dSp.className = diffN > 0 ? "rm-stage-delta-pos" : "rm-stage-delta-neg";
        dSp.textContent = "(" + (diffN > 0 ? "+" : "") + diffN + ")";
        sR.appendChild(dSp);
        rowDiv.appendChild(sL);
        rowDiv.appendChild(sR);
        imp.appendChild(rowDiv);
      }
      body.appendChild(imp);
    }

    if (!plan.batches.length || !coal.taskOrder.length && !plan.batches.some(function (b) { return b.items && Object.keys(b.items).length; })) {
      var emp = document.createElement("div");
      emp.className = "rm-stage-impact";
      emp.textContent = "Edit cards, drag between releases, run Select Mode bulk actions, or click Import to load a JSON plan.";
      body.appendChild(emp);
    } else {
      for (var bi = 0; bi < plan.batches.length; bi++) {
        (function (batch) {
          var keys = Object.keys(batch.items || {});
          if (!keys.length) { return; }
          var bBox = document.createElement("div");
          bBox.className = "rm-stage-batch" + (focusedBatchId === batch.id ? " is-focused" : "");

          var bHead = document.createElement("div");
          bHead.className = "rm-stage-batch-head";
          var bChk = document.createElement("input");
          bChk.type = "checkbox";
          bChk.checked = batch.enabled !== false;
          bChk.title = "Include/exclude this entire batch";
          bChk.addEventListener("change", function () {
            pushDraftUndoCheckpoint();
            batch.enabled = bChk.checked;
            saveStagingStore();
            applyStagingProjection();
            render();
          });
          var bTitle = document.createElement("span");
          bTitle.className = "rm-stage-batch-title";
          bTitle.textContent = batch.title + " (" + keys.length + ")";
          var bSrc = document.createElement("span");
          bSrc.className = "rm-stage-src-badge"
            + (batch.source === "ai" ? " is-ai" : (batch.source === "import" ? " is-import" : ""));
          bSrc.textContent = batch.source || "manual";
          var bFocus = document.createElement("button");
          bFocus.type = "button";
          bFocus.className = "rm-draft-btn";
          bFocus.textContent = focusedBatchId === batch.id ? "All" : "Focus";
          bFocus.title = "Spotlight only this batch on the board";
          bFocus.addEventListener("click", function () {
            focusedBatchId = (focusedBatchId === batch.id) ? "" : batch.id;
            render();
          });
          var bDel = document.createElement("button");
          bDel.type = "button";
          bDel.className = "rm-draft-btn is-danger";
          bDel.textContent = "\u00d7";
          bDel.title = "Discard this batch";
          bDel.addEventListener("click", function () {
            pushDraftUndoCheckpoint();
            var idxB = plan.batches.indexOf(batch);
            if (idxB !== -1) { plan.batches.splice(idxB, 1); }
            if (focusedBatchId === batch.id) { focusedBatchId = ""; }
            saveStagingStore();
            applyStagingProjection();
            render();
          });
          bHead.appendChild(bChk);
          bHead.appendChild(bTitle);
          bHead.appendChild(bSrc);
          bHead.appendChild(bFocus);
          bHead.appendChild(bDel);
          bBox.appendChild(bHead);

          if (batch.rationale) {
            var bNote = document.createElement("div");
            bNote.className = "rm-stage-batch-note";
            bNote.textContent = batch.rationale;
            bBox.appendChild(bNote);
          }

          for (var ki = 0; ki < keys.length; ki++) {
            (function (tKey, rec) {
              var lt = liveTaskById(rec.taskId);
              var row = document.createElement("div");
              row.className = "rm-stage-item";
              var iChk = document.createElement("input");
              iChk.type = "checkbox";
              iChk.checked = rec.enabled !== false;
              iChk.disabled = batch.enabled === false;
              iChk.addEventListener("change", function () {
                pushDraftUndoCheckpoint();
                rec.enabled = iChk.checked;
                saveStagingStore();
                applyStagingProjection();
                render();
              });
              var main = document.createElement("div");
              main.className = "rm-stage-item-main";
              var link = document.createElement("button");
              link.type = "button";
              link.className = "rm-stage-item-link";
              link.textContent = (rec.monogram || ("T" + rec.taskId)) + " " + (lt ? lt.title : "(not on board)");
              link.addEventListener("click", function () {
                var el = cardNode(rec.taskId);
                if (el && el.scrollIntoView) {
                  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
                  flashCard(rec.taskId);
                }
              });
              main.appendChild(link);

              var diffWrap = document.createElement("div");
              diffWrap.className = "rm-stage-diffs";
              var tmpEntry = { changes: rec.changes, conflicts: (coal.byTask[rec.taskId] && coal.byTask[rec.taskId].conflicts) || {} };
              var dChips = formatDiffSummaryChips(tmpEntry);
              for (var di = 0; di < dChips.length; di++) {
                var dc = document.createElement("span");
                dc.className = "rm-stage-diff-chip" + (dChips[di].conflict ? " is-conflict" : (dChips[di].cls ? (" " + dChips[di].cls) : ""));
                dc.textContent = (dChips[di].conflict ? "\u26a0 " : "") + dChips[di].text;
                diffWrap.appendChild(dc);
              }
              main.appendChild(diffWrap);

              if (rec.rationale) {
                var rat = document.createElement("div");
                rat.className = "rm-stage-item-rat";
                rat.textContent = rec.rationale;
                main.appendChild(rat);
              }

              var iDel = document.createElement("button");
              iDel.type = "button";
              iDel.className = "rm-tag-chip-x";
              iDel.textContent = "\u00d7";
              iDel.title = "Discard changes for " + (rec.monogram || ("T" + rec.taskId));
              iDel.addEventListener("click", function () {
                pushDraftUndoCheckpoint();
                delete batch.items[tKey];
                saveStagingStore();
                applyStagingProjection();
                render();
              });

              row.appendChild(iChk);
              row.appendChild(main);
              row.appendChild(iDel);
              bBox.appendChild(row);
            })(keys[ki], batch.items[keys[ki]]);
          }

          body.appendChild(bBox);
        })(plan.batches[bi]);
      }
    }
    drawer.appendChild(body);

    var foot = document.createElement("div");
    foot.className = "rm-stage-drawer-foot";
    var clrBtn = document.createElement("button");
    clrBtn.type = "button";
    clrBtn.className = "rm-draft-btn is-danger";
    clrBtn.textContent = "Discard all";
    clrBtn.disabled = !plan.batches.length;
    clrBtn.addEventListener("click", function () {
      pushDraftUndoCheckpoint();
      plan.batches = [];
      focusedBatchId = "";
      saveStagingStore();
      applyStagingProjection();
      render();
    });
    var pushBtn = document.createElement("button");
    pushBtn.type = "button";
    pushBtn.className = "rm-draft-btn is-primary";
    pushBtn.textContent = coal.taskOrder.length
      ? ("Push " + coal.taskOrder.length + (coal.taskOrder.length === 1 ? " task" : " tasks"))
      : "Nothing to push";
    pushBtn.disabled = !coal.taskOrder.length || !!stagingBusy;
    pushBtn.addEventListener("click", function () { openStagingPushModal(); });
    foot.appendChild(clrBtn);
    foot.appendChild(pushBtn);
    drawer.appendChild(foot);
  }

  function openPlanNameModal(mode) {
    var st = loadStagingStore();
    var cur = activeStagingPlan();
    var body = document.createElement("div");
    var lbl = document.createElement("label");
    lbl.textContent = "Plan name";
    var inp = document.createElement("input");
    inp.type = "text";
    inp.className = "rm-quick-search";
    inp.style.width = "100%";
    inp.value = mode === "rename" ? cur.name : defaultPlanName();
    body.appendChild(lbl);
    body.appendChild(inp);

    openModal(
      mode === "rename" ? "Rename Staging Plan" : "New Staging Plan",
      body,
      mode === "rename" ? "Rename" : "Create Plan",
      function () {
        var nm = String(inp.value || "").trim();
        if (!nm) { return "Enter a plan name."; }
        if (mode === "rename") {
          cur.name = nm;
          cur.updatedAt = new Date().toISOString();
        } else {
          var np = makeEmptyPlan(nm);
          st.plans.push(np);
          st.activePlanId = np.id;
          focusedBatchId = "";
        }
        saveStagingStore();
        applyStagingProjection();
        render();
        return null;
      }
    );
    window.setTimeout(function () { inp.focus(); inp.select(); }, 20);
  }

  function deleteActiveStagingPlan() {
    var st = loadStagingStore();
    var cur = activeStagingPlan();
    if (st.plans.length <= 1 && !cur.batches.length) { return; }
    var body = document.createElement("p");
    body.textContent = (st.plans.length > 1)
      ? ('Delete saved staging plan "' + cur.name + '"? This only removes local draft edits (nothing on Phabricator is affected).')
      : ('Clear and reset "' + cur.name + '"? This discards all local staged edits (nothing on Phabricator is affected).');
    openModal(
      st.plans.length > 1 ? "Delete Staging Plan?" : "Clear Staging Plan?",
      body,
      st.plans.length > 1 ? "Delete Plan" : "Clear Plan",
      function () {
        if (st.plans.length > 1) {
          st.plans = st.plans.filter(function (p) { return p.id !== cur.id; });
          st.activePlanId = st.plans[0].id;
        } else {
          var fresh = makeEmptyPlan(defaultPlanName());
          st.plans = [fresh];
          st.activePlanId = fresh.id;
        }
        focusedBatchId = "";
        saveStagingStore();
        applyStagingProjection();
        render();
        return null;
      }
    );
  }

  function buildPlanExportPayload(plan) {
    var outBatches = [];
    for (var bi = 0; bi < (plan.batches || []).length; bi++) {
      var b = plan.batches[bi];
      var itemsOut = [];
      var keys = Object.keys(b.items || {});
      for (var ki = 0; ki < keys.length; ki++) {
        var rec = b.items[keys[ki]];
        if (!rec || !rec.changes) { continue; }
        var chOut = {};
        if (rec.changes.release) { chOut.release = rec.changes.release.to; }
        if (rec.changes.priority) { chOut.priority = rec.changes.priority.to.keyword; }
        if (rec.changes.status) { chOut.status = rec.changes.status.to.value; }
        if (rec.changes.owner) { chOut.owner = rec.changes.owner.to.username || null; }
        if (rec.changes.column) { chOut.column = rec.changes.column.to.name || rec.changes.column.to.phid; }
        if (rec.changes.days) { chOut.days = rec.changes.days.to; }
        if (rec.changes.parentId) { chOut.parentId = rec.changes.parentId.to; }
        if (rec.changes.tags) {
          var fT = rec.changes.tags.from || [];
          var tT = rec.changes.tags.to || [];
          var tAdd = tT.filter(function (x) { return fT.indexOf(x) === -1; });
          var tRem = fT.filter(function (x) { return tT.indexOf(x) === -1; });
          if (tAdd.length) { chOut.tagsAdd = tAdd; }
          if (tRem.length) { chOut.tagsRemove = tRem; }
        }
        if (Object.keys(chOut).length) {
          itemsOut.push({
            taskId: Number(rec.taskId),
            monogram: rec.monogram || ("T" + rec.taskId),
            enabled: rec.enabled !== false,
            rationale: rec.rationale || "",
            changes: chOut
          });
        }
      }
      if (itemsOut.length) {
        outBatches.push({
          id: b.id,
          title: b.title,
          source: b.source || "manual",
          rationale: b.rationale || "",
          enabled: b.enabled !== false,
          items: itemsOut
        });
      }
    }
    return {
      schemaVersion: 1,
      planName: plan.name,
      boardType: isWorkboard() ? "workboard" : "task",
      boardId: isWorkboard() ? Number(DATA.projectId || 0) : Number(DATA.rootId || 0),
      exportedAt: new Date().toISOString(),
      batches: outBatches,
      creates: []
    };
  }

  function exportActivePlanJson() {
    var plan = activeStagingPlan();
    var jsonStr = JSON.stringify(buildPlanExportPayload(plan), null, 2);
    window.__rmLastExportedPlanJson = jsonStr;
    try {
      var blob = new Blob([jsonStr], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = plan.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".roadmap-plan.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (err) {
      // Fallback for restricted environments.
    }
    ping('Exported "' + plan.name + '" JSON');
  }

  function importStagingPlanJsonText(rawText, asNewPlan) {
    var parsed;
    try {
      parsed = JSON.parse(String(rawText || ""));
    } catch (err) {
      return { error: "Invalid JSON: " + err.message };
    }
    if (!parsed || !Array.isArray(parsed.batches)) {
      return { error: "Plan JSON must include a batches[] array." };
    }
    if (!liveGraphSnap) { snapshotLiveGraph(); }
    var st = loadStagingStore();
    var targetPlan;
    if (asNewPlan) {
      targetPlan = makeEmptyPlan(parsed.planName || "Imported Plan");
      st.plans.push(targetPlan);
      st.activePlanId = targetPlan.id;
    } else {
      targetPlan = activeStagingPlan();
      pushDraftUndoCheckpoint();
    }
    var importedTasks = 0;
    var skippedTasks = 0;
    for (var bi = 0; bi < parsed.batches.length; bi++) {
      var srcB = parsed.batches[bi];
      if (!srcB || !Array.isArray(srcB.items)) { continue; }
      var newBatch = {
        id: String(srcB.id || ("batch-" + (bi + 1) + "-" + Date.now().toString(36))),
        title: String(srcB.title || ("Batch " + (bi + 1))),
        source: String(srcB.source || "import"),
        rationale: String(srcB.rationale || ""),
        enabled: srcB.enabled !== false,
        items: {}
      };
      for (var ii = 0; ii < srcB.items.length; ii++) {
        var it = srcB.items[ii];
        if (!it || !it.changes) { continue; }
        var tid = Number(it.taskId || String(it.monogram || "").replace(/^T/i, ""));
        var lt = liveTaskById(tid);
        if (!lt || lt.locked) {
          skippedTasks++;
          continue;
        }
        var ch = it.changes;
        var meta = { rationale: String(it.rationale || "") };
        if (Object.prototype.hasOwnProperty.call(ch, "release")) {
          recordStagedField(newBatch, tid, "release", String(ch.release || ""), meta);
        }
        if (Object.prototype.hasOwnProperty.call(ch, "priority") && ch.priority !== null && ch.priority !== "") {
          recordStagedField(newBatch, tid, "priority", resolvePriorityObj(ch.priority), meta);
        }
        if (Object.prototype.hasOwnProperty.call(ch, "status") && ch.status) {
          recordStagedField(newBatch, tid, "status", resolveStatusObj(ch.status), meta);
        }
        if (Object.prototype.hasOwnProperty.call(ch, "owner")) {
          recordStagedField(newBatch, tid, "owner", resolveOwnerObj(ch.owner), meta);
        }
        if (Object.prototype.hasOwnProperty.call(ch, "column") && ch.column) {
          recordStagedField(newBatch, tid, "column", resolveColumnObj(ch.column), meta);
        }
        if (Object.prototype.hasOwnProperty.call(ch, "days")) {
          var dv = (ch.days === null || ch.days === "" || ch.days === undefined) ? null : Number(ch.days);
          recordStagedField(newBatch, tid, "days", dv, meta);
        }
        if (Object.prototype.hasOwnProperty.call(ch, "parentId")) {
          recordStagedField(newBatch, tid, "parentId", Number(ch.parentId || 0), meta);
        }
        if (Array.isArray(ch.tagsAdd) || Array.isArray(ch.tagsRemove)) {
          var curT = (lt.tags || []).slice();
          var tRem = Array.isArray(ch.tagsRemove) ? ch.tagsRemove : [];
          var tAdd = Array.isArray(ch.tagsAdd) ? ch.tagsAdd : [];
          var tMap = {};
          var k;
          for (k = 0; k < tRem.length; k++) {
            var rx = curT.indexOf(tRem[k]);
            if (rx !== -1) { curT.splice(rx, 1); }
            var rph = tagPhidForName(tRem[k]);
            if (rph) { tMap[tRem[k]] = rph; }
          }
          for (k = 0; k < tAdd.length; k++) {
            if (curT.indexOf(tAdd[k]) === -1) { curT.push(tAdd[k]); }
            var aph = tagPhidForName(tAdd[k]);
            if (aph) { tMap[tAdd[k]] = aph; }
          }
          curT.sort(cmpRel);
          recordStagedField(newBatch, tid, "tags", curT, Object.assign({
            tagPhids: tMap,
            tagsAddNames: tAdd,
            tagsRemoveNames: tRem
          }, meta));
        }
        if (newBatch.items[String(tid)]) {
          if (it.enabled === false) { newBatch.items[String(tid)].enabled = false; }
          importedTasks++;
        }
      }
      if (Object.keys(newBatch.items).length) {
        targetPlan.batches.push(newBatch);
      }
    }
    targetPlan.updatedAt = new Date().toISOString();
    stagingMode = true;
    stagingViewMode = "staged";
    stagingDrawerOpen = true;
    saveStagingStore();
    applyStagingProjection();
    render();
    var createsSkipped = Array.isArray(parsed.creates) ? parsed.creates.length : 0;
    var note = "Imported " + importedTasks + (importedTasks === 1 ? " task" : " tasks") + ' into "' + targetPlan.name + '"';
    if (skippedTasks) { note += " (" + skippedTasks + " not on board)"; }
    if (createsSkipped) { note += " (" + createsSkipped + " new-task creates deferred to v2)"; }
    ping(note);
    return { ok: true, importedTasks: importedTasks, skippedTasks: skippedTasks };
  }

  function openImportPlanModal() {
    var body = document.createElement("div");
    var fileRow = document.createElement("div");
    fileRow.style.marginBottom = "8px";
    var fileInp = document.createElement("input");
    fileInp.type = "file";
    fileInp.accept = ".json,application/json";
    fileRow.appendChild(fileInp);
    body.appendChild(fileRow);

    var ta = document.createElement("textarea");
    ta.id = "rm-import-plan-json";
    ta.className = "rm-plan-textarea";
    ta.placeholder = 'Paste Staging Plan JSON here (or pick a .json file above)\u2026\n{\n  "schemaVersion": 1,\n  "planName": "2.112 Cleanup",\n  "batches": [{ "title": "Priority triage", "items": [{ "taskId": 42, "changes": { "priority": "normal" } }] }]\n}';
    body.appendChild(ta);

    var modeRow = document.createElement("label");
    modeRow.style.cssText = "display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;cursor:pointer;";
    var newChk = document.createElement("input");
    newChk.type = "checkbox";
    newChk.checked = true;
    modeRow.appendChild(newChk);
    modeRow.appendChild(document.createTextNode("Create as a new named plan (uncheck to append batches to current plan)"));
    body.appendChild(modeRow);

    fileInp.addEventListener("change", function () {
      var f = fileInp.files && fileInp.files[0];
      if (!f) { return; }
      var reader = new FileReader();
      reader.onload = function () {
        ta.value = String(reader.result || "");
      };
      reader.readAsText(f);
    });

    openModal("Import Staging Plan JSON", body, "Import Plan", function () {
      var res = importStagingPlanJsonText(ta.value, newChk.checked);
      if (res && res.error) {
        return res.error;
      }
      return null;
    });
    window.setTimeout(function () { ta.focus(); }, 20);
  }

  function fieldLabelText(field, val) {
    if (field === "release") { return val || "No release"; }
    if (field === "priority") { return val ? val.name : "?"; }
    if (field === "status") { return val ? val.name : "?"; }
    if (field === "owner") { return (val && val.username) ? ("@" + val.username) : "Unassigned"; }
    if (field === "column") { return (val && val.name) ? val.name : "?"; }
    if (field === "days") { return val !== null && val !== undefined ? formatEffort(val) : "None"; }
    if (field === "parentId") { return val ? ("T" + val) : "Top level"; }
    if (field === "tags") { return Array.isArray(val) ? (val.join(", ") || "(none)") : "(none)"; }
    return String(val);
  }

  function buildCommitAndInverseItem(tid, entry, conflictChoices) {
    var lt = liveTaskById(tid);
    if (!lt) { return null; }
    var commitItem = { taskId: Number(tid), taskPhid: lt.phid || "" };
    var inverseItem = { taskId: Number(tid), taskPhid: lt.phid || "" };
    var touched = 0;
    var fields = Object.keys(entry.changes || {});
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var cKey = tid + ":" + f;
      if (entry.conflicts && entry.conflicts[f] && conflictChoices && conflictChoices[cKey] === "keep_live") {
        continue;
      }
      var ch = entry.changes[f];
      var liveVal = liveFieldValue(lt, f);
      if (f === "release") {
        commitItem.release = ch.to || "";
        inverseItem.release = liveVal || "";
        touched++;
      } else if (f === "priority") {
        commitItem.priority = ch.to.keyword;
        inverseItem.priority = liveVal.keyword;
        touched++;
      } else if (f === "status") {
        commitItem.status = ch.to.value;
        inverseItem.status = liveVal.value;
        touched++;
      } else if (f === "owner") {
        commitItem.ownerPHID = ch.to.phid || null;
        inverseItem.ownerPHID = liveVal.phid || null;
        touched++;
      } else if (f === "column") {
        commitItem.columnPHID = ch.to.phid;
        if (liveVal && liveVal.phid) { inverseItem.columnPHID = liveVal.phid; }
        touched++;
      } else if (f === "days") {
        commitItem.days = ch.to;
        inverseItem.days = liveVal;
        touched++;
      } else if (f === "parentId") {
        commitItem.parentId = Number(ch.to || 0);
        inverseItem.parentId = Number(liveVal || 0);
        touched++;
      } else if (f === "tags") {
        var curT = Array.isArray(liveVal) ? liveVal : [];
        var nxtT = Array.isArray(ch.to) ? ch.to : [];
        var addP = [];
        var remP = [];
        var k;
        for (k = 0; k < nxtT.length; k++) {
          if (curT.indexOf(nxtT[k]) === -1) {
            var ap = (ch.tagPhids && ch.tagPhids[nxtT[k]]) || tagPhidForName(nxtT[k]);
            if (ap) { addP.push(ap); }
          }
        }
        for (k = 0; k < curT.length; k++) {
          if (nxtT.indexOf(curT[k]) === -1) {
            var rp = (ch.tagPhids && ch.tagPhids[curT[k]]) || tagPhidForName(curT[k]);
            if (rp) { remP.push(rp); }
          }
        }
        if (addP.length || remP.length) {
          commitItem.tagsAdd = addP;
          commitItem.tagsRemove = remP;
          inverseItem.tagsAdd = remP;
          inverseItem.tagsRemove = addP;
          touched++;
        }
      }
    }
    return touched > 0 ? { commitItem: commitItem, inverseItem: inverseItem } : null;
  }

  function openStagingPushModal() {
    var plan = activeStagingPlan();
    var coal = computeCoalescedPlan(plan);
    if (!coal.taskOrder.length || stagingBusy) { return; }

    var conflictChoices = {};
    var body = document.createElement("div");
    body.className = "rm-confirm-body";
    var lead = document.createElement("p");
    lead.textContent = 'Push "' + plan.name + '": ' + coal.taskOrder.length
      + (coal.taskOrder.length === 1 ? " task" : " tasks")
      + " (" + coal.rawEditCount + " edits coalesced into " + coal.taskOrder.length
      + " single Phabricator " + (coal.taskOrder.length === 1 ? "notification" : "notifications") + ").";
    body.appendChild(lead);

    if (coal.skippedMatchCount > 0) {
      var sk = document.createElement("div");
      sk.className = "rm-confirm-tip";
      sk.textContent = coal.skippedMatchCount + " staged " + (coal.skippedMatchCount === 1 ? "change already matches" : "changes already match") + " live Phabricator and will be skipped silently.";
      body.appendChild(sk);
    }

    if (coal.conflictCount > 0) {
      var cw = document.createElement("div");
      cw.style.cssText = "color:#b91c1c;font-weight:700;font-size:12px;margin-top:8px;";
      cw.textContent = "\u26a0 " + coal.conflictCount + " live " + (coal.conflictCount === 1 ? "conflict detected" : "conflicts detected") + " (changed on Phabricator since staged):";
      body.appendChild(cw);

      var clist = document.createElement("div");
      clist.className = "rm-conflict-list";
      for (var ci = 0; ci < coal.taskOrder.length; ci++) {
        var tid = coal.taskOrder[ci];
        var entry = coal.byTask[tid];
        var cfks = Object.keys(entry.conflicts || {});
        for (var fi = 0; fi < cfks.length; fi++) {
          (function (taskId, mono, fName, cObj) {
            var cKey = taskId + ":" + fName;
            conflictChoices[cKey] = "keep_live";
            var crow = document.createElement("div");
            crow.className = "rm-conflict-row";
            var desc = document.createElement("div");
            desc.textContent = mono + " \u00b7 " + fName + ": expected "
              + fieldLabelText(fName, cObj.expectedFrom)
              + ", live is now " + fieldLabelText(fName, cObj.currentLive)
              + " (staged: " + fieldLabelText(fName, cObj.stagedTo) + ")";
            crow.appendChild(desc);

            var r1 = document.createElement("label");
            var i1 = document.createElement("input");
            i1.type = "radio";
            i1.name = "rm-conf-" + cKey;
            i1.checked = true;
            i1.addEventListener("change", function () { conflictChoices[cKey] = "keep_live"; });
            r1.appendChild(i1);
            r1.appendChild(document.createTextNode("Keep Live"));

            var r2 = document.createElement("label");
            var i2 = document.createElement("input");
            i2.type = "radio";
            i2.name = "rm-conf-" + cKey;
            i2.addEventListener("change", function () { conflictChoices[cKey] = "overwrite"; });
            r2.appendChild(i2);
            r2.appendChild(document.createTextNode("Overwrite with Staged"));

            crow.appendChild(r1);
            crow.appendChild(r2);
            clist.appendChild(crow);
          })(tid, entry.monogram, cfks[fi], entry.conflicts[cfks[fi]]);
        }
      }
      body.appendChild(clist);
    } else {
      var listEl = document.createElement("div");
      listEl.className = "rm-confirm-list";
      var monos = coal.taskOrder.slice(0, 10).map(function (id) { return coal.byTask[id].monogram; });
      listEl.textContent = monos.join(", ") + (coal.taskOrder.length > 10 ? (" and " + (coal.taskOrder.length - 10) + " more") : "");
      body.appendChild(listEl);
    }

    var tip = document.createElement("div");
    tip.className = "rm-confirm-tip";
    tip.textContent = "Subscribers will be notified once per modified task. A distinct amber Rollback banner will remain available after push.";
    body.appendChild(tip);

    openModal(
      'Push "' + plan.name + '"?',
      body,
      "Push " + coal.taskOrder.length + (coal.taskOrder.length === 1 ? " task" : " tasks"),
      function () {
        var commitItems = [];
        var inverseItems = [];
        for (var i = 0; i < coal.taskOrder.length; i++) {
          var id = coal.taskOrder[i];
          var built = buildCommitAndInverseItem(id, coal.byTask[id], conflictChoices);
          if (built) {
            commitItems.push(built.commitItem);
            inverseItems.push(built.inverseItem);
          }
        }
        if (!commitItems.length) {
          ping("All conflicted changes kept as Live \u2014 nothing to push.");
          return null;
        }
        stagingBusy = true;
        renderStagingUi();
        ping("Pushing " + commitItems.length + (commitItems.length === 1 ? " coalesced task" : " coalesced tasks") + " to Phabricator\u2026", true);

        var pushedPlanName = plan.name;
        var prevBatchesSnap = cloneJson(plan.batches);
        var prevRollbackSnap = lastPushedRollback;
        var pushedIdsSet = {};
        for (var p = 0; p < commitItems.length; p++) {
          pushedIdsSet[String(commitItems[p].taskId)] = true;
        }
        write({
          action: "commitBatch",
          items: commitItems
        }, function () {
          stagingBusy = false;
          plan.batches = prevBatchesSnap;
          lastPushedRollback = prevRollbackSnap;
          saveStagingStore();
          applyStagingProjection();
          render();
        });
        // Optimistically clear pushed items & record rollback banner once write dispatches
        lastPushedRollback = {
          planName: pushedPlanName,
          pushedAt: new Date().toISOString(),
          items: inverseItems
        };
        for (var bi = 0; bi < plan.batches.length; bi++) {
          if (plan.batches[bi].enabled === false) { continue; }
          var bItems = plan.batches[bi].items || {};
          Object.keys(bItems).forEach(function (k) {
            if (bItems[k].enabled !== false && pushedIdsSet[k]) {
              delete bItems[k];
            }
          });
        }
        plan.batches = plan.batches.filter(function (b) { return Object.keys(b.items || {}).length > 0; });
        plan.undoStack = [];
        plan.redoStack = [];
        focusedBatchId = "";
        stagingBusy = false;
        saveStagingStore();
        applyStagingProjection();
        render();
        return null;
      }
    );
  }

  function openRollbackPushModal() {
    if (!lastPushedRollback || !lastPushedRollback.items || !lastPushedRollback.items.length || stagingBusy) {
      return;
    }
    var rb = lastPushedRollback;
    var body = document.createElement("div");
    body.className = "rm-confirm-body";
    var lead = document.createElement("p");
    lead.textContent = 'Revert all ' + rb.items.length
      + (rb.items.length === 1 ? " task" : " tasks")
      + ' from pushed plan "' + rb.planName + '" back to their pre-push Phabricator values?';
    body.appendChild(lead);

    var warn = document.createElement("div");
    warn.className = "rm-confirm-tip";
    warn.style.color = "#b45309";
    warn.textContent = "Note: Phabricator notifications from the original push were already sent; rolling back will send one revert update per task.";
    body.appendChild(warn);

    openModal(
      'Rollback "' + rb.planName + '"?',
      body,
      "Rollback " + rb.items.length + (rb.items.length === 1 ? " task" : " tasks"),
      function () {
        stagingBusy = true;
        var itemsToRevert = rb.items.slice();
        lastPushedRollback = null;
        renderStagingUi();
        ping("Rolling back " + itemsToRevert.length + (itemsToRevert.length === 1 ? " task" : " tasks") + "\u2026", true);
        write({
          action: "commitBatch",
          items: itemsToRevert
        }, function () {
          stagingBusy = false;
          lastPushedRollback = rb;
          renderStagingUi();
        });
        stagingBusy = false;
        return null;
      }
    );
  }
  //</edit>

  function openPanel(task) {
    panel.hidden = false;
    if (task.locked) {
      panel.innerHTML = "";
      var lockedTitle = document.createElement("h2");
      lockedTitle.textContent = (task.monogram || "") + " LOCKED";
      panel.appendChild(lockedTitle);
      panel.appendChild(row("Access", "You cannot see this task."));
      return;
    }
    var blocked = openSubtasks(task);
    var names = [];
    var i;
    for (i = 0; i < blocked.length; i++) {
      names.push(blocked[i].monogram);
    }
    panel.innerHTML = "";
    var h = document.createElement("h2");
    var link = document.createElement("a");
    link.href = task.uri;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = task.monogram + " " + task.title;
    h.appendChild(link);
    panel.appendChild(h);
    panel.appendChild(row("Status", task.statusName));
    panel.appendChild(row("Priority", task.priority || "—"));
    panel.appendChild(row("Owner", task.owner || "Unassigned"));
    panel.appendChild(row("Points", task.points ? String(task.points) : "—"));
    panel.appendChild(row(daysLabel(), task.fibonacci ? String(task.fibonacci) : "—"));
    panel.appendChild(row("Deadline", task.due || "No deadline field"));
    if (task.dateModified) {
      var ageDays = Math.max(0, Math.floor((Date.now() / 1000 - Number(task.dateModified)) / 86400));
      var ageLabel = ageDays === 0 ? "today" : (ageDays === 1 ? "1 day ago" : (ageDays + " days ago"));
      panel.appendChild(row("Last updated", formatUtcDay(task.dateModified) + " (" + ageLabel + ")"));
    }
    if (task.hasRoadmap) {
      var rmSources = Array.isArray(task.roadmapSources) ? task.roadmapSources : [];
      var rmNote = "This task is marked as a roadmap. Its subtasks are on this board.";
      if (rmSources.indexOf("pin") !== -1 && rmSources.indexOf("trigger") === -1 && rmSources.indexOf("tag") === -1) {
        rmNote = "This task is pinned as a roadmap in your Chrome extension. Its subtasks are on this board.";
      } else if (rmSources.indexOf("tag") !== -1 && rmSources.indexOf("trigger") === -1) {
        rmNote = "This task is marked as a roadmap via a Roadmap Tag. Its subtasks are on this board.";
      }
      panel.appendChild(row("Nested roadmap", rmNote));
    }
    if (task.columnName) {
      panel.appendChild(row("Workboard column", task.columnName));
    }
    if (task.tags && task.tags.length) {
      panel.appendChild(row("Tags", task.tags.join(", ")));
    }
    panel.appendChild(row("Release", (task.releases || []).join(", ") || "No release"));
    panel.appendChild(linkRow("Blocked by", blocked));
    if (task.externalParents && task.externalParents.length) {
      panel.appendChild(linkRow("External parents", task.externalParents));
    }
    if (task.externalSubtasks && task.externalSubtasks.length) {
      panel.appendChild(linkRow("External subtasks", task.externalSubtasks));
    }
    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", function () {
      panel.hidden = true;
    });
    panel.appendChild(close);
  }

  function structuralParent(task) {
    var ids = task.parentIds || [];
    var i;
    var parent;
    for (i = 0; i < ids.length; i++) {
      parent = taskById(ids[i]);
      if (parent && !parent.isRoot) {
        return parent;
      }
    }
    return null;
  }

  function ancestorChain(task) {
    var chain = [task];
    var current = task;
    var guard = 0;
    var seen = {};
    while (current && guard < 12) {
      guard++;
      if (seen[current.id]) {
        break;
      }
      seen[current.id] = true;
      var parent = structuralParent(current);
      if (!parent) {
        break;
      }
      chain.unshift(parent);
      current = parent;
    }
    return chain;
  }

  function samePlace(a, b) {
    return (primaryRelease(a) || "") === (primaryRelease(b) || "");
  }

  function otherReleaseChildren(task) {
    var ids = task.subtaskIds || [];
    var out = [];
    var i;
    var child;
    for (i = 0; i < ids.length; i++) {
      child = taskById(ids[i]);
      if (!child || child.isRoot || samePlace(child, task)) {
        continue;
      }
      out.push(child);
    }
    out.sort(byReleaseThenNumber);
    return out;
  }

  function byReleaseThenNumber(a, b) {
    var rel = cmpRel(primaryRelease(a) || "", primaryRelease(b) || "");
    if (rel) {
      return rel;
    }
    return a.id - b.id;
  }

  function crumbParts(task) {
    var parent = structuralParent(task);
    var parents = [];
    var chain;
    if (parent && !samePlace(parent, task)) {
      chain = ancestorChain(task);
      parents = chain.slice(0, chain.length - 1);
    }
    var children = otherReleaseChildren(task);
    if (!parents.length && !children.length) {
      return null;
    }
    return {parents: parents, self: task, children: children};
  }

  function crumbSep(text) {
    var mark = document.createElement("span");
    mark.className = "rm-crumb-sep";
    mark.textContent = text;
    return mark;
  }

  function crumbEl(parts) {
    var row = document.createElement("div");
    row.className = "rm-crumb";
    var i;
    // Prerequisite (subtask/blocker) -> [This task] -> Dependent (parent/blocked)
    // Matches the left-to-right blocking arrow flow.
    for (i = 0; i < parts.children.length; i++) {
      if (i) {
        row.appendChild(crumbSep(","));
      }
      row.appendChild(crumbJump(parts.children[i]));
    }
    if (parts.children.length) {
      row.appendChild(crumbSep("\u2192"));
    }
    row.appendChild(crumbHere(parts.self));
    var deps = (parts.parents || []).slice().reverse();
    for (i = 0; i < deps.length; i++) {
      row.appendChild(crumbSep("\u2192"));
      row.appendChild(crumbJump(deps[i]));
    }
    return row;
  }

  function crumbHere(task) {
    var mark = document.createElement("strong");
    mark.className = "rm-crumb-here";
    mark.textContent = task.monogram;
    mark.title = "This tile";
    return mark;
  }

  function crumbJump(task) {
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = task.monogram;
    button.title = task.monogram + " " + task.title;
    button.addEventListener("click", focusClick(task.id));
    return button;
  }

  function focusClick(id) {
    return function (event) {
      event.stopPropagation();
      focusTask(id);
    };
  }

  function revealTaskPath(task) {
    if (!task) {
      return false;
    }
    var changed = false;
    var rel = primaryRelease(task) || "";
    if (collapsedColumns[rel]) {
      delete collapsedColumns[rel];
      changed = true;
    }
    if (isDoneForPlan(task) && openOnly[rel]) {
      delete openOnly[rel];
      changed = true;
    }
    var parent = sameReleaseParent(task);
    var guard = 0;
    while (parent && guard < 12) {
      guard++;
      if (collapsedNodes[parent.id]) {
        delete collapsedNodes[parent.id];
        changed = true;
      }
      parent = sameReleaseParent(parent);
    }
    return changed;
  }

  function focusTask(id) {
    var task = taskById(id);
    if (!task) {
      return;
    }
    var changed = revealTaskPath(task);
    var alreadyRendered = !!cardNode(id);
    if (isWorkboard() && !alreadyRendered) {
      // If card was beyond the 50-card progressive cap in its column, expand that column's cap
      var relKey = primaryRelease(task) || "";
      columnRenderLimit[relKey] = 9999;
      changed = true;
    }
    if (changed || !alreadyRendered) {
      persistFolds();
      render();
      window.setTimeout(function () {
        flashCard(id);
      }, 60);
    } else {
      flashCard(id);
    }
  }

  function scrollToFirstFilterMatch() {
    var first = board.querySelector(".rm-card.is-match");
    if (first) {
      revealCard(first);
    }
  }

  function flashCard(id) {
    var card = cardNode(id);
    if (!card) {
      return;
    }
    revealCard(card);
    if (card.className.indexOf("rm-flash") === -1) {
      card.className += " rm-flash";
    }
    window.setTimeout(function () {
      card.className = card.className.replace(" rm-flash", "");
    }, 1050);
  }

  function revealCard(card) {
    var scroller = document.querySelector(".rm-scroll");
    if (isWorkboard()) {
      var colNest = closestEl(card, ".rm-col-nest");
      if (colNest) {
        var nr = colNest.getBoundingClientRect();
        var cr = card.getBoundingClientRect();
        if (cr.top < nr.top + 8 || cr.bottom > nr.bottom - 8) {
          colNest.scrollTo({
            top: Math.max(0, colNest.scrollTop + (cr.top - nr.top) - 48),
            behavior: "smooth"
          });
        }
      }
      if (scroller) {
        var sb = scroller.getBoundingClientRect();
        var cb = card.getBoundingClientRect();
        var padX = 12;
        var dLeft = 0;
        if (cb.right > sb.right - padX) {
          dLeft = cb.right - (sb.right - padX);
        }
        if (cb.left - dLeft < sb.left + padX) {
          dLeft = cb.left - (sb.left + padX);
        }
        if (dLeft !== 0) {
          var nextL = Math.max(0, Math.min(Math.max(0, scroller.scrollWidth - scroller.clientWidth), scroller.scrollLeft + dLeft));
          scroller.scrollTo({left: nextL, behavior: "smooth"});
        }
      }
      window.setTimeout(drawLines, 380);
      return;
    }
    if (!scroller) {
      card.scrollIntoView({behavior: "smooth", block: "center", inline: "center"});
      return;
    }
    var scrollerBox = scroller.getBoundingClientRect();
    var cardBox = card.getBoundingClientRect();
    var column = closestEl(card, ".rm-col");
    var head = column ? column.querySelector(".rm-col-head") : null;
    var headH = head ? head.getBoundingClientRect().height : 0;
    var pad = 12;
    var topLimit = scrollerBox.top + headH + pad;
    var bottomLimit = scrollerBox.bottom - pad;
    var leftLimit = scrollerBox.left + pad;
    var rightLimit = scrollerBox.right - pad;
    var deltaTop = 0;
    var deltaLeft = 0;
    if (cardBox.bottom > bottomLimit) {
      deltaTop = cardBox.bottom - bottomLimit;
    }
    if (cardBox.top - deltaTop < topLimit) {
      deltaTop = cardBox.top - topLimit;
    }
    if (cardBox.right > rightLimit) {
      deltaLeft = cardBox.right - rightLimit;
    }
    if (cardBox.left - deltaLeft < leftLimit) {
      deltaLeft = cardBox.left - leftLimit;
    }
    var nextTop = scroller.scrollTop + deltaTop;
    var nextLeft = scroller.scrollLeft + deltaLeft;
    var maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    var maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    if (nextTop < 0) {
      nextTop = 0;
    }
    if (nextLeft < 0) {
      nextLeft = 0;
    }
    if (nextTop > maxTop) {
      nextTop = maxTop;
    }
    if (nextLeft > maxLeft) {
      nextLeft = maxLeft;
    }
    scroller.scrollTo({top: nextTop, left: nextLeft, behavior: "smooth"});
  }

  function applyEditFocus() {
    var raw = null;
    try {
      raw = sessionStorage.getItem(editKey());
      sessionStorage.removeItem(editKey());
    } catch (error) {
      return 0;
    }
    if (!raw) {
      return 0;
    }
    var pending = JSON.parse(raw);
    var task = taskById(pending.id);
    if (!task) {
      return 0;
    }
    var now = primaryRelease(task) || "";
    if (pending.from !== "__new__" && now === (pending.from || "")) {
      return 0;
    }
    delete collapsedColumns[now];
    var parent = sameReleaseParent(task);
    var guard = 0;
    while (parent && guard < 12) {
      guard++;
      delete collapsedNodes[parent.id];
      parent = sameReleaseParent(parent);
    }
    persistFolds();
    return task.id;
  }

  function taskLink(task) {
    var link = document.createElement("a");
    link.className = "rm-id rm-idlink";
    link.href = task.uri;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = task.monogram;
    link.addEventListener("click", function (event) {
      event.stopPropagation();
    });
    return link;
  }

  function linkRow(label, tasks) {
    var wrap = document.createElement("div");
    var dt = document.createElement("div");
    dt.className = "rm-kicker";
    dt.textContent = label;
    var dd = document.createElement("div");
    if (!tasks.length) {
      dd.textContent = "—";
    }
    var i;
    for (i = 0; i < tasks.length; i++) {
      if (i) {
        dd.appendChild(document.createTextNode(", "));
      }
      dd.appendChild(taskLink(tasks[i]));
    }
    wrap.appendChild(dt);
    wrap.appendChild(dd);
    return wrap;
  }

  function hiddenByOpenFilter(task) {
    var key = primaryRelease(task) || "";
    return !!openOnly[key] && isDoneForPlan(task);
  }

  function columnLevels(tasks) {
    var ids = {};
    var i;
    for (i = 0; i < tasks.length; i++) {
      ids[tasks[i].id] = true;
    }
    var max = 1;
    for (i = 0; i < tasks.length; i++) {
      var depth = 1;
      var current = tasks[i];
      var seen = {};
      var visible = true;
      if (current) { seen[current.id] = true; }
      var guard = 0;
      while (current && guard < 20) {
        guard++;
        var parentId = parentIn(current, ids);
        if (!parentId || seen[parentId]) {
          break;
        }
        if (collapsedNodes[parentId]) {
          visible = false;
          break;
        }
        seen[parentId] = true;
        depth++;
        current = taskById(parentId);
      }
      if (visible && depth > max) {
        max = depth;
      }
    }
    return max;
  }

  function nextReleaseName() {
    var current = currentReleases();
    if (!current.length) {
      return null;
    }
    var edge = current[current.length - 1];
    var names = releaseNames();
    var i;
    for (i = 0; i < names.length; i++) {
      if (cmpRel(names[i], edge) > 0) {
        return names[i];
      }
    }
    return null;
  }

  function animateKnownNests() {
    var nests = board.querySelectorAll(".rm-nest");
    var i;
    var nest;
    var key;
    var closed;
    for (i = 0; i < nests.length; i++) {
      nest = nests[i];
      key = nest.getAttribute("data-fold") || "";
      if (key.indexOf("col:") === 0) {
        var colKey = key.substring(4);
        closed = !!collapsedColumns[colKey] && !filterOpenColumns[colKey];
      } else if (key.indexOf("task:") === 0) {
        var taskKey = parseInt(key.substring(5), 10);
        closed = !!collapsedNodes[taskKey] && !filterOpenAncestors[taskKey];
      } else {
        continue;
      }
      if ((nest.className.indexOf("is-closed") !== -1) !== closed) {
        animateNest(nest, closed);
      }
    }
    var chevs = board.querySelectorAll(".rm-chev");
    for (i = 0; i < chevs.length; i++) {
      key = chevs[i].getAttribute("data-fold") || "";
      if (key.indexOf("col:") === 0) {
        var cKey = key.substring(4);
        closed = !!collapsedColumns[cKey] && !filterOpenColumns[cKey];
      } else if (key.indexOf("task:") === 0) {
        var tKey = parseInt(key.substring(5), 10);
        closed = !!collapsedNodes[tKey] && !filterOpenAncestors[tKey];
      } else {
        continue;
      }
      chevs[i].className = "rm-chev" + (closed ? " is-shut" : "");
    }
    window.setTimeout(drawLines, 360);
  }

  function animateNest(nest, closed) {
    if (nest._rmEnd) {
      nest.removeEventListener("transitionend", nest._rmEnd);
      nest._rmEnd = null;
    }
    nest.style.overflow = "hidden";
    nest.style.transition = "max-height .34s ease";
    if (closed) {
      nest.style.maxHeight = nest.scrollHeight + "px";
      nest.offsetHeight;
      nest.style.maxHeight = "0px";
      nest._rmEnd = function (event) {
        if (event.propertyName !== "max-height") {
          return;
        }
        if (nest.className.indexOf("is-closed") === -1) {
          nest.className += " is-closed";
        }
        nest.style.maxHeight = "";
        nest.removeEventListener("transitionend", nest._rmEnd);
        nest._rmEnd = null;
      };
      nest.addEventListener("transitionend", nest._rmEnd);
      return;
    }
    nest.style.maxHeight = "0px";
    nest.className = nest.className.replace(" is-closed", "");
    nest.offsetHeight;
    nest.style.maxHeight = nest.scrollHeight + "px";
    nest._rmEnd = function (event) {
      if (event.propertyName !== "max-height") {
        return;
      }
      nest.style.maxHeight = "";
      nest.removeEventListener("transitionend", nest._rmEnd);
      nest._rmEnd = null;
    };
    nest.addEventListener("transitionend", nest._rmEnd);
  }

  function row(label, value) {
    var wrap = document.createElement("div");
    var dt = document.createElement("div");
    dt.className = "rm-kicker";
    dt.textContent = label;
    var dd = document.createElement("div");
    dd.textContent = value;
    wrap.appendChild(dt);
    wrap.appendChild(dd);
    return wrap;
  }

  //<edit>
  function syncParentChildLists(taskId, oldParents, newParents) {
    var i;
    var p;
    var idx;
    for (i = 0; i < oldParents.length; i++) {
      p = taskById(oldParents[i]);
      if (p && p.subtaskIds) {
        idx = p.subtaskIds.indexOf(taskId);
        if (idx !== -1) {
          p.subtaskIds.splice(idx, 1);
        }
      }
    }
    for (i = 0; i < newParents.length; i++) {
      p = taskById(newParents[i]);
      if (p) {
        if (!p.subtaskIds) {
          p.subtaskIds = [];
        }
        if (p.subtaskIds.indexOf(taskId) === -1) {
          p.subtaskIds.push(taskId);
        }
      }
    }
  }

  function sameReleaseOpenDescendants(taskId) {
    var task = taskById(taskId);
    if (!task) {
      return [];
    }
    var fromRel = primaryRelease(task) || "";
    var out = [];
    var queue = (task.subtaskIds || []).slice();
    var seen = {};
    seen[task.id] = true;
    var guard = 0;
    while (queue.length && guard < 600) {
      guard++;
      var cid = queue.shift();
      if (!cid || seen[cid]) {
        continue;
      }
      seen[cid] = true;
      var child = taskById(cid);
      if (!child || child.isRoot || child.locked) {
        continue;
      }
      if (!isDoneForPlan(child) && (primaryRelease(child) || "") === fromRel) {
        out.push(child);
      }
      var kids = child.subtaskIds || [];
      for (var i = 0; i < kids.length; i++) {
        if (!seen[kids[i]]) {
          queue.push(kids[i]);
        }
      }
    }
    return out;
  }

  function placeTask(id, release, parentId, withSubtasks) {
    var task = taskById(id);
    if (!task || task.status === "duplicate" || parentId === id) {
      return;
    }
    if (parentId && wouldCreateCycle(id, parentId)) {
      ping("That would put a task inside its own subtask.");
      return;
    }
    var previousReleases = (task.releases || []).slice();
    var previousParents = (task.parentIds || []).slice();
    var nextRelease = release ? [release] : [];
    var sameRelease = previousReleases.join(",") === nextRelease.join(",");
    var nextParents = parentId ? [parentId] : [];
    var sameParent = previousParents.length === nextParents.length
      && (!nextParents.length || previousParents[0] === nextParents[0]);
    var subSnaps = [];
    if (withSubtasks && !sameRelease) {
      var subs = sameReleaseOpenDescendants(id);
      for (var si = 0; si < subs.length; si++) {
        subSnaps.push({
          task: subs[si],
          previousReleases: (subs[si].releases || []).slice()
        });
      }
    }
    if (sameRelease && sameParent && !subSnaps.length) {
      if (revealTaskPath(task)) {
        persistFolds();
        render();
        window.setTimeout(function () {
          flashCard(id);
        }, 60);
      }
      return;
    }
    task.releases = nextRelease;
    task.parentIds = nextParents;
    for (var sm = 0; sm < subSnaps.length; sm++) {
      subSnaps[sm].task.releases = nextRelease.slice();
    }
    syncParentChildLists(id, previousParents, task.parentIds);
    revealTaskPath(task);
    persistFolds();
    pendingFlash = id;
    render();
    window.setTimeout(function () {
      flashCard(id);
    }, 60);
    if (subSnaps.length) {
      ping("Moving " + task.monogram + " + " + subSnaps.length
        + (subSnaps.length === 1 ? " open subtask" : " open subtasks")
        + " to " + (release || "No release") + "\u2026");
    }
    write({
      action: "place",
      taskId: id,
      release: release || "",
      parentId: parentId,
      previousReleases: previousReleases,
      withSubtasks: !!withSubtasks,
      subtreeItems: subSnaps.map(function (s) {
        return { taskId: s.task.id, previousReleases: s.previousReleases };
      })
    }, function () {
      pendingFlash = 0;
      syncParentChildLists(id, task.parentIds, previousParents);
      task.releases = previousReleases;
      task.parentIds = previousParents;
      for (var rb = 0; rb < subSnaps.length; rb++) {
        subSnaps[rb].task.releases = subSnaps[rb].previousReleases;
      }
      render();
    });
  }

  function closeTask(task) {
    if (!canEdit() || !task || task.closed) {
      return;
    }
    var previousStatus = task.status;
    var previousName = task.statusName;
    var previousClosed = task.closed;
    var previousAvail = DATA.closedAvailableCount;
    task.status = "resolved";
    task.statusName = "Resolved";
    task.closed = true;
    if (isWorkboard() && typeof DATA.closedAvailableCount === "number") {
      DATA.closedAvailableCount = DATA.closedAvailableCount + 1;
    }
    render();
    write({action: "close", taskId: task.id, taskPhid: task.phid}, function () {
      task.status = previousStatus;
      task.statusName = previousName;
      task.closed = previousClosed;
      DATA.closedAvailableCount = previousAvail;
      render();
    });
  }

  function write(payload, onFail) {
    if (!canEdit()) {
      return;
    }
    if (stagingMode && payload && isStageableAction(payload.action)) {
      stageWritePayload(payload);
      return;
    }
    var mySeq = ++writeSeq;
    var bodyPayload = payload ? Object.assign({}, payload) : {};
    if (isWorkboard() && bodyPayload.action !== "reload") {
      if (bodyPayload.pattern === undefined && DATA.pattern) {
        bodyPayload.pattern = DATA.pattern;
      }
      if (!Array.isArray(bodyPayload.closedReleases) && DATA.closedLoaded && DATA.closedLoaded.releases) {
        bodyPayload.closedReleases = DATA.closedLoaded.releases;
      }
      if (!Array.isArray(bodyPayload.closedColumns) && DATA.closedLoaded && DATA.closedLoaded.columns) {
        bodyPayload.closedColumns = DATA.closedLoaded.columns;
      }
      if (!Array.isArray(bodyPayload.visibleReleases) && bodyPayload.closedColumns && bodyPayload.closedColumns.length) {
        bodyPayload.visibleReleases = releaseNames();
      }
    }
    if (DATA.mode === "phabricator") {
      fetch(DATA.api, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-Phabricator-Csrf": DATA.csrf
        },
        body: JSON.stringify(bodyPayload)
      }).then(function (response) {
        return response.json();
      }).then(function (body) {
        if (!body || body.error) {
          throw new Error(body && body.error ? body.error : "Save failed");
        }
        if (body.graph && mySeq === writeSeq) {
          closedLoading = false;
          bulkBusy = false;
          adopt(body.graph);
        }
        if (mySeq === writeSeq) {
          closedLoading = false;
          bulkBusy = false;
          ping(bodyPayload.action === "reload" ? "Updated" : "Saved");
        }
      }).catch(function (error) {
        closedLoading = false;
        bulkBusy = false;
        if (onFail) {
          onFail();
        }
        render();
        ping(error.message || "Could not save");
      });
      return;
    }
    if (DATA.mode === "extension" && window.__rmExtensionBridge) {
      window.__rmExtensionBridge.mutate(bodyPayload).then(function (body) {
        if (body && body.graph && mySeq === writeSeq) {
          closedLoading = false;
          bulkBusy = false;
          adopt(body.graph);
        }
        if (mySeq === writeSeq) {
          closedLoading = false;
          bulkBusy = false;
          ping(bodyPayload.action === "reload" ? "Updated" : "Saved");
        }
      }).catch(function (error) {
        closedLoading = false;
        bulkBusy = false;
        if (onFail) {
          onFail();
        }
        render();
        ping(error && error.message ? error.message : "Could not save");
      });
      return;
    }
    conduitWrite(bodyPayload).then(function () {
      bulkBusy = false;
      renderBulkBar();
      ping("Saved");
    }).catch(function () {
      bulkBusy = false;
      renderBulkBar();
      conduitForm(bodyPayload);
      ping("Sent to Phabricator");
    });
  }

  function adopt(graph) {
    DATA.tasks = graph.tasks;
    DATA.releases = graph.releases;
    DATA.rootId = graph.rootId;
    if (graph.daysLabel) {
      DATA.daysLabel = graph.daysLabel;
    }
    if (graph.daysUnit !== undefined) {
      DATA.daysUnit = graph.daysUnit;
    }
    if (graph.roadmapMarkMode !== undefined) {
      DATA.roadmapMarkMode = graph.roadmapMarkMode;
    }
    if (graph.primaryRoadmapTag !== undefined) {
      DATA.primaryRoadmapTag = graph.primaryRoadmapTag;
    }
    if (graph.conduit && DATA.conduit) {
      DATA.conduit.hasServerCapacityField = graph.conduit.hasServerCapacityField;
      DATA.conduit.capacityField = graph.conduit.capacityField;
      DATA.conduit.daysField = graph.conduit.daysField;
    }
    if (graph.users) {
      DATA.users = graph.users;
    }
    if (graph.statuses) {
      DATA.statuses = graph.statuses;
    }
    if (graph.priorities) {
      DATA.priorities = graph.priorities;
    }
    if (graph.doneStatuses !== undefined) {
      DATA.doneStatuses = graph.doneStatuses;
    }
    if (graph.columns) {
      DATA.columns = graph.columns;
    }
    if (graph.tags) {
      DATA.tags = graph.tags;
    }
    if (graph.tagPhids && typeof graph.tagPhids === "object") {
      DATA.tagPhids = Object.assign({}, DATA.tagPhids || {}, graph.tagPhids);
    }
    if (graph.pattern !== undefined) {
      DATA.pattern = graph.pattern;
    }
    if (graph.currentRelease !== undefined) {
      DATA.currentRelease = graph.currentRelease;
    }
    if (graph.closedAvailableCount !== undefined) {
      DATA.closedAvailableCount = graph.closedAvailableCount;
    }
    if (graph.closedLoaded !== undefined) {
      DATA.closedLoaded = graph.closedLoaded;
    }
    if (graph.truncated !== undefined) {
      DATA.truncated = graph.truncated;
    }
    if (isWorkboard()) {
      initWorkboardCurrentRelease();
    }
    snapshotLiveGraph();
    if (stagingMode) {
      applyStagingProjection();
    }
    rebuildIndex();
    var flashId = pendingFlash;
    pendingFlash = 0;
    render();
    if (flashId) {
      window.setTimeout(function () {
        flashCard(flashId);
      }, 60);
    }
  }

  function buildConduitRequest(payload) {
    var task;
    var transactions;
    var objectId = null;
    var method = "maniphest.edit";
    if (payload.action === "capacity") {
      var phid = releasePhid(payload.release);
      if (!phid) {
        return null;
      }
      var capField = (DATA.conduit && DATA.conduit.capacityField)
        ? DATA.conduit.capacityField
        : "custom.roadmap.capacity";
      method = "project.edit";
      transactions = [{type: capField, value: Number(payload.days)}];
      objectId = phid;
    } else if (payload.action === "taskDays") {
      task = taskById(payload.taskId);
      if (!task) {
        return null;
      }
      var daysField = (DATA.conduit && DATA.conduit.daysField)
        ? DATA.conduit.daysField
        : "custom.roadmap.fibonacci";
      transactions = [{type: daysField, value: payload.days === null ? null : Number(payload.days)}];
      objectId = task.phid;
    } else if (payload.action === "place") {
      task = taskById(payload.taskId);
      if (!task) {
        return null;
      }
      var parent = taskById(payload.parentId);
      transactions = [];
      if (parent) {
        transactions.push({type: "parents.set", value: [parent.phid]});
      }
      var prior = payload.previousReleases || task.releases;
      var saved = task.releases;
      task.releases = prior;
      transactions = transactions.concat(moveTransactions(task, payload.release));
      task.releases = saved;
      objectId = task.phid;
    } else if (payload.action === "move") {
      task = taskById(payload.taskId);
      if (!task) {
        return null;
      }
      transactions = moveTransactions(task, payload.release);
      objectId = task.phid;
    } else if (payload.action === "create") {
      transactions = createTransactions(payload);
      objectId = null;
    } else if (payload.action === "assign") {
      task = taskById(payload.taskId);
      if (!task) {
        return null;
      }
      transactions = [{type: "owner", value: payload.ownerPHID || null}];
      objectId = task.phid;
    } else if (payload.action === "setStatus") {
      task = taskById(payload.taskId);
      if (!task || !payload.status) {
        return null;
      }
      transactions = [{type: "status", value: String(payload.status)}];
      objectId = task.phid;
    } else if (payload.action === "setPriority") {
      task = taskById(payload.taskId);
      if (!task || !payload.priority) {
        return null;
      }
      transactions = [{type: "priority", value: String(payload.priority)}];
      objectId = task.phid;
    } else if (payload.action === "setColumn") {
      task = taskById(payload.taskId);
      if (!task || !payload.columnPHID) {
        return null;
      }
      transactions = [{type: "column", value: [payload.columnPHID]}];
      objectId = task.phid;
    } else if (payload.action === "setTags") {
      task = taskById(payload.taskId);
      if (!task) {
        return null;
      }
      transactions = [];
      if (Array.isArray(payload.removePhids) && payload.removePhids.length) {
        transactions.push({type: "projects.remove", value: payload.removePhids});
      }
      if (Array.isArray(payload.addPhids) && payload.addPhids.length) {
        transactions.push({type: "projects.add", value: payload.addPhids});
      }
      if (!transactions.length) { return null; }
      objectId = task.phid;
    } else if (payload.action === "close") {
      task = taskById(payload.taskId);
      if (!task) {
        return null;
      }
      transactions = [{type: "status", value: "resolved"}];
      objectId = task.phid;
    } else {
      return null;
    }
    var params = {transactions: transactions};
    if (objectId) {
      params.objectIdentifier = objectId;
    }
    return {method: method, params: params};
  }

  function conduitWrite(payload) {
    if (payload && payload.action === "commitBatch") {
      var cItems = payload.items || [];
      if (!cItems.length) {
        return Promise.resolve();
      }
      var cChain = Promise.resolve();
      for (var ci = 0; ci < cItems.length; ci++) {
        (function (cItem) {
          cChain = cChain.then(function () {
            var ct = liveTaskById(cItem.taskId) || taskById(cItem.taskId);
            if (!ct) { return null; }
            var cTxns = [];
            if (Object.prototype.hasOwnProperty.call(cItem, "status") && cItem.status) {
              cTxns.push({ type: "status", value: String(cItem.status) });
            }
            if (Object.prototype.hasOwnProperty.call(cItem, "priority") && cItem.priority) {
              cTxns.push({ type: "priority", value: String(cItem.priority) });
            }
            if (Object.prototype.hasOwnProperty.call(cItem, "ownerPHID")) {
              cTxns.push({ type: "owner", value: cItem.ownerPHID || null });
            }
            if (Object.prototype.hasOwnProperty.call(cItem, "columnPHID") && cItem.columnPHID) {
              cTxns.push({ type: "column", value: [String(cItem.columnPHID)] });
            }
            if (Object.prototype.hasOwnProperty.call(cItem, "days")) {
              var df = (DATA.conduit && DATA.conduit.daysField) ? DATA.conduit.daysField : "custom.roadmap.fibonacci";
              cTxns.push({ type: df, value: cItem.days === null ? null : Number(cItem.days) });
            }
            var addSet = {};
            var remSet = {};
            if (Object.prototype.hasOwnProperty.call(cItem, "release")) {
              var rTxns = moveTransactions(ct, cItem.release || "");
              for (var rti = 0; rti < rTxns.length; rti++) {
                var rvs = rTxns[rti].value || [];
                for (var rvi = 0; rvi < rvs.length; rvi++) {
                  if (rTxns[rti].type === "projects.add") { addSet[rvs[rvi]] = true; }
                  else if (rTxns[rti].type === "projects.remove") { remSet[rvs[rvi]] = true; }
                }
              }
            }
            var ta = Array.isArray(cItem.tagsAdd) ? cItem.tagsAdd : [];
            var tr = Array.isArray(cItem.tagsRemove) ? cItem.tagsRemove : [];
            for (var tai = 0; tai < ta.length; tai++) { addSet[ta[tai]] = true; delete remSet[ta[tai]]; }
            for (var tri = 0; tri < tr.length; tri++) { if (!addSet[tr[tri]]) { remSet[tr[tri]] = true; } }
            var rKeys = Object.keys(remSet);
            var aKeys = Object.keys(addSet);
            if (rKeys.length) { cTxns.push({ type: "projects.remove", value: rKeys }); }
            if (aKeys.length) { cTxns.push({ type: "projects.add", value: aKeys }); }
            if (Object.prototype.hasOwnProperty.call(cItem, "parentId")) {
              var pt2 = cItem.parentId ? (liveTaskById(cItem.parentId) || taskById(cItem.parentId)) : null;
              cTxns.push({ type: "parents.set", value: pt2 ? [pt2.phid] : [] });
            }
            if (!cTxns.length) { return null; }
            return conduit("maniphest.edit", {
              objectIdentifier: ct.phid,
              transactions: cTxns
            });
          });
        })(cItems[ci]);
      }
      return cChain;
    }
    if (payload && payload.action === "bulkUndo") {
      var uItems = payload.items || [];
      if (!uItems.length) {
        return Promise.resolve();
      }
      var uChain = Promise.resolve();
      for (var ui = 0; ui < uItems.length; ui++) {
        (function (uItem) {
          uChain = uChain.then(function () {
            var ut = taskById(uItem.taskId);
            if (!ut) { return null; }
            var uTxns = [];
            if (payload.op === "move") {
              var savedUr = ut.releases;
              ut.releases = uItem.currentReleases || savedUr;
              uTxns = moveTransactions(ut, uItem.release || "");
              ut.releases = savedUr;
            } else if ((payload.op === "setStatus" || payload.op === "close") && uItem.status) {
              uTxns = [{ type: "status", value: String(uItem.status) }];
            } else if (payload.op === "setPriority" && uItem.priority) {
              uTxns = [{ type: "priority", value: String(uItem.priority) }];
            } else if (payload.op === "assign") {
              uTxns = [{ type: "owner", value: uItem.ownerPHID || null }];
            } else if (payload.op === "setColumn" && uItem.columnPHID) {
              uTxns = [{ type: "column", value: [String(uItem.columnPHID)] }];
            } else if (payload.op === "editTags") {
              if (Array.isArray(uItem.removePhids) && uItem.removePhids.length) {
                uTxns.push({ type: "projects.remove", value: uItem.removePhids });
              }
              if (Array.isArray(uItem.addPhids) && uItem.addPhids.length) {
                uTxns.push({ type: "projects.add", value: uItem.addPhids });
              }
            }
            if (!uTxns.length) { return null; }
            return conduit("maniphest.edit", {
              objectIdentifier: ut.phid,
              transactions: uTxns
            });
          });
        })(uItems[ui]);
      }
      return uChain;
    }
    if (payload && payload.action === "bulk") {
      var bItems = payload.items || [];
      if (!bItems.length) {
        return Promise.resolve();
      }
      var bChain = Promise.resolve();
      for (var bi = 0; bi < bItems.length; bi++) {
        (function (bItem) {
          bChain = bChain.then(function () {
            var bt = taskById(bItem.taskId);
            if (!bt) { return null; }
            var bTxns = [];
            if (payload.op === "move") {
              var savedBr = bt.releases;
              bt.releases = bItem.previousReleases || savedBr;
              bTxns = moveTransactions(bt, payload.release || "");
              bt.releases = savedBr;
            } else if (payload.op === "setStatus" && payload.status) {
              bTxns = [{ type: "status", value: String(payload.status) }];
            } else if (payload.op === "close") {
              bTxns = [{ type: "status", value: "resolved" }];
            } else if (payload.op === "setPriority" && payload.priority) {
              bTxns = [{ type: "priority", value: String(payload.priority) }];
            } else if (payload.op === "assign") {
              bTxns = [{ type: "owner", value: payload.ownerPHID || null }];
            } else if (payload.op === "setColumn" && payload.columnPHID) {
              bTxns = [{ type: "column", value: [String(payload.columnPHID)] }];
            } else if (payload.op === "editTags") {
              if (Array.isArray(payload.removePhids) && payload.removePhids.length) {
                bTxns.push({ type: "projects.remove", value: payload.removePhids });
              }
              if (Array.isArray(payload.addPhids) && payload.addPhids.length) {
                bTxns.push({ type: "projects.add", value: payload.addPhids });
              }
            }
            if (!bTxns.length) { return null; }
            return conduit("maniphest.edit", {
              objectIdentifier: bt.phid,
              transactions: bTxns
            });
          });
        })(bItems[bi]);
      }
      return bChain;
    }
    if (payload && payload.action === "carryover") {
      var items = payload.items || [];
      if (!items.length) {
        return Promise.resolve();
      }
      var chain = Promise.resolve();
      for (var ci = 0; ci < items.length; ci++) {
        (function (item) {
          chain = chain.then(function () {
            var task = taskById(item.taskId);
            if (!task) {
              return null;
            }
            var saved = task.releases;
            task.releases = item.previousReleases || saved;
            var txns = moveTransactions(task, payload.toRelease);
            task.releases = saved;
            if (!txns.length) {
              return null;
            }
            return conduit("maniphest.edit", {
              objectIdentifier: task.phid,
              transactions: txns
            });
          });
        })(items[ci]);
      }
      return chain;
    }
    var req = buildConduitRequest(payload);
    if (!req) {
      return Promise.reject(new Error("Unknown action"));
    }
    var mainCall = conduit(req.method, req.params);
    if (payload && payload.action === "place" && payload.withSubtasks && payload.subtreeItems && payload.subtreeItems.length) {
      var sItems = payload.subtreeItems;
      for (var si = 0; si < sItems.length; si++) {
        (function (sItem) {
          mainCall = mainCall.then(function () {
            var st = taskById(sItem.taskId);
            if (!st) {
              return null;
            }
            var savedR = st.releases;
            st.releases = sItem.previousReleases || savedR;
            var sTxns = moveTransactions(st, payload.release);
            st.releases = savedR;
            if (!sTxns.length) {
              return null;
            }
            return conduit("maniphest.edit", {
              objectIdentifier: st.phid,
              transactions: sTxns
            });
          });
        })(sItems[si]);
      }
    }
    return mainCall;
  }

  function moveTransactions(task, release) {
    var targetPhid = release ? releasePhid(release) : null;
    var remove = [];
    var hasTarget = false;
    var i;
    var known;
    for (i = 0; i < (task.releases || []).length; i++) {
      known = releasePhid(task.releases[i]);
      if (!known) {
        continue;
      }
      if (targetPhid && known === targetPhid) {
        hasTarget = true;
        continue;
      }
      remove.push(known);
    }
    var transactions = [];
    if (remove.length) {
      transactions.push({type: "projects.remove", value: remove});
    }
    if (targetPhid && !hasTarget) {
      transactions.push({type: "projects.add", value: [targetPhid]});
    }
    return transactions;
  }

  function createTransactions(payload) {
    var transactions = [
      {type: "title", value: payload.title},
      {type: "description", value: ""},
      {type: "status", value: "open"}
    ];
    var anchor = payload.anchorId ? taskById(payload.anchorId) : null;
    var release = payload.release || (anchor ? primaryRelease(anchor) : null);
    if (release && releasePhid(release)) {
      transactions.push({type: "projects.add", value: [releasePhid(release)]});
    }
    var parent = null;
    if (anchor) {
      var parents = anchor.parentIds || [];
      parent = parents.length ? taskById(parents[0]) : anchor;
    }
    if (!parent) {
      parent = rootTask();
    }
    if (parent && parent.phid) {
      transactions.push({type: "parent", value: parent.phid});
    }
    if (payload.fibonacci) {
      var daysField = (DATA.conduit && DATA.conduit.daysField)
        ? DATA.conduit.daysField
        : "custom.roadmap.fibonacci";
      transactions.push({type: daysField, value: Number(payload.fibonacci)});
    }
    return transactions;
  }

  function releasePhid(name) {
    var i;
    for (i = 0; i < DATA.releases.length; i++) {
      if (DATA.releases[i].name === name) {
        return DATA.releases[i].phid;
      }
    }
    return null;
  }

  function conduit(method, params) {
    var body = JSON.parse(JSON.stringify(params));
    body.__conduit__ = {token: DATA.conduit.token};
    return fetch(DATA.conduit.endpoint + "/api/" + method, {
      method: "POST",
      headers: {"Content-Type": "application/x-www-form-urlencoded"},
      body: "params=" + encodeURIComponent(JSON.stringify(body)) + "&output=json"
    }).then(function (response) {
      return response.json();
    }).then(function (json) {
      if (json.error_info) {
        throw new Error(json.error_info);
      }
      return json.result;
    });
  }

  function conduitForm(payload) {
    var req = buildConduitRequest(payload);
    if (!req) {
      return;
    }
    var params = req.params;
    params.__conduit__ = {token: DATA.conduit.token};
    var form = document.createElement("form");
    form.method = "POST";
    form.action = DATA.conduit.endpoint + "/api/" + req.method;
    form.target = "rm-sink";
    var input = document.createElement("input");
    input.name = "params";
    input.value = JSON.stringify(params);
    form.appendChild(input);
    var output = document.createElement("input");
    output.name = "output";
    output.value = "json";
    form.appendChild(output);
    document.body.appendChild(form);
    form.submit();
    document.body.removeChild(form);
  }

  //</edit>

  function hostFrame() {
    try {
      return window.frameElement || null;
    } catch (error) {
      return null;
    }
  }

  function docFullscreenEl(doc) {
    if (!doc) {
      return null;
    }
    return doc.fullscreenElement || doc.webkitFullscreenElement || null;
  }

  function syncFullscreenButton() {
    if (!fullscreenBtn) {
      return;
    }
    if (window.__rmExtensionBridge) {
      fullscreenBtn.hidden = false;
      var hs = window.__rmExtensionBridge.getHostState();
      var extActive = !!(hs && hs.fullscreen);
      fullscreenBtn.className = extActive ? "rm-text on" : "rm-text";
      fullscreenBtn.title = extActive ? "Exit fullscreen (F11)" : "Fullscreen (F11)";
      return;
    }
    var frame = hostFrame();
    if (!frame) {
      fullscreenBtn.hidden = true;
      return;
    }
    fullscreenBtn.hidden = false;
    var active = frame.getAttribute("data-fullscreen") === "1";
    fullscreenBtn.className = active ? "rm-text on" : "rm-text";
    fullscreenBtn.title = active ? "Exit fullscreen (F11)" : "Fullscreen (F11)";
  }

  function applyEnlargedFrameStyle(frame, parentWin, pad) {
    frame.style.position = "fixed";
    frame.style.margin = "0";
    frame.style.zIndex = "9";
    frame.style.border = "0";
    frame.style.borderRadius = "12px";
    frame.style.background = "#e4e7ee";
    frame.style.boxShadow = "0 18px 60px rgba(20,24,33,.35)";
    frame.style.left = pad + "px";
    frame.style.top = pad + "px";
    frame.style.width = (parentWin.innerWidth - pad * 2) + "px";
    frame.style.height = (parentWin.innerHeight - pad * 2) + "px";
  }

  function restoreFromFullscreen(frame) {
    if (!frame || frame.getAttribute("data-fullscreen") !== "1") {
      syncFullscreenButton();
      return;
    }
    var parentWin = window.parent;
    var parentDoc = parentWin.document;
    var wasEnlarged = frame.getAttribute("data-prev-enlarged") === "1"
      && frame.getAttribute("data-enlarged") === "1";
    frame.setAttribute("data-fullscreen", "0");
    frame.setAttribute("data-prev-enlarged", "0");
    var backdrop = parentDoc.getElementById("roadmap-enlarge-backdrop");
    var slot = parentDoc.getElementById("roadmap-frame-slot");
    if (wasEnlarged) {
      if (backdrop) {
        backdrop.style.display = "";
        backdrop.style.opacity = "1";
      }
      frame.style.transition = "none";
      applyEnlargedFrameStyle(frame, parentWin, 16);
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
    syncFullscreenButton();
    window.setTimeout(drawLines, 160);
  }

  function exitParentFullscreen(frame) {
    var parentDoc = window.parent.document;
    var exitFn = parentDoc.exitFullscreen || parentDoc.webkitExitFullscreen;
    if (docFullscreenEl(parentDoc) && exitFn) {
      var res = exitFn.call(parentDoc);
      if (res && typeof res.catch === "function") {
        res.catch(function () {
          restoreFromFullscreen(frame);
        });
      }
      return;
    }
    restoreFromFullscreen(frame);
  }

  function toggleFullscreen() {
    if (window.__rmExtensionBridge) {
      window.__rmExtensionBridge.toggleFullscreen();
      return;
    }
    var frame = hostFrame();
    if (!frame) {
      enlarge();
      return;
    }
    try {
      var parentWin = window.parent;
      var parentDoc = parentWin.document;
      if (frame.getAttribute("data-fullscreen") === "1" || docFullscreenEl(parentDoc)) {
        exitParentFullscreen(frame);
        return;
      }
      var wasEnlarged = frame.getAttribute("data-enlarged") === "1";
      frame.setAttribute("data-prev-enlarged", wasEnlarged ? "1" : "0");
      if (!wasEnlarged) {
        var start = frame.getBoundingClientRect();
        frame.setAttribute("data-prev-style", frame.getAttribute("style") || "");
        var slot = parentDoc.getElementById("roadmap-frame-slot");
        if (!slot && frame.parentNode) {
          slot = parentDoc.createElement("div");
          slot.id = "roadmap-frame-slot";
          slot.style.height = start.height + "px";
          frame.parentNode.insertBefore(slot, frame);
        }
      } else {
        var backdrop = parentDoc.getElementById("roadmap-enlarge-backdrop");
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
      syncFullscreenButton();
      var root = parentDoc.documentElement;
      var req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (req) {
        var res = req.call(root);
        if (res && typeof res.catch === "function") {
          res.catch(function () {
            restoreFromFullscreen(frame);
          });
        }
      }
      window.setTimeout(drawLines, 160);
    } catch (error) {
      ping("Fullscreen failed: " + (error && error.message ? error.message : error));
    }
  }

  function bindFullscreenListener() {
    if (window.__rmExtensionBridge) {
      syncFullscreenButton();
      window.__rmExtensionBridge.onHostState(function () {
        syncFullscreenButton();
        window.setTimeout(drawLines, 160);
      });
      window.__rmExtensionBridge.onRefresh(function (graph) {
        if (graph) {
          adopt(graph);
          ping("Refreshed");
        }
      });
      return;
    }
    var frame = hostFrame();
    syncFullscreenButton();
    if (!frame) {
      var onLocalFs = function () {
        window.setTimeout(drawLines, 160);
      };
      document.addEventListener("fullscreenchange", onLocalFs);
      document.addEventListener("webkitfullscreenchange", onLocalFs);
      return;
    }
    try {
      var parentDoc = window.parent.document;
      var onParentFs = function () {
        if (!docFullscreenEl(parentDoc) && frame.getAttribute("data-fullscreen") === "1") {
          restoreFromFullscreen(frame);
          return;
        }
        syncFullscreenButton();
        window.setTimeout(drawLines, 160);
      };
      parentDoc.addEventListener("fullscreenchange", onParentFs);
      parentDoc.addEventListener("webkitfullscreenchange", onParentFs);
      window.addEventListener("unload", function () {
        try {
          parentDoc.removeEventListener("fullscreenchange", onParentFs);
          parentDoc.removeEventListener("webkitfullscreenchange", onParentFs);
        } catch (err) {
          // Ignore cross-origin or already-closed parent.
        }
      });
    } catch (error) {
      // Cross-origin parent: hide F11 button safely.
      if (fullscreenBtn) {
        fullscreenBtn.hidden = true;
      }
    }
  }

  function enlarge() {
    if (window.__rmExtensionBridge) {
      window.__rmExtensionBridge.enlarge();
      return;
    }
    var frame = hostFrame();
    if (!frame) {
      var node = document.getElementById("rm-app");
      var req = node.requestFullscreen || node.webkitRequestFullscreen;
      if (!docFullscreenEl(document) && req) {
        req.call(node);
      } else if (document.exitFullscreen) {
        document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
      return;
    }
    if (frame.getAttribute("data-fullscreen") === "1") {
      frame.setAttribute("data-prev-enlarged", "0");
      exitParentFullscreen(frame);
      return;
    }
    if (frame.getAttribute("data-enlarged") === "1") {
      shrink();
      return;
    }
    try {
      var parentWin = window.parent;
      var doc = parentWin.document;
      var start = frame.getBoundingClientRect();
      var pad = 16;
      frame.setAttribute("data-prev-style", frame.getAttribute("style") || "");
      frame.setAttribute("data-enlarged", "1");
      var slot = doc.createElement("div");
      slot.id = "roadmap-frame-slot";
      slot.style.height = start.height + "px";
      var backdrop = doc.createElement("div");
      backdrop.id = "roadmap-enlarge-backdrop";
      backdrop.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;background:rgba(20,24,33,.45);z-index:8;opacity:0;transition:opacity .35s ease";
      backdrop.addEventListener("click", shrink);
      if (frame.parentNode) {
        frame.parentNode.insertBefore(slot, frame);
        frame.parentNode.insertBefore(backdrop, frame);
      }
      // Keep the iframe in place (do not reparent it) so the browser never reloads it.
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
      frame.style.width = (parentWin.innerWidth - pad * 2) + "px";
      frame.style.height = (parentWin.innerHeight - pad * 2) + "px";
      window.setTimeout(drawLines, 380);
    } catch (error) {
      ping("Enlarge failed: " + (error && error.message ? error.message : error));
    }
  }

  function shrink() {
    if (window.__rmExtensionBridge) {
      window.__rmExtensionBridge.shrink();
      return;
    }
    var frame = hostFrame();
    if (!frame || frame.getAttribute("data-enlarged") !== "1") {
      return;
    }
    var parentDoc = window.parent.document;
    var backdrop = parentDoc.getElementById("roadmap-enlarge-backdrop");
    var slot = parentDoc.getElementById("roadmap-frame-slot");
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
      drawLines();
    }, 320);
  }

  function closestEl(node, selector) {
    while (node && node !== document) {
      if (node.nodeType === 1 && node.matches && node.matches(selector)) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function underTask(childId, ancestorId) {
    var current = taskById(childId);
    var guard = 0;
    while (current && guard < 30) {
      guard++;
      if (current.id === ancestorId) {
        return true;
      }
      var parents = current.parentIds || [];
      if (!parents.length) {
        return false;
      }
      current = taskById(parents[0]);
    }
    return false;
  }

  //<edit>
  function ensurePlaceholder() {
    if (!placeholder) {
      placeholder = document.createElement("div");
      placeholder.className = "rm-placeholder";
    }
    var h = dragHeight > 0 ? dragHeight : 72;
    placeholder.style.height = h + "px";
    placeholder.style.minHeight = h + "px";
    placeholder.style.flexBasis = h + "px";
  }

  function clearDropVisuals() {
    if (dropParentEl) {
      dropParentEl.classList.remove("rm-drop-parent");
      dropParentEl.classList.remove("rm-drop-parent-warn");
      dropParentEl = null;
    }
    if (dropWireSvg && dropWireSvg.parentNode) {
      dropWireSvg.parentNode.removeChild(dropWireSvg);
    }
    dropWireSvg = null;
  }

  function ensureDropWireSvg() {
    if (dropWireSvg && dropWireSvg.parentNode === board) {
      return dropWireSvg;
    }
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "rm-drop-wire");
    svg.setAttribute("id", "rm-drop-wire");
    var defs = document.createElementNS(ns, "defs");
    function makeArrow(id, color) {
      var m = document.createElementNS(ns, "marker");
      m.setAttribute("id", id);
      m.setAttribute("viewBox", "0 0 10 10");
      m.setAttribute("refX", "0");
      m.setAttribute("refY", "5");
      m.setAttribute("markerWidth", "10");
      m.setAttribute("markerHeight", "10");
      m.setAttribute("markerUnits", "userSpaceOnUse");
      m.setAttribute("orient", "auto");
      var p = document.createElementNS(ns, "path");
      p.setAttribute("d", "M0,1 L9,5 L0,9 Z");
      p.setAttribute("fill", color);
      m.appendChild(p);
      defs.appendChild(m);
    }
    makeArrow("rm-drop-arrow", "#3d5a80");
    makeArrow("rm-drop-arrow-warn", "#dc2626");
    svg.appendChild(defs);
    board.appendChild(svg);
    dropWireSvg = svg;
    return svg;
  }

  function updateDropIndicator(parentId, release, isWarn, withSubtasks) {
    if (!placeholder || !placeholder.parentNode) {
      clearDropVisuals();
      return;
    }
    var subCount = (dragId && withSubtasks) ? sameReleaseOpenDescendants(dragId).length : 0;
    var isSubtree = subCount > 0;
    var isSub = !!(parentId && parentId !== DATA.rootId);
    placeholder.className = "rm-placeholder"
      + (isSub ? " is-subtask" : " is-root")
      + (isSubtree ? " is-subtree" : "")
      + (isWarn ? " is-warn" : "");

    var pTask = isSub ? taskById(parentId) : null;
    var labelText = isSub
      ? ("Subtask of " + (pTask ? pTask.monogram : ("T" + parentId)))
      : ("Top level \u00b7 " + (release || "No release"));

    var tag = placeholder.querySelector(".rm-ph-tag");
    if (!tag) {
      tag = document.createElement("div");
      tag.className = "rm-ph-tag";
      placeholder.appendChild(tag);
    }
    var modeKey = (isSub ? "sub:" : "root:") + labelText + ":" + subCount;
    if (tag.getAttribute("data-mode") !== modeKey) {
      tag.setAttribute("data-mode", modeKey);
      tag.innerHTML = "";
      var glyph = document.createElement("span");
      glyph.className = "rm-ph-glyph " + (isSub ? "rm-ph-sub" : "rm-ph-root");
      if (isSub) {
        glyph.innerHTML = '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">'
          + '<circle cx="7" cy="7" r="5.5" fill="currentColor" opacity="0.2"/>'
          + '<circle cx="7" cy="7" r="3" fill="currentColor"/>'
          + '</svg>';
      } else {
        glyph.innerHTML = '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">'
          + '<circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/>'
          + '<circle cx="7" cy="7" r="2.5" fill="currentColor"/>'
          + '</svg>';
      }
      var lbl = document.createElement("span");
      lbl.className = "rm-ph-label";
      lbl.textContent = labelText;
      tag.appendChild(glyph);
      tag.appendChild(lbl);
      if (isSubtree) {
        var sc = document.createElement("span");
        sc.className = "rm-ph-subcount";
        sc.textContent = "+" + subCount + (subCount === 1 ? " open subtask" : " open subtasks");
        tag.appendChild(sc);
      }
    }
    var st1 = placeholder.querySelector(".rm-ph-stack-1");
    var st2 = placeholder.querySelector(".rm-ph-stack-2");
    if (isSubtree) {
      if (!st1) {
        st1 = document.createElement("div");
        st1.className = "rm-ph-stack rm-ph-stack-1";
        placeholder.appendChild(st1);
      }
      if (!st2) {
        st2 = document.createElement("div");
        st2.className = "rm-ph-stack rm-ph-stack-2";
        placeholder.appendChild(st2);
      }
    } else {
      if (st1 && st1.parentNode) { st1.parentNode.removeChild(st1); }
      if (st2 && st2.parentNode) { st2.parentNode.removeChild(st2); }
    }

    if (!isSub) {
      clearDropVisuals();
      return;
    }

    var pCard = cardNode(parentId);
    if (!pCard) {
      clearDropVisuals();
      return;
    }
    if (dropParentEl && dropParentEl !== pCard) {
      dropParentEl.classList.remove("rm-drop-parent");
      dropParentEl.classList.remove("rm-drop-parent-warn");
    }
    dropParentEl = pCard;
    pCard.classList.add("rm-drop-parent");
    pCard.classList.toggle("rm-drop-parent-warn", !!isWarn);

    var svg = ensureDropWireSvg();
    svg.setAttribute("width", String(board.scrollWidth));
    svg.setAttribute("height", String(board.scrollHeight));
    var oldPaths = svg.querySelectorAll("path.rm-drop-path");
    for (var i = 0; i < oldPaths.length; i++) {
      oldPaths[i].parentNode.removeChild(oldPaths[i]);
    }

    var glyphEl = placeholder.querySelector(".rm-ph-glyph");
    var phBox = boxOf(placeholder);
    var gBox = glyphEl ? boxOf(glyphEl) : {
      left: phBox.left + 10, right: phBox.left + 24,
      top: phBox.top + 8, bottom: phBox.top + 22
    };
    var pBox = boxOf(pCard);

    var x1 = (gBox.left + gBox.right) / 2;
    var y1 = (gBox.top + gBox.bottom) / 2;
    var x2 = (pBox.left + pBox.right) / 2;
    var arrowLen = 9;
    var tipY = pBox.bottom - 14;
    var y2 = tipY + arrowLen;
    var gap = phBox.top - pBox.bottom;
    var d;
    if (gap <= 28) {
      var midY = (y1 + y2) / 2;
      d = "M" + x1 + "," + y1
        + " C" + x1 + "," + midY
        + " " + x2 + "," + midY
        + " " + x2 + "," + y2;
    } else {
      var gutterX = Math.max(pBox.left + 8, phBox.left - 28);
      var yTurn = pBox.bottom + 14;
      d = "M" + x1 + "," + y1
        + " C" + (gutterX + 10) + "," + y1
        + " " + gutterX + "," + (y1 - 2)
        + " " + gutterX + "," + (y1 - 16)
        + " L" + gutterX + "," + yTurn
        + " C" + gutterX + "," + (y2 + 12)
        + " " + x2 + "," + (y2 + 14)
        + " " + x2 + "," + y2;
    }

    var ns = "http://www.w3.org/2000/svg";
    var path = document.createElementNS(ns, "path");
    path.setAttribute("class", "rm-drop-path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", isWarn ? "#dc2626" : "#3d5a80");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "butt");
    path.setAttribute("data-parent", String(parentId));
    path.setAttribute("marker-end", isWarn ? "url(#rm-drop-arrow-warn)" : "url(#rm-drop-arrow)");
    svg.appendChild(path);
  }

  function clearPlaceholder() {
    clearDropVisuals();
    if (placeholder && placeholder.parentNode) {
      placeholder.parentNode.removeChild(placeholder);
    }
    dropPlan = null;
  }

  function clearDropHighlight() {
    var cols = board.querySelectorAll(".rm-col.rm-drop");
    var i;
    for (i = 0; i < cols.length; i++) {
      cols[i].className = cols[i].className.replace(" rm-drop", "");
    }
  }

  function highlightDropColumn(col) {
    clearDropHighlight();
    if (col && col.className.indexOf("rm-drop") === -1) {
      col.className += " rm-drop";
    }
  }

  function revealNest(nest) {
    if (!nest) {
      return;
    }
    if (nest.className.indexOf("is-closed") !== -1) {
      nest.className = nest.className.replace(" is-closed", "");
      if (tempRevealedNests.indexOf(nest) === -1) {
        tempRevealedNests.push(nest);
      }
    }
    nest.style.maxHeight = "12000px";
  }

  function restoreRevealedNests() {
    var i;
    var nest;
    for (i = 0; i < tempRevealedNests.length; i++) {
      nest = tempRevealedNests[i];
      if (!nest) {
        continue;
      }
      if (nest.className.indexOf("is-closed") === -1) {
        nest.className += " is-closed";
      }
      nest.style.maxHeight = "";
    }
    tempRevealedNests = [];
  }

  function ensureDragHint() {
    if (!dragHint) {
      dragHint = document.createElement("div");
      dragHint.className = "rm-drag-hint";
      (app || document.body).appendChild(dragHint);
    }
    return dragHint;
  }

  function positionDragHint(x, y) {
    if (!dragHint || (!x && !y)) {
      return;
    }
    var pad = 12;
    var left = x + 16;
    var top = y + 18;
    var w = dragHint.offsetWidth || 200;
    var h = dragHint.offsetHeight || 26;
    if (left + w + pad > window.innerWidth) {
      left = Math.max(pad, x - w - 14);
    }
    if (top + h + pad > window.innerHeight) {
      top = Math.max(pad, y - h - 14);
    }
    dragHint.style.left = left + "px";
    dragHint.style.top = top + "px";
  }

  function dragBackwardWarning(taskId, targetRelease, targetParentId, withSubtasks) {
    if (!targetRelease || !taskId) {
      return "";
    }
    var task = taskById(taskId);
    if (!task || isDoneForPlan(task)) {
      return "";
    }
    if (targetParentId && targetParentId !== DATA.rootId) {
      var parent = taskById(targetParentId);
      if (parent && !parent.isRoot && !parent.locked && !isDoneForPlan(parent)) {
        var pRel = primaryRelease(parent);
        if (pRel && cmpRel(targetRelease, pRel) > 0) {
          return "\u26a0 Later than blocked parent " + parent.monogram + " (" + pRel + ")";
        }
      }
    }
    var movingSet = {};
    var movingList = [task];
    movingSet[task.id] = true;
    if (withSubtasks) {
      var subs = sameReleaseOpenDescendants(taskId);
      for (var s = 0; s < subs.length; s++) {
        movingSet[subs[s].id] = true;
        movingList.push(subs[s]);
      }
    }
    for (var m = 0; m < movingList.length; m++) {
      var kids = movingList[m].subtaskIds || [];
      for (var i = 0; i < kids.length; i++) {
        if (movingSet[kids[i]]) {
          continue;
        }
        var child = taskById(kids[i]);
        if (!child || child.isRoot || child.locked || isDoneForPlan(child)) {
          continue;
        }
        var cRel = primaryRelease(child);
        if (cRel && cmpRel(cRel, targetRelease) > 0) {
          return "\u26a0 Earlier than blocker " + child.monogram + " (" + cRel + ")";
        }
      }
    }
    return "";
  }

  function showDragHint(x, y, cancelled, warnText) {
    var el = ensureDragHint();
    if (x || y) {
      lastDragX = x;
      lastDragY = y;
    }
    var subCount = (!cancelled && dragId) ? sameReleaseOpenDescendants(dragId).length : 0;
    var subWord = subCount === 1 ? "open subtask" : "open subtasks";
    if (cancelled) {
      el.textContent = "Drag cancelled";
      el.className = "rm-drag-hint is-cancelled";
    } else if (warnText) {
      var extra = "";
      if (subCount > 0) {
        extra = dragShift
          ? (" \u00b7 Moving +" + subCount + " " + subWord)
          : (" \u00b7 Hold Shift (+" + subCount + ")");
      }
      el.textContent = warnText + extra + " \u00b7 Right-click, Ctrl, or Esc to cancel";
      el.className = "rm-drag-hint is-warn";
    } else if (subCount > 0 && dragShift) {
      el.textContent = "Moving subtree (+" + subCount + " " + subWord + ") \u00b7 Release Shift for task only \u00b7 Esc to cancel";
      el.className = "rm-drag-hint is-subtree";
    } else if (subCount > 0) {
      el.textContent = "Hold Shift to also move " + subCount + " " + subWord + " \u00b7 Right-click, Ctrl, or Esc to cancel";
      el.className = "rm-drag-hint";
    } else {
      el.textContent = "Right-click, Ctrl, or Esc to cancel";
      el.className = "rm-drag-hint";
    }
    el.style.display = "block";
    positionDragHint(x || lastDragX, y || lastDragY);
  }

  function syncDragShift(nextShift) {
    var flag = !!nextShift;
    if (!dragging || dragCancelled || dragShift === flag) {
      return;
    }
    dragShift = flag;
    if (dragId && dropPlan) {
      var w = dragBackwardWarning(dragId, dropPlan.release, dropPlan.parentId, dragShift);
      if (placeholder && placeholder.parentNode) {
        updateDropIndicator(dropPlan.parentId, dropPlan.release, !!w, dragShift);
      }
      showDragHint(lastDragX, lastDragY, false, w);
    } else if (dragId) {
      showDragHint(lastDragX, lastDragY, false);
    }
  }

  function hideDragHint() {
    if (dragHint) {
      dragHint.style.display = "none";
    }
  }

  function clearPtrDragVisuals() {
    if (ptrGhost && ptrGhost.parentNode) {
      ptrGhost.parentNode.removeChild(ptrGhost);
    }
    ptrGhost = null;
    if (ptrCardEl) {
      ptrCardEl.classList.remove("is-dragging");
      ptrCardEl = null;
    }
    ptrPending = null;
    ptrDragging = false;
  }

  function startPtrDrag(pending, clientX, clientY, shiftKey) {
    menu.hidden = true;
    closeFibPop();
    clearSpotlight();
    ptrDragging = true;
    ptrCardEl = pending.card;
    ptrCardEl.classList.add("is-dragging");
    dragging = true;
    dragCancelled = false;
    dragShift = !!shiftKey;
    lastDragX = clientX;
    lastDragY = clientY;
    dragId = pending.task.id;
    dragHeight = pending.card.offsetHeight;
    dropPlan = null;

    var ghost = pending.card.cloneNode(true);
    ghost.className = pending.card.className + " rm-drag-ghost";
    ghost.style.width = pending.card.offsetWidth + "px";
    ghost.style.left = (clientX + 12) + "px";
    ghost.style.top = (clientY - 16) + "px";
    (app || document.body).appendChild(ghost);
    ptrGhost = ghost;
    showDragHint(clientX, clientY, false);
  }

  function updateDragTarget(targetEl, clientX, clientY) {
    showDragHint(clientX, clientY, false);
    var col = closestEl(targetEl, ".rm-col");
    if (!col) {
      clearDropHighlight();
      return;
    }
    highlightDropColumn(col);
    var release = col.getAttribute("data-release") || "";
    if (col.className.indexOf("is-folded") !== -1) {
      clearPlaceholder();
      var foldParent = parentToKeep(taskById(dragId), release);
      dropPlan = {parentId: foldParent, release: release};
      showDragHint(clientX, clientY, false, dragBackwardWarning(dragId, release, foldParent, dragShift));
      return;
    }
    ensurePlaceholder();
    if ((targetEl === placeholder || placeholder.contains(targetEl)) && dropPlan && dropPlan.release === release) {
      var curWarn = dragBackwardWarning(dragId, release, dropPlan.parentId, dragShift);
      updateDropIndicator(dropPlan.parentId, release, !!curWarn, dragShift);
      showDragHint(clientX, clientY, false, curWarn);
      return;
    }
    var cardHit = closestEl(targetEl, ".rm-card");
    if (cardHit) {
      var cid = parseInt(cardHit.getAttribute("data-id"), 10);
      if (cid === dragId || underTask(cid, dragId)) {
        clearPlaceholder();
        return;
      }
      placeUnderCard(cardHit, clientY);
      dropPlan = {parentId: cid, release: release};
      var subWarn = dragBackwardWarning(dragId, release, cid, dragShift);
      updateDropIndicator(cid, release, !!subWarn, dragShift);
      showDragHint(clientX, clientY, false, subWarn);
      return;
    }
    var stack = col.querySelector(".rm-cards");
    if (!stack) {
      clearPlaceholder();
      return;
    }
    if (placeholder.parentNode && placeholder.parentNode !== stack) {
      placeholder.parentNode.removeChild(placeholder);
    }
    insertAtY(stack, clientY);
    dropPlan = {parentId: DATA.rootId, release: release};
    var mainWarn = dragBackwardWarning(dragId, release, DATA.rootId, dragShift);
    updateDropIndicator(DATA.rootId, release, !!mainWarn, dragShift);
    showDragHint(clientX, clientY, false, mainWarn);
  }

  function finishDragDrop(eventShiftKey) {
    clearDropHighlight();
    clearDropVisuals();
    clearPtrDragVisuals();
    hideDragHint();
    if (placeholder && placeholder.parentNode) {
      placeholder.parentNode.removeChild(placeholder);
    }
    restoreRevealedNests();
    var wasCancelled = dragCancelled;
    var withSubtasks = !!(dragShift || eventShiftKey);
    var id = dragId;
    var plan = dropPlan;
    dragging = false;
    dragCancelled = false;
    dragShift = false;
    dragId = null;
    dropPlan = null;
    if (wasCancelled || !id || !plan) {
      return;
    }
    delete collapsedColumns[plan.release || ""];
    persistFolds();
    placeTask(id, plan.release, plan.parentId, withSubtasks);
  }

  function cancelDrag(x, y) {
    if (!dragging || dragCancelled) {
      clearPtrDragVisuals();
      return;
    }
    dragCancelled = true;
    dragId = null;
    dropPlan = null;
    suppressContextUntil = Date.now() + 450;
    clearPlaceholder();
    clearPtrDragVisuals();
    restoreRevealedNests();
    clearDropHighlight();
    if (x || y) {
      showDragHint(x, y, true);
    } else if (dragHint && dragHint.style.display === "block") {
      dragHint.textContent = "Drag cancelled";
      dragHint.className = "rm-drag-hint is-cancelled";
    }
  }

  function insertAtY(container, clientY) {
    var kids = container.children;
    var i;
    var node;
    var target;
    var rect;
    for (i = 0; i < kids.length; i++) {
      node = kids[i];
      if (node === placeholder) {
        continue;
      }
      if (node.className && (node.className.indexOf("rm-col-add") !== -1 || node.className.indexOf("rm-show-more-row") !== -1)) {
        if (placeholder.parentNode !== container || placeholder.nextSibling !== node) {
          container.insertBefore(placeholder, node);
        }
        return;
      }
      target = node.className && node.className.indexOf("rm-branch") !== -1
        ? (node.querySelector(".rm-card") || node)
        : node;
      rect = target.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        if (placeholder.parentNode !== container || placeholder.nextSibling !== node) {
          container.insertBefore(placeholder, node);
        }
        return;
      }
    }
    if (placeholder.parentNode !== container || container.lastElementChild !== placeholder) {
      container.appendChild(placeholder);
    }
  }

  function parentToKeep(task, release) {
    var ids = (task && task.parentIds) || [];
    var i;
    var parent;
    var parentRelease;
    for (i = 0; i < ids.length; i++) {
      if (!ids[i] || ids[i] === DATA.rootId) {
        continue;
      }
      parent = taskById(ids[i]);
      if (!parent || parent.isRoot) {
        continue;
      }
      parentRelease = primaryRelease(parent) || "";
      if (parentRelease !== (release || "")) {
        return parent.id;
      }
    }
    return DATA.rootId;
  }

  function placeUnderCard(cardHit, clientY) {
    var branch = cardHit.parentNode;
    var nest = branch.querySelector(".rm-nest");
    var inner = nest ? nest.querySelector(".rm-nest-inner") : null;
    if (inner) {
      revealNest(nest);
      insertAtY(inner, clientY);
      return;
    }
    if (placeholder.parentNode !== branch || placeholder.previousSibling !== cardHit) {
      branch.insertBefore(placeholder, cardHit.nextSibling);
    }
  }

  document.addEventListener("dragover", function (event) {
    if (!canEdit() || !dragging) {
      return;
    }
    if (dragCancelled) {
      positionDragHint(event.clientX, event.clientY);
      return;
    }
    if ((event.buttons & 2) || event.ctrlKey) {
      cancelDrag(event.clientX, event.clientY);
      return;
    }
    if (board.contains(event.target)) {
      positionDragHint(event.clientX, event.clientY);
      return;
    }
    showDragHint(event.clientX, event.clientY, false);
  });

  document.addEventListener("drag", function (event) {
    if (!dragging) {
      return;
    }
    if (!dragCancelled && ((event.buttons & 2) || event.ctrlKey)) {
      cancelDrag(event.clientX, event.clientY);
      return;
    }
    if (!dragCancelled && typeof event.shiftKey === "boolean") {
      syncDragShift(event.shiftKey);
    }
    if (event.clientX || event.clientY) {
      lastDragX = event.clientX;
      lastDragY = event.clientY;
      positionDragHint(event.clientX, event.clientY);
    }
  });

  document.addEventListener("mousedown", function (event) {
    if (dragging && event.button === 2) {
      event.preventDefault();
      event.stopPropagation();
      cancelDrag(event.clientX, event.clientY);
    }
  }, true);

  document.addEventListener("pointerdown", function (event) {
    if (dragging && event.button === 2) {
      event.preventDefault();
      event.stopPropagation();
      cancelDrag(event.clientX, event.clientY);
    }
  }, true);

  document.addEventListener("contextmenu", function (event) {
    if (dragging || Date.now() < suppressContextUntil) {
      event.preventDefault();
      event.stopPropagation();
      if (dragging) {
        cancelDrag(event.clientX, event.clientY);
      }
    }
  }, true);

  document.addEventListener("keydown", function (event) {
    if (!dragging) {
      return;
    }
    if (event.key === "Escape" || event.key === "Control") {
      cancelDrag(0, 0);
    } else if (event.key === "Shift") {
      syncDragShift(true);
    }
  }, true);

  document.addEventListener("keyup", function (event) {
    if (dragging && event.key === "Shift") {
      syncDragShift(false);
    }
  }, true);

  document.addEventListener("mousemove", function (event) {
    if (!canEdit()) {
      return;
    }
    if (ptrPending && !ptrDragging) {
      if (!(event.buttons & 1)) {
        ptrPending = null;
        return;
      }
      var dx = event.clientX - ptrPending.startX;
      var dy = event.clientY - ptrPending.startY;
      if (dx * dx + dy * dy >= 25) {
        var p = ptrPending;
        ptrPending = null;
        startPtrDrag(p, event.clientX, event.clientY, event.shiftKey);
      } else {
        return;
      }
    }
    if (!ptrDragging) {
      return;
    }
    if (dragCancelled) {
      positionDragHint(event.clientX, event.clientY);
      return;
    }
    if ((event.buttons & 2) || event.ctrlKey) {
      cancelDrag(event.clientX, event.clientY);
      return;
    }
    dragShift = !!event.shiftKey;
    if (ptrGhost) {
      ptrGhost.style.left = (event.clientX + 12) + "px";
      ptrGhost.style.top = (event.clientY - 16) + "px";
    }
    var scroller = document.querySelector(".rm-scroll");
    if (scroller) {
      var sb = scroller.getBoundingClientRect();
      if (event.clientX < sb.left + 44) { scroller.scrollLeft -= 16; }
      else if (event.clientX > sb.right - 44) { scroller.scrollLeft += 16; }
      if (event.clientY < sb.top + 44) { scroller.scrollTop -= 14; }
      else if (event.clientY > sb.bottom - 44) { scroller.scrollTop += 14; }
    }
    var hit = document.elementFromPoint(event.clientX, event.clientY);
    if (hit && board.contains(hit)) {
      updateDragTarget(hit, event.clientX, event.clientY);
    } else {
      showDragHint(event.clientX, event.clientY, false);
    }
  });

  document.addEventListener("mouseup", function (event) {
    if (ptrPending && !ptrDragging) {
      ptrPending = null;
      return;
    }
    if (!ptrDragging) {
      return;
    }
    finishDragDrop(event.shiftKey);
  });

  board.addEventListener("dragover", function (event) {
    if (!canEdit() || !dragging || dragCancelled || !dragId) {
      return;
    }
    if ((event.buttons & 2) || event.ctrlKey) {
      cancelDrag(event.clientX, event.clientY);
      return;
    }
    dragShift = !!event.shiftKey;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
    updateDragTarget(event.target, event.clientX, event.clientY);
  });

  board.addEventListener("drop", function (event) {
    event.preventDefault();
    finishDragDrop(event.shiftKey);
  });
  //</edit>

  function foldParentTimeline() {
    if (DATA.mode !== "phabricator") {
      return;
    }
    var frame = null;
    try {
      frame = window.frameElement;
    } catch (error) {
      return;
    }
    if (!frame || frame.getAttribute("data-roadmap-own") !== "1") {
      return;
    }
    if (frame.closest && frame.closest(".phui-timeline-view")) {
      return;
    }
    var parentDoc;
    try {
      parentDoc = window.parent.document;
    } catch (error) {
      return;
    }
    if (!parentDoc || !parentDoc.documentElement) {
      return;
    }
    var rootEl = parentDoc.documentElement;
    if (rootEl.className.indexOf("rm-history-ready") !== -1) {
      return;
    }
    var timelines = parentDoc.querySelectorAll(".phui-timeline-view");
    var t;
    for (t = 0; t < timelines.length; t++) {
      groupMinorTimelineEvents(parentDoc, timelines[t]);
    }
    rootEl.className += (rootEl.className ? " " : "") + "rm-history-ready";
  }

  function groupMinorTimelineEvents(doc, timeline) {
    var children = Array.prototype.slice.call(timeline.children);
    var run = [];
    var minorCount = 0;
    var i;
    var el;
    var isMinor;
    var isSpacer;
    var isMajor;

    function flushRun() {
      if (!minorCount) {
        run = [];
        return;
      }
      // Trim leading/trailing pure spacers from the hidden group so one clean spacer stays between sections
      while (run.length && !run[0].querySelector(".phui-timeline-minor-event")) {
        run.shift();
      }
      while (run.length > 1 && run[run.length - 1].className.indexOf("phui-timeline-spacer") !== -1) {
        run.pop();
      }
      var items = run.slice();
      var count = minorCount;
      var first = items[0];
      var shell = doc.createElement("div");
      shell.className = "phui-timeline-shell rm-history-shell";
      var btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "rm-history-toggle";
      var caret = doc.createElement("span");
      caret.className = "rm-history-caret";
      caret.textContent = "▸";
      var label = doc.createElement("span");
      label.className = "rm-history-label";
      var noun = count === 1 ? "history update" : "history updates";
      label.textContent = "Show " + count + " " + noun;
      btn.appendChild(caret);
      btn.appendChild(label);
      shell.appendChild(btn);

      var k;
      for (k = 0; k < items.length; k++) {
        if (items[k].className.indexOf("rm-history-hidden") === -1) {
          items[k].className += " rm-history-hidden";
        }
      }
      btn.addEventListener("click", function () {
        var open = btn.className.indexOf("is-open") === -1;
        var j;
        if (open) {
          btn.className += " is-open";
          label.textContent = "Hide " + count + " " + noun;
          for (j = 0; j < items.length; j++) {
            items[j].className = items[j].className.replace(/\s*rm-history-hidden/g, "");
          }
        } else {
          btn.className = btn.className.replace(/\s*is-open/g, "");
          label.textContent = "Show " + count + " " + noun;
          for (j = 0; j < items.length; j++) {
            if (items[j].className.indexOf("rm-history-hidden") === -1) {
              items[j].className += " rm-history-hidden";
            }
          }
        }
      });
      if (first && first.parentNode) {
        first.parentNode.insertBefore(shell, first);
      }
      run = [];
      minorCount = 0;
    }

    for (i = 0; i < children.length; i++) {
      el = children[i];
      if (!el.className) {
        continue;
      }
      isSpacer = el.className.indexOf("phui-timeline-spacer") !== -1;
      if (isSpacer) {
        if (minorCount > 0) {
          run.push(el);
        }
        continue;
      }
      if (el.className.indexOf("phui-timeline-shell") === -1) {
        continue;
      }
      if (el.className.indexOf("rm-history-shell") !== -1) {
        flushRun();
        continue;
      }
      isMinor = !!el.querySelector(".phui-timeline-minor-event");
      isMajor = !!el.querySelector(".phui-timeline-major-event");
      if (isMinor) {
        run.push(el);
        minorCount++;
      } else {
        flushRun();
      }
    }
    flushRun();
  }

  function ping(message, sticky) {
    if (toastTimer) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    toast.hidden = false;
    toast.className = "rm-toast" + (sticky ? " is-loading" : "");
    toast.innerHTML = "";
    if (sticky) {
      var sp = document.createElement("span");
      sp.className = "rm-spin";
      sp.setAttribute("aria-hidden", "true");
      toast.appendChild(sp);
    }
    var txt = document.createElement("span");
    txt.textContent = message;
    toast.appendChild(txt);
    if (!sticky) {
      toastTimer = window.setTimeout(function () {
        toast.hidden = true;
        toast.className = "rm-toast";
        toastTimer = null;
      }, 2400);
    }
  }
})();
