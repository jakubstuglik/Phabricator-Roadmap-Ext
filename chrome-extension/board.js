/* global chrome */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  var taskId = parseInt(params.get("task") || "0", 10);
  var origin = params.get("origin") || "";
  var triggerPattern = params.get("triggerPattern") || "";
  var triggerDays = params.get("triggerDays") || "";

  var statusEl = document.getElementById("rm-ext-status");
  var appEl = document.getElementById("rm-app");
  var dataEl = document.getElementById("roadmap-data");

  var hostState = { enlarged: false, fullscreen: false };
  var hostStateListeners = [];
  var refreshListeners = [];
  var pendingEditReturn = false;

  function showError(msg) {
    statusEl.textContent = "Roadmap error: " + msg;
    statusEl.className = "rm-ext-loading is-error";
    statusEl.hidden = false;
    statusEl.style.display = "flex";
    appEl.hidden = true;
  }

  function sendBg(payload) {
    return new Promise(function (resolve, reject) {
      chrome.runtime.sendMessage(payload, function (resp) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!resp || resp.ok === false) {
          reject(new Error((resp && resp.error) || "Extension request failed"));
          return;
        }
        resolve(resp);
      });
    });
  }

  function postToHost(type) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ source: "rm-board", type: type }, origin || "*");
    }
  }

  window.__rmExtensionBridge = {
    getHostState: function () {
      return hostState;
    },
    onHostState: function (fn) {
      hostStateListeners.push(fn);
    },
    onRefresh: function (fn) {
      refreshListeners.push(fn);
    },
    enlarge: function () {
      postToHost("enlarge");
    },
    shrink: function () {
      postToHost("shrink");
    },
    toggleFullscreen: function () {
      postToHost("toggleFullscreen");
    },
    markEditOpened: function () {
      pendingEditReturn = true;
    },
    loadGraph: function (overridePattern) {
      var req = {
        type: "loadGraph",
        origin: origin,
        taskId: taskId,
        triggerPattern: triggerPattern || null,
        triggerDays: triggerDays || null
      };
      if (overridePattern !== undefined) {
        req.overridePattern = overridePattern;
      }
      return sendBg(req);
    },
    mutate: function (payload) {
      return sendBg({
        type: "mutate",
        origin: origin,
        rootId: taskId,
        triggerPattern: triggerPattern || null,
        triggerDays: triggerDays || null,
        payload: payload
      });
    },
    listUsers: function () {
      return sendBg({
        type: "listUsers",
        origin: origin
      }).then(function (resp) {
        return resp.users || [];
      });
    }
  };

  window.addEventListener("message", function (event) {
    if (origin && event.origin !== origin) {
      return;
    }
    var msg = event.data;
    if (!msg || msg.source !== "rm-host") {
      return;
    }
    if (msg.type === "hostState") {
      hostState = { enlarged: !!msg.enlarged, fullscreen: !!msg.fullscreen };
      for (var i = 0; i < hostStateListeners.length; i++) {
        hostStateListeners[i](hostState);
      }
    } else if (msg.type === "refresh") {
      window.__rmExtensionBridge.loadGraph(msg.overridePattern).then(function (resp) {
        for (var j = 0; j < refreshListeners.length; j++) {
          refreshListeners[j](resp.graph);
        }
      }).catch(function () {});
    } else if (msg.type === "visibilityReturn" && pendingEditReturn) {
      pendingEditReturn = false;
      window.__rmExtensionBridge.loadGraph().then(function (resp) {
        for (var k = 0; k < refreshListeners.length; k++) {
          refreshListeners[k](resp.graph);
        }
      }).catch(function () {});
    }
  });

  if (!taskId || !origin) {
    showError("Missing task or Phabricator origin.");
    return;
  }

  window.__rmExtensionBridge.loadGraph().then(function (resp) {
    dataEl.textContent = JSON.stringify(resp.graph);
    statusEl.hidden = true;
    statusEl.style.display = "none";
    appEl.hidden = false;
    var script = document.createElement("script");
    script.src = "vendor/roadmap.js";
    document.body.appendChild(script);
  }).catch(function (err) {
    showError(err && err.message ? err.message : String(err));
  });
})();
