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

  function parseTagPatternList(raw) {
    var items = Array.isArray(raw)
      ? raw
      : String(raw || "").split(/[\r\n,]+/);
    var out = [];
    var seen = {};
    for (var i = 0; i < items.length; i++) {
      var trimmed = String(items[i] || "").trim();
      if (!trimmed || trimmed.length > 200 || /[\x00-\x1f\x7f]/.test(trimmed)) {
        continue;
      }
      var k = trimmed.toLowerCase();
      if (!seen[k]) {
        seen[k] = true;
        out.push(trimmed);
      }
    }
    return out;
  }

  function matchesRoadmapTag(tagName, patterns) {
    var name = String(tagName || "").trim();
    if (!name) {
      return false;
    }
    var list = parseTagPatternList(patterns);
    if (!list.length) {
      return false;
    }
    for (var i = 0; i < list.length; i++) {
      var pat = list[i];
      if (isRegexPattern(pat)) {
        var re = compileReleaseRegex(pat);
        if (re && re.test(name)) {
          return true;
        }
        continue;
      }
      try {
        var globRe = new RegExp("^" + compileGlobPart(pat) + "$", "i");
        if (globRe.test(name)) {
          return true;
        }
      } catch (err) {
        // Ignore invalid pattern.
      }
    }
    return false;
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

  function normalizeCustomKey(key) {
    if (key.indexOf("custom.") === 0) {
      return key;
    }
    if (key.indexOf("std:maniphest:") === 0) {
      return "custom." + key.slice("std:maniphest:".length);
    }
    return "custom." + key;
  }

  function parseEffortNumber(val) {
    if (val === null || val === undefined || val === "") {
      return null;
    }
    var n = Number(val);
    if (!isFinite(n) || n <= 0) {
      return null;
    }
    return Math.round(n * 100) / 100;
  }

  function resolveEffortConfig(tasksMap, configuredDaysField, isSearchShape) {
    var cfg = String(configuredDaysField || "").trim();
    if (cfg.toLowerCase() === "points") {
      return { conduitKey: "points", label: "Points", unit: "pts", isPoints: true };
    }
    if (cfg) {
      return { conduitKey: normalizeCustomKey(cfg), label: cfg, unit: "d", isPoints: false };
    }
    var phids = Object.keys(tasksMap || {});
    for (var i = 0; i < phids.length; i++) {
      var entry = tasksMap[phids[i]];
      var bag = isSearchShape ? (entry && entry.fields) : (entry && entry.auxiliary);
      if (!bag || typeof bag !== "object") {
        continue;
      }
      var keys = Object.keys(bag);
      for (var j = 0; j < keys.length; j++) {
        var key = keys[j];
        if (isSearchShape && key.indexOf("custom.") !== 0) {
          continue;
        }
        if (key.toLowerCase().indexOf("fibonacci") === -1) {
          continue;
        }
        return {
          conduitKey: normalizeCustomKey(key),
          label: "Fibonacci days",
          unit: "d",
          isPoints: false
        };
      }
    }
    return { conduitKey: "points", label: "Points", unit: "pts", isPoints: true };
  }

  function discoverDaysConduitKey(tasksMap, configuredDaysField) {
    return resolveEffortConfig(tasksMap, configuredDaysField, false).conduitKey;
  }

  function firstConcreteTag(tagPatterns) {
    var list = parseTagPatternList(tagPatterns);
    for (var i = 0; i < list.length; i++) {
      if (!/[*#?]/.test(list[i])) {
        return list[i];
      }
    }
    return null;
  }

  function normalizeMarkMode(mode, hasPinCallback) {
    var m = String(mode || "").trim().toLowerCase();
    if (m === "pin" || m === "tag" || m === "trigger") {
      return m;
    }
    return hasPinCallback ? "pin" : "trigger";
  }

  function extractReleaseSearchPrefix(spec) {
    var s = releasePatternOk(spec) ? String(spec).trim() : "";
    if (!s || isRegexPattern(s)) {
      return null;
    }
    var parts = s.split(",").map(function (p) { return p.trim(); }).filter(Boolean);
    if (!parts.length) {
      return null;
    }
    var literalPrefix = function (glob) {
      var idx = glob.search(/[*#?]/);
      return (idx === -1 ? glob : glob.slice(0, idx)).trim();
    };
    var pref = literalPrefix(parts[0]);
    for (var i = 1; i < parts.length; i++) {
      var next = literalPrefix(parts[i]);
      var k = 0;
      while (k < pref.length && k < next.length && pref.charAt(k) === next.charAt(k)) {
        k++;
      }
      pref = pref.slice(0, k);
    }
    pref = pref.trim();
    return pref.length >= 2 ? pref : null;
  }

  async function searchReleaseProjects(call, effectivePattern, projectsMap) {
    var releasesMap = {};
    var capacityFieldKey = "custom.roadmap.capacity";
    var hasServerCapacityField = false;

    async function runPass(nameConstraint, maxPages) {
      var after = null;
      var matchedAny = false;
      for (var pg = 0; pg < maxPages; pg++) {
        var req = { limit: 100 };
        if (nameConstraint) {
          req.constraints = { name: nameConstraint };
        }
        if (after) {
          req.after = after;
        }
        var res = await call("project.search", req);
        var rows = (res && Array.isArray(res.data)) ? res.data : [];
        if (!rows.length) {
          break;
        }
        for (var i = 0; i < rows.length; i++) {
          var proj = rows[i];
          if (!proj || !proj.phid || !proj.fields || !proj.fields.name) {
            continue;
          }
          var pname = String(proj.fields.name);
          if (projectsMap) {
            projectsMap[proj.phid] = pname;
          }
          var fkeys = Object.keys(proj.fields);
          for (var fka = 0; fka < fkeys.length; fka++) {
            var keyA = fkeys[fka];
            if (keyA.indexOf("custom.") === 0) {
              var lkA = keyA.toLowerCase();
              if (lkA.indexOf("capacity") !== -1 || lkA.indexOf("fibonacci") !== -1) {
                hasServerCapacityField = true;
                capacityFieldKey = keyA;
              }
            }
          }
          if (!isReleaseName(pname, effectivePattern)) {
            continue;
          }
          matchedAny = true;
          var cap = null;
          for (var fk = 0; fk < fkeys.length; fk++) {
            var key = fkeys[fk];
            var lk = key.toLowerCase();
            if (lk.indexOf("capacity") === -1 && lk.indexOf("fibonacci") === -1) {
              continue;
            }
            if (key.indexOf("custom.") === 0) {
              hasServerCapacityField = true;
              capacityFieldKey = key;
            }
            var val = Number(proj.fields[key]);
            if (isFinite(val) && val > 0) {
              cap = Math.floor(val);
              break;
            }
          }
          releasesMap[pname] = {
            name: pname,
            phid: proj.phid,
            capacity: cap,
            capacitySource: cap !== null ? "server" : null
          };
        }
        after = res && res.cursor && res.cursor.after ? res.cursor.after : null;
        if (!after) {
          break;
        }
      }
      return matchedAny;
    }

    try {
      var prefix = extractReleaseSearchPrefix(effectivePattern);
      var hit = false;
      if (prefix) {
        hit = await runPass(prefix, 6);
      }
      if (!hit) {
        await runPass(null, 10);
      }
    } catch (err) {
      // Fallback cleanly to task-discovered release projects.
    }

    return {
      releasesMap: releasesMap,
      capacityFieldKey: capacityFieldKey,
      hasServerCapacityField: hasServerCapacityField
    };
  }

  async function queryTaskStatuses(call) {
    var fallbackClosed = ["resolved", "wontfix", "invalid", "duplicate", "spite"];
    var fallbackList = [
      { value: "open", name: "Open", closed: false },
      { value: "resolved", name: "Resolved", closed: true },
      { value: "wontfix", name: "Wontfix", closed: true },
      { value: "invalid", name: "Invalid", closed: true },
      { value: "duplicate", name: "Duplicate", closed: true },
      { value: "spite", name: "Spite", closed: true }
    ];
    try {
      var res = await call("maniphest.querystatuses", {});
      if (!res || typeof res !== "object") {
        return { statuses: fallbackList, closedStatuses: fallbackClosed };
      }
      var rawClosed = res.closedStatuses;
      var closedArr = Array.isArray(rawClosed)
        ? rawClosed
        : (rawClosed && typeof rawClosed === "object" ? Object.keys(rawClosed).map(function (k) { return rawClosed[k]; }) : []);
      closedArr = closedArr.map(function (s) { return String(s || "").trim(); }).filter(Boolean);
      if (!closedArr.length) {
        closedArr = fallbackClosed.slice();
      }
      var closedSet = {};
      for (var ci = 0; ci < closedArr.length; ci++) {
        closedSet[closedArr[ci]] = true;
      }
      var statusMap = (res.statusMap && typeof res.statusMap === "object") ? res.statusMap : {};
      var allOrder = Array.isArray(res.allStatuses) && res.allStatuses.length
        ? res.allStatuses
        : Object.keys(statusMap);
      var out = [];
      var seen = {};
      for (var i = 0; i < allOrder.length; i++) {
        var key = String(allOrder[i] || "").trim();
        if (!key || seen[key]) {
          continue;
        }
        seen[key] = true;
        out.push({
          value: key,
          name: String(statusMap[key] || key),
          closed: !!closedSet[key]
        });
      }
      return {
        statuses: out.length ? out : fallbackList,
        closedStatuses: closedArr
      };
    } catch (err) {
      return { statuses: fallbackList, closedStatuses: fallbackClosed };
    }
  }

  async function queryTaskPriorities(call) {
    var fallback = [
      { value: 100, keyword: "unbreak", name: "Unbreak Now!", color: "pink" },
      { value: 90, keyword: "triage", name: "Needs Triage", color: "violet" },
      { value: 80, keyword: "high", name: "High", color: "red" },
      { value: 50, keyword: "normal", name: "Normal", color: "orange" },
      { value: 25, keyword: "low", name: "Low", color: "yellow" },
      { value: 0, keyword: "wish", name: "Wishlist", color: "sky" }
    ];
    try {
      var res = await call("maniphest.priority.search", {});
      var rows = (res && Array.isArray(res.data)) ? res.data : [];
      var out = [];
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (!r || r.disabled) {
          continue;
        }
        var kws = Array.isArray(r.keywords) ? r.keywords : [];
        var kw = kws.length ? String(kws[0] || "").trim() : "";
        if (!kw) {
          continue;
        }
        out.push({
          value: Number(r.value || 0),
          keyword: kw,
          name: String(r.name || kw),
          color: String(r.color || "")
        });
      }
      out.sort(function (a, b) { return b.value - a.value; });
      return out.length ? out : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function normStatusToken(s) {
    return String(s || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  }

  function isSoftClosedStatus(status, statusName, doneStatuses) {
    var list = parseTagPatternList(doneStatuses);
    if (!list.length) {
      return false;
    }
    var st = String(status || "").trim().toLowerCase();
    var nm = String(statusName || "").trim().toLowerCase();
    var stNorm = normStatusToken(status);
    var nmNorm = normStatusToken(statusName);
    for (var i = 0; i < list.length; i++) {
      var cand = list[i].toLowerCase();
      var candNorm = normStatusToken(cand);
      if (cand === st || cand === nm || (candNorm && (candNorm === stNorm || candNorm === nmNorm))) {
        return true;
      }
    }
    return false;
  }

  async function findProjectPhidByName(call, name) {
    var target = String(name || "").trim();
    if (!target) {
      return null;
    }
    var res = await call("project.search", {
      constraints: { name: target },
      limit: 25
    });
    var rows = (res && Array.isArray(res.data)) ? res.data : [];
    var lower = target.toLowerCase();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r && r.phid && r.fields && String(r.fields.name || "").trim().toLowerCase() === lower) {
        return r.phid;
      }
    }
    return null;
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

    // Fetch all release projects + capacity budgets via prefix-filtered project.search
    var relSearch = await searchReleaseProjects(call, effectivePattern, projects);
    var releasesMap = relSearch.releasesMap;
    capacityFieldKey = relSearch.capacityFieldKey;
    var hasServerCapacityField = relSearch.hasServerCapacityField;

    Object.keys(projects).forEach(function (phid) {
      var nm = projects[phid];
      if (nm && isReleaseName(nm, effectivePattern) && !releasesMap[nm]) {
        releasesMap[nm] = { name: nm, phid: phid, capacity: null, capacitySource: null };
      }
    });

    var localCaps = (opts.localCapacities && typeof opts.localCapacities === "object") ? opts.localCapacities : {};
    Object.keys(releasesMap).forEach(function (rname) {
      var rItem = releasesMap[rname];
      if (rItem.capacity === null && localCaps[rname] !== undefined) {
        var lv = Number(localCaps[rname]);
        if (isFinite(lv) && lv > 0) {
          rItem.capacity = Math.floor(lv);
          rItem.capacitySource = "local";
        }
      }
      if (!rItem.capacitySource) {
        rItem.capacitySource = hasServerCapacityField ? "server" : "local";
      }
    });

    var effortCfg = resolveEffortConfig(tasks, daysField, false);

    // Hydrate built-in Maniphest points via maniphest.search (the frozen
    // maniphest.query endpoint does not return the points field).
    var unlockedIds = [];
    Object.keys(tasks).forEach(function (phid) {
      var tk = tasks[phid];
      if (tk && !tk.locked && Number(tk.id) > 0 && tk.points === undefined) {
        unlockedIds.push(Number(tk.id));
      }
    });
    if (unlockedIds.length) {
      try {
        for (var pOff = 0; pOff < unlockedIds.length; pOff += 100) {
          var pBatch = unlockedIds.slice(pOff, pOff + 100);
          var pSearch = await call("maniphest.search", {
            constraints: { ids: pBatch },
            limit: 100
          });
          var pRows = (pSearch && Array.isArray(pSearch.data)) ? pSearch.data : [];
          for (var pr = 0; pr < pRows.length; pr++) {
            var pRow = pRows[pr];
            if (pRow && pRow.phid && tasks[pRow.phid] && pRow.fields && pRow.fields.points !== undefined) {
              tasks[pRow.phid].points = pRow.fields.points;
            }
          }
        }
      } catch (errPts) {
        // Ignore if maniphest.search is unavailable in mocks or older servers.
      }
    }

    // Build task records matching RoadmapGraph::load() / bin/roadmap.php shape
    var pinnedIds = (opts.pinnedTaskIds && typeof opts.pinnedTaskIds === "object") ? opts.pinnedTaskIds : {};
    var roadmapTags = parseTagPatternList(opts.roadmapTags);
    var doneStatuses = parseTagPatternList(opts.doneStatuses);
    var markMode = normalizeMarkMode(opts.roadmapMarkMode, typeof opts.onPinTask === "function");
    var allTagsSet = {};
    var tagPhidsMap = {};
    var records = [];
    Object.keys(tasks).forEach(function (phid) {
      var task = tasks[phid];
      var rels = [];
      var taskTags = [];
      var hasRoadmapTag = false;
      var matchedRoadmapTagPhids = [];
      var pPhids = task.projectPHIDs || [];
      for (var i = 0; i < pPhids.length; i++) {
        var nm = projects[pPhids[i]];
        if (!nm) {
          continue;
        }
        if (isReleaseName(nm, effectivePattern)) {
          rels.push(nm);
        } else {
          if (taskTags.indexOf(nm) === -1) {
            taskTags.push(nm);
          }
          allTagsSet[nm] = true;
          tagPhidsMap[nm] = pPhids[i];
        }
        if (roadmapTags.length && matchesRoadmapTag(nm, roadmapTags)) {
          hasRoadmapTag = true;
          matchedRoadmapTagPhids.push(pPhids[i]);
        }
      }
      rels.sort(naturalCompare);
      taskTags.sort(naturalCompare);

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
      var hasTrig = !isLocked && !!task.description && hasTrigger(task.description);
      var isPinned = !isLocked && !!pinnedIds[String(Number(task.id))];
      var sources = [];
      if (hasTrig) { sources.push("trigger"); }
      if (isPinned) { sources.push("pin"); }
      if (!isLocked && hasRoadmapTag) { sources.push("tag"); }
      var effortVal = effortCfg.isPoints
        ? parseEffortNumber(task.points)
        : auxNumber(task.auxiliary, "fibonacci", daysField);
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
        fibonacci: effortVal,
        hasRoadmap: sources.length > 0,
        roadmapSources: sources,
        roadmapTagPhids: matchedRoadmapTagPhids,
        canUnmarkRoadmap: !isLocked && (isPinned || hasRoadmapTag),
        releases: rels,
        tags: isLocked ? [] : taskTags,
        subtaskIds: subIds,
        parentIds: parentIds,
        uri: baseUrl + "/T" + task.id,
        isRoot: Number(task.id) === Number(rootId)
      });
    });

    var releasesArr = Object.keys(releasesMap).map(function (k) { return releasesMap[k]; });
    releasesArr.sort(function (a, b) { return naturalCompare(a.name, b.name); });
    var allTagsArr = Object.keys(allTagsSet).sort(naturalCompare);

    var activeUsers = await listActiveUsers(call);
    var statusInfo = await queryTaskStatuses(call);
    var priorityList = await queryTaskPriorities(call);

    return {
      mode: "extension",
      rootId: Number(rootId),
      api: null,
      csrf: null,
      truncated: truncated,
      pattern: effectivePattern,
      daysField: daysField,
      daysLabel: effortCfg.label,
      daysUnit: effortCfg.unit,
      roadmapMarkMode: markMode,
      primaryRoadmapTag: firstConcreteTag(roadmapTags),
      tags: allTagsArr,
      tagPhids: tagPhidsMap,
      users: activeUsers,
      statuses: statusInfo.statuses,
      priorities: priorityList,
      doneStatuses: doneStatuses,
      conduit: {
        endpoint: baseUrl,
        token: null, // Never expose API token into board DOM!
        capacityField: capacityFieldKey,
        hasServerCapacityField: hasServerCapacityField,
        daysField: effortCfg.conduitKey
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

  function buildTagDeltaTxns(addPhids, removePhids, releasePhidSet) {
    var relSet = releasePhidSet || {};
    var addMap = {};
    var remMap = {};
    var addList = Array.isArray(addPhids) ? addPhids : [];
    var remList = Array.isArray(removePhids) ? removePhids : [];
    for (var i = 0; i < addList.length; i++) {
      var ap = String(addList[i] || "").trim();
      if (ap && !relSet[ap]) { addMap[ap] = true; }
    }
    for (var j = 0; j < remList.length; j++) {
      var rp = String(remList[j] || "").trim();
      if (rp && !relSet[rp] && !addMap[rp]) { remMap[rp] = true; }
    }
    var adds = Object.keys(addMap);
    var rems = Object.keys(remMap);
    var txns = [];
    if (rems.length) {
      txns.push({ type: "projects.remove", value: rems });
    }
    if (adds.length) {
      txns.push({ type: "projects.add", value: adds });
    }
    return txns;
  }

  function releasePhidLookup(releasesArr) {
    var set = {};
    var arr = Array.isArray(releasesArr) ? releasesArr : [];
    for (var i = 0; i < arr.length; i++) {
      if (arr[i] && arr[i].phid) {
        set[arr[i].phid] = true;
      }
    }
    return set;
  }

  async function searchProjects(call, query, pattern) {
    var effPattern = releasePatternOk(pattern) ? String(pattern).trim() : DEFAULT_PATTERN;
    var q = String(query || "").trim();
    var constraints = { isArchived: false };
    if (q) {
      constraints.query = q;
    }
    var res = await call("project.search", {
      constraints: constraints,
      limit: 40
    });
    var rows = (res && Array.isArray(res.data)) ? res.data : [];
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var name = (row && row.fields && row.fields.name) ? String(row.fields.name) : "";
      if (!name || !row.phid || isReleaseName(name, effPattern)) {
        continue;
      }
      out.push({ name: name, phid: row.phid });
      if (out.length >= 25) {
        break;
      }
    }
    out.sort(function (a, b) { return naturalCompare(a.name, b.name); });
    return out;
  }

  async function tryFastSingleTaskEdit(call, payload) {
    if (!payload || !payload.taskPhid) {
      return false;
    }
    var action = payload.action;
    var txns = null;
    if (action === "setPriority") {
      if (!payload.priority) { throw new Error("Priority is required."); }
      txns = [{ type: "priority", value: String(payload.priority) }];
    } else if (action === "setStatus") {
      if (!payload.status) { throw new Error("Status is required."); }
      txns = [{ type: "status", value: String(payload.status) }];
    } else if (action === "assign") {
      txns = [{ type: "owner", value: payload.ownerPHID || null }];
    } else if (action === "setColumn") {
      if (!payload.columnPHID) { throw new Error("Column PHID is required."); }
      txns = [{ type: "column", value: [String(payload.columnPHID)] }];
    } else if (action === "close") {
      txns = [{ type: "status", value: "resolved" }];
    } else if (action === "setTags") {
      txns = buildTagDeltaTxns(payload.addPhids, payload.removePhids, null);
      if (!txns.length) { return true; }
    }
    if (!txns) {
      return false;
    }
    await call("maniphest.edit", {
      objectIdentifier: String(payload.taskPhid),
      transactions: txns
    });
    return true;
  }

  function buildUniformBulkTxns(payload) {
    var op = payload && payload.op;
    if (op === "setPriority") {
      if (!payload.priority) { throw new Error("Priority is required."); }
      return [{ type: "priority", value: String(payload.priority) }];
    }
    if (op === "setStatus") {
      if (!payload.status) { throw new Error("Status is required."); }
      return [{ type: "status", value: String(payload.status) }];
    }
    if (op === "assign") {
      return [{ type: "owner", value: payload.ownerPHID || null }];
    }
    if (op === "setColumn") {
      if (!payload.columnPHID) { throw new Error("Column PHID is required."); }
      return [{ type: "column", value: [String(payload.columnPHID)] }];
    }
    if (op === "close") {
      return [{ type: "status", value: "resolved" }];
    }
    if (op === "editTags") {
      return buildTagDeltaTxns(payload.addPhids, payload.removePhids, null);
    }
    return null;
  }

  async function runChunkedEdits(call, editSpecs) {
    var chunkSize = 5;
    for (var i = 0; i < editSpecs.length; i += chunkSize) {
      var slice = editSpecs.slice(i, i + chunkSize);
      await Promise.all(slice.map(function (spec) {
        return call("maniphest.edit", spec);
      }));
    }
  }

  async function tryFastBulkEdit(call, payload) {
    if (!payload || payload.action !== "bulk" || !Array.isArray(payload.taskPhids) || !payload.taskPhids.length) {
      return false;
    }
    var txns = buildUniformBulkTxns(payload);
    if (!txns) {
      return false;
    }
    if (!txns.length) {
      return true;
    }
    var seen = {};
    var specs = [];
    for (var i = 0; i < payload.taskPhids.length && specs.length < 200; i++) {
      var phid = String(payload.taskPhids[i] || "").trim();
      if (!phid || seen[phid]) { continue; }
      seen[phid] = true;
      specs.push({ objectIdentifier: phid, transactions: txns });
    }
    if (!specs.length) {
      throw new Error("Select at least one task.");
    }
    await runChunkedEdits(call, specs);
    return true;
  }

  async function applyGraphBulk(call, graph, taskById, payload) {
    var op = payload && payload.op;
    var rawIds = Array.isArray(payload && payload.taskIds) ? payload.taskIds : [];
    var seen = {};
    var ids = [];
    for (var i = 0; i < rawIds.length && ids.length < 200; i++) {
      var tid = Number(rawIds[i]);
      if (tid > 0 && !seen[tid]) {
        seen[tid] = true;
        ids.push(tid);
      }
    }
    if (!ids.length) {
      throw new Error("Select at least one task.");
    }
    var specs = [];
    if (op === "move") {
      var targetRel = String(payload.release || "").trim();
      if (targetRel) {
        var foundRel = false;
        for (var r = 0; r < graph.releases.length; r++) {
          if (graph.releases[r].name === targetRel) { foundRel = true; break; }
        }
        if (!foundRel) {
          throw new Error("Unknown release: " + targetRel);
        }
      }
      for (var m = 0; m < ids.length; m++) {
        var mt = taskById[ids[m]];
        if (!mt || mt.locked) { continue; }
        var moveTxns = buildReleaseTransactions(mt, targetRel, graph.releases);
        if (moveTxns.length) {
          specs.push({ objectIdentifier: mt.phid, transactions: moveTxns });
        }
      }
    } else {
      var txns = buildUniformBulkTxns(payload);
      if (!txns) {
        throw new Error("Unknown bulk operation: " + op);
      }
      for (var k = 0; k < ids.length; k++) {
        var tk = taskById[ids[k]];
        if (!tk || tk.locked) { continue; }
        specs.push({ objectIdentifier: tk.phid, transactions: txns });
      }
    }
    if (specs.length) {
      await runChunkedEdits(call, specs);
    }
  }

  function buildUndoItemTxns(op, item) {
    if (op === "setStatus" || op === "close") {
      if (!item.status) { return null; }
      return [{ type: "status", value: String(item.status) }];
    }
    if (op === "setPriority") {
      if (!item.priority) { return null; }
      return [{ type: "priority", value: String(item.priority) }];
    }
    if (op === "assign") {
      return [{ type: "owner", value: item.ownerPHID || null }];
    }
    if (op === "setColumn") {
      if (!item.columnPHID) { return null; }
      return [{ type: "column", value: [String(item.columnPHID)] }];
    }
    if (op === "editTags") {
      var tTxns = buildTagDeltaTxns(item.addPhids, item.removePhids, null);
      return tTxns.length ? tTxns : null;
    }
    return null;
  }

  function buildCommitBatchItemTxns(item, task, graph) {
    var txns = [];
    if (!item || !task) {
      return txns;
    }
    if (Object.prototype.hasOwnProperty.call(item, "status") && item.status) {
      txns.push({ type: "status", value: String(item.status) });
    }
    if (Object.prototype.hasOwnProperty.call(item, "priority") && item.priority) {
      txns.push({ type: "priority", value: String(item.priority) });
    }
    if (Object.prototype.hasOwnProperty.call(item, "ownerPHID")) {
      txns.push({ type: "owner", value: item.ownerPHID || null });
    }
    if (Object.prototype.hasOwnProperty.call(item, "columnPHID") && item.columnPHID) {
      txns.push({ type: "column", value: [String(item.columnPHID)] });
    }
    if (Object.prototype.hasOwnProperty.call(item, "days") && graph && graph.conduit && graph.conduit.daysField) {
      var daysVal = (item.days === null || item.days === "" || item.days === undefined) ? null : Number(item.days);
      txns.push({ type: graph.conduit.daysField, value: daysVal });
    }

    // Coalesce release move + tag additions/removals into at most ONE projects.remove and ONE projects.add.
    var relSet = releasePhidLookup(graph && graph.releases);
    var addMap = {};
    var remMap = {};
    if (Object.prototype.hasOwnProperty.call(item, "release")) {
      var targetRel = String(item.release || "").trim();
      var relTxns = buildReleaseTransactions(task, targetRel, (graph && graph.releases) || []);
      for (var ri = 0; ri < relTxns.length; ri++) {
        var vals = relTxns[ri].value || [];
        for (var vi = 0; vi < vals.length; vi++) {
          if (relTxns[ri].type === "projects.add") {
            addMap[vals[vi]] = true;
          } else if (relTxns[ri].type === "projects.remove") {
            remMap[vals[vi]] = true;
          }
        }
      }
    }
    var tAdds = Array.isArray(item.tagsAdd) ? item.tagsAdd : [];
    var tRems = Array.isArray(item.tagsRemove) ? item.tagsRemove : [];
    for (var ti = 0; ti < tAdds.length; ti++) {
      var ap = String(tAdds[ti] || "").trim();
      if (ap && !relSet[ap]) {
        addMap[ap] = true;
        delete remMap[ap];
      }
    }
    for (var tj = 0; tj < tRems.length; tj++) {
      var rp = String(tRems[tj] || "").trim();
      if (rp && !relSet[rp] && !addMap[rp]) {
        remMap[rp] = true;
      }
    }
    Object.keys(addMap).forEach(function (k) { delete remMap[k]; });
    var finalRems = Object.keys(remMap);
    var finalAdds = Object.keys(addMap);
    if (finalRems.length) {
      txns.push({ type: "projects.remove", value: finalRems });
    }
    if (finalAdds.length) {
      txns.push({ type: "projects.add", value: finalAdds });
    }
    return txns;
  }

  async function applyGraphCommitBatch(call, graph, taskById, phidSet, payload) {
    var items = Array.isArray(payload && payload.items) ? payload.items : [];
    if (!items.length) {
      throw new Error("Nothing to commit.");
    }
    var specs = [];
    for (var i = 0; i < items.length && specs.length < 200; i++) {
      var it = items[i];
      if (!it) { continue; }
      var tk = taskById[Number(it.taskId)];
      if (!tk || tk.locked) { continue; }
      var txns = buildCommitBatchItemTxns(it, tk, graph);
      if (Object.prototype.hasOwnProperty.call(it, "parentId")) {
        var pid = Number(it.parentId || 0);
        var pTask = pid > 0 ? taskById[pid] : null;
        if (pid > 0 && pid === tk.id) {
          throw new Error("A task cannot be its own parent.");
        }
        var newParents = await computePreservedParents(call, tk.phid, pTask ? pTask.phid : null, phidSet);
        txns.push({ type: "parents.set", value: newParents });
      }
      if (txns.length) {
        specs.push({ objectIdentifier: tk.phid, transactions: txns });
      }
    }
    if (specs.length) {
      await runChunkedEdits(call, specs);
    }
  }

  async function tryFastBulkUndo(call, payload) {
    if (!payload || payload.action !== "bulkUndo" || !Array.isArray(payload.items) || !payload.items.length) {
      return false;
    }
    var op = payload.op;
    if (op === "move") {
      return false;
    }
    var specs = [];
    for (var i = 0; i < payload.items.length && specs.length < 200; i++) {
      var it = payload.items[i];
      if (!it || !it.taskPhid) {
        return false;
      }
      var txns = buildUndoItemTxns(op, it);
      if (txns) {
        specs.push({ objectIdentifier: String(it.taskPhid), transactions: txns });
      }
    }
    if (!specs.length) {
      return true;
    }
    await runChunkedEdits(call, specs);
    return true;
  }

  async function applyGraphBulkUndo(call, graph, taskById, payload) {
    var op = payload && payload.op;
    var items = Array.isArray(payload && payload.items) ? payload.items : [];
    if (!items.length) {
      throw new Error("Nothing to undo.");
    }
    var specs = [];
    for (var i = 0; i < items.length && specs.length < 200; i++) {
      var it = items[i];
      if (!it) { continue; }
      var tk = taskById[Number(it.taskId)];
      if (!tk || tk.locked) { continue; }
      var txns = null;
      if (op === "move") {
        txns = buildReleaseTransactions(tk, String(it.release || "").trim(), graph.releases);
      } else {
        txns = buildUndoItemTxns(op, it);
      }
      if (txns && txns.length) {
        specs.push({ objectIdentifier: tk.phid, transactions: txns });
      }
    }
    if (specs.length) {
      await runChunkedEdits(call, specs);
    }
  }

  async function applyMutation(call, rootId, payload, options) {
    options = Object.assign({}, options || {});
    options.pinnedTaskIds = Object.assign({}, options.pinnedTaskIds || {});
    options.localCapacities = Object.assign({}, options.localCapacities || {});
    if (await tryFastSingleTaskEdit(call, payload)
        || await tryFastBulkEdit(call, payload)
        || await tryFastBulkUndo(call, payload)) {
      var fastUpdated = await loadRoadmapGraph(call, rootId, options);
      return { graph: fastUpdated, createdId: null };
    }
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
      var capVal = (payload.days === null || payload.days === "" || payload.days === undefined || Number(payload.days) <= 0)
        ? null
        : Math.floor(Number(payload.days));
      if (graph.conduit.hasServerCapacityField) {
        try {
          await call("project.edit", {
            objectIdentifier: targetRel.phid,
            transactions: [{ type: graph.conduit.capacityField, value: capVal }]
          });
        } catch (capErr) {
          if (typeof options.onSaveLocalCapacity === "function") {
            await options.onSaveLocalCapacity(targetRel.name, capVal);
            if (capVal === null) { delete options.localCapacities[targetRel.name]; }
            else { options.localCapacities[targetRel.name] = capVal; }
          } else {
            throw capErr;
          }
        }
      } else if (typeof options.onSaveLocalCapacity === "function") {
        await options.onSaveLocalCapacity(targetRel.name, capVal);
        if (capVal === null) { delete options.localCapacities[targetRel.name]; }
        else { options.localCapacities[targetRel.name] = capVal; }
      } else {
        await call("project.edit", {
          objectIdentifier: targetRel.phid,
          transactions: [{ type: graph.conduit.capacityField, value: capVal }]
        });
      }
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
    } else if (action === "assign") {
      var at = taskById[payload.taskId];
      if (!at) {
        throw new Error("Task T" + payload.taskId + " not found on board.");
      }
      await call("maniphest.edit", {
        objectIdentifier: at.phid,
        transactions: [{ type: "owner", value: payload.ownerPHID || null }]
      });
    } else if (action === "setStatus") {
      var ss = taskById[payload.taskId];
      if (!ss) {
        throw new Error("Task T" + payload.taskId + " not found on board.");
      }
      if (!payload.status) {
        throw new Error("Status is required.");
      }
      await call("maniphest.edit", {
        objectIdentifier: ss.phid,
        transactions: [{ type: "status", value: String(payload.status) }]
      });
    } else if (action === "setPriority") {
      var sp = taskById[payload.taskId];
      if (!sp) {
        throw new Error("Task T" + payload.taskId + " not found on board.");
      }
      if (!payload.priority) {
        throw new Error("Priority is required.");
      }
      await call("maniphest.edit", {
        objectIdentifier: sp.phid,
        transactions: [{ type: "priority", value: String(payload.priority) }]
      });
    } else if (action === "markRoadmap") {
      var mr = taskById[payload.taskId];
      if (!mr) {
        throw new Error("Task T" + payload.taskId + " not found on board.");
      }
      var markMode = normalizeMarkMode(options.roadmapMarkMode, typeof options.onPinTask === "function");
      if (markMode === "pin" && typeof options.onPinTask === "function") {
        await options.onPinTask(mr.id, true);
        options.pinnedTaskIds[String(mr.id)] = true;
      } else if (markMode === "tag") {
        var tagName = firstConcreteTag(options.roadmapTags);
        if (!tagName) {
          throw new Error("No concrete Roadmap Tag configured. Set a Roadmap Tag (e.g. Roadmap) in extension Settings or switch Mark Mode.");
        }
        var tagPhid = await findProjectPhidByName(call, tagName);
        if (!tagPhid) {
          throw new Error('Phabricator project tag "' + tagName + '" was not found. Create it in Phabricator or switch Mark Mode in Settings.');
        }
        await call("maniphest.edit", {
          objectIdentifier: mr.phid,
          transactions: [{ type: "projects.add", value: [tagPhid] }]
        });
      } else {
        var curQ = await call("maniphest.query", { ids: [Number(payload.taskId)] });
        var curObj = curQ && curQ[mr.phid] ? curQ[mr.phid] : null;
        var curDesc = curObj ? String(curObj.description || "") : "";
        if (!hasTrigger(curDesc)) {
          var nextDesc = appendTriggerLine(curDesc, graph.pattern);
          await call("maniphest.edit", {
            objectIdentifier: mr.phid,
            transactions: [{ type: "description", value: nextDesc }]
          });
        }
      }
    } else if (action === "unmarkRoadmap") {
      var um = taskById[payload.taskId];
      if (!um) {
        throw new Error("Task T" + payload.taskId + " not found on board.");
      }
      if (options.pinnedTaskIds[String(um.id)] && typeof options.onPinTask === "function") {
        await options.onPinTask(um.id, null);
        delete options.pinnedTaskIds[String(um.id)];
      }
      if (um.roadmapTagPhids && um.roadmapTagPhids.length) {
        await call("maniphest.edit", {
          objectIdentifier: um.phid,
          transactions: [{ type: "projects.remove", value: um.roadmapTagPhids }]
        });
      }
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
    } else if (action === "bulk") {
      await applyGraphBulk(call, graph, taskById, payload);
    } else if (action === "bulkUndo") {
      await applyGraphBulkUndo(call, graph, taskById, payload);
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
          if (ctTask.isRoot || ctTask.locked || ctTask.closed
              || isSoftClosedStatus(ctTask.status, ctTask.statusName, options.doneStatuses)) {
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
    } else if (action === "setTags") {
      var stg = taskById[payload.taskId];
      if (!stg) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      var stgTxns = buildTagDeltaTxns(payload.addPhids, payload.removePhids, releasePhidLookup(graph.releases));
      if (stgTxns.length) {
        await call("maniphest.edit", { objectIdentifier: stg.phid, transactions: stgTxns });
      }
    } else if (action === "commitBatch") {
      await applyGraphCommitBatch(call, graph, taskById, phidSet, payload);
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

  function appendTriggerLine(desc, pattern) {
    if (hasTrigger(desc)) {
      return String(desc || "");
    }
    var line = "RoadmapPhabricatorRender";
    if (pattern && releasePatternOk(pattern) && String(pattern).trim() !== DEFAULT_PATTERN) {
      var p = String(pattern).trim();
      line += /\s/.test(p) ? (' releases:"' + p.replace(/"/g, "") + '"') : (" releases:" + p);
    }
    var trimmed = String(desc || "").trim();
    return trimmed ? (String(desc).replace(/\s+$/, "") + "\n\n" + line) : line;
  }

  function autoDetectReleasePattern(projNamesMap, excludePhid) {
    var counts = {};
    Object.keys(projNamesMap || {}).forEach(function (phid) {
      if (phid === excludePhid) {
        return;
      }
      var name = String(projNamesMap[phid] || "");
      var m = name.match(/^(.+?\(\d+\.)\d+(\))$/);
      var cand = null;
      if (m) {
        cand = m[1] + "#" + m[2];
      } else {
        m = name.match(/^([A-Za-z][A-Za-z0-9 _-]*[- ])\d+$/);
        if (m) {
          cand = m[1] + "#";
        } else {
          m = name.match(/^(\d+\.)\d+$/);
          if (m) {
            cand = m[1] + "#";
          }
        }
      }
      if (cand && releasePatternOk(cand)) {
        counts[cand] = (counts[cand] || 0) + 1;
      }
    });
    var best = null;
    var bestCount = 0;
    Object.keys(counts).forEach(function (k) {
      if (counts[k] > bestCount) {
        bestCount = counts[k];
        best = k;
      }
    });
    return best;
  }

  async function searchManiphestPages(call, params, maxTasks) {
    var out = [];
    var after = null;
    var truncated = false;
    for (var page = 0; page < 10; page++) {
      var req = Object.assign({}, params, { limit: Math.min(100, maxTasks - out.length + 1) });
      if (after) {
        req.after = after;
      }
      var res = await call("maniphest.search", req);
      var rows = (res && Array.isArray(res.data)) ? res.data : [];
      for (var i = 0; i < rows.length; i++) {
        if (out.length >= maxTasks) {
          truncated = true;
          break;
        }
        out.push(rows[i]);
      }
      if (truncated || !res || !res.cursor || !res.cursor.after || !rows.length) {
        break;
      }
      after = res.cursor.after;
    }
    return { rows: out, truncated: truncated };
  }

  async function loadWorkboardGraph(call, projectId, options) {
    options = options || {};
    var baseUrl = String(options.baseUrl || "").replace(/\/+$/, "");
    var profilePatterns = parsePatternList(options.patterns);
    var overridePattern = options.overridePattern || null;
    var daysField = daysFieldOk(options.daysField) ? options.daysField : null;
    var closedReleases = Array.isArray(options.closedReleases) ? options.closedReleases : [];
    var closedColumns = Array.isArray(options.closedColumns) ? options.closedColumns : [];
    var MAX_WB = 500;

    // 1. Fetch project metadata
    var projRes = await call("project.search", {
      constraints: { ids: [Number(projectId)] },
      limit: 1
    });
    var projRow = projRes && Array.isArray(projRes.data) && projRes.data[0];
    if (!projRow) {
      throw new Error("Workboard project #" + projectId + " not found or not accessible.");
    }
    var projectPhid = projRow.phid;
    var projectName = (projRow.fields && projRow.fields.name) ? projRow.fields.name : ("Project #" + projectId);

    // 2. Fetch workboard columns
    var columns = [];
    var colByPhid = {};
    try {
      var colRes = await call("project.column.search", {
        constraints: { projects: [projectPhid] },
        limit: 100
      });
      var rawCols = (colRes && Array.isArray(colRes.data)) ? colRes.data : [];
      rawCols.sort(function (a, b) { return Number(a.id || 0) - Number(b.id || 0); });
      for (var ci = 0; ci < rawCols.length; ci++) {
        var c = rawCols[ci];
        var cname = (c.fields && c.fields.name) ? c.fields.name : "Backlog";
        var crec = {
          phid: c.phid,
          id: Number(c.id),
          name: cname,
          sequence: ci,
          isDefault: false
        };
        columns.push(crec);
        colByPhid[c.phid] = crec;
      }
    } catch (errCol) {
      // Proceed even if column search is unavailable
    }

    // 3. Fetch open tasks on this workboard project (scale-safe cap)
    var openPage = await searchManiphestPages(call, {
      queryKey: "open",
      constraints: { projects: [projectPhid] },
      attachments: { columns: true, projects: true }
    }, MAX_WB);
    var rawByPhid = {};
    var truncated = openPage.truncated;
    for (var oi = 0; oi < openPage.rows.length; oi++) {
      rawByPhid[openPage.rows[oi].phid] = openPage.rows[oi];
    }

    // Discover real statuses (handles custom statuses like "archived", "todeploy", etc.)
    var wbStatusInfo = await queryTaskStatuses(call);
    var closedStatuses = wbStatusInfo.closedStatuses;
    var closedStatusSet = {};
    for (var csi = 0; csi < closedStatuses.length; csi++) {
      closedStatusSet[closedStatuses[csi]] = true;
    }

    // Cheaply probe how many closed tasks exist on this project
    var closedAvailableCount = 0;
    try {
      var closedProbe = await call("maniphest.search", {
        constraints: { projects: [projectPhid], statuses: closedStatuses },
        limit: 100
      });
      closedAvailableCount = (closedProbe && Array.isArray(closedProbe.data)) ? closedProbe.data.length : 0;
      if (closedProbe && closedProbe.cursor && closedProbe.cursor.after) {
        closedAvailableCount = 100;
      }
    } catch (errProbe) {
      closedAvailableCount = 0;
    }

    // 4. Collect project names across open tasks to determine effective release pattern
    var projPhidSet = {};
    Object.keys(rawByPhid).forEach(function (phid) {
      var ap = (rawByPhid[phid].attachments && rawByPhid[phid].attachments.projects && rawByPhid[phid].attachments.projects.projectPHIDs) || [];
      for (var i = 0; i < ap.length; i++) {
        projPhidSet[ap[i]] = true;
      }
    });
    var projNames = {};
    var projPhidsList = Object.keys(projPhidSet);
    for (var pIdx = 0; pIdx < projPhidsList.length; pIdx += 100) {
      var pChunk = projPhidsList.slice(pIdx, pIdx + 100);
      var pq = await call("project.query", { phids: pChunk });
      var pData = (pq && pq.data) ? pq.data : {};
      Object.keys(pData).forEach(function (k) {
        if (pData[k] && pData[k].name) {
          projNames[k] = pData[k].name;
        }
      });
    }

    var effectivePattern = null;
    if (overridePattern && releasePatternOk(overridePattern)) {
      effectivePattern = String(overridePattern).trim();
    } else {
      // Try profile patterns first if any match
      for (var pi = 0; pi < profilePatterns.length; pi++) {
        var pCand = profilePatterns[pi];
        var hit = Object.keys(projNames).some(function (k) {
          return k !== projectPhid && isReleaseName(projNames[k], pCand);
        });
        if (hit) {
          effectivePattern = pCand;
          break;
        }
      }
      if (!effectivePattern) {
        effectivePattern = autoDetectReleasePattern(projNames, projectPhid) || profilePatterns[0] || DEFAULT_PATTERN;
      }
    }

    // 5. Discover release projects & capacities via prefix-filtered project.search
    var wbRelSearch = await searchReleaseProjects(call, effectivePattern, null);
    var releasesMap = wbRelSearch.releasesMap;
    var capacityFieldKey = wbRelSearch.capacityFieldKey;
    var hasServerCapacityField = wbRelSearch.hasServerCapacityField;

    var visibleReleases = Array.isArray(options && options.visibleReleases) ? options.visibleReleases : [];
    var visRelPhidSet = null;
    if (visibleReleases.length) {
      visRelPhidSet = {};
      for (var vr = 0; vr < visibleReleases.length; vr++) {
        if (releasesMap[visibleReleases[vr]] && releasesMap[visibleReleases[vr]].phid) {
          visRelPhidSet[releasesMap[visibleReleases[vr]].phid] = true;
        }
      }
      if (!Object.keys(visRelPhidSet).length) {
        visRelPhidSet = null;
      }
    }
    var allRelPhidSet = {};
    Object.keys(releasesMap).forEach(function (rk) {
      if (releasesMap[rk] && releasesMap[rk].phid) {
        allRelPhidSet[releasesMap[rk].phid] = true;
      }
    });

    // 6. Optional scoped loading of closed tasks (dedicated 200-task budget independent of open cap)
    var MAX_CLOSED = 200;
    var loadedClosedReleases = [];
    var loadedClosedColumns = [];
    var rem = MAX_CLOSED;
    if (rem > 0 && (closedReleases.length || closedColumns.length)) {
      var closedConstraints = {
        projects: [projectPhid],
        statuses: closedStatuses
      };
      if (closedReleases.length) {
        for (var cr = 0; cr < closedReleases.length; cr++) {
          var rObj = releasesMap[closedReleases[cr]];
          if (!rObj) { continue; }
          loadedClosedReleases.push(closedReleases[cr]);
          if (rem <= 0) { break; }
          var cPage = await searchManiphestPages(call, {
            constraints: {
              projects: [projectPhid, rObj.phid],
              statuses: closedConstraints.statuses
            },
            order: "newest",
            attachments: { columns: true, projects: true }
          }, rem);
          if (cPage.truncated) { truncated = true; }
          var addedRel = 0;
          for (var cpi = 0; cpi < cPage.rows.length; cpi++) {
            if (!rawByPhid[cPage.rows[cpi].phid]) {
              addedRel++;
            }
            rawByPhid[cPage.rows[cpi].phid] = cPage.rows[cpi];
          }
          rem = Math.max(0, rem - addedRel);
        }
      }
      if (rem > 0 && closedColumns.length) {
        var colSet = {};
        for (var cc = 0; cc < closedColumns.length; cc++) {
          if (colByPhid[closedColumns[cc]]) {
            colSet[closedColumns[cc]] = true;
            loadedClosedColumns.push(closedColumns[cc]);
          }
        }
        var colPhidsReq = Object.keys(colSet);
        if (colPhidsReq.length) {
          var ccPage = await searchManiphestPages(call, {
            constraints: {
              projects: [projectPhid],
              statuses: closedConstraints.statuses,
              columnPHIDs: colPhidsReq
            },
            order: "newest",
            attachments: { columns: true, projects: true }
          }, rem);
          if (ccPage.truncated) { truncated = true; }
          for (var cci = 0; cci < ccPage.rows.length; cci++) {
            var rowC = ccPage.rows[cci];
            var bCols = (rowC.attachments && rowC.attachments.columns && rowC.attachments.columns.boards && rowC.attachments.columns.boards[projectPhid] && rowC.attachments.columns.boards[projectPhid].columns) || [];
            if (bCols.length && !colSet[bCols[0].phid]) {
              continue;
            }
            if (visRelPhidSet) {
              var cPids = (rowC.attachments && rowC.attachments.projects && rowC.attachments.projects.projectPHIDs) || [];
              var hasAnyRel = false;
              var inVisibleRel = false;
              for (var rp = 0; rp < cPids.length; rp++) {
                if (allRelPhidSet[cPids[rp]]) {
                  hasAnyRel = true;
                  if (visRelPhidSet[cPids[rp]]) {
                    inVisibleRel = true;
                    break;
                  }
                }
              }
              if (hasAnyRel && !inVisibleRel) {
                continue;
              }
            }
            rawByPhid[rowC.phid] = rowC;
          }
        }
      }
      // Resolve any new project names from closed tasks
      var newProjPhids = [];
      Object.keys(rawByPhid).forEach(function (phid) {
        var ap2 = (rawByPhid[phid].attachments && rawByPhid[phid].attachments.projects && rawByPhid[phid].attachments.projects.projectPHIDs) || [];
        for (var i = 0; i < ap2.length; i++) {
          if (!projNames[ap2[i]] && newProjPhids.indexOf(ap2[i]) === -1) {
            newProjPhids.push(ap2[i]);
          }
        }
      });
      for (var np = 0; np < newProjPhids.length; np += 100) {
        var pq2 = await call("project.query", { phids: newProjPhids.slice(np, np + 100) });
        var pd2 = (pq2 && pq2.data) ? pq2.data : {};
        Object.keys(pd2).forEach(function (k) {
          if (pd2[k] && pd2[k].name) { projNames[k] = pd2[k].name; }
        });
      }
    }

    // 7. Batch load owners + edges (parent/subtask) + external handles
    var taskPhids = Object.keys(rawByPhid);
    var ownerPhidSet = {};
    taskPhids.forEach(function (phid) {
      var o = rawByPhid[phid].fields && rawByPhid[phid].fields.ownerPHID;
      if (o) { ownerPhidSet[o] = true; }
    });
    var usersMap = {};
    var ownerList = Object.keys(ownerPhidSet);
    for (var ui = 0; ui < ownerList.length; ui += 100) {
      var uRes = await call("user.query", { phids: ownerList.slice(ui, ui + 100) });
      if (Array.isArray(uRes)) {
        for (var u = 0; u < uRes.length; u++) {
          if (uRes[u] && uRes[u].phid) { usersMap[uRes[u].phid] = uRes[u].userName; }
        }
      }
    }

    var subMap = {};
    var parMap = {};
    var extPhidSet = {};
    for (var ei = 0; ei < taskPhids.length; ei += 100) {
      var eChunk = taskPhids.slice(ei, ei + 100);
      try {
        var eRes = await call("edge.search", {
          sourcePHIDs: eChunk,
          types: ["task.subtask", "task.parent"]
        });
        var edges = (eRes && Array.isArray(eRes.data)) ? eRes.data : [];
        for (var k = 0; k < edges.length; k++) {
          var ed = edges[k];
          if (!ed || !ed.sourcePHID || !ed.destinationPHID) { continue; }
          if (ed.edgeType === "task.subtask") {
            if (!subMap[ed.sourcePHID]) { subMap[ed.sourcePHID] = []; }
            subMap[ed.sourcePHID].push(ed.destinationPHID);
          } else if (ed.edgeType === "task.parent") {
            if (!parMap[ed.sourcePHID]) { parMap[ed.sourcePHID] = []; }
            parMap[ed.sourcePHID].push(ed.destinationPHID);
          }
          if (!rawByPhid[ed.destinationPHID]) {
            extPhidSet[ed.destinationPHID] = true;
          }
        }
      } catch (errEdge) {
        // Continue cleanly if edge.search fails
      }
    }

    var extHandles = {};
    var extList = Object.keys(extPhidSet);
    for (var x = 0; x < extList.length; x += 100) {
      try {
        var xRes = await call("phid.query", { phids: extList.slice(x, x + 100) });
        Object.keys(xRes || {}).forEach(function (xp) {
          var h = xRes[xp];
          var hm = h && h.name && String(h.name).match(/^T([1-9]\d*)$/);
          if (hm) {
            extHandles[xp] = {
              id: Number(hm[1]),
              monogram: "T" + hm[1],
              title: h.fullName || h.name || ("T" + hm[1]),
              uri: baseUrl + "/T" + hm[1]
            };
          }
        });
      } catch (errExt) {
        // Ignore
      }
    }

    // 8. Build task records
    var wbPinnedIds = (options && options.pinnedTaskIds && typeof options.pinnedTaskIds === "object") ? options.pinnedTaskIds : {};
    var wbRoadmapTags = parseTagPatternList(options && options.roadmapTags);
    var wbMarkMode = normalizeMarkMode(options && options.roadmapMarkMode, typeof (options && options.onPinTask) === "function");
    var effortCfg = resolveEffortConfig(rawByPhid, daysField, true);
    var records = [];
    var openRelSet = {};
    var allTagSet = {};
    var wbTagPhids = {};

    taskPhids.forEach(function (phid) {
      var row = rawByPhid[phid];
      var f = row.fields || {};
      var pPhids = (row.attachments && row.attachments.projects && row.attachments.projects.projectPHIDs) || [];
      var rels = [];
      var tags = [];
      var hasRmTag = false;
      var matchedTagPhids = [];
      for (var i = 0; i < pPhids.length; i++) {
        if (pPhids[i] === projectPhid) { continue; }
        var pnm = projNames[pPhids[i]];
        if (!pnm) { continue; }
        if (isReleaseName(pnm, effectivePattern)) {
          rels.push(pnm);
          if (!releasesMap[pnm]) {
            releasesMap[pnm] = { name: pnm, phid: pPhids[i], capacity: null, capacitySource: null };
          }
        } else {
          if (tags.indexOf(pnm) === -1) {
            tags.push(pnm);
          }
          allTagSet[pnm] = true;
          wbTagPhids[pnm] = pPhids[i];
        }
        if (wbRoadmapTags.length && matchesRoadmapTag(pnm, wbRoadmapTags)) {
          hasRmTag = true;
          matchedTagPhids.push(pPhids[i]);
        }
      }
      rels.sort(naturalCompare);
      tags.sort(naturalCompare);

      var due = null;
      var fib = effortCfg.isPoints ? parseEffortNumber(f.points) : null;
      Object.keys(f).forEach(function (fk) {
        if (fk.indexOf("custom.") !== 0) { return; }
        var lfk = fk.toLowerCase();
        if ((lfk.indexOf("deadline") !== -1 || lfk.indexOf("due") !== -1) && due === null) {
          var dn = Number(f[fk]);
          if (isFinite(dn) && dn > 0) { due = Math.floor(dn); }
        }
        if (!effortCfg.isPoints) {
          var hitFib = daysField ? fieldMatchesKey(fk, daysField) : (lfk.indexOf("fibonacci") !== -1);
          if (hitFib) {
            var fn = parseEffortNumber(f[fk]);
            if (fn !== null) { fib = fn; }
          }
        }
      });

      var bCols = (row.attachments && row.attachments.columns && row.attachments.columns.boards && row.attachments.columns.boards[projectPhid] && row.attachments.columns.boards[projectPhid].columns) || [];
      var colInfo = bCols.length ? bCols[0] : null;
      var statusVal = (f.status && f.status.value) ? f.status.value : "open";
      var statusName = (f.status && f.status.name) ? f.status.name : "Open";
      var isClosedFlag = !!(f.dateClosed || closedStatusSet[statusVal]);
      if (!isClosedFlag && rels.length) {
        openRelSet[rels[rels.length - 1]] = true;
      }

      var subIds = [];
      var extSubs = [];
      (subMap[phid] || []).forEach(function (sp) {
        if (rawByPhid[sp]) { subIds.push(Number(rawByPhid[sp].id)); }
        else if (extHandles[sp]) { extSubs.push(extHandles[sp]); }
      });
      var parIds = [];
      var extPars = [];
      (parMap[phid] || []).forEach(function (pp) {
        if (rawByPhid[pp]) { parIds.push(Number(rawByPhid[pp].id)); }
        else if (extHandles[pp]) { extPars.push(extHandles[pp]); }
      });

      var rawDesc = (f.description && typeof f.description.raw === "string") ? f.description.raw : "";
      var hasTrig = !!rawDesc && hasTrigger(rawDesc);
      var isPinned = !!wbPinnedIds[String(Number(row.id))];
      var wbSources = [];
      if (hasTrig) { wbSources.push("trigger"); }
      if (isPinned) { wbSources.push("pin"); }
      if (hasRmTag) { wbSources.push("tag"); }
      records.push({
        id: Number(row.id),
        phid: phid,
        monogram: "T" + row.id,
        title: String(f.name || ""),
        locked: false,
        status: statusVal,
        statusName: statusName,
        closed: isClosedFlag,
        owner: (f.ownerPHID && usersMap[f.ownerPHID]) ? usersMap[f.ownerPHID] : null,
        priority: (f.priority && f.priority.name) ? f.priority.name : "Normal",
        priorityValue: (f.priority && typeof f.priority.value === "number") ? f.priority.value : 50,
        points: f.points !== undefined ? f.points : null,
        due: due ? formatUtcDate(due) : null,
        dueEpoch: due,
        dateModified: f.dateModified ? Number(f.dateModified) : null,
        fibonacci: fib,
        hasRoadmap: wbSources.length > 0,
        roadmapSources: wbSources,
        roadmapTagPhids: matchedTagPhids,
        canUnmarkRoadmap: isPinned || hasRmTag,
        releases: rels,
        tags: tags,
        columnPHID: colInfo ? colInfo.phid : null,
        columnName: colInfo ? colInfo.name : null,
        subtaskIds: subIds,
        parentIds: parIds,
        externalParents: extPars,
        externalSubtasks: extSubs,
        uri: baseUrl + "/T" + row.id,
        isRoot: false
      });
    });

    var wbLocalCaps = (options && options.localCapacities && typeof options.localCapacities === "object") ? options.localCapacities : {};
    Object.keys(releasesMap).forEach(function (rname) {
      var rItem = releasesMap[rname];
      if (rItem.capacity === null && wbLocalCaps[rname] !== undefined) {
        var lv = Number(wbLocalCaps[rname]);
        if (isFinite(lv) && lv > 0) {
          rItem.capacity = Math.floor(lv);
          rItem.capacitySource = "local";
        }
      }
      if (!rItem.capacitySource) {
        rItem.capacitySource = hasServerCapacityField ? "server" : "local";
      }
    });

    var releasesArr = Object.keys(releasesMap).map(function (k) { return releasesMap[k]; });
    releasesArr.sort(function (a, b) { return naturalCompare(a.name, b.name); });

    var openRelsSorted = Object.keys(openRelSet).sort(naturalCompare);
    var currentRelease = null;
    if (openRelsSorted.length) {
      var activeSet = {};
      for (var ri2 = 0; ri2 < records.length; ri2++) {
        var r2 = records[ri2];
        if (r2.closed || !r2.releases.length) { continue; }
        var cn2 = String(r2.columnName || "").toLowerCase();
        if (cn2.indexOf("hold") === -1 && cn2.indexOf("backlog") === -1 && cn2.indexOf("incoming") === -1) {
          activeSet[r2.releases[r2.releases.length - 1]] = true;
        }
      }
      var activeArr = Object.keys(activeSet).sort(naturalCompare);
      currentRelease = activeArr.length ? activeArr[0] : openRelsSorted[0];
    } else if (releasesArr.length) {
      currentRelease = releasesArr[0].name;
    }

    var activeUsers = await listActiveUsers(call);
    var wbPriorityList = await queryTaskPriorities(call);
    var allTags = Object.keys(allTagSet).sort(naturalCompare);

    return {
      boardType: "workboard",
      mode: "extension",
      projectId: Number(projectId),
      projectPHID: projectPhid,
      projectName: projectName,
      projectUri: baseUrl + "/project/board/" + projectId + "/",
      rootId: 0,
      api: null,
      csrf: null,
      truncated: truncated,
      pattern: effectivePattern,
      currentRelease: currentRelease,
      columns: columns,
      tags: allTags,
      tagPhids: wbTagPhids,
      users: activeUsers,
      statuses: wbStatusInfo.statuses,
      priorities: wbPriorityList,
      doneStatuses: parseTagPatternList(options && options.doneStatuses),
      daysField: daysField,
      daysLabel: effortCfg.label,
      daysUnit: effortCfg.unit,
      roadmapMarkMode: wbMarkMode,
      primaryRoadmapTag: firstConcreteTag(wbRoadmapTags),
      closedAvailableCount: closedAvailableCount,
      closedLoaded: {
        releases: loadedClosedReleases,
        columns: loadedClosedColumns
      },
      conduit: {
        endpoint: baseUrl,
        token: null,
        capacityField: capacityFieldKey,
        hasServerCapacityField: hasServerCapacityField,
        daysField: effortCfg.conduitKey
      },
      releases: releasesArr,
      tasks: records
    };
  }

  async function applyWorkboardMutation(call, projectId, payload, options) {
    options = Object.assign({}, options || {});
    options.pinnedTaskIds = Object.assign({}, options.pinnedTaskIds || {});
    options.localCapacities = Object.assign({}, options.localCapacities || {});
    if (payload && payload.pattern) {
      options.overridePattern = payload.pattern;
    }
    if (payload && Array.isArray(payload.closedReleases)) {
      options.closedReleases = payload.closedReleases;
    }
    if (payload && Array.isArray(payload.closedColumns)) {
      options.closedColumns = payload.closedColumns;
    }
    if (payload && Array.isArray(payload.visibleReleases)) {
      options.visibleReleases = payload.visibleReleases;
    }

    var action = payload && payload.action;
    if (action === "reload") {
      var reloaded = await loadWorkboardGraph(call, projectId, options);
      return { graph: reloaded, createdId: null };
    }
    var preMarkMode = normalizeMarkMode(options.roadmapMarkMode, typeof options.onPinTask === "function");
    if (action === "markRoadmap" && preMarkMode === "pin" && typeof options.onPinTask === "function") {
      var pinTid = Number(payload.taskId);
      if (!pinTid) { throw new Error("Missing taskId"); }
      await options.onPinTask(pinTid, true);
      options.pinnedTaskIds[String(pinTid)] = true;
      var pinnedGraph = await loadWorkboardGraph(call, projectId, options);
      return { graph: pinnedGraph, createdId: null };
    }

    if (await tryFastSingleTaskEdit(call, payload)
        || await tryFastBulkEdit(call, payload)
        || await tryFastBulkUndo(call, payload)) {
      var fastWbUpdated = await loadWorkboardGraph(call, projectId, options);
      return { graph: fastWbUpdated, createdId: null };
    }

    var graph = await loadWorkboardGraph(call, projectId, options);
    var taskById = {};
    var phidSet = {};
    for (var i = 0; i < graph.tasks.length; i++) {
      taskById[graph.tasks[i].id] = graph.tasks[i];
      phidSet[graph.tasks[i].phid] = true;
    }
    var createdId = null;

    if (action === "capacity") {
      var targetRel = null;
      for (var r = 0; r < graph.releases.length; r++) {
        if (graph.releases[r].name === payload.release) { targetRel = graph.releases[r]; break; }
      }
      if (!targetRel) { throw new Error("Unknown release: " + payload.release); }
      var capVal = (payload.days === null || payload.days === "" || payload.days === undefined || Number(payload.days) <= 0)
        ? null
        : Math.floor(Number(payload.days));
      if (graph.conduit.hasServerCapacityField) {
        try {
          await call("project.edit", {
            objectIdentifier: targetRel.phid,
            transactions: [{ type: graph.conduit.capacityField, value: capVal }]
          });
        } catch (capErr) {
          if (typeof options.onSaveLocalCapacity === "function") {
            await options.onSaveLocalCapacity(targetRel.name, capVal);
            if (capVal === null) { delete options.localCapacities[targetRel.name]; }
            else { options.localCapacities[targetRel.name] = capVal; }
          } else {
            throw capErr;
          }
        }
      } else if (typeof options.onSaveLocalCapacity === "function") {
        await options.onSaveLocalCapacity(targetRel.name, capVal);
        if (capVal === null) { delete options.localCapacities[targetRel.name]; }
        else { options.localCapacities[targetRel.name] = capVal; }
      } else {
        await call("project.edit", {
          objectIdentifier: targetRel.phid,
          transactions: [{ type: graph.conduit.capacityField, value: capVal }]
        });
      }
    } else if (action === "taskDays") {
      var dt = taskById[payload.taskId];
      if (!dt) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      var daysVal = (payload.days === null || payload.days === "" || payload.days === undefined) ? null : Number(payload.days);
      await call("maniphest.edit", {
        objectIdentifier: dt.phid,
        transactions: [{ type: graph.conduit.daysField, value: daysVal }]
      });
    } else if (action === "assign") {
      var at = taskById[payload.taskId];
      if (!at) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      await call("maniphest.edit", {
        objectIdentifier: at.phid,
        transactions: [{ type: "owner", value: payload.ownerPHID || null }]
      });
    } else if (action === "setStatus") {
      var ss = taskById[payload.taskId];
      if (!ss) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      if (!payload.status) { throw new Error("Status is required."); }
      await call("maniphest.edit", {
        objectIdentifier: ss.phid,
        transactions: [{ type: "status", value: String(payload.status) }]
      });
    } else if (action === "setPriority") {
      var sp = taskById[payload.taskId];
      if (!sp) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      if (!payload.priority) { throw new Error("Priority is required."); }
      await call("maniphest.edit", {
        objectIdentifier: sp.phid,
        transactions: [{ type: "priority", value: String(payload.priority) }]
      });
    } else if (action === "setColumn") {
      var st = taskById[payload.taskId];
      if (!st) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      await call("maniphest.edit", {
        objectIdentifier: st.phid,
        transactions: [{ type: "column", value: [String(payload.columnPHID)] }]
      });
    } else if (action === "markRoadmap") {
      var mr = taskById[payload.taskId];
      if (!mr) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      var markMode = normalizeMarkMode(options.roadmapMarkMode, typeof options.onPinTask === "function");
      if (markMode === "pin" && typeof options.onPinTask === "function") {
        await options.onPinTask(mr.id, true);
        options.pinnedTaskIds[String(mr.id)] = true;
      } else if (markMode === "tag") {
        var tagName = firstConcreteTag(options.roadmapTags);
        if (!tagName) {
          throw new Error("No concrete Roadmap Tag configured. Set a Roadmap Tag (e.g. Roadmap) in extension Settings or switch Mark Mode.");
        }
        var tagPhid = await findProjectPhidByName(call, tagName);
        if (!tagPhid) {
          throw new Error('Phabricator project tag "' + tagName + '" was not found. Create it in Phabricator or switch Mark Mode in Settings.');
        }
        await call("maniphest.edit", {
          objectIdentifier: mr.phid,
          transactions: [{ type: "projects.add", value: [tagPhid] }]
        });
      } else {
        var qRes = await call("maniphest.query", { ids: [Number(payload.taskId)] });
        var qObj = qRes && qRes[mr.phid] ? qRes[mr.phid] : null;
        var curD = qObj ? String(qObj.description || "") : "";
        if (!hasTrigger(curD)) {
          await call("maniphest.edit", {
            objectIdentifier: mr.phid,
            transactions: [{ type: "description", value: appendTriggerLine(curD, graph.pattern) }]
          });
        }
      }
    } else if (action === "unmarkRoadmap") {
      var um = taskById[payload.taskId];
      if (!um) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      if (options.pinnedTaskIds[String(um.id)] && typeof options.onPinTask === "function") {
        await options.onPinTask(um.id, null);
        delete options.pinnedTaskIds[String(um.id)];
      }
      if (um.roadmapTagPhids && um.roadmapTagPhids.length) {
        await call("maniphest.edit", {
          objectIdentifier: um.phid,
          transactions: [{ type: "projects.remove", value: um.roadmapTagPhids }]
        });
      }
    } else if (action === "close") {
      var ct = taskById[payload.taskId];
      if (!ct) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      await call("maniphest.edit", {
        objectIdentifier: ct.phid,
        transactions: [{ type: "status", value: "resolved" }]
      });
    } else if (action === "move") {
      var mt = taskById[payload.taskId];
      if (!mt) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      var mTxns = buildReleaseTransactions(mt, payload.release || "", graph.releases);
      if (mTxns.length) {
        await call("maniphest.edit", { objectIdentifier: mt.phid, transactions: mTxns });
      }
    } else if (action === "bulk") {
      await applyGraphBulk(call, graph, taskById, payload);
    } else if (action === "bulkUndo") {
      await applyGraphBulkUndo(call, graph, taskById, payload);
    } else if (action === "carryover") {
      var fromRel = String(payload.fromRelease || "").trim();
      var toRel = String(payload.toRelease || "").trim();
      if (fromRel && toRel && fromRel !== toRel) {
        for (var ci = 0; ci < graph.tasks.length; ci++) {
          var ctTask = graph.tasks[ci];
          if (ctTask.locked || ctTask.closed
              || isSoftClosedStatus(ctTask.status, ctTask.statusName, options.doneStatuses)) { continue; }
          var cRels = ctTask.releases || [];
          var cPrim = cRels.length ? cRels[cRels.length - 1] : null;
          if (cPrim !== fromRel) { continue; }
          var carryTxns = buildReleaseTransactions(ctTask, toRel, graph.releases);
          if (carryTxns.length) {
            await call("maniphest.edit", { objectIdentifier: ctTask.phid, transactions: carryTxns });
          }
        }
      }
    } else if (action === "place") {
      var pt = taskById[payload.taskId];
      if (!pt) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      var parentId = Number(payload.parentId || 0);
      var parentTask = parentId > 0 ? taskById[parentId] : null;
      var targetRel2 = payload.release || "";
      var subMoves = [];
      if (payload.withSubtasks) {
        var ptRels = pt.releases || [];
        var fromRelP = ptRels.length ? ptRels[ptRels.length - 1] : "";
        if (fromRelP !== targetRel2) {
          var qSub = (pt.subtaskIds || []).slice();
          var seenSub = {};
          seenSub[pt.id] = true;
          var guardSub = 0;
          while (qSub.length && guardSub < 600) {
            guardSub++;
            var sid = qSub.shift();
            if (!sid || seenSub[sid]) { continue; }
            seenSub[sid] = true;
            var sTask = taskById[sid];
            if (!sTask || sTask.locked) { continue; }
            var sRels = sTask.releases || [];
            var sPrimary = sRels.length ? sRels[sRels.length - 1] : "";
            if (!sTask.closed && sPrimary === fromRelP) { subMoves.push(sTask); }
            (sTask.subtaskIds || []).forEach(function (kId) { if (!seenSub[kId]) { qSub.push(kId); } });
          }
        }
      }
      var pTxns = buildReleaseTransactions(pt, targetRel2, graph.releases);
      var newParents = await computePreservedParents(call, pt.phid, parentTask ? parentTask.phid : null, phidSet);
      pTxns.push({ type: "parents.set", value: newParents });
      await call("maniphest.edit", { objectIdentifier: pt.phid, transactions: pTxns });
      for (var sm = 0; sm < subMoves.length; sm++) {
        var sTxns = buildReleaseTransactions(subMoves[sm], targetRel2, graph.releases);
        if (sTxns.length) {
          await call("maniphest.edit", { objectIdentifier: subMoves[sm].phid, transactions: sTxns });
        }
      }
    } else if (action === "setTags") {
      var wStg = taskById[payload.taskId];
      if (!wStg) { throw new Error("Task T" + payload.taskId + " not found on board."); }
      var wStgTxns = buildTagDeltaTxns(payload.addPhids, payload.removePhids, releasePhidLookup(graph.releases));
      if (wStgTxns.length) {
        await call("maniphest.edit", { objectIdentifier: wStg.phid, transactions: wStgTxns });
      }
    } else if (action === "commitBatch") {
      await applyGraphCommitBatch(call, graph, taskById, phidSet, payload);
    } else if (action === "create") {
      var title = String(payload.title || "").trim();
      if (!title) { throw new Error("Title is required."); }
      var desc = String(payload.description || "");
      var createMarkMode = normalizeMarkMode(options.roadmapMarkMode, typeof options.onPinTask === "function");
      var pinCreated = false;
      var projAdds = [graph.projectPHID];
      if (payload.asRoadmap) {
        if (createMarkMode === "pin" && typeof options.onPinTask === "function") {
          pinCreated = true;
        } else if (createMarkMode === "tag") {
          var createTagName = firstConcreteTag(options.roadmapTags);
          if (!createTagName) {
            throw new Error("No concrete Roadmap Tag configured. Set a Roadmap Tag in extension Settings or switch Mark Mode.");
          }
          var createTagPhid = await findProjectPhidByName(call, createTagName);
          if (!createTagPhid) {
            throw new Error('Phabricator project tag "' + createTagName + '" was not found. Create it in Phabricator or switch Mark Mode in Settings.');
          }
          projAdds.push(createTagPhid);
        } else if (!hasTrigger(desc)) {
          desc = appendTriggerLine(desc, graph.pattern);
        }
      }
      if (payload.release) {
        for (var rj = 0; rj < graph.releases.length; rj++) {
          if (graph.releases[rj].name === payload.release) {
            projAdds.push(graph.releases[rj].phid);
            break;
          }
        }
      }
      var cTxns = [
        { type: "title", value: title },
        { type: "description", value: desc },
        { type: "projects.add", value: projAdds }
      ];
      if (payload.priority) { cTxns.push({ type: "priority", value: String(payload.priority) }); }
      if (payload.ownerPHID) { cTxns.push({ type: "owner", value: String(payload.ownerPHID) }); }
      if (payload.columnPHID) { cTxns.push({ type: "column", value: [String(payload.columnPHID)] }); }
      if (payload.parentId && taskById[payload.parentId]) {
        cTxns.push({ type: "parents.set", value: [taskById[payload.parentId].phid] });
      }
      if (payload.days !== null && payload.days !== "" && payload.days !== undefined) {
        cTxns.push({ type: graph.conduit.daysField, value: Number(payload.days) });
      }
      var created = await call("maniphest.edit", { transactions: cTxns });
      if (created && created.object && created.object.id) {
        createdId = Number(created.object.id);
        if (pinCreated) {
          await options.onPinTask(createdId, true);
          options.pinnedTaskIds[String(createdId)] = true;
        }
      }
    } else {
      throw new Error("Unsupported action: " + action);
    }

    var fresh = await loadWorkboardGraph(call, projectId, options);
    return { graph: fresh, createdId: createdId };
  }

  function shellQuoteSingle(val) {
    return "'" + String(val || "").replace(/'/g, "'\\''") + "'";
  }

  function buildServerConfigCommands(profile, extraTagName) {
    var cmds = [];
    var pats = parsePatternList(profile && profile.patterns);
    if (pats.length) {
      cmds.push("./bin/config set roadmap.release-pattern " + shellQuoteSingle(pats[0]));
    }
    var tags = parseTagPatternList(profile && profile.roadmapTags);
    if (extraTagName && tags.map(function (t) { return t.toLowerCase(); }).indexOf(String(extraTagName).toLowerCase()) === -1) {
      tags.push(String(extraTagName).trim());
    }
    if (tags.length) {
      cmds.push("./bin/config set roadmap.roadmap-tags " + shellQuoteSingle(tags.join(", ")));
    }
    var df = String((profile && profile.daysField) || "").trim();
    if (df && df.toLowerCase() !== "points") {
      cmds.push("./bin/config set roadmap.days-field " + shellQuoteSingle(df));
    }
    var doneSt = parseTagPatternList(profile && profile.doneStatuses);
    if (doneSt.length) {
      cmds.push("./bin/config set roadmap.done-statuses " + shellQuoteSingle(doneSt.join(", ")));
    }
    return cmds;
  }

  async function migratePinnedTasksToPhabricator(call, taskIds, mode, options) {
    var opts = options || {};
    var ids = (Array.isArray(taskIds) ? taskIds : [])
      .map(function (x) { return Number(x); })
      .filter(function (x) { return isFinite(x) && x > 0; });
    var result = { migrated: [], skipped: [], errors: [] };
    if (!ids.length) {
      return result;
    }

    var tagPhid = null;
    if (mode === "tag") {
      var tagName = String(opts.tagName || "").trim();
      if (!tagName) {
        throw new Error("Enter a Phabricator project tag name to apply (e.g. Roadmap).");
      }
      tagPhid = await findProjectPhidByName(call, tagName);
      if (!tagPhid) {
        throw new Error('Project tag "' + tagName + '" was not found on Phabricator. Create it in Phabricator Projects first.');
      }
    }

    var queried = await call("maniphest.query", { ids: ids });
    var byId = {};
    Object.keys(queried || {}).forEach(function (phid) {
      var t = queried[phid];
      if (t && t.id) {
        byId[Number(t.id)] = t;
      }
    });

    for (var i = 0; i < ids.length; i++) {
      var tid = ids[i];
      var task = byId[tid];
      if (!task || !task.phid) {
        result.errors.push("T" + tid + ": not found or inaccessible");
        continue;
      }
      try {
        if (mode === "tag") {
          var curProjs = Array.isArray(task.projectPHIDs) ? task.projectPHIDs : [];
          if (curProjs.indexOf(tagPhid) !== -1) {
            result.skipped.push(tid);
            continue;
          }
          await call("maniphest.edit", {
            objectIdentifier: task.phid,
            transactions: [{ type: "projects.add", value: [tagPhid] }]
          });
          result.migrated.push(tid);
        } else {
          var curDesc = String(task.description || "");
          if (hasTrigger(curDesc)) {
            result.skipped.push(tid);
            continue;
          }
          await call("maniphest.edit", {
            objectIdentifier: task.phid,
            transactions: [{ type: "description", value: appendTriggerLine(curDesc, opts.pattern || null) }]
          });
          result.migrated.push(tid);
        }
      } catch (err) {
        result.errors.push("T" + tid + ": " + (err && err.message ? err.message : String(err)));
      }
    }
    return result;
  }

  async function migrateLocalCapacitiesToPhabricator(call, localCapMap) {
    var names = Object.keys(localCapMap || {}).filter(function (k) {
      var v = Number(localCapMap[k]);
      return isFinite(v) && v > 0;
    });
    var result = { migrated: [], skipped: [], errors: [] };
    if (!names.length) {
      return result;
    }

    var projByName = {};
    var capFieldKey = null;
    var after = null;
    for (var page = 0; page < 10; page++) {
      var req = { limit: 100 };
      if (after) { req.after = after; }
      var res = await call("project.search", req);
      var rows = (res && Array.isArray(res.data)) ? res.data : [];
      for (var i = 0; i < rows.length; i++) {
        var pr = rows[i];
        var fields = (pr && pr.fields) || {};
        if (fields.name && pr.phid) {
          projByName[String(fields.name)] = pr;
        }
        Object.keys(fields).forEach(function (fk) {
          if (fk.indexOf("custom.") === 0) {
            var lfk = fk.toLowerCase();
            if (lfk.indexOf("capacity") !== -1 || lfk.indexOf("fibonacci") !== -1) {
              capFieldKey = fk;
            }
          }
        });
      }
      if (!res || !res.cursor || !res.cursor.after) { break; }
      after = res.cursor.after;
    }

    if (!capFieldKey) {
      throw new Error("No custom capacity field (e.g. custom.roadmap.capacity) was found on Phabricator Projects. Add it in Phabricator Config -> projects.custom-field-definitions first.");
    }

    for (var j = 0; j < names.length; j++) {
      var rname = names[j];
      var prObj = projByName[rname];
      if (!prObj) {
        result.errors.push(rname + ": project not found");
        continue;
      }
      var targetVal = Math.floor(Number(localCapMap[rname]));
      var existing = Number(prObj.fields && prObj.fields[capFieldKey]);
      if (isFinite(existing) && Math.floor(existing) === targetVal) {
        result.skipped.push(rname);
        continue;
      }
      try {
        await call("project.edit", {
          objectIdentifier: prObj.phid,
          transactions: [{ type: capFieldKey, value: targetVal }]
        });
        result.migrated.push(rname);
      } catch (err) {
        result.errors.push(rname + ": " + (err && err.message ? err.message : String(err)));
      }
    }
    return result;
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
    appendTriggerLine: appendTriggerLine,
    parsePatternList: parsePatternList,
    parseTagPatternList: parseTagPatternList,
    matchesRoadmapTag: matchesRoadmapTag,
    firstConcreteTag: firstConcreteTag,
    normalizeMarkMode: normalizeMarkMode,
    resolveEffortConfig: resolveEffortConfig,
    discoverDaysConduitKey: discoverDaysConduitKey,
    pickReleasePattern: pickReleasePattern,
    extractReleaseSearchPrefix: extractReleaseSearchPrefix,
    autoDetectReleasePattern: autoDetectReleasePattern,
    priorityValue: priorityValue,
    callConduit: callConduit,
    makeConduitClient: makeConduitClient,
    loadRoadmapGraph: loadRoadmapGraph,
    loadWorkboardGraph: loadWorkboardGraph,
    buildReleaseTransactions: buildReleaseTransactions,
    buildTagDeltaTxns: buildTagDeltaTxns,
    buildCommitBatchItemTxns: buildCommitBatchItemTxns,
    searchProjects: searchProjects,
    computePreservedParents: computePreservedParents,
    applyMutation: applyMutation,
    applyWorkboardMutation: applyWorkboardMutation,
    listActiveUsers: listActiveUsers,
    buildServerConfigCommands: buildServerConfigCommands,
    migratePinnedTasksToPhabricator: migratePinnedTasksToPhabricator,
    migrateLocalCapacitiesToPhabricator: migrateLocalCapacitiesToPhabricator
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.RoadmapConduitGraph = api;
  }
})(typeof self !== "undefined" ? self : this);
