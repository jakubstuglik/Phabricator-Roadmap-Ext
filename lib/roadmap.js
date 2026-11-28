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
  var dropPlan = null;
  var placeholder = null;

  var app = document.getElementById("rm-app");
  var board = document.getElementById("rm-board");
  var menu = document.getElementById("rm-menu");
  var panel = document.getElementById("rm-panel");
  var toast = document.getElementById("rm-toast");

  document.getElementById("rm-lines").addEventListener("click", function () {
    showLines = !showLines;
    this.className = "rm-icon" + (showLines ? " on" : "");
    drawLines();
  });
  document.getElementById("rm-enlarge").addEventListener("click", enlarge);
  document.getElementById("rm-fold").addEventListener("click", function () {
    var i;
    collapsedNodes = {};
    for (i = 0; i < DATA.tasks.length; i++) {
      if (!DATA.tasks[i].isRoot && hasKids(DATA.tasks[i]) && depthOf(DATA.tasks[i]) >= 1) {
        collapsedNodes[DATA.tasks[i].id] = true;
      }
    }
    persistFolds();
    animateKnownNests();
    window.setTimeout(render, 360);
  });
  document.getElementById("rm-unfold").addEventListener("click", function () {
    collapsedNodes = {};
    collapsedColumns = {};
    persistFolds();
    animateKnownNests();
    window.setTimeout(render, 360);
  });
  seedFolds();
  document.addEventListener("click", function () {
    menu.hidden = true;
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" || event.keyCode === 27) {
      menu.hidden = true;
      panel.hidden = true;
      shrink();
    }
  });
  window.addEventListener("resize", drawLines);

  render();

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

  function isHidden(task) {
    var current = task;
    var guard = 0;
    var seen = {};
    while (current && guard < 30) {
      guard++;
      var parents = current.parentIds || [];
      if (!parents.length) {
        return false;
      }
      var parent = taskById(parents[0]);
      if (!parent || parent.isRoot) {
        return false;
      }
      if (collapsedNodes[parent.id]) {
        return true;
      }
      if (seen[current.id]) {
        return false;
      }
      seen[current.id] = true;
      current = parent;
    }
    return false;
  }

  function seedFolds() {
    var saved = null;
    try {
      saved = sessionStorage.getItem("rm-fold2-" + DATA.rootId);
    } catch (error) {
      saved = null;
    }
    if (saved) {
      try {
        collapsedNodes = JSON.parse(saved) || {};
        return;
      } catch (error) {
        collapsedNodes = {};
      }
    }
    var i;
    for (i = 0; i < DATA.tasks.length; i++) {
      if (!DATA.tasks[i].isRoot && hasKids(DATA.tasks[i]) && depthOf(DATA.tasks[i]) >= 2) {
        collapsedNodes[DATA.tasks[i].id] = true;
      }
    }
    var names = releaseNames();
    for (i = 0; i < names.length; i++) {
      if (releaseKind(names[i]) === "past") {
        collapsedColumns[names[i]] = true;
      }
    }
  }

  function persistFolds() {
    try {
      sessionStorage.setItem("rm-fold2-" + DATA.rootId, JSON.stringify(collapsedNodes));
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
    var i;
    for (i = 0; i < DATA.releases.length; i++) {
      names.push(DATA.releases[i].name);
    }
    names.sort(cmpRel);
    return names;
  }

  function cmpRel(a, b) {
    var as = String(a).split(".");
    var bs = String(b).split(".");
    var n = Math.max(as.length, bs.length);
    var i;
    var d;
    for (i = 0; i < n; i++) {
      d = (parseInt(as[i], 10) || 0) - (parseInt(bs[i], 10) || 0);
      if (d) {
        return d;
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
    var levels = columnLevels(tasks);
    var width = (wide ? 440 : 300) + Math.max(0, levels - 1) * 28;
    col.className = "rm-col rm-" + kind + (over ? " rm-over" : "") + (wide ? " rm-wide" : "");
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
    kindEl.textContent = kind === "none" ? "no 2.xxx tag" : kind;
    var openDot = null;
    if (open > 0 && kind === "past") {
      openDot = document.createElement("span");
      openDot.className = "rm-open-dot";
      openDot.textContent = String(open);
      openDot.title = open + " open in this past release";
    }
    var chev = document.createElement("button");
    chev.type = "button";
    chev.className = "rm-chev" + (collapsedColumns[release || ""] ? " is-shut" : "");
    chev.setAttribute("data-fold", "col:" + (release || ""));
    chev.innerHTML = '<span class="rm-caret">▾</span>';
    chev.title = "Fold this release";
    chev.addEventListener("click", function (event) {
      event.stopPropagation();
      var key = release || "";
      collapsedColumns[key] = !collapsedColumns[key];
      var box = col.querySelector(".rm-col-nest");
      if (box) {
        animateNest(box, !!collapsedColumns[key]);
        chev.className = "rm-chev" + (collapsedColumns[key] ? " is-shut" : "");
        window.setTimeout(drawLines, 360);
        return;
      }
      render();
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
    meta.textContent = (!release ? "Tasks with no 2.xxx tag · " : "")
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
    var foldedColumn = !!collapsedColumns[release || ""];
    if (!foldedColumn) {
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
    }
    nest.appendChild(cards);
    col.appendChild(nest);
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
    return col;
  }

  function byPriority(a, b) {
    return (b.priorityValue || 0) - (a.priorityValue || 0) || a.id - b.id;
  }

  function renderBranch(cards, task, tasks, idSet, atColumnTop) {
    var branch = document.createElement("div");
    branch.className = "rm-branch";
    if (atColumnTop) {
      var level = Math.max(0, depthOf(task) - 1);
      if (level) {
        branch.style.marginLeft = (level * 26) + "px";
      }
    }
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
    if (task.hasRoadmap) {
      cls += " rm-roadmap";
    }
    if (isLate(task) || isBlocked(task)) {
      cls += " rm-hot";
    }
    card.className = cls;
    card.setAttribute("data-id", String(task.id));
    var level = Math.max(0, depth);
    if (level) {
      card.style.marginLeft = "0";
    }
    card.draggable = task.status !== "duplicate";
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
    if (hasKids(task)) {
      var fold = document.createElement("button");
      fold.type = "button";
      fold.className = "rm-chev" + (collapsedNodes[task.id] ? " is-shut" : "");
      fold.setAttribute("data-fold", "task:" + task.id);
      fold.innerHTML = '<span class="rm-caret">▾</span>';
      fold.title = collapsedNodes[task.id] ? "Unfold" : "Fold";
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
      idrow.appendChild(fold);
    }
    var title = document.createElement("div");
    title.className = "rm-title";
    title.textContent = task.title;
    card.appendChild(idrow);
    card.appendChild(title);
    if (task.fibonacci) {
      var days = document.createElement("span");
      days.className = "rm-days" + (isLate(task) ? " rm-late" : "");
      days.textContent = task.fibonacci + "d";
      meta.insertBefore(days, spacer);
    }
    card.appendChild(meta);
    card.title = hoverText(task);
    card.addEventListener("click", function (event) {
      event.stopPropagation();
      openPanel(task);
    });
    card.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      event.stopPropagation();
      openMenu(event.clientX, event.clientY, task, primaryRelease(task));
    });
    card.addEventListener("dragstart", function (event) {
      dragging = true;
      dragId = task.id;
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
    var rect = board.getBoundingClientRect();
    svg.setAttribute("width", String(board.scrollWidth));
    svg.setAttribute("height", String(board.scrollHeight));
    svg.innerHTML = "";
    if (!showLines) {
      return;
    }
    svg.innerHTML = "";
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
        if (!from || !to) {
          continue;
        }
        fromCol = columnIndex(primaryRelease(child));
        toCol = columnIndex(primaryRelease(task));
        if (fromCol === toCol) {
          continue;
        }
        wire(svg, from, to, rect, fromCol > toCol);
      }
    }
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

  function wire(svg, fromEl, toEl, boardRect, wrongWay) {
    var a = fromEl.getBoundingClientRect();
    var b = toEl.getBoundingClientRect();
    var x1 = a.left + a.width / 2 - boardRect.left + board.scrollLeft;
    var y1 = a.top + a.height / 2 - boardRect.top + board.scrollTop;
    var x2 = b.left - boardRect.left + board.scrollLeft;
    var y2 = b.top + b.height / 2 - boardRect.top + board.scrollTop;
    var mid = (x1 + x2) / 2;
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M" + x1 + "," + y1 + " C" + mid + "," + y1 + " " + mid + "," + y2 + " " + x2 + "," + y2);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", wrongWay ? "rgba(150,120,120,.35)" : "rgba(80,90,110,.22)");
    path.setAttribute("stroke-width", "1");
    svg.appendChild(path);
  }

  function openMenu(x, y, task, release) {
    menu.innerHTML = "";
    menu.hidden = false;
    menu.style.left = Math.min(x, window.innerWidth - 240) + "px";
    menu.style.top = Math.min(y, window.innerHeight - 160) + "px";
    if (release) {
      addItem(iconDays(), "Set Fibonacci days", function () {
        openPhabricator("/roadmap/dialog/capacity/?root="
          + encodeURIComponent(DATA.rootId)
          + "&release=" + encodeURIComponent(release));
      });
    }
    addItem(iconPlus(), "Add task", function () {
      var query = "root=" + encodeURIComponent(DATA.rootId)
        + "&release=" + encodeURIComponent(release || "")
        + "&anchor=" + encodeURIComponent(task ? task.id : "");
      openPhabricator("/roadmap/dialog/create/?" + query);
    });
    if (task && task.status !== "duplicate") {
      addItem(iconCopy(), "Close as duplicate", function () {
        openPhabricator("/search/rel/task.close-as-duplicate/" + task.phid + "/");
      });
      addItem(iconOpen(), "Open " + task.monogram, function () {
        window.open(task.uri, "_blank");
      });
    }
  }

  function iconPlus() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 3v10M3 8h10"/></svg>';
  }
  function iconCopy() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="6" y="6" width="8" height="8" rx="1.5"/><path d="M10 6V3.5A1.5 1.5 0 0 0 8.5 2H3.5A1.5 1.5 0 0 0 2 3.5v5A1.5 1.5 0 0 0 3.5 10H6"/></svg>';
  }
  function iconOpen() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 3.5 14h8a1.5 1.5 0 0 0 1.5-1.5V10"/><path d="M9 2h5v5"/><path d="M14 2L7 9"/></svg>';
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

  function openPanel(task) {
    panel.hidden = false;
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
    var max = 1;
    var i;
    var depth;
    for (i = 0; i < tasks.length; i++) {
      depth = depthOf(tasks[i]);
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

  function iconDays() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>';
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

  function placeTask(id, release, parentId) {
    var task = taskById(id);
    if (!task || task.status === "duplicate" || parentId === id) {
      return;
    }
    var previousReleases = (task.releases || []).slice();
    var previousParents = (task.parentIds || []).slice();
    task.releases = release ? [release] : [];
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

  function write(payload, onFail) {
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
      return reloadConduit();
    }).then(function () {
      render();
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
    render();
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

  function reloadConduit() {
    return conduit("maniphest.query", {ids: [DATA.rootId]}).then(function () {
      ping("Reload the file to see new tasks");
    });
  }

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

  board.addEventListener("dragover", function (event) {
    if (!dragId) {
      return;
    }
    event.preventDefault();
    var cardHit = closestEl(event.target, ".rm-card");
    var col = closestEl(event.target, ".rm-col");
    if (!col) {
      return;
    }
    var release = col.getAttribute("data-release") || "";
    if (!placeholder) {
      placeholder = document.createElement("div");
      placeholder.className = "rm-placeholder";
    }
    var parentId = DATA.rootId;
    if (cardHit) {
      var cid = parseInt(cardHit.getAttribute("data-id"), 10);
      var nest = closestEl(event.target, ".rm-nest");
      var inSubtaskRange = nest && nest.className.indexOf("rm-col-nest") === -1;
      if (!inSubtaskRange && (event.target === cardHit || cardHit.contains(event.target))) {
        inSubtaskRange = true;
      }
      if (inSubtaskRange && cid !== dragId && !underTask(cid, dragId)) {
        parentId = cid;
        var branch = cardHit.parentNode;
        var inner = branch.querySelector(".rm-nest-inner");
        if (inner) {
          inner.insertBefore(placeholder, inner.firstChild);
        } else {
          branch.insertBefore(placeholder, cardHit.nextSibling);
        }
        dropPlan = {parentId: parentId, release: release};
        return;
      }
    }
    var stack = col.querySelector(".rm-cards");
    if (!stack) {
      return;
    }
    var branches = stack.children;
    var i;
    var placed = false;
    for (i = 0; i < branches.length; i++) {
      if (branches[i] === placeholder) {
        continue;
      }
      var rect = branches[i].getBoundingClientRect();
      if (event.clientY < rect.top + rect.height / 2) {
        stack.insertBefore(placeholder, branches[i]);
        placed = true;
        break;
      }
    }
    if (!placed) {
      stack.appendChild(placeholder);
    }
    dropPlan = {parentId: DATA.rootId, release: release};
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
    placeTask(id, plan.release, plan.parentId);
  });

  function ping(message) {
    toast.hidden = false;
    toast.textContent = message;
    window.setTimeout(function () {
      toast.hidden = true;
    }, 2400);
  }
})();
