/* global self, module */
(function (root) {
  "use strict";

  var DEFAULT_PATTERN = "Sprint-*";
  var MAX_NODES = 500;

  function isRegexPattern(spec) {
    if (typeof spec !== "string" || spec.length < 3) {
      return false;
    }
    return spec.charAt(0) === "/" && spec.lastIndexOf("/") > 0;
  }

  function releaseRegexOk(pattern) {
    if (typeof pattern !== "string" || pattern.length < 3 || pattern.length > 200) {
      return false;
    }
    if (pattern.charAt(0) !== "/") {
      return false;
    }
    var end = pattern.lastIndexOf("/");
    if (end < 1) {
      return false;
    }
    var body = pattern.slice(1, end);
    if (!body) {
      return false;
    }
    var flags = pattern.slice(end + 1);
    if (flags && !/^[iumsxDA]+$/.test(flags)) {
      return false;
    }
    try {
      // Translate valid PCRE flags to JS flags for testing.
      var jsFlags = flags.replace(/[^ims]/g, "");
      new RegExp(body, jsFlags);
      return true;
    } catch (err) {
      return false;
    }
  }

  function releaseGlobOk(spec) {
    if (typeof spec !== "string") {
      return false;
    }
    var s = spec.trim();
    if (!s || s.length > 200 || s.charAt(0) === "/") {
      return false;
    }
    if (/[\x00-\x1f\x7f]/.test(s)) {
      return false;
    }
    var parts = s.split(",");
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i].trim()) {
        return false;
      }
    }
    return true;
  }

  function releasePatternOk(pattern) {
    if (typeof pattern !== "string" || !pattern) {
      return false;
    }
    if (pattern.charAt(0) === "/") {
      return releaseRegexOk(pattern);
    }
    return releaseGlobOk(pattern);
  }

  function escapeRegexChar(ch) {
    return ch.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  }

  function compileGlobPart(glob) {
    var s = String(glob || "").trim();
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === "*") {
        out += ".+";
      } else if (ch === "#") {
        out += "\\d+";
      } else if (ch === "?") {
        out += ".";
      } else {
        out += escapeRegexChar(ch);
      }
    }
    return out;
  }

  function compileReleaseRegex(spec) {
    var s = releasePatternOk(spec) ? spec.trim() : DEFAULT_PATTERN;
    if (isRegexPattern(s)) {
      var end = s.lastIndexOf("/");
      var body = s.slice(1, end);
      var flags = s.slice(end + 1).replace(/[^ims]/g, "");
      return new RegExp(body, flags);
    }
    var parts = s.split(",");
    var compiled = [];
    for (var i = 0; i < parts.length; i++) {
      compiled.push(compileGlobPart(parts[i]));
    }
    return new RegExp("^(?:" + compiled.join("|") + ")$");
  }

  function isReleaseName(name, spec) {
    if (typeof name !== "string" || !name) {
      return false;
    }
    try {
      return compileReleaseRegex(spec).test(name);
    } catch (err) {
      return false;
    }
  }

  function daysFieldOk(field) {
    return typeof field === "string"
      && field.length > 0
      && field.length <= 80
      && /^[A-Za-z0-9_.:-]+$/.test(field);
  }

  function splitTriggerTokens(rest) {
    var tokens = [];
    var len = rest.length;
    var i = 0;
    while (i < len) {
      while (i < len && /\s/.test(rest.charAt(i))) {
        i++;
      }
      if (i >= len) {
        break;
      }
      if (rest.charAt(i) === "/") {
        var start = i;
        i++;
        var escaped = false;
        var closed = false;
        while (i < len) {
          var ch = rest.charAt(i);
          if (escaped) {
            escaped = false;
            i++;
            continue;
          }
          if (ch === "\\") {
            escaped = true;
            i++;
            continue;
          }
          if (ch === "/") {
            i++;
            while (i < len && !/\s/.test(rest.charAt(i))) {
              i++;
            }
            closed = true;
            break;
          }
          i++;
        }
        if (!closed) {
          return null;
        }
        tokens.push(rest.slice(start, i));
        continue;
      }
      var buf = "";
      var quote = null;
      while (i < len) {
        var c = rest.charAt(i);
        if (quote !== null) {
          if (c === quote) {
            quote = null;
            i++;
            continue;
          }
          buf += c;
          i++;
          continue;
        }
        if (c === '"' || c === "'") {
          quote = c;
          i++;
          continue;
        }
        if (/\s/.test(c)) {
          break;
        }
        buf += c;
        i++;
      }
      if (quote !== null) {
        return null;
      }
      if (buf) {
        tokens.push(buf);
      }
    }
    return tokens;
  }

  function parseTriggerLine(line) {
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
    var tokens = splitTriggerTokens(rest);
    if (tokens === null) {
      return null;
    }
    for (var i = 0; i < tokens.length; i++) {
      var tok = tokens[i];
      var tm = tok.match(/^T([1-9]\d*)$/);
      if (tm && !out.task) {
        out.task = parseInt(tm[1], 10);
        continue;
      }
      if (/^releases?:/i.test(tok) && out.pattern === null) {
        var val = tok.slice(tok.indexOf(":") + 1).trim();
        if (!releasePatternOk(val)) {
          return null;
        }
        out.pattern = val;
        continue;
      }
      if (/^days:/i.test(tok) && out.days === null) {
        var dv = tok.slice(tok.indexOf(":") + 1).trim();
        if (!daysFieldOk(dv)) {
          return null;
        }
        out.days = dv;
        continue;
      }
      if (tok.charAt(0) === "/" && out.pattern === null) {
        if (!releaseRegexOk(tok)) {
          return null;
        }
        out.pattern = tok;
        continue;
      }
      if (out.days === null && daysFieldOk(tok)) {
        out.days = tok;
        continue;
      }
      return null;
    }
    return out;
  }

  function findTriggerInText(text) {
    if (typeof text !== "string" || !text) {
      return null;
    }
    var lines = text.split(/\r\n|\r|\n/);
    for (var i = 0; i < lines.length; i++) {
      var parsed = parseTriggerLine(lines[i]);
      if (parsed !== null) {
        return parsed;
      }
    }
    return null;
  }

  function hasTrigger(text) {
    return findTriggerInText(text) !== null;
  }

  function parsePatternList(input) {
    if (Array.isArray(input)) {
      return input
        .map(function (p) { return String(p || "").trim(); })
        .filter(function (p) { return releasePatternOk(p); });
    }
    if (typeof input !== "string") {
      return [];
    }
    // Split on newlines or semicolons so comma-lists like "2.100,2.120,2.140" stay intact on one line!
    var lines = input.split(/\r\n|\r|\n|;/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var p = lines[i].trim();
      if (p && releasePatternOk(p)) {
        out.push(p);
      }
    }
    return out;
  }

  /**
   * Pick the best release pattern from a profile's configured list for a crawled task tree:
   * 1. Explicit override (e.g. popup selection or trigger line) wins.
   * 2. Otherwise, check each configured pattern against the root task's project tags first.
   * 3. Otherwise, pick the configured pattern matching the most tasks in the crawled tree.
   * 4. Otherwise, fall back to the first configured pattern (or Sprint-*).
   */
  function pickReleasePattern(tasksMap, projectsMap, rootId, configuredPatterns, explicitPattern) {
    if (explicitPattern && releasePatternOk(explicitPattern)) {
      return explicitPattern.trim();
    }
    var list = parsePatternList(configuredPatterns);
    if (!list.length) {
      return DEFAULT_PATTERN;
    }
    if (list.length === 1) {
      return list[0];
    }
    var taskValues = Object.keys(tasksMap).map(function (k) { return tasksMap[k]; });
    var rootTask = null;
    for (var r = 0; r < taskValues.length; r++) {
      if (Number(taskValues[r].id) === Number(rootId)) {
        rootTask = taskValues[r];
        break;
      }
    }
    if (rootTask && Array.isArray(rootTask.projectPHIDs)) {
      for (var p = 0; p < list.length; p++) {
        for (var j = 0; j < rootTask.projectPHIDs.length; j++) {
          var pname = projectsMap[rootTask.projectPHIDs[j]];
          if (pname && isReleaseName(pname, list[p])) {
            return list[p];
          }
        }
      }
    }
    var bestPattern = list[0];
    var bestCount = 0;
    for (var pi = 0; pi < list.length; pi++) {
      var pat = list[pi];
      var count = 0;
      for (var ti = 0; ti < taskValues.length; ti++) {
        var t = taskValues[ti];
        if (!t || !Array.isArray(t.projectPHIDs)) {
          continue;
        }
        var matched = false;
        for (var k = 0; k < t.projectPHIDs.length; k++) {
          var nm = projectsMap[t.projectPHIDs[k]];
          if (nm && isReleaseName(nm, pat)) {
            matched = true;
            break;
          }
        }
        if (matched) {
          count++;
        }
      }
      if (count > bestCount) {
        bestCount = count;
        bestPattern = pat;
      }
    }
    return bestPattern;
  }

  function fieldKeyMatches(key, exact) {
    if (!exact) {
      return false;
    }
    var k = String(key || "").toLowerCase();
    var e = String(exact || "").toLowerCase();
    if (k === e) {
      return true;
    }
    var strippedK = k.replace(/^(std:maniphest:|custom\.)/, "");
    var strippedE = e.replace(/^(std:maniphest:|custom\.)/, "");
    return strippedK === strippedE;
  }

  function auxNumber(aux, needle, exact) {
    if (!aux || typeof aux !== "object") {
      return null;
    }
    var keys = Object.keys(aux);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var hit = exact
        ? fieldKeyMatches(key, exact)
        : key.toLowerCase().indexOf(needle) !== -1;
      if (!hit) {
        continue;
      }
      var n = Number(aux[key]);
      if (isFinite(n) && n > 0) {
        return Math.floor(n);
      }
    }
    return null;
  }

  function priorityValue(priority) {
    if (typeof priority === "number" && isFinite(priority)) {
      return Math.floor(priority);
    }
    if (typeof priority === "string" && /^\d+$/.test(priority.trim())) {
      return parseInt(priority.trim(), 10);
    }
    var name = String(priority || "").trim().toLowerCase();
    if (!name) {
      return 50;
    }
    if (name.indexOf("unbreak") !== -1) { return 100; }
    if (name.indexOf("triage") !== -1) { return 90; }
    if (name.indexOf("high") !== -1) { return 80; }
    if (name.indexOf("normal") !== -1) { return 50; }
    if (name.indexOf("low") !== -1) { return 25; }
    if (name.indexOf("wish") !== -1) { return 0; }
    return 50;
  }

  function naturalCompare(a, b) {
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  }

  function discoverDaysConduitKey(tasksMap, configuredDaysField) {
    if (configuredDaysField) {
      if (configuredDaysField.indexOf("custom.") === 0) {
        return configuredDaysField;
      }
      if (configuredDaysField.indexOf("std:maniphest:") === 0) {
        return "custom." + configuredDaysField.slice("std:maniphest:".length);
      }
      return "custom." + configuredDaysField;
    }
    var phids = Object.keys(tasksMap);
    for (var i = 0; i < phids.length; i++) {
      var aux = tasksMap[phids[i]] && tasksMap[phids[i]].auxiliary;
      if (!aux || typeof aux !== "object") {
        continue;
      }
      var keys = Object.keys(aux);
      for (var j = 0; j < keys.length; j++) {
        var key = keys[j];
        if (key.toLowerCase().indexOf("fibonacci") === -1) {
          continue;
        }
        if (key.indexOf("std:maniphest:") === 0) {
          return "custom." + key.slice("std:maniphest:".length);
        }
        if (key.indexOf("custom.") === 0) {
          return key;
        }
        return "custom." + key;
      }
    }
    return "custom.roadmap.fibonacci";
  }

  function formatUtcDate(epochSec) {
    var d = new Date(epochSec * 1000);
    if (isNaN(d.getTime())) {
      return null;
    }
    var pad = function (n) { return n < 10 ? "0" + n : String(n); };
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  async function callConduit(baseUrl, token, method, params) {
    var url = baseUrl.replace(/\/+$/, "") + "/api/" + method;
    var bodyObj = Object.assign({}, params || {}, {
      __conduit__: { token: token }
    });
    var form = "params=" + encodeURIComponent(JSON.stringify(bodyObj)) + "&output=json";
    var resp = await fetch(url, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form
    });
    if (!resp.ok) {
      throw new Error("Conduit HTTP " + resp.status + " on " + method);
    }
    var json = await resp.json();
    if (!json || typeof json !== "object") {
      throw new Error("Invalid JSON from Conduit " + method);
    }
    if (json.error_info) {
      throw new Error(json.error_info);
    }
    return json.result;
  }

  function makeConduitClient(baseUrl, token) {
    return function (method, params) {
      return callConduit(baseUrl, token, method, params);
    };
  }

  async function loadRoadmapGraph(call, rootId, options) {
    var opts = options || {};
    var baseUrl = String(opts.baseUrl || "").replace(/\/+$/, "");
    var tasks = {};
    var projects = {};
    var users = {};
    var capacityFieldKey = "custom.roadmap.capacity";

    function storeTasks(res) {
      if (!res || typeof res !== "object") {
        return;
      }
      var keys = Object.keys(res);
      for (var i = 0; i < keys.length; i++) {
        var t = res[keys[i]];
        if (t && typeof t === "object" && t.phid) {
          tasks[t.phid] = t;
        }
      }
    }

    var rootRes = await call("maniphest.query", { ids: [Number(rootId)] });
    storeTasks(rootRes);

    var rootTask = null;
    var rKeys = Object.keys(tasks);
    for (var ri = 0; ri < rKeys.length; ri++) {
      if (Number(tasks[rKeys[ri]].id) === Number(rootId)) {
        rootTask = tasks[rKeys[ri]];
        break;
      }
    }
    if (!rootTask) {
      throw new Error("Task T" + rootId + " was not returned by maniphest.query.");
    }

    // Batched BFS over dependsOnTaskPHIDs
    var frontier = [rootTask.phid];
    var visited = {};
    visited[rootTask.phid] = true;
    var truncated = false;

    while (frontier.length && Object.keys(tasks).length < MAX_NODES) {
      var missingMap = {};
      for (var fi = 0; fi < frontier.length; fi++) {
        var cur = tasks[frontier[fi]];
        if (!cur || !Array.isArray(cur.dependsOnTaskPHIDs)) {
          continue;
        }
        for (var ci = 0; ci < cur.dependsOnTaskPHIDs.length; ci++) {
          var childPhid = cur.dependsOnTaskPHIDs[ci];
          if (childPhid && !visited[childPhid] && !missingMap[childPhid]) {
            missingMap[childPhid] = true;
          }
        }
      }
      var missing = Object.keys(missingMap);
      if (!missing.length) {
        break;
      }
      var budget = MAX_NODES - Object.keys(tasks).length;
      if (missing.length > budget) {
        missing = missing.slice(0, budget);
        truncated = true;
      }
      var batchRes = await call("maniphest.query", { phids: missing });
      storeTasks(batchRes);
      var next = [];
      for (var mi = 0; mi < missing.length; mi++) {
        visited[missing[mi]] = true;
        if (tasks[missing[mi]]) {
          next.push(missing[mi]);
        }
      }
      frontier = next;
    }

    // Resolve LOCKED tasks (child PHIDs not returned by maniphest.query)
    var lockedMissingMap = {};
    Object.keys(tasks).forEach(function (phid) {
      var kids = tasks[phid].dependsOnTaskPHIDs || [];
      for (var i = 0; i < kids.length; i++) {
        if (kids[i] && !tasks[kids[i]]) {
          lockedMissingMap[kids[i]] = true;
        }
      }
    });
    var lockedMissing = Object.keys(lockedMissingMap);
    if (lockedMissing.length) {
      try {
        var phidInfo = await call("phid.query", { phids: lockedMissing });
        if (phidInfo && typeof phidInfo === "object") {
          Object.keys(phidInfo).forEach(function (phid) {
            var info = phidInfo[phid];
            if (!info || typeof info !== "object") {
              return;
            }
            var lid = 0;
            var m = (info.name && String(info.name).match(/^T(\d+)$/))
              || (info.uri && String(info.uri).match(/T(\d+)/))
              || (info.fullName && String(info.fullName).match(/T(\d+)/));
            if (m) {
              lid = parseInt(m[1], 10);
            }
            if (!lid) {
              return;
            }
            var realPhid = info.phid || phid;
            tasks[realPhid] = {
              id: lid,
              phid: realPhid,
              title: "LOCKED",
              locked: true,
              status: "open",
              statusName: "",
              isClosed: false,
              dependsOnTaskPHIDs: [],
              projectPHIDs: []
            };
          });
        }
      } catch (err) {
        // Ignore phid.query failures for inaccessible tasks.
      }
    }

    // Collect parents, project PHIDs, owner PHIDs
    var parents = {};
    var projectPhidSet = {};
    var ownerPhidSet = {};
    Object.keys(tasks).forEach(function (phid) {
      var t = tasks[phid];
      var kids = t.dependsOnTaskPHIDs || [];
      for (var i = 0; i < kids.length; i++) {
        if (!parents[kids[i]]) {
          parents[kids[i]] = [];
        }
        parents[kids[i]].push(t.phid);
      }
      var pPhids = t.projectPHIDs || [];
      for (var j = 0; j < pPhids.length; j++) {
        projectPhidSet[pPhids[j]] = true;
      }
      if (t.ownerPHID) {
        ownerPhidSet[t.ownerPHID] = true;
      }
    });

    // Fetch project names & owners
    var projectPhids = Object.keys(projectPhidSet);
    if (projectPhids.length) {
      try {
        var projRes = await call("project.query", { phids: projectPhids });
        var projData = (projRes && projRes.data) || {};
        Object.keys(projData).forEach(function (k) {
          var pr = projData[k];
          if (pr && pr.name) {
            projects[pr.phid || k] = pr.name;
          }
        });
      } catch (err) {
        // Fallback to project.search below.
      }
    }
    var ownerPhids = Object.keys(ownerPhidSet);
    if (ownerPhids.length) {
      try {
        var userRes = await call("user.query", { phids: ownerPhids });
        if (Array.isArray(userRes)) {
          for (var ui = 0; ui < userRes.length; ui++) {
            var u = userRes[ui];
            if (u && u.phid && u.userName) {
              users[u.phid] = u.userName;
            }
          }
        }
      } catch (err) {
        // Leave owner names null if user.query fails.
      }
    }

    // Determine effective release pattern & days field:
    // Priority: popup override > root task trigger line > profile multi-pattern auto-selection > Sprint-*
    var trigger = rootTask.description ? findTriggerInText(rootTask.description) : null;
    var explicitPattern = opts.overridePattern || (trigger && trigger.pattern) || null;
    var effectivePattern = pickReleasePattern(
      tasks,
      projects,
      rootId,
      opts.patterns || opts.pattern || DEFAULT_PATTERN,
      explicitPattern
    );
    var daysField = (trigger && trigger.days) || (daysFieldOk(opts.daysField) ? opts.daysField : null);

    // Fetch all release projects + capacity budgets via project.search
    var releasesMap = {};
    try {
      var after = null;
      var pages = 0;
      while (pages < 10) {
        pages++;
        var pParams = { limit: 100 };
        if (after) {
          pParams.after = after;
        }
        var searchRes = await call("project.search", pParams);
        var list = (searchRes && Array.isArray(searchRes.data)) ? searchRes.data : [];
        if (!list.length) {
          break;
        }
        for (var si = 0; si < list.length; si++) {
          var proj = list[si];
          if (!proj || !proj.phid || !proj.fields || !proj.fields.name) {
            continue;
          }
          var pname = String(proj.fields.name);
          projects[proj.phid] = pname;
          if (!isReleaseName(pname, effectivePattern)) {
            continue;
          }
          var cap = null;
          var fkeys = Object.keys(proj.fields);
          for (var fk = 0; fk < fkeys.length; fk++) {
            var key = fkeys[fk];
            var lk = key.toLowerCase();
            if (lk.indexOf("capacity") === -1 && lk.indexOf("fibonacci") === -1) {
              continue;
            }
            if (key.indexOf("custom.") === 0) {
              capacityFieldKey = key;
            }
            var val = Number(proj.fields[key]);
            if (isFinite(val) && val > 0) {
              cap = Math.floor(val);
              break;
            }
          }
          releasesMap[pname] = { name: pname, phid: proj.phid, capacity: cap };
        }
        after = searchRes && searchRes.cursor && searchRes.cursor.after ? searchRes.cursor.after : null;
        if (!after) {
          break;
        }
      }
    } catch (err) {
      // Fallback to task-discovered projects below.
    }

    Object.keys(projects).forEach(function (phid) {
      var nm = projects[phid];
      if (nm && isReleaseName(nm, effectivePattern) && !releasesMap[nm]) {
        releasesMap[nm] = { name: nm, phid: phid, capacity: null };
      }
    });

    // Build task records matching RoadmapGraph::load() / bin/roadmap.php shape
    var records = [];
    Object.keys(tasks).forEach(function (phid) {
      var task = tasks[phid];
      var rels = [];
      var pPhids = task.projectPHIDs || [];
      for (var i = 0; i < pPhids.length; i++) {
        var nm = projects[pPhids[i]];
        if (nm && isReleaseName(nm, effectivePattern)) {
          rels.push(nm);
        }
      }
      rels.sort(naturalCompare);

      var due = null;
      if (task.auxiliary && typeof task.auxiliary === "object") {
        Object.keys(task.auxiliary).forEach(function (ak) {
          var lak = ak.toLowerCase();
          if (lak.indexOf("deadline") === -1 && lak.indexOf("due") === -1) {
            return;
          }
          var n = Number(task.auxiliary[ak]);
          if (isFinite(n) && n > 0) {
            due = Math.floor(n);
          }
        });
      }

      var subIds = [];
      var kids = task.dependsOnTaskPHIDs || [];
      for (var ki = 0; ki < kids.length; ki++) {
        if (tasks[kids[ki]]) {
          subIds.push(Number(tasks[kids[ki]].id));
        }
      }
      var parentIds = [];
      var pList = parents[task.phid] || [];
      for (var pi = 0; pi < pList.length; pi++) {
        if (tasks[pList[pi]]) {
          parentIds.push(Number(tasks[pList[pi]].id));
        }
      }

      var isLocked = !!task.locked;
      var prioName = task.priority || null;
      records.push({
        id: Number(task.id),
        phid: task.phid,
        monogram: "T" + task.id,
        title: isLocked ? "LOCKED" : String(task.title || ""),
        locked: isLocked,
        status: task.status || "open",
        statusName: task.statusName || "",
        closed: !!task.isClosed,
        owner: (task.ownerPHID && users[task.ownerPHID]) ? users[task.ownerPHID] : null,
        priority: prioName,
        priorityValue: isLocked ? 0 : priorityValue(prioName),
        points: task.points !== undefined ? task.points : null,
        due: due ? formatUtcDate(due) : null,
        dueEpoch: due,
        dateModified: (!isLocked && task.dateModified) ? Number(task.dateModified) : null,
        fibonacci: auxNumber(task.auxiliary, "fibonacci", daysField),
        hasRoadmap: !isLocked && !!task.description && hasTrigger(task.description),
        releases: rels,
        subtaskIds: subIds,
        parentIds: parentIds,
        uri: baseUrl + "/T" + task.id,
        isRoot: Number(task.id) === Number(rootId)
      });
    });

    var daysConduitKey = discoverDaysConduitKey(tasks, daysField);
    var releasesArr = Object.keys(releasesMap).map(function (k) { return releasesMap[k]; });
    releasesArr.sort(function (a, b) { return naturalCompare(a.name, b.name); });

    return {
      mode: "extension",
      rootId: Number(rootId),
      api: null,
      csrf: null,
      truncated: truncated,
      pattern: effectivePattern,
      daysField: daysField,
      daysLabel: daysField || "Fibonacci days",
      conduit: {
        endpoint: baseUrl,
        token: null, // Never expose API token into board DOM!
        capacityField: capacityFieldKey,
        daysField: daysConduitKey
      },
      releases: releasesArr,
      tasks: records
    };
  }

  function buildReleaseTransactions(task, targetRelease, releasesArr) {
    var relPhidByName = {};
    for (var i = 0; i < releasesArr.length; i++) {
      relPhidByName[releasesArr[i].name] = releasesArr[i].phid;
    }
    var targetPhid = targetRelease ? (relPhidByName[targetRelease] || null) : null;
    var remove = [];
    var hasTarget = false;
    var cur = task.releases || [];
    for (var j = 0; j < cur.length; j++) {
      var phid = relPhidByName[cur[j]];
      if (!phid) {
        continue;
      }
      if (targetPhid && phid === targetPhid) {
        hasTarget = true;
        continue;
      }
      remove.push(phid);
    }
    var txns = [];
    if (remove.length) {
      txns.push({ type: "projects.remove", value: remove });
    }
    if (targetPhid && !hasTarget) {
      txns.push({ type: "projects.add", value: [targetPhid] });
    }
    return txns;
  }

  async function computePreservedParents(call, taskPhid, newParentPhid, roadmapPhidSet) {
    var keep = [];
    try {
      var edgeRes = await call("edge.search", {
        sourcePHIDs: [taskPhid],
        types: ["task.parent"]
      });
      var edges = (edgeRes && Array.isArray(edgeRes.data)) ? edgeRes.data : [];
      for (var i = 0; i < edges.length; i++) {
        var dest = edges[i] && edges[i].destinationPHID;
        if (dest && !roadmapPhidSet[dest] && keep.indexOf(dest) === -1) {
          keep.push(dest);
        }
      }
    } catch (err) {
      // If edge.search is unavailable, proceed with newParentPhid only.
    }
    if (newParentPhid && keep.indexOf(newParentPhid) === -1) {
      keep.push(newParentPhid);
    }
    return keep;
  }

  async function applyMutation(call, rootId, payload, options) {
    var graph = await loadRoadmapGraph(call, rootId, options);
    var taskById = {};
    var phidSet = {};
    for (var i = 0; i < graph.tasks.length; i++) {
      taskById[graph.tasks[i].id] = graph.tasks[i];
      phidSet[graph.tasks[i].phid] = true;
    }

    var action = payload && payload.action;
    var createdId = null;

    if (action === "capacity") {
      var targetRel = null;
      for (var r = 0; r < graph.releases.length; r++) {
        if (graph.releases[r].name === payload.release) {
          targetRel = graph.releases[r];
          break;
        }
      }
      if (!targetRel) {
        throw new Error("Unknown release: " + payload.release);
      }
      await call("project.edit", {
        objectIdentifier: targetRel.phid,
        transactions: [{ type: graph.conduit.capacityField, value: Number(payload.days) }]
      });
    } else if (action === "taskDays") {
      var dt = taskById[payload.taskId];
      if (!dt) {
        throw new Error("Task T" + payload.taskId + " not found on board.");
      }
      var daysVal = (payload.days === null || payload.days === "" || payload.days === undefined)
        ? null
        : Number(payload.days);
      await call("maniphest.edit", {
        objectIdentifier: dt.phid,
        transactions: [{ type: graph.conduit.daysField, value: daysVal }]
      });
    } else if (action === "close") {
      var ct = taskById[payload.taskId];
      if (!ct) {
        throw new Error("Task T" + payload.taskId + " not found on board.");
      }
      await call("maniphest.edit", {
        objectIdentifier: ct.phid,
        transactions: [{ type: "status", value: "resolved" }]
      });
    } else if (action === "move") {
      var mt = taskById[payload.taskId];
      if (!mt) {
        throw new Error("Task T" + payload.taskId + " not found on board.");
      }
      var moveTxns = buildReleaseTransactions(mt, payload.release || "", graph.releases);
      if (moveTxns.length) {
        await call("maniphest.edit", {
          objectIdentifier: mt.phid,
          transactions: moveTxns
        });
      }
    } else if (action === "carryover") {
      var fromRel = String(payload.fromRelease || "").trim();
      var toRel = String(payload.toRelease || "").trim();
      if (!fromRel || !toRel) {
        throw new Error("Both source and target releases are required.");
      }
      if (fromRel !== toRel) {
        var targetExists = false;
        for (var cr = 0; cr < graph.releases.length; cr++) {
          if (graph.releases[cr].name === toRel) {
            targetExists = true;
            break;
          }
        }
        if (!targetExists) {
          throw new Error("Unknown release: " + toRel);
        }
        for (var ci = 0; ci < graph.tasks.length; ci++) {
          var ctTask = graph.tasks[ci];
          if (ctTask.isRoot || ctTask.locked || ctTask.closed) {
            continue;
          }
          var ctRels = ctTask.releases || [];
          var ctPrimary = ctRels.length ? ctRels[ctRels.length - 1] : null;
          if (ctPrimary !== fromRel) {
            continue;
          }
          var carryTxns = buildReleaseTransactions(ctTask, toRel, graph.releases);
          if (carryTxns.length) {
            await call("maniphest.edit", {
              objectIdentifier: ctTask.phid,
              transactions: carryTxns
            });
          }
        }
      }
    } else if (action === "place") {
      var pt = taskById[payload.taskId];
      var parentTask = taskById[payload.parentId];
      if (!pt || !parentTask) {
        throw new Error("Task or target parent not found on board.");
      }
      var targetRel = payload.release || "";
      var subMoves = [];
      if (payload.withSubtasks) {
        var ptRels = pt.releases || [];
        var fromRelP = ptRels.length ? ptRels[ptRels.length - 1] : "";
        if (fromRelP !== targetRel) {
          var qSub = (pt.subtaskIds || []).slice();
          var seenSub = {};
          seenSub[pt.id] = true;
          var guardSub = 0;
          while (qSub.length && guardSub < 600) {
            guardSub++;
            var sid = qSub.shift();
            if (!sid || seenSub[sid]) {
              continue;
            }
            seenSub[sid] = true;
            var sTask = taskById[sid];
            if (!sTask || sTask.isRoot || sTask.locked) {
              continue;
            }
            var sRels = sTask.releases || [];
            var sPrimary = sRels.length ? sRels[sRels.length - 1] : "";
            if (!sTask.closed && sPrimary === fromRelP) {
              subMoves.push(sTask);
            }
            var sKids = sTask.subtaskIds || [];
            for (var sk = 0; sk < sKids.length; sk++) {
              if (!seenSub[sKids[sk]]) {
                qSub.push(sKids[sk]);
              }
            }
          }
        }
      }
      var txns = buildReleaseTransactions(pt, targetRel, graph.releases);
      var newParents = await computePreservedParents(call, pt.phid, parentTask.phid, phidSet);
      txns.push({ type: "parents.set", value: newParents });
      await call("maniphest.edit", {
        objectIdentifier: pt.phid,
        transactions: txns
      });
      for (var sm = 0; sm < subMoves.length; sm++) {
        var subTxns = buildReleaseTransactions(subMoves[sm], targetRel, graph.releases);
        if (subTxns.length) {
          await call("maniphest.edit", {
            objectIdentifier: subMoves[sm].phid,
            transactions: subTxns
          });
        }
      }
    } else if (action === "create") {
      var title = String(payload.title || "").trim();
      if (!title) {
        throw new Error("Title is required.");
      }
      var pTask = taskById[payload.parentId] || taskById[rootId];
      var createTxns = [{ type: "title", value: title }];
      if (payload.description) {
        createTxns.push({ type: "description", value: String(payload.description) });
      }
      if (payload.priority) {
        createTxns.push({ type: "priority", value: String(payload.priority) });
      }
      if (payload.ownerPHID) {
        createTxns.push({ type: "owner", value: String(payload.ownerPHID) });
      }
      if (payload.release) {
        for (var ri = 0; ri < graph.releases.length; ri++) {
          if (graph.releases[ri].name === payload.release) {
            createTxns.push({ type: "projects.add", value: [graph.releases[ri].phid] });
            break;
          }
        }
      }
      if (pTask && pTask.phid) {
        createTxns.push({ type: "parents.set", value: [pTask.phid] });
      }
      if (payload.days !== null && payload.days !== "" && payload.days !== undefined) {
        createTxns.push({ type: graph.conduit.daysField, value: Number(payload.days) });
      }
      var created = await call("maniphest.edit", { transactions: createTxns });
      if (created && created.object && created.object.id) {
        createdId = Number(created.object.id);
      }
    } else {
      throw new Error("Unsupported action: " + action);
    }

    var fresh = await loadRoadmapGraph(call, rootId, options);
    return { graph: fresh, createdId: createdId };
  }

  async function listActiveUsers(call) {
    try {
      var res = await call("user.search", {
        constraints: { isDisabled: false },
        limit: 100
      });
      var data = (res && Array.isArray(res.data)) ? res.data : [];
      var out = [];
      for (var i = 0; i < data.length; i++) {
        var u = data[i];
        if (!u || !u.phid || !u.fields || !u.fields.username) {
          continue;
        }
        out.push({
          phid: u.phid,
          username: u.fields.username,
          realName: u.fields.realName || ""
        });
      }
      out.sort(function (a, b) {
        return a.username.localeCompare(b.username);
      });
      return out;
    } catch (err) {
      return [];
    }
  }

  var api = {
    DEFAULT_PATTERN: DEFAULT_PATTERN,
    isRegexPattern: isRegexPattern,
    releaseRegexOk: releaseRegexOk,
    releaseGlobOk: releaseGlobOk,
    releasePatternOk: releasePatternOk,
    compileReleaseRegex: compileReleaseRegex,
    isReleaseName: isReleaseName,
    daysFieldOk: daysFieldOk,
    parseTriggerLine: parseTriggerLine,
    findTriggerInText: findTriggerInText,
    hasTrigger: hasTrigger,
    parsePatternList: parsePatternList,
    pickReleasePattern: pickReleasePattern,
    priorityValue: priorityValue,
    callConduit: callConduit,
    makeConduitClient: makeConduitClient,
    loadRoadmapGraph: loadRoadmapGraph,
    buildReleaseTransactions: buildReleaseTransactions,
    computePreservedParents: computePreservedParents,
    applyMutation: applyMutation,
    listActiveUsers: listActiveUsers
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.RoadmapConduitGraph = api;
  }
})(typeof self !== "undefined" ? self : this);
