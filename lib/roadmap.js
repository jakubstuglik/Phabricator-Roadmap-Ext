(function () {
  var dataEl = document.getElementById("roadmap-data");
  if (!dataEl) {
    return;
  }
  var DATA = JSON.parse(dataEl.textContent);
  var showLines = true;
  var dragging = false;
  var collapsedColumns = {};
  var collapsedNodes = {};
  var openOnly = {};
  var dragId = null;
  var busLanes = [];
  var dragHeight = 72;
  var dropPlan = null;
  var pendingFlash = 0;
  var placeholder = null;

  var app = document.getElementById("rm-app");
  var board = document.getElementById("rm-board");
  var menu = document.getElementById("rm-menu");
  var panel = document.getElementById("rm-panel");
  var toast = document.getElementById("rm-toast");

  document.getElementById("rm-enlarge").addEventListener("click", enlarge);
  document.getElementById("rm-fold").addEventListener("click", function () {
    var i;
    collapsedNodes = {};
    for (i = 0; i < DATA.tasks.length; i++) {
      if (!DATA.tasks[i].isRoot && sameColumnKids(DATA.tasks[i]) && depthOf(DATA.tasks[i]) >= 1) {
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
  seedFolds();
  var releaseFocus = applyReleaseFocus();
  var editFocus = applyEditFocus();
  document.addEventListener("click", function (event) {
    if (menu.hidden || menu.contains(event.target)) {
      return;
    }
    menu.hidden = true;
    event.stopPropagation();
    event.preventDefault();
  }, true);
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" || event.keyCode === 27) {
      menu.hidden = true;
      panel.hidden = true;
      shrink();
    }
  });
  window.addEventListener("resize", drawLines);

  render();
  if (editFocus || releaseFocus) {
    window.setTimeout(function () {
      flashCard(editFocus || releaseFocus);
    }, 80);
  }

  //<edit>
  function canEdit() {
    if (DATA.mode === "phabricator") {
      return true;
    }
    return !!(DATA.conduit && DATA.conduit.token);
  }
  //</edit>

  function taskById(id) {
    var i;
    for (i = 0; i < DATA.tasks.length; i++) {
      if (DATA.tasks[i].id === id) {
        return DATA.tasks[i];
      }
    }
    return null;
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
      if (collapsedNodes[parent.id]) {
        return true;
      }
      parent = sameReleaseParent(parent);
    }
    return false;
  }

  function foldKey() {
    return "rm-fold3-" + DATA.rootId;
  }

  function keepKey() {
    return "rm-keep-" + DATA.rootId;
  }

  function focusKey() {
    return "rm-focus-" + DATA.rootId;
  }

  function editKey() {
    return "rm-edit-" + DATA.rootId;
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
        || !!sessionStorage.getItem(focusKey())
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
      return;
    }
    if (saved && saved.nodes) {
      collapsedNodes = saved.nodes;
    } else {
      for (i = 0; i < DATA.tasks.length; i++) {
        if (!DATA.tasks[i].isRoot && sameColumnKids(DATA.tasks[i]) && depthOf(DATA.tasks[i]) >= 2) {
          collapsedNodes[DATA.tasks[i].id] = true;
        }
      }
    }
    var names = releaseNames();
    collapsedColumns = {};
    for (i = 0; i < names.length; i++) {
      if (releaseKind(names[i]) === "past") {
        collapsedColumns[names[i]] = true;
      }
    }
  }

  function persistFolds() {
    try {
      sessionStorage.setItem(foldKey(), JSON.stringify({
        nodes: collapsedNodes,
        columns: collapsedColumns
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

  function releaseNames() {
    var names = [];
    var seen = {};
    var i;
    var rel;
    for (i = 0; i < DATA.tasks.length; i++) {
      rel = primaryRelease(DATA.tasks[i]);
      if (!rel || seen[rel]) {
        continue;
      }
      seen[rel] = true;
      names.push(rel);
    }
    names.sort(cmpRel);
    return names;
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

  function openSubtasks(task) {
    var out = [];
    var i;
    var child;
    var ids = task.subtaskIds || [];
    for (i = 0; i < ids.length; i++) {
      child = taskById(ids[i]);
      if (child && !isClosed(child)) {
        out.push(child);
      }
    }
    return out;
  }

  function isBlocked(task) {
    return !isClosed(task) && openSubtasks(task).length > 0;
  }

  function isLate(task) {
    if (isClosed(task) || !task.dueEpoch) {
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
    if (task.status === "progress") {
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

  function render() {
    var root = rootTask();
    document.getElementById("rm-title").textContent = root
      ? root.monogram + " " + root.title
      : "Roadmap";
    if (root) {
      var titleLink = document.getElementById("rm-title-link");
      titleLink.href = root.uri;
      titleLink.target = "_blank";
      titleLink.rel = "noopener";
    }
    var kick = document.querySelector(".rm-kicker");
    if (kick) {
      var current = currentReleases();
      kick.textContent = current.length
        ? "Current " + current.join(", ")
        : "No release tag on this roadmap";
    }
    board.innerHTML = "";
    var names = releaseNames();
    var unplanned = tasksIn(null);
    if (unplanned.length || dragging) {
      board.appendChild(columnEl(null, "No release", unplanned));
    }
    var i;
    for (i = 0; i < names.length; i++) {
      board.appendChild(columnEl(names[i], names[i], tasksIn(names[i])));
    }
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "rm-wires");
    svg.setAttribute("id", "rm-wires");
    board.appendChild(svg);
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
    var i;
    for (i = 0; i < tasks.length; i++) {
      if (!isClosed(tasks[i])) {
        open++;
      }
      if (tasks[i].fibonacci && !tasks[i].hasRoadmap) {
        assigned += Number(tasks[i].fibonacci);
      }
    }
    var capacity = releaseCapacity(release);
    var over = capacity && assigned > capacity;
    var wide = kind === "current" || release === nextReleaseName();
    var foldedColumn = !!collapsedColumns[release || ""];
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
    chev.className = "rm-chev" + (collapsedColumns[release || ""] ? " is-shut" : "");
    chev.setAttribute("data-fold", "col:" + (release || ""));
    chev.innerHTML = '<span class="rm-caret">▾</span>';
    chev.title = "Fold this release";
    chev.addEventListener("click", function (event) {
      event.stopPropagation();
      var key = release || "";
      var foldedNow = !collapsedColumns[key];
      if (foldedNow) {
        collapsedColumns[key] = true;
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
    var onlyBtn = document.createElement("button");
    onlyBtn.type = "button";
    onlyBtn.className = "rm-text";
    onlyBtn.textContent = openOnly[release || ""] ? "Show all" : "Open only";
    onlyBtn.title = "Show only open tasks in this release";
    onlyBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      var key = release || "";
      openOnly[key] = !openOnly[key];
      render();
    });
    row.appendChild(name);
    row.appendChild(kindEl);
    if (openDot) {
      row.appendChild(openDot);
    }
    row.appendChild(onlyBtn);
    row.appendChild(chev);
    head.appendChild(row);
    var meta = document.createElement("div");
    meta.className = "rm-col-meta";
    meta.textContent = (!release ? "Tasks with no matching tag · " : "")
      + open + " open · " + assigned
      + (capacity ? " / " + capacity : "") + " days";
    head.appendChild(meta);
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
    nest.className = "rm-nest rm-col-nest" + (collapsedColumns[release || ""] ? " is-closed" : "");
    nest.setAttribute("data-fold", "col:" + (release || ""));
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
        tops.push(tasks[i]);
      }
    }
    tops.sort(byPriority);
    if (!tops.length) {
      var empty = document.createElement("div");
      empty.className = "rm-empty";
      empty.textContent = "Empty";
      cards.appendChild(empty);
    }
    for (i = 0; i < tops.length; i++) {
      renderBranch(cards, tops[i], tasks, idSet, true);
    }
    nest.appendChild(cards);
    col.appendChild(nest);
    //<edit>
    if (canEdit()) {
    col.addEventListener("dragover", function (event) {
      event.preventDefault();
      if (col.className.indexOf("rm-drop") === -1) {
        col.className += " rm-drop";
      }
      dragging = true;
    });
    col.addEventListener("dragleave", function () {
      col.className = col.className.replace(" rm-drop", "");
    });
    col.addEventListener("drop", function (event) {
      event.preventDefault();
      col.className = col.className.replace(" rm-drop", "");
    });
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

  function revealColumnTasks(release) {
    var list = tasksIn(release);
    var i;
    for (i = 0; i < list.length; i++) {
      delete collapsedNodes[list[i].id];
    }
    persistFolds();
  }

  function columnWidth(release, tasks, folded) {
    if (folded) {
      return 40;
    }
    var kind = releaseKind(release);
    var wide = kind === "current" || release === nextReleaseName();
    var levels = columnLevels(tasks);
    return (wide ? 400 : 280) + Math.max(0, levels - 1) * 28;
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
        kids.push(child);
      }
    }
    kids.sort(byPriority);
    if (kids.length) {
      var nest = document.createElement("div");
      nest.className = "rm-nest" + (collapsedNodes[task.id] ? " is-closed" : "");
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
    card.draggable = canEdit() && !task.locked && task.status !== "duplicate";
    //</edit>
    var meta = document.createElement("div");
    meta.className = "rm-meta";
    var avatar = document.createElement("span");
    avatar.className = "rm-avatar";
    avatar.textContent = initials(task.owner);
    avatar.title = task.owner || "Unassigned";
    meta.appendChild(avatar);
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
    } else if (task.points) {
      var pts = document.createElement("span");
      pts.textContent = task.points + " pts";
      meta.appendChild(pts);
    }
    var idrow = document.createElement("div");
    idrow.className = "rm-idrow";
    idrow.appendChild(taskLink(task));
    if (task.hasRoadmap) {
      var badge = document.createElement("span");
      badge.className = "rm-badge";
      badge.textContent = "Roadmap";
      idrow.appendChild(badge);
    }
    var fold = null;
    if (sameColumnKids(task)) {
      fold = document.createElement("button");
      fold.type = "button";
      fold.className = "rm-chev" + (collapsedNodes[task.id] ? " is-shut" : "");
      fold.setAttribute("data-fold", "task:" + task.id);
      fold.innerHTML = '<span class="rm-caret">▾</span>';
      fold.title = collapsedNodes[task.id] ? "Unfold" : "Fold";
      fold.addEventListener("mousedown", function (event) {
        event.stopPropagation();
      });
      fold.addEventListener("click", function (event) {
        event.stopPropagation();
        if (collapsedNodes[task.id]) {
          delete collapsedNodes[task.id];
        } else {
          collapsedNodes[task.id] = true;
        }
        persistFolds();
        var branch = card.parentNode;
        var nest = branch ? branch.querySelector(".rm-nest") : null;
        if (nest && nest.parentNode === branch) {
          animateNest(nest, !!collapsedNodes[task.id]);
          fold.className = "rm-chev" + (collapsedNodes[task.id] ? " is-shut" : "");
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
    card.appendChild(titleRow);
    if (task.fibonacci) {
      var days = document.createElement("span");
      days.className = "rm-days" + (isLate(task) ? " rm-late" : "");
      days.textContent = task.fibonacci + "d";
      meta.insertBefore(days, spacer);
    }
    card.appendChild(meta);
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
    card.addEventListener("dragstart", function (event) {
      dragging = true;
      dragId = task.id;
      dragHeight = card.offsetHeight;
      dropPlan = null;
      event.dataTransfer.setData("text/plain", String(task.id));
      event.dataTransfer.effectAllowed = "move";
    });
    card.addEventListener("dragend", function () {
      dragging = false;
      dragId = null;
      if (placeholder && placeholder.parentNode) {
        placeholder.parentNode.removeChild(placeholder);
      }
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

  function drawLines() {
    var svg = document.getElementById("rm-wires");
    if (!svg) {
      return;
    }
    svg.innerHTML = "";
    if (!showLines) {
      sizeWires(svg);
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
        if (!neighborBands(closestEl(to, ".rm-col"), closestEl(from, ".rm-col"))) {
          continue;
        }
        fromCol = columnIndex(primaryRelease(child));
        toCol = columnIndex(primaryRelease(task));
        if (fromCol < 0 || toCol < 0 || fromCol === toCol) {
          continue;
        }
        pairs.push({from: from, to: to, wrong: fromCol < toCol});
      }
    }
    busLanes = [];
    for (i = 0; i < pairs.length; i++) {
      curveWire(svg, pairs[i].to, pairs[i].from);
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

  function curveWire(svg, parentEl, childEl) {
    var ns = "http://www.w3.org/2000/svg";
    if (!svg.querySelector("marker")) {
      var defs = document.createElementNS(ns, "defs");
      var marker = document.createElementNS(ns, "marker");
      marker.setAttribute("id", "rm-arrow");
      marker.setAttribute("viewBox", "0 0 10 10");
      marker.setAttribute("refX", "0");
      marker.setAttribute("refY", "5");
      marker.setAttribute("markerWidth", "10");
      marker.setAttribute("markerHeight", "10");
      marker.setAttribute("markerUnits", "userSpaceOnUse");
      marker.setAttribute("orient", "auto");
      var head = document.createElementNS(ns, "path");
      head.setAttribute("d", "M0,1 L9,5 L0,9 Z");
      head.setAttribute("fill", "#5c6b82");
      marker.appendChild(head);
      defs.appendChild(marker);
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
    var d = "M" + x1 + "," + y1
      + " C" + (x1 + dir * pull) + "," + y1
      + " " + (x2 - dir * pull) + "," + y2
      + " " + x2 + "," + y2;
    var path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "#5c6b82");
    path.setAttribute("stroke-width", "1.6");
    path.setAttribute("marker-end", "url(#rm-arrow)");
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

  function columnsBetween(x1, x2) {
    var cols = board.querySelectorAll(".rm-col");
    var left = Math.min(x1, x2);
    var right = Math.max(x1, x2);
    var count = 0;
    var i;
    var mid;
    var box;
    for (i = 0; i < cols.length; i++) {
      box = boxOf(cols[i]);
      mid = (box.left + box.right) / 2;
      if (mid > left + 8 && mid < right - 8) {
        count++;
      }
    }
    return count;
  }

  function reserveBus(top, bottom, x1, x2) {
    var left = Math.min(x1, x2);
    var right = Math.max(x1, x2);
    if (bottom < top + 16) {
      bottom = top + 16;
    }
    var gaps = [{a: top, b: bottom}];
    var i;
    var g;
    var lane;
    var next;
    for (i = 0; i < busLanes.length; i++) {
      lane = busLanes[i];
      if (right < lane.x1 || left > lane.x2) {
        continue;
      }
      next = [];
      for (g = 0; g < gaps.length; g++) {
        if (lane.y <= gaps[g].a + 12 || lane.y >= gaps[g].b - 12) {
          next.push(gaps[g]);
          continue;
        }
        if (lane.y - 14 > gaps[g].a) {
          next.push({a: gaps[g].a, b: lane.y - 14});
        }
        if (lane.y + 14 < gaps[g].b) {
          next.push({a: lane.y + 14, b: gaps[g].b});
        }
      }
      gaps = next;
    }
    var best = null;
    for (g = 0; g < gaps.length; g++) {
      if (!best || gaps[g].b - gaps[g].a > best.b - best.a) {
        best = gaps[g];
      }
    }
    var y = best ? (best.a + best.b) / 2 : top;
    var guard = 0;
    var clash = true;
    while (clash && guard < 16) {
      clash = false;
      for (i = 0; i < busLanes.length; i++) {
        lane = busLanes[i];
        if (Math.abs(lane.y - y) < 7 && !(right < lane.x1 || left > lane.x2)) {
          clash = true;
          break;
        }
      }
      if (clash) {
        y = Math.min(bottom, top + (guard + 1) * 8);
      }
      guard++;
    }
    busLanes.push({y: y, x1: left, x2: right});
    return y;
  }

  function wire(svg, fromEl, toEl, wrongWay) {
    var a = boxOf(fromEl);
    var b = boxOf(toEl);
    var ltr = (a.left + a.right) <= (b.left + b.right);
    var x1 = ltr ? a.right : a.left;
    var x2 = ltr ? b.left : b.right;
    var y1 = (a.top + a.bottom) / 2;
    var y2 = (b.top + b.bottom) / 2;
    var d;
    var bus = columnsBetween(x1, x2) > 0;
    if (!bus) {
      var mid = (x1 + x2) / 2;
      d = "M" + x1 + "," + y1 + " L" + mid + "," + y1 + " L" + mid + "," + y2 + " L" + x2 + "," + y2;
    } else {
      var fromCol = closestEl(fromEl, ".rm-col");
      var toCol = closestEl(toEl, ".rm-col");
      var fc = boxOf(fromCol);
      var tc = boxOf(toCol);
      var xOut = ltr ? fc.right - 6 : fc.left + 6;
      var xIn = ltr ? tc.left + 6 : tc.right - 6;
      var floor = 0;
      var ceiling = 100000;
      var cols = board.querySelectorAll(".rm-col");
      var i;
      var box;
      var cards;
      var head;
      var c;
      for (i = 0; i < cols.length; i++) {
        box = boxOf(cols[i]);
        var midX = (box.left + box.right) / 2;
        if (!(midX > Math.min(x1, x2) + 8 && midX < Math.max(x1, x2) - 8)) {
          continue;
        }
        ceiling = Math.min(ceiling, box.bottom - 8);
        cards = cols[i].querySelectorAll(".rm-card");
        if (!cards.length) {
          head = cols[i].querySelector(".rm-col-head");
          if (head) {
            floor = Math.max(floor, boxOf(head).bottom);
          }
          continue;
        }
        for (c = 0; c < cards.length; c++) {
          floor = Math.max(floor, boxOf(cards[c]).bottom);
        }
      }
      var yBus = reserveBus(floor + 10, Math.min(ceiling, floor + 28), xOut, xIn);
      d = "M" + x1 + "," + y1
        + " L" + xOut + "," + y1
        + " L" + xOut + "," + yBus
        + " L" + xIn + "," + yBus
        + " L" + xIn + "," + y2
        + " L" + x2 + "," + y2;
    }
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", wrongWay ? "#9f2d2d" : "#243044");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-linecap", "butt");
    svg.appendChild(path);
    return bus;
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
      addItem(iconRelease(), "Set release", function () {
        openReleasePicker(task);
      });
      addItem(iconEdit(), "Edit task", function () {
        editTask(task);
      });
    }
    if (release) {
      addItem(iconDays(), "Set Fibonacci days", function () {
        openPhabricator("/roadmap/dialog/capacity/?root="
          + encodeURIComponent(DATA.rootId)
          + "&release=" + encodeURIComponent(release));
      });
    }
    addItem(iconPlus(), "Add task", function () {
      if (DATA.mode !== "phabricator") {
        askTitle(function (title) {
          write({
            action: "create",
            title: title,
            anchorId: task ? task.id : 0,
            release: release || ""
          });
        });
        return;
      }
      var query = "root=" + encodeURIComponent(DATA.rootId)
        + "&release=" + encodeURIComponent(release || "")
        + "&anchor=" + encodeURIComponent(task ? task.id : "");
      openPhabricator("/roadmap/dialog/create/?" + query);
    });
    if (task && !task.locked && !task.closed && task.status !== "duplicate") {
      addItem(iconClose(), "Close", function () {
        closeTask(task);
      });
    }
    if (task && !task.locked && task.status !== "duplicate") {
      addItem(iconCopy(), "Close as duplicate", function () {
        openPhabricator("/search/rel/task.close-as-duplicate/" + task.phid + "/");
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
    try {
      sessionStorage.setItem(editKey(), JSON.stringify({
        id: task.id,
        from: primaryRelease(task) || ""
      }));
    } catch (error) {
      return;
    }
    keepFoldsAcrossReload();
    var popup = window.open(
      "/maniphest/task/edit/" + task.id + "/",
      "roadmap-edit-" + task.id);
    if (!popup) {
      try {
        sessionStorage.removeItem(editKey());
      } catch (error) {
        return;
      }
      ping("Allow pop-up windows to edit the task.");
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

  function releaseChoices() {
    var names = [];
    var seen = {};
    var rows = DATA.releases || [];
    var i;
    for (i = 0; i < rows.length; i++) {
      if (rows[i].name && !seen[rows[i].name]) {
        seen[rows[i].name] = true;
        names.push(rows[i].name);
      }
    }
    names.sort(cmpRel);
    return names;
  }

  function openReleasePicker(task) {
    var current = primaryRelease(task) || "";
    menu.innerHTML = "";
    menu.hidden = false;
    var label = document.createElement("div");
    label.className = "rm-menu-label";
    label.textContent = "Release for " + task.monogram;
    menu.appendChild(label);
    addReleaseChoice(task, current, "", "No release");
    var names = releaseChoices();
    var i;
    for (i = 0; i < names.length; i++) {
      addReleaseChoice(task, current, names[i], names[i]);
    }
  }

  function addReleaseChoice(task, current, value, text) {
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = text + (value === current ? "  · current" : "");
    if (value === current) {
      button.disabled = true;
    }
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      menu.hidden = true;
      setTaskRelease(task, value);
    });
    menu.appendChild(button);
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

  function openPhabricator(path) {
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
      var wf = new JXlib.Workflow(path);
      wf.listen("finally", function () {
        window.location.reload();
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

  function askTitle(fn) {
    var title = window.prompt("Task title");
    if (title && title.replace(/\s/g, "")) {
      fn(title);
    }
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
    panel.appendChild(row("Fibonacci days", task.fibonacci ? String(task.fibonacci) : "—"));
    panel.appendChild(row("Deadline", task.due || "No deadline field"));
    if (task.hasRoadmap) {
      panel.appendChild(row("Nested roadmap", "This task has its own RoadmapPhabricatorRender. Its subtasks are on this board."));
    }
    panel.appendChild(row("Release", (task.releases || []).join(", ") || "No release"));
    panel.appendChild(linkRow("Blocked by", blocked));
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
    for (i = 0; i < parts.parents.length; i++) {
      if (i) {
        row.appendChild(crumbSep("→"));
      }
      row.appendChild(crumbJump(parts.parents[i]));
    }
    if (parts.parents.length) {
      row.appendChild(crumbSep("→"));
    }
    row.appendChild(crumbHere(parts.self));
    for (i = 0; i < parts.children.length; i++) {
      row.appendChild(crumbSep(i ? "," : "→"));
      row.appendChild(crumbJump(parts.children[i]));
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

  function focusTask(id) {
    var task = taskById(id);
    if (!task) {
      return;
    }
    delete collapsedColumns[primaryRelease(task) || ""];
    var parent = sameReleaseParent(task);
    var guard = 0;
    while (parent && guard < 12) {
      guard++;
      delete collapsedNodes[parent.id];
      parent = sameReleaseParent(parent);
    }
    persistFolds();
    render();
    window.setTimeout(function () {
      flashCard(id);
    }, 60);
  }

  function applyReleaseFocus() {
    var raw = null;
    try {
      raw = sessionStorage.getItem(focusKey());
      sessionStorage.removeItem(focusKey());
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
    if (now === (pending.from || "")) {
      return 0;
    }
    delete collapsedColumns[now];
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
    return task.id;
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
    }, 2400);
  }

  function revealCard(card) {
    var scroller = document.querySelector(".rm-scroll");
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
    if (now === (pending.from || "")) {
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
    return !!openOnly[key] && isClosed(task);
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
      var guard = 0;
      while (current && guard < 20) {
        guard++;
        var parentId = parentIn(current, ids);
        if (!parentId) {
          break;
        }
        depth++;
        current = taskById(parentId);
      }
      if (depth > max) {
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
        closed = !!collapsedColumns[key.substring(4)];
      } else if (key.indexOf("task:") === 0) {
        closed = !!collapsedNodes[parseInt(key.substring(5), 10)];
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
        closed = !!collapsedColumns[key.substring(4)];
      } else if (key.indexOf("task:") === 0) {
        closed = !!collapsedNodes[parseInt(key.substring(5), 10)];
      } else {
        continue;
      }
      chevs[i].className = "rm-chev" + (closed ? " is-shut" : "");
    }
    window.setTimeout(drawLines, 360);
  }

  function animateNest(nest, closed) {
    nest.style.overflow = "hidden";
    nest.style.transition = "max-height .34s ease";
    if (closed) {
      nest.style.maxHeight = nest.scrollHeight + "px";
      nest.offsetHeight;
      nest.style.maxHeight = "0px";
      nest.addEventListener("transitionend", function done(event) {
        if (event.propertyName !== "max-height") {
          return;
        }
        if (nest.className.indexOf("is-closed") === -1) {
          nest.className += " is-closed";
        }
        nest.style.maxHeight = "";
        nest.removeEventListener("transitionend", done);
      });
      return;
    }
    nest.style.maxHeight = "0px";
    nest.className = nest.className.replace(" is-closed", "");
    nest.offsetHeight;
    nest.style.maxHeight = nest.scrollHeight + "px";
    nest.addEventListener("transitionend", function done(event) {
      if (event.propertyName !== "max-height") {
        return;
      }
      nest.style.maxHeight = "";
      nest.removeEventListener("transitionend", done);
    });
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
  function placeTask(id, release, parentId) {
    var task = taskById(id);
    if (!task || task.status === "duplicate" || parentId === id) {
      return;
    }
    var previousReleases = (task.releases || []).slice();
    var previousParents = (task.parentIds || []).slice();
    var nextRelease = release ? [release] : [];
    var sameRelease = previousReleases.join(",") === nextRelease.join(",");
    var sameParent = previousParents.length === 1 && previousParents[0] === parentId;
    if (sameRelease && sameParent) {
      return;
    }
    task.releases = nextRelease;
    task.parentIds = [parentId];
    render();
    write({
      action: "place",
      taskId: id,
      release: release || "",
      parentId: parentId,
      previousReleases: previousReleases
    }, function () {
      task.releases = previousReleases;
      task.parentIds = previousParents;
      render();
    });
  }

  function moveTask(id, release) {
    var task = taskById(id);
    if (!task || task.status === "duplicate") {
      return;
    }
    if (primaryRelease(task) === release) {
      return;
    }
    var previous = task.releases.slice();
    task.releases = release ? [release] : [];
    render();
    write({action: "move", taskId: id, release: release}, function () {
      task.releases = previous;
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
    task.status = "resolved";
    task.statusName = "Resolved";
    task.closed = true;
    render();
    write({action: "close", taskId: task.id}, function () {
      task.status = previousStatus;
      task.statusName = previousName;
      task.closed = previousClosed;
      render();
    });
  }

  function write(payload, onFail) {
    if (!canEdit()) {
      return;
    }
    if (DATA.mode === "phabricator") {
      fetch(DATA.api, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-Phabricator-Csrf": DATA.csrf
        },
        body: JSON.stringify(payload)
      }).then(function (response) {
        return response.json();
      }).then(function (body) {
        if (!body || body.error) {
          throw new Error(body && body.error ? body.error : "Save failed");
        }
        if (body.graph) {
          adopt(body.graph);
        }
        ping("Saved");
      }).catch(function (error) {
        if (onFail) {
          onFail();
        }
        ping(error.message || "Could not save");
      });
      return;
    }
    conduitWrite(payload).then(function () {
      ping("Saved");
    }).catch(function () {
      conduitForm(payload);
      ping("Sent to Phabricator");
    });
  }

  function adopt(graph) {
    DATA.tasks = graph.tasks;
    DATA.releases = graph.releases;
    DATA.rootId = graph.rootId;
    var flashId = pendingFlash;
    pendingFlash = 0;
    render();
    if (flashId) {
      window.setTimeout(function () {
        flashCard(flashId);
      }, 60);
    }
  }

  function conduitWrite(payload) {
    var task;
    var transactions;
    var objectId = null;
    if (payload.action === "place") {
      task = taskById(payload.taskId);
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
      transactions = moveTransactions(task, payload.release);
      objectId = task.phid;
    } else if (payload.action === "duplicate") {
      task = taskById(payload.taskId);
      var into = taskById(payload.intoId);
      if (!into) {
        return Promise.reject(new Error("Task not in this roadmap"));
      }
      transactions = [{type: "mergedinto", value: into.phid}];
      objectId = task.phid;
    } else if (payload.action === "create") {
      transactions = createTransactions(payload);
      objectId = null;
    } else if (payload.action === "close") {
      task = taskById(payload.taskId);
      transactions = [{type: "status", value: "resolved"}];
      objectId = task.phid;
    } else {
      return Promise.reject(new Error("Unknown action"));
    }
    var params = {transactions: transactions};
    if (objectId) {
      params.objectIdentifier = objectId;
    }
    return conduit("maniphest.edit", params);
  }

  function moveTransactions(task, release) {
    var remove = [];
    var i;
    var known;
    for (i = 0; i < (task.releases || []).length; i++) {
      known = releasePhid(task.releases[i]);
      if (known) {
        remove.push(known);
      }
    }
    var transactions = [];
    if (remove.length) {
      transactions.push({type: "projects.remove", value: remove});
    }
    if (release && releasePhid(release)) {
      transactions.push({type: "projects.add", value: [releasePhid(release)]});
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
    if (anchor) {
      var parents = anchor.parentIds || [];
      var parent = parents.length ? taskById(parents[0]) : anchor;
      if (parent) {
        transactions.push({type: "parent", value: parent.phid});
      }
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
    var task = payload.taskId ? taskById(payload.taskId) : null;
    var transactions = payload.action === "move" && task
      ? moveTransactions(task, payload.release)
      : createTransactions(payload);
    var params = {transactions: transactions, __conduit__: {token: DATA.conduit.token}};
    if (task) {
      params.objectIdentifier = task.phid;
    }
    var form = document.createElement("form");
    form.method = "POST";
    form.action = DATA.conduit.endpoint + "/api/maniphest.edit";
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

  function enlarge() {
    var frame = null;
    try {
      frame = window.frameElement;
    } catch (error) {
      frame = null;
    }
    if (!frame) {
      var node = document.getElementById("rm-app");
      var req = node.requestFullscreen || node.webkitRequestFullscreen;
      if (!document.fullscreenElement && req) {
        req.call(node);
      } else if (document.exitFullscreen) {
        document.exitFullscreen();
      }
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
      if (window.name !== "roadmap-enlarged") {
        window.name = "roadmap-enlarged";
      }
      keepFoldsAcrossReload();
      frame.setAttribute("data-prev-style", frame.getAttribute("style") || "");
      frame.setAttribute("data-enlarged", "1");
      var slot = doc.createElement("div");
      slot.id = "roadmap-frame-slot";
      slot.style.height = start.height + "px";
      if (frame.parentNode) {
        frame.parentNode.insertBefore(slot, frame);
      }
      doc.body.appendChild(frame);
      frame.style.position = "fixed";
      frame.style.margin = "0";
      frame.style.zIndex = "100000";
      frame.style.border = "0";
      frame.style.borderRadius = "12px";
      frame.style.background = "#e4e7ee";
      frame.style.boxShadow = "0 18px 60px rgba(20,24,33,.35)";
      frame.style.transition = "none";
      frame.style.left = start.left + "px";
      frame.style.top = start.top + "px";
      frame.style.width = Math.max(start.width, 320) + "px";
      frame.style.height = Math.max(start.height, 240) + "px";
      var backdrop = doc.createElement("div");
      backdrop.id = "roadmap-enlarge-backdrop";
      backdrop.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;background:rgba(20,24,33,.45);z-index:99999;opacity:0;transition:opacity .35s ease";
      backdrop.addEventListener("click", shrink);
      doc.body.appendChild(backdrop);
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
    var frame = null;
    try {
      frame = window.frameElement;
    } catch (error) {
      frame = null;
    }
    if (!frame || frame.getAttribute("data-enlarged") !== "1") {
      return;
    }
    var parentDoc = window.parent.document;
    var backdrop = parentDoc.getElementById("roadmap-enlarge-backdrop");
    var slot = parentDoc.getElementById("roadmap-frame-slot");
    keepFoldsAcrossReload();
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
      window.name = "";
      if (slot && slot.parentNode) {
        slot.parentNode.insertBefore(frame, slot);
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

  function clearPlaceholder() {
    if (placeholder && placeholder.parentNode) {
      placeholder.parentNode.removeChild(placeholder);
    }
    dropPlan = null;
  }

  function revealNest(nest) {
    if (!nest) {
      return;
    }
    if (nest.className.indexOf("is-closed") !== -1) {
      nest.className = nest.className.replace(" is-closed", "");
    }
    nest.style.maxHeight = "12000px";
  }

  function insertAtY(container, clientY) {
    var kids = container.children;
    var i;
    var node;
    var rect;
    for (i = 0; i < kids.length; i++) {
      node = kids[i];
      if (node === placeholder) {
        continue;
      }
      rect = node.getBoundingClientRect();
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

  function cardJustBelow(stack, clientY) {
    var kids = stack.children;
    var i;
    var node;
    var rect;
    var card;
    for (i = 0; i < kids.length; i++) {
      node = kids[i];
      if (node === placeholder || !node.className || node.className.indexOf("rm-branch") === -1) {
        continue;
      }
      rect = node.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom + 22) {
        card = node.querySelector(".rm-card");
        if (card) {
          return card;
        }
      }
    }
    return null;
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

  board.addEventListener("dragover", function (event) {
    if (!canEdit() || !dragId) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
    var col = closestEl(event.target, ".rm-col");
    if (!col) {
      return;
    }
    revealNest(col.querySelector(".rm-col-nest"));
    var release = col.getAttribute("data-release") || "";
    ensurePlaceholder();
    var cardHit = closestEl(event.target, ".rm-card");
    if (cardHit) {
      var cid = parseInt(cardHit.getAttribute("data-id"), 10);
      if (cid === dragId || underTask(cid, dragId)) {
        clearPlaceholder();
        return;
      }
      placeUnderCard(cardHit, event.clientY);
      dropPlan = {parentId: cid, release: release};
      return;
    }
    var nest = closestEl(event.target, ".rm-nest");
    if (nest && nest.className.indexOf("rm-col-nest") === -1) {
      var key = nest.getAttribute("data-fold") || "";
      var ownerId = parseInt(key.substring(5), 10);
      if (ownerId && ownerId !== dragId && !underTask(ownerId, dragId)) {
        var inner = nest.querySelector(".rm-nest-inner");
        if (inner) {
          revealNest(nest);
          insertAtY(inner, event.clientY);
          dropPlan = {parentId: ownerId, release: release};
          return;
        }
      }
      clearPlaceholder();
      return;
    }
    var stack = col.querySelector(".rm-cards");
    if (!stack) {
      clearPlaceholder();
      return;
    }
    var above = cardJustBelow(stack, event.clientY);
    if (above) {
      var aboveId = parseInt(above.getAttribute("data-id"), 10);
      if (aboveId && aboveId !== dragId && !underTask(aboveId, dragId)) {
        placeUnderCard(above, event.clientY);
        dropPlan = {parentId: aboveId, release: release};
        return;
      }
    }
    insertAtY(stack, event.clientY);
    dropPlan = {parentId: parentToKeep(taskById(dragId), release), release: release};
  });

  board.addEventListener("drop", function (event) {
    event.preventDefault();
    if (placeholder && placeholder.parentNode) {
      placeholder.parentNode.removeChild(placeholder);
    }
    if (!dragId || !dropPlan) {
      return;
    }
    var id = dragId;
    var plan = dropPlan;
    dragId = null;
    dropPlan = null;
    collapsedColumns[plan.release || ""] = false;
    placeTask(id, plan.release, plan.parentId);
  });
  //</edit>

  function ping(message) {
    toast.hidden = false;
    toast.textContent = message;
    window.setTimeout(function () {
      toast.hidden = true;
    }, 2400);
  }
})();
