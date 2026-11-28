(function () {
  var dataEl = document.getElementById("roadmap-data");
  if (!dataEl) {
    return;
  }
  var DATA = JSON.parse(dataEl.textContent);
  var showLines = true;
  var dragging = false;
  var menuAnchor = null;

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
      document.getElementById("rm-title-link").href = root.uri;
    }
    board.innerHTML = "";
    var names = releaseNames();
    var unplanned = tasksIn(null);
    if (unplanned.length || dragging) {
      board.appendChild(columnEl(null, "Unplanned", unplanned));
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
    var col = document.createElement("section");
    col.className = "rm-col";
    col.setAttribute("data-release", release || "");
    var open = 0;
    var points = 0;
    var i;
    for (i = 0; i < tasks.length; i++) {
      if (!isClosed(tasks[i])) {
        open++;
      }
      if (tasks[i].points) {
        points += Number(tasks[i].points);
      }
    }
    var head = document.createElement("div");
    head.className = "rm-col-head";
    head.innerHTML = '<div class="rm-col-name"></div><div class="rm-col-meta"></div>';
    head.querySelector(".rm-col-name").textContent = label;
    head.querySelector(".rm-col-meta").textContent = open + " open"
      + (points ? " · " + points + " pts" : "");
    col.appendChild(head);
    var cards = document.createElement("div");
    cards.className = "rm-cards";
    var idSet = {};
    for (i = 0; i < tasks.length; i++) {
      idSet[tasks[i].id] = true;
    }
    var tops = [];
    for (i = 0; i < tasks.length; i++) {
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
      renderBranch(cards, tops[i], tasks, idSet, 0);
    }
    col.appendChild(cards);
    col.addEventListener("dragover", function (event) {
      event.preventDefault();
      col.className = "rm-col rm-drop";
      dragging = true;
    });
    col.addEventListener("dragleave", function () {
      col.className = "rm-col";
    });
    col.addEventListener("drop", function (event) {
      event.preventDefault();
      col.className = "rm-col";
      dragging = false;
      var id = parseInt(event.dataTransfer.getData("text/plain"), 10);
      moveTask(id, release);
    });
    col.addEventListener("contextmenu", function (event) {
      if (event.target.closest && event.target.closest(".rm-card")) {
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

  function renderBranch(cards, task, tasks, idSet, depth) {
    cards.appendChild(cardEl(task, depth));
    var i;
    var child;
    var kids = [];
    for (i = 0; i < tasks.length; i++) {
      child = tasks[i];
      if (parentIn(child, idSet) === task.id) {
        kids.push(child);
      }
    }
    kids.sort(byPriority);
    for (i = 0; i < kids.length; i++) {
      renderBranch(cards, kids[i], tasks, idSet, depth + 1);
    }
  }

  function cardEl(task, depth) {
    var card = document.createElement("article");
    var cls = "rm-card " + borderClass(task);
    if (isLate(task) || isBlocked(task)) {
      cls += " rm-hot";
    }
    card.className = cls;
    card.setAttribute("data-id", String(task.id));
    card.style.marginLeft = (depth * 16) + "px";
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
    card.innerHTML = '<div class="rm-id"></div><div class="rm-title"></div>';
    card.querySelector(".rm-id").textContent = task.monogram;
    card.querySelector(".rm-title").textContent = task.title;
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
      event.dataTransfer.setData("text/plain", String(task.id));
      event.dataTransfer.effectAllowed = "move";
    });
    card.addEventListener("dragend", function () {
      dragging = false;
      render();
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
    svg.innerHTML = '<defs><marker id="rm-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="#cbd5e1" stroke-width="1.2"/></marker></defs>';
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
    path.setAttribute("stroke", wrongWay ? "#b91c1c" : "#cbd5e1");
    path.setAttribute("stroke-width", "1.5");
    svg.appendChild(path);
  }

  function openMenu(x, y, task, release) {
    menu.innerHTML = "";
    menu.hidden = false;
    menu.style.left = x + "px";
    menu.style.top = y + "px";
    addItem("Add task here", function () {
      askTitle(function (title) {
        write({
          action: "create",
          title: title,
          anchorId: task ? task.id : null,
          release: release
        });
      });
    });
    if (task && task.status !== "duplicate") {
      addItem("Mark as duplicate of…", function () {
        var raw = window.prompt("Duplicate of which task? (T123)");
        if (!raw) {
          return;
        }
        var id = parseInt(String(raw).replace(/\D/g, ""), 10);
        if (!id) {
          return;
        }
        write({action: "duplicate", taskId: task.id, intoId: id});
      });
      addItem("Open " + task.monogram, function () {
        window.open(task.uri, "_blank");
      });
    }
  }

  function addItem(label, fn) {
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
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
    link.textContent = task.monogram + " " + task.title;
    h.appendChild(link);
    panel.appendChild(h);
    panel.appendChild(row("Status", task.statusName));
    panel.appendChild(row("Priority", task.priority || "—"));
    panel.appendChild(row("Owner", task.owner || "Unassigned"));
    panel.appendChild(row("Points", task.points ? String(task.points) : "—"));
    panel.appendChild(row("Deadline", task.due || "No deadline field"));
    panel.appendChild(row("Release", (task.releases || []).join(", ") || "Unplanned"));
    panel.appendChild(row("Blocked by", names.join(", ") || "—"));
    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", function () {
      panel.hidden = true;
    });
    panel.appendChild(close);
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
    if (payload.action === "move") {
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
    if (window.frameElement) {
      var frame = window.frameElement;
      if (frame.getAttribute("data-enlarged") === "1") {
        shrink();
        return;
      }
      frame.setAttribute("data-prev-style", frame.getAttribute("style") || "");
      frame.style.position = "fixed";
      frame.style.inset = "12px";
      frame.style.left = "12px";
      frame.style.top = "12px";
      frame.style.right = "12px";
      frame.style.bottom = "12px";
      frame.style.width = "auto";
      frame.style.height = "auto";
      frame.style.zIndex = "100000";
      frame.style.border = "0";
      frame.style.borderRadius = "12px";
      frame.style.boxShadow = "0 16px 60px rgba(0,0,0,.28)";
      frame.style.background = "#f4f5f7";
      frame.setAttribute("data-enlarged", "1");
      window.setTimeout(drawLines, 50);
      return;
    }
    var node = document.getElementById("rm-app");
    if (!document.fullscreenElement) {
      (node.requestFullscreen || node.webkitRequestFullscreen).call(node);
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  }

  function shrink() {
    if (!window.frameElement) {
      return;
    }
    var frame = window.frameElement;
    if (frame.getAttribute("data-enlarged") !== "1") {
      return;
    }
    frame.setAttribute("style", frame.getAttribute("data-prev-style") || "");
    frame.setAttribute("data-enlarged", "0");
    window.setTimeout(drawLines, 50);
  }

  function ping(message) {
    toast.hidden = false;
    toast.textContent = message;
    window.setTimeout(function () {
      toast.hidden = true;
    }, 2400);
  }
})();
