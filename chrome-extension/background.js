/* global chrome, importScripts, RoadmapConduitGraph */
importScripts("conduit_graph.js");

(function () {
  "use strict";

  var CS_ID = "phab-roadmap-content";

  function normalizeOrigin(urlStr) {
    try {
      var u = new URL(String(urlStr || "").trim());
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        return null;
      }
      return u.origin;
    } catch (err) {
      return null;
    }
  }

  function normalizeBaseUrl(urlStr) {
    try {
      var u = new URL(String(urlStr || "").trim());
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        return null;
      }
      return u.origin + u.pathname.replace(/\/+$/, "");
    } catch (err) {
      return null;
    }
  }

  async function loadStore() {
    var data = await chrome.storage.local.get({
      profiles: [],
      taskRender: {},
      taskPattern: {},
      boardRender: {},
      boardPattern: {},
      localCapacities: {}
    });
    return {
      profiles: Array.isArray(data.profiles) ? data.profiles : [],
      taskRender: (data.taskRender && typeof data.taskRender === "object") ? data.taskRender : {},
      taskPattern: (data.taskPattern && typeof data.taskPattern === "object") ? data.taskPattern : {},
      boardRender: (data.boardRender && typeof data.boardRender === "object") ? data.boardRender : {},
      boardPattern: (data.boardPattern && typeof data.boardPattern === "object") ? data.boardPattern : {},
      localCapacities: (data.localCapacities && typeof data.localCapacities === "object") ? data.localCapacities : {}
    };
  }

  function findProfileForUrl(profiles, urlStr) {
    var origin = normalizeOrigin(urlStr);
    if (!origin) {
      return null;
    }
    for (var i = 0; i < profiles.length; i++) {
      var p = profiles[i];
      if (!p || p.enabled === false) {
        continue;
      }
      if (normalizeOrigin(p.baseUrl) === origin) {
        return p;
      }
    }
    return null;
  }

  function taskStorageKey(origin, taskId) {
    return origin + "#T" + Number(taskId);
  }

  function boardStorageKey(origin, boardId) {
    return origin + "#B" + Number(boardId);
  }

  function localCapacityStorageKey(origin, releaseName) {
    return origin + "#CAP#" + String(releaseName || "");
  }

  function localCapacitiesForOrigin(localCapMap, origin) {
    var out = {};
    var prefix = origin + "#CAP#";
    var keys = Object.keys(localCapMap || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.indexOf(prefix) === 0) {
        var rname = k.slice(prefix.length);
        var val = Number(localCapMap[k]);
        if (rname && isFinite(val) && val > 0) {
          out[rname] = Math.floor(val);
        }
      }
    }
    return out;
  }

  function makePinTaskCallback(origin) {
    return async function (taskId, enabled) {
      var st = await loadStore();
      var k = taskStorageKey(origin, taskId);
      if (enabled === null || enabled === undefined) {
        delete st.taskRender[k];
      } else {
        st.taskRender[k] = !!enabled;
      }
      await chrome.storage.local.set({ taskRender: st.taskRender });
    };
  }

  function makeSaveLocalCapacityCallback(origin) {
    return async function (releaseName, days) {
      var st = await loadStore();
      var k = localCapacityStorageKey(origin, releaseName);
      if (days === null || days === undefined || Number(days) <= 0) {
        delete st.localCapacities[k];
      } else {
        st.localCapacities[k] = Math.floor(Number(days));
      }
      await chrome.storage.local.set({ localCapacities: st.localCapacities });
    };
  }

  function pinnedTaskIdsForOrigin(taskRenderMap, origin) {
    var out = {};
    var prefix = origin + "#T";
    var keys = Object.keys(taskRenderMap || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (taskRenderMap[k] === true && k.indexOf(prefix) === 0) {
        var idStr = k.slice(prefix.length);
        if (/^[1-9]\d*$/.test(idStr)) {
          out[idStr] = true;
        }
      }
    }
    return out;
  }

  function matchPatternForUrl(urlStr) {
    try {
      var u = new URL(String(urlStr || "").trim());
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        return null;
      }
      // Chrome match patterns forbid explicit port numbers (e.g. :8088).
      return u.protocol + "//" + u.hostname + "/*";
    } catch (err) {
      return null;
    }
  }

  async function syncContentScripts() {
    var store = await loadStore();
    var matchSet = {};
    for (var i = 0; i < store.profiles.length; i++) {
      var p = store.profiles[i];
      if (!p || p.enabled === false) {
        continue;
      }
      var pat = matchPatternForUrl(p.baseUrl);
      if (pat) {
        matchSet[pat] = true;
      }
    }
    var matches = Object.keys(matchSet);
    try {
      await chrome.scripting.unregisterContentScripts({ ids: [CS_ID] });
    } catch (err) {
      // Not registered yet.
    }
    if (!matches.length) {
      return;
    }
    try {
      await chrome.scripting.registerContentScripts([
        {
          id: CS_ID,
          matches: matches,
          js: ["content.js"],
          runAt: "document_idle"
        }
      ]);
    } catch (err) {
      // Ignore duplicate registration races.
    }
  }

  chrome.runtime.onInstalled.addListener(function () {
    syncContentScripts();
  });

  chrome.runtime.onStartup.addListener(function () {
    syncContentScripts();
  });

  async function notifyProfileTabsToRefresh() {
    var store = await loadStore();
    if (!store.profiles.length || !chrome.tabs || !chrome.tabs.query) {
      return;
    }
    var tabs = [];
    try {
      tabs = await chrome.tabs.query({});
    } catch (err) {
      return;
    }
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      if (!tab || !tab.id || !tab.url) {
        continue;
      }
      if (!findProfileForUrl(store.profiles, tab.url)) {
        continue;
      }
      chrome.tabs.sendMessage(tab.id, { type: "refreshBoard" }).catch(function () {});
    }
  }

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === "local" && changes.profiles) {
      syncContentScripts();
      notifyProfileTabsToRefresh();
    }
  });

  // Fallback injection when navigating directly to a configured Phabricator task or workboard page
  // right after adding a profile (in case the tab was already open).
  chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
    if (changeInfo.status !== "complete" || !tab || !tab.url) {
      return;
    }
    if (!/\/T[1-9]\d*(?:[/?#]|$)/.test(tab.url) && !/\/project\/(?:board|view)\/[1-9]\d*(?:[/?#]|$)/.test(tab.url)) {
      return;
    }
    loadStore().then(function (store) {
      var profile = findProfileForUrl(store.profiles, tab.url);
      if (!profile) {
        return;
      }
      chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ["content.js"]
      }).catch(function () {
        // Ignore non-injectable pages.
      });
    });
  });

  async function handleMessage(msg) {
    var type = msg && msg.type;

    if (type === "syncScripts") {
      await syncContentScripts();
      return { ok: true };
    }

    if (type === "testConnection") {
      var baseUrl = normalizeBaseUrl(msg.baseUrl);
      var token = String(msg.token || "").trim();
      if (!baseUrl || !token) {
        throw new Error("Base URL and Conduit API token are required.");
      }
      var who = await RoadmapConduitGraph.callConduit(baseUrl, token, "user.whoami", {});
      return {
        ok: true,
        userName: who && who.userName ? who.userName : "",
        realName: who && who.realName ? who.realName : ""
      };
    }

    if (type === "getConfigForPage") {
      var store = await loadStore();
      var profile = findProfileForUrl(store.profiles, msg.url);
      if (!profile) {
        return { matched: false };
      }
      var origin = normalizeOrigin(profile.baseUrl);
      var boardId = Number(msg.boardId || 0);
      var taskId = Number(msg.taskId || 0);
      var pinnedPref = null;
      var overridePattern = null;
      if (boardId > 0) {
        var bKey = boardStorageKey(origin, boardId);
        pinnedPref = store.boardRender.hasOwnProperty(bKey) ? store.boardRender[bKey] : null;
        overridePattern = store.boardPattern[bKey] || null;
      } else {
        var key = taskStorageKey(origin, taskId);
        pinnedPref = store.taskRender.hasOwnProperty(key) ? store.taskRender[key] : null;
        overridePattern = store.taskPattern[key] || null;
      }
      var patterns = RoadmapConduitGraph.parsePatternList(profile.patterns);
      var roadmapTags = RoadmapConduitGraph.parseTagPatternList(profile.roadmapTags);
      return {
        matched: true,
        profileId: profile.id || origin,
        profileName: profile.name || origin,
        origin: origin,
        baseUrl: normalizeBaseUrl(profile.baseUrl),
        autoRender: profile.autoRender !== false,
        foldTimeline: profile.foldTimeline !== false,
        patterns: patterns,
        roadmapTags: roadmapTags,
        pinnedPref: pinnedPref,
        overridePattern: overridePattern
      };
    }

    if (type === "setBoardRender") {
      var sb1 = await loadStore();
      var ob1 = normalizeOrigin(msg.origin);
      if (!ob1 || !msg.boardId) {
        throw new Error("Missing origin or boardId");
      }
      var kb1 = boardStorageKey(ob1, msg.boardId);
      if (msg.enabled === null) {
        delete sb1.boardRender[kb1];
      } else {
        sb1.boardRender[kb1] = !!msg.enabled;
      }
      await chrome.storage.local.set({ boardRender: sb1.boardRender });
      if (msg.tabId) {
        try {
          await chrome.tabs.sendMessage(msg.tabId, {
            type: "renderSettingChanged",
            boardId: Number(msg.boardId),
            enabled: msg.enabled
          });
        } catch (errSend) {
          try {
            await chrome.scripting.executeScript({
              target: { tabId: msg.tabId },
              files: ["content.js"]
            });
          } catch (errExec) {
            // Ignore non-injectable pages.
          }
        }
      }
      return { ok: true };
    }

    if (type === "setBoardPattern") {
      var sb2 = await loadStore();
      var ob2 = normalizeOrigin(msg.origin);
      if (!ob2 || !msg.boardId) {
        throw new Error("Missing origin or boardId");
      }
      var kb2 = boardStorageKey(ob2, msg.boardId);
      if (!msg.pattern) {
        delete sb2.boardPattern[kb2];
      } else {
        sb2.boardPattern[kb2] = String(msg.pattern).trim();
      }
      await chrome.storage.local.set({ boardPattern: sb2.boardPattern });
      if (msg.tabId) {
        chrome.tabs.sendMessage(msg.tabId, {
          type: "refreshBoard",
          boardId: Number(msg.boardId),
          overridePattern: msg.pattern || null
        }).catch(function () {});
      }
      return { ok: true };
    }

    if (type === "loadWorkboardGraph") {
      var sb3 = await loadStore();
      var pb3 = findProfileForUrl(sb3.profiles, msg.origin);
      if (!pb3 || !pb3.token) {
        throw new Error("No Conduit API token configured for " + msg.origin);
      }
      var baseB3 = normalizeBaseUrl(pb3.baseUrl);
      var origB3 = normalizeOrigin(pb3.baseUrl);
      var keyB3 = boardStorageKey(origB3, msg.boardId);
      var overridePatB3 = msg.overridePattern !== undefined
        ? msg.overridePattern
        : (sb3.boardPattern[keyB3] || null);
      var callB3 = RoadmapConduitGraph.makeConduitClient(baseB3, pb3.token);
      var wGraph = await RoadmapConduitGraph.loadWorkboardGraph(callB3, Number(msg.boardId), {
        baseUrl: baseB3,
        patterns: pb3.patterns,
        overridePattern: overridePatB3 || null,
        daysField: pb3.daysField || null,
        pinnedTaskIds: pinnedTaskIdsForOrigin(sb3.taskRender, origB3),
        roadmapTags: pb3.roadmapTags || [],
        doneStatuses: pb3.doneStatuses || [],
        roadmapMarkMode: pb3.roadmapMarkMode || "pin",
        localCapacities: localCapacitiesForOrigin(sb3.localCapacities, origB3),
        onPinTask: makePinTaskCallback(origB3),
        closedReleases: Array.isArray(msg.closedReleases) ? msg.closedReleases : [],
        closedColumns: Array.isArray(msg.closedColumns) ? msg.closedColumns : []
      });
      return {
        ok: true,
        graph: wGraph,
        matchedPattern: wGraph.pattern,
        availablePatterns: RoadmapConduitGraph.parsePatternList(pb3.patterns)
      };
    }

    if (type === "mutateWorkboard") {
      var sb4 = await loadStore();
      var pb4 = findProfileForUrl(sb4.profiles, msg.origin);
      if (!pb4 || !pb4.token) {
        throw new Error("No Conduit API token configured for " + msg.origin);
      }
      var baseB4 = normalizeBaseUrl(pb4.baseUrl);
      var origB4 = normalizeOrigin(pb4.baseUrl);
      var keyB4 = boardStorageKey(origB4, msg.boardId);
      if (msg.payload && msg.payload.action === "reload" && msg.payload.pattern !== undefined) {
        var nextPat = String(msg.payload.pattern || "").trim();
        if (nextPat) {
          sb4.boardPattern[keyB4] = nextPat;
        } else {
          delete sb4.boardPattern[keyB4];
        }
        await chrome.storage.local.set({ boardPattern: sb4.boardPattern });
      }
      var overridePatB4 = sb4.boardPattern[keyB4] || null;
      var callB4 = RoadmapConduitGraph.makeConduitClient(baseB4, pb4.token);
      var wRes = await RoadmapConduitGraph.applyWorkboardMutation(callB4, Number(msg.boardId), msg.payload, {
        baseUrl: baseB4,
        patterns: pb4.patterns,
        overridePattern: overridePatB4 || null,
        daysField: pb4.daysField || null,
        pinnedTaskIds: pinnedTaskIdsForOrigin(sb4.taskRender, origB4),
        roadmapTags: pb4.roadmapTags || [],
        doneStatuses: pb4.doneStatuses || [],
        roadmapMarkMode: pb4.roadmapMarkMode || "pin",
        localCapacities: localCapacitiesForOrigin(sb4.localCapacities, origB4),
        onPinTask: makePinTaskCallback(origB4),
        onSaveLocalCapacity: makeSaveLocalCapacityCallback(origB4)
      });
      return {
        ok: true,
        graph: wRes.graph,
        createdId: wRes.createdId
      };
    }

    if (type === "setTaskRender") {
      var s1 = await loadStore();
      var o1 = normalizeOrigin(msg.origin);
      if (!o1 || !msg.taskId) {
        throw new Error("Missing origin or taskId");
      }
      var k1 = taskStorageKey(o1, msg.taskId);
      if (msg.enabled === null) {
        delete s1.taskRender[k1];
      } else {
        s1.taskRender[k1] = !!msg.enabled;
      }
      await chrome.storage.local.set({ taskRender: s1.taskRender });
      if (msg.tabId) {
        chrome.tabs.sendMessage(msg.tabId, {
          type: "renderSettingChanged",
          taskId: Number(msg.taskId),
          enabled: msg.enabled
        }).catch(function () {
          // Tab might need content script injection first.
          chrome.scripting.executeScript({
            target: { tabId: msg.tabId },
            files: ["content.js"]
          }).catch(function () {});
        });
      }
      return { ok: true };
    }

    if (type === "setTaskPattern") {
      var s2 = await loadStore();
      var o2 = normalizeOrigin(msg.origin);
      if (!o2 || !msg.taskId) {
        throw new Error("Missing origin or taskId");
      }
      var k2 = taskStorageKey(o2, msg.taskId);
      if (!msg.pattern) {
        delete s2.taskPattern[k2];
      } else {
        s2.taskPattern[k2] = String(msg.pattern).trim();
      }
      await chrome.storage.local.set({ taskPattern: s2.taskPattern });
      if (msg.tabId) {
        chrome.tabs.sendMessage(msg.tabId, {
          type: "refreshBoard",
          taskId: Number(msg.taskId),
          overridePattern: msg.pattern || null
        }).catch(function () {});
      }
      return { ok: true };
    }

    if (type === "loadGraph") {
      var s3 = await loadStore();
      var p3 = findProfileForUrl(s3.profiles, msg.origin);
      if (!p3 || !p3.token) {
        throw new Error("No Conduit API token configured for " + msg.origin);
      }
      var base3 = normalizeBaseUrl(p3.baseUrl);
      var orig3 = normalizeOrigin(p3.baseUrl);
      var key3 = taskStorageKey(orig3, msg.taskId);
      var overridePat = msg.overridePattern !== undefined
        ? msg.overridePattern
        : (s3.taskPattern[key3] || null);
      var call3 = RoadmapConduitGraph.makeConduitClient(base3, p3.token);
      var graph = await RoadmapConduitGraph.loadRoadmapGraph(call3, Number(msg.taskId), {
        baseUrl: base3,
        patterns: p3.patterns,
        overridePattern: overridePat || msg.triggerPattern || null,
        daysField: msg.triggerDays || p3.daysField || null,
        pinnedTaskIds: pinnedTaskIdsForOrigin(s3.taskRender, orig3),
        roadmapTags: p3.roadmapTags || [],
        doneStatuses: p3.doneStatuses || [],
        roadmapMarkMode: p3.roadmapMarkMode || "pin",
        localCapacities: localCapacitiesForOrigin(s3.localCapacities, orig3),
        onPinTask: makePinTaskCallback(orig3)
      });
      return {
        ok: true,
        graph: graph,
        matchedPattern: graph.pattern,
        availablePatterns: RoadmapConduitGraph.parsePatternList(p3.patterns)
      };
    }

    if (type === "mutate") {
      var s4 = await loadStore();
      var p4 = findProfileForUrl(s4.profiles, msg.origin);
      if (!p4 || !p4.token) {
        throw new Error("No Conduit API token configured for " + msg.origin);
      }
      var base4 = normalizeBaseUrl(p4.baseUrl);
      var orig4 = normalizeOrigin(p4.baseUrl);
      var key4 = taskStorageKey(orig4, msg.rootId);
      var overridePat4 = s4.taskPattern[key4] || null;
      var call4 = RoadmapConduitGraph.makeConduitClient(base4, p4.token);
      var res = await RoadmapConduitGraph.applyMutation(call4, Number(msg.rootId), msg.payload, {
        baseUrl: base4,
        patterns: p4.patterns,
        overridePattern: overridePat4 || msg.triggerPattern || null,
        daysField: msg.triggerDays || p4.daysField || null,
        pinnedTaskIds: pinnedTaskIdsForOrigin(s4.taskRender, orig4),
        roadmapTags: p4.roadmapTags || [],
        doneStatuses: p4.doneStatuses || [],
        roadmapMarkMode: p4.roadmapMarkMode || "pin",
        localCapacities: localCapacitiesForOrigin(s4.localCapacities, orig4),
        onPinTask: makePinTaskCallback(orig4),
        onSaveLocalCapacity: makeSaveLocalCapacityCallback(orig4)
      });
      return {
        ok: true,
        graph: res.graph,
        createdId: res.createdId
      };
    }

    if (type === "getMigrationSummary") {
      var sm = await loadStore();
      var pm = null;
      for (var pi = 0; pi < sm.profiles.length; pi++) {
        if (msg.profileId && sm.profiles[pi].id === msg.profileId) {
          pm = sm.profiles[pi];
          break;
        }
      }
      if (!pm && msg.origin) {
        pm = findProfileForUrl(sm.profiles, msg.origin);
      }
      if (!pm) {
        throw new Error("Profile not found.");
      }
      var om = normalizeOrigin(pm.baseUrl);
      var pinnedMap = pinnedTaskIdsForOrigin(sm.taskRender, om);
      var pinnedIds = Object.keys(pinnedMap).map(function (x) { return Number(x); }).sort(function (a, b) { return a - b; });
      var localCaps = localCapacitiesForOrigin(sm.localCapacities, om);
      var primaryTag = RoadmapConduitGraph.firstConcreteTag(pm.roadmapTags);
      return {
        ok: true,
        origin: om,
        profileName: pm.name,
        pinnedTaskIds: pinnedIds,
        localCapacities: localCaps,
        primaryRoadmapTag: primaryTag || "",
        serverConfigCommands: RoadmapConduitGraph.buildServerConfigCommands(pm, msg.extraTagName || "")
      };
    }

    if (type === "migratePinnedTasks") {
      var sm2 = await loadStore();
      var pm2 = null;
      for (var pi2 = 0; pi2 < sm2.profiles.length; pi2++) {
        if (sm2.profiles[pi2].id === msg.profileId) {
          pm2 = sm2.profiles[pi2];
          break;
        }
      }
      if (!pm2 || !pm2.token) {
        throw new Error("Profile or Conduit token missing.");
      }
      var origM2 = normalizeOrigin(pm2.baseUrl);
      var baseM2 = normalizeBaseUrl(pm2.baseUrl);
      var pinnedM2 = Object.keys(pinnedTaskIdsForOrigin(sm2.taskRender, origM2)).map(function (x) { return Number(x); });
      var callM2 = RoadmapConduitGraph.makeConduitClient(baseM2, pm2.token);
      var patsM2 = RoadmapConduitGraph.parsePatternList(pm2.patterns);
      var migRes = await RoadmapConduitGraph.migratePinnedTasksToPhabricator(
        callM2,
        pinnedM2,
        msg.mode === "trigger" ? "trigger" : "tag",
        {
          tagName: msg.tagName || "",
          pattern: patsM2.length ? patsM2[0] : null
        }
      );
      if (msg.clearLocalPins) {
        var cleared = migRes.migrated.concat(migRes.skipped);
        for (var ci = 0; ci < cleared.length; ci++) {
          delete sm2.taskRender[taskStorageKey(origM2, cleared[ci])];
        }
        await chrome.storage.local.set({ taskRender: sm2.taskRender });
      }
      return { ok: true, result: migRes };
    }

    if (type === "migrateLocalCapacities") {
      var sm3 = await loadStore();
      var pm3 = null;
      for (var pi3 = 0; pi3 < sm3.profiles.length; pi3++) {
        if (sm3.profiles[pi3].id === msg.profileId) {
          pm3 = sm3.profiles[pi3];
          break;
        }
      }
      if (!pm3 || !pm3.token) {
        throw new Error("Profile or Conduit token missing.");
      }
      var origM3 = normalizeOrigin(pm3.baseUrl);
      var baseM3 = normalizeBaseUrl(pm3.baseUrl);
      var localCapsM3 = localCapacitiesForOrigin(sm3.localCapacities, origM3);
      var callM3 = RoadmapConduitGraph.makeConduitClient(baseM3, pm3.token);
      var capRes = await RoadmapConduitGraph.migrateLocalCapacitiesToPhabricator(callM3, localCapsM3);
      if (msg.clearLocalCapacities) {
        var clearedCaps = capRes.migrated.concat(capRes.skipped);
        for (var cc = 0; cc < clearedCaps.length; cc++) {
          delete sm3.localCapacities[localCapacityStorageKey(origM3, clearedCaps[cc])];
        }
        await chrome.storage.local.set({ localCapacities: sm3.localCapacities });
      }
      return { ok: true, result: capRes };
    }

    if (type === "toggleDoneStatus") {
      var stDs = await loadStore();
      var targetOrig = normalizeOrigin(msg.origin);
      var keyRaw = String(msg.status || "").trim();
      var nameRaw = String(msg.statusName || "").trim();
      if (!targetOrig || !keyRaw) {
        throw new Error("Missing origin or status key.");
      }
      var normTok = function (v) { return String(v || "").trim().toLowerCase().replace(/[\s_-]+/g, ""); };
      var kNorm = normTok(keyRaw);
      var nNorm = normTok(nameRaw);
      var matchedAny = false;
      var nextList = [];
      for (var dpi = 0; dpi < stDs.profiles.length; dpi++) {
        var profDs = stDs.profiles[dpi];
        if (!profDs || normalizeOrigin(profDs.baseUrl) !== targetOrig) {
          continue;
        }
        matchedAny = true;
        var curList = RoadmapConduitGraph.parseTagPatternList(profDs.doneStatuses);
        var filtered = [];
        var existed = false;
        for (var dsi = 0; dsi < curList.length; dsi++) {
          var cn = normTok(curList[dsi]);
          if (cn && (cn === kNorm || (nNorm && cn === nNorm))) {
            existed = true;
          } else {
            filtered.push(curList[dsi]);
          }
        }
        if (!existed) {
          filtered.push(keyRaw);
        }
        profDs.doneStatuses = filtered;
        nextList = filtered;
      }
      if (!matchedAny) {
        throw new Error("No profile configured for " + targetOrig);
      }
      await chrome.storage.local.set({ profiles: stDs.profiles });
      return { ok: true, doneStatuses: nextList };
    }

    if (type === "listUsers") {
      var s5 = await loadStore();
      var p5 = findProfileForUrl(s5.profiles, msg.origin);
      if (!p5 || !p5.token) {
        return { ok: true, users: [] };
      }
      var base5 = normalizeBaseUrl(p5.baseUrl);
      var call5 = RoadmapConduitGraph.makeConduitClient(base5, p5.token);
      var users = await RoadmapConduitGraph.listActiveUsers(call5);
      return { ok: true, users: users };
    }

    if (type === "searchProjects") {
      var s6 = await loadStore();
      var p6 = findProfileForUrl(s6.profiles, msg.origin);
      if (!p6 || !p6.token) {
        return { ok: true, projects: [] };
      }
      var base6 = normalizeBaseUrl(p6.baseUrl);
      var call6 = RoadmapConduitGraph.makeConduitClient(base6, p6.token);
      var projects = await RoadmapConduitGraph.searchProjects(call6, msg.query || "", msg.pattern || null);
      return { ok: true, projects: projects };
    }

    return { ok: false, error: "Unknown message type: " + type };
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    handleMessage(msg, sender)
      .then(function (result) {
        sendResponse(result);
      })
      .catch(function (err) {
        sendResponse({ ok: false, error: err && err.message ? err.message : String(err) });
      });
    return true;
  });
})();
