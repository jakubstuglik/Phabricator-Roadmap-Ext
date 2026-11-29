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
      taskPattern: {}
    });
    return {
      profiles: Array.isArray(data.profiles) ? data.profiles : [],
      taskRender: (data.taskRender && typeof data.taskRender === "object") ? data.taskRender : {},
      taskPattern: (data.taskPattern && typeof data.taskPattern === "object") ? data.taskPattern : {}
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

  async function syncContentScripts() {
    var store = await loadStore();
    var matchSet = {};
    for (var i = 0; i < store.profiles.length; i++) {
      var p = store.profiles[i];
      if (!p || p.enabled === false) {
        continue;
      }
      var origin = normalizeOrigin(p.baseUrl);
      if (origin) {
        matchSet[origin + "/*"] = true;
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

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === "local" && changes.profiles) {
      syncContentScripts();
    }
  });

  // Fallback injection when navigating directly to a configured Phabricator task page
  // right after adding a profile (in case the tab was already open).
  chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
    if (changeInfo.status !== "complete" || !tab || !tab.url) {
      return;
    }
    if (!/\/T[1-9]\d*(?:[/?#]|$)/.test(tab.url)) {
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
      var taskId = Number(msg.taskId || 0);
      var key = taskStorageKey(origin, taskId);
      var pinnedPref = store.taskRender.hasOwnProperty(key) ? store.taskRender[key] : null;
      var overridePattern = store.taskPattern[key] || null;
      var patterns = RoadmapConduitGraph.parsePatternList(profile.patterns);
      return {
        matched: true,
        profileId: profile.id || origin,
        profileName: profile.name || origin,
        origin: origin,
        baseUrl: normalizeBaseUrl(profile.baseUrl),
        autoRender: profile.autoRender !== false,
        foldTimeline: profile.foldTimeline !== false,
        patterns: patterns,
        pinnedPref: pinnedPref,
        overridePattern: overridePattern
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
      var key3 = taskStorageKey(normalizeOrigin(p3.baseUrl), msg.taskId);
      var overridePat = msg.overridePattern !== undefined
        ? msg.overridePattern
        : (s3.taskPattern[key3] || null);
      var call3 = RoadmapConduitGraph.makeConduitClient(base3, p3.token);
      var graph = await RoadmapConduitGraph.loadRoadmapGraph(call3, Number(msg.taskId), {
        baseUrl: base3,
        patterns: p3.patterns,
        overridePattern: overridePat || msg.triggerPattern || null,
        daysField: msg.triggerDays || p3.daysField || null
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
      var key4 = taskStorageKey(normalizeOrigin(p4.baseUrl), msg.rootId);
      var overridePat4 = s4.taskPattern[key4] || null;
      var call4 = RoadmapConduitGraph.makeConduitClient(base4, p4.token);
      var res = await RoadmapConduitGraph.applyMutation(call4, Number(msg.rootId), msg.payload, {
        baseUrl: base4,
        patterns: p4.patterns,
        overridePattern: overridePat4 || msg.triggerPattern || null,
        daysField: msg.triggerDays || p4.daysField || null
      });
      return {
        ok: true,
        graph: res.graph,
        createdId: res.createdId
      };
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
