/* global chrome */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  var taskId = parseInt(params.get("task") || "0", 10);
  var boardId = parseInt(params.get("board") || "0", 10);
  var origin = params.get("origin") || "";
  var triggerPattern = params.get("triggerPattern") || "";
  var triggerDays = params.get("triggerDays") || "";
  var activeClosedReleases = [];
  var activeClosedColumns = [];
  var activeVisibleReleases = [];

  var statusEl = document.getElementById("rm-ext-status");
  var appEl = document.getElementById("rm-app");
  var dataEl = document.getElementById("roadmap-data");

  var hostState = { enlarged: false, fullscreen: false };
  var hostStateListeners = [];
  var refreshListeners = [];
  var pendingEditReturn = false;
  var mutateChain = Promise.resolve();

  function enqueueMutate(fn) {
    var next = mutateChain.then(fn, fn);
    mutateChain = next.catch(function () {});
    return next;
  }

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
    closeOverlay: function () {
      postToHost("closeWorkboardOverlay");
    },
    markEditOpened: function () {
      pendingEditReturn = true;
    },
    loadGraph: function (overridePattern, extraOpts) {
      if (boardId > 0) {
        var bReq = {
          type: "loadWorkboardGraph",
          origin: origin,
          boardId: boardId,
          closedReleases: (extraOpts && Array.isArray(extraOpts.closedReleases)) ? extraOpts.closedReleases : activeClosedReleases,
          closedColumns: (extraOpts && Array.isArray(extraOpts.closedColumns)) ? extraOpts.closedColumns : activeClosedColumns
        };
        if (overridePattern !== undefined) {
          bReq.overridePattern = overridePattern;
        }
        return sendBg(bReq);
      }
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
      return enqueueMutate(function () {
        if (boardId > 0) {
          var p = payload ? Object.assign({}, payload) : {};
          if (p.action === "reload") {
            if (Array.isArray(p.closedReleases)) {
              activeClosedReleases = p.closedReleases.slice();
            }
            if (Array.isArray(p.closedColumns)) {
              activeClosedColumns = p.closedColumns.slice();
            }
            if (Array.isArray(p.visibleReleases)) {
              activeVisibleReleases = p.visibleReleases.slice();
            }
          } else {
            if (!Array.isArray(p.closedReleases) && activeClosedReleases.length) {
              p.closedReleases = activeClosedReleases.slice();
            }
            if (!Array.isArray(p.closedColumns) && activeClosedColumns.length) {
              p.closedColumns = activeClosedColumns.slice();
            }
            if (!Array.isArray(p.visibleReleases) && activeVisibleReleases.length) {
              p.visibleReleases = activeVisibleReleases.slice();
            }
          }
          return sendBg({
            type: "mutateWorkboard",
            origin: origin,
            boardId: boardId,
            payload: p
          });
        }
        return sendBg({
          type: "mutate",
          origin: origin,
          rootId: taskId,
          triggerPattern: triggerPattern || null,
          triggerDays: triggerDays || null,
          payload: payload
        });
      });
    },
    listUsers: function () {
      return sendBg({
        type: "listUsers",
        origin: origin
      }).then(function (resp) {
        return resp.users || [];
      });
    },
    searchProjects: function (query, pattern) {
      return sendBg({
        type: "searchProjects",
        origin: origin,
        query: query || "",
        pattern: pattern || ""
      }).then(function (resp) {
        return resp.projects || [];
      });
    },
    toggleDoneStatus: function (statusKey, statusName) {
      return sendBg({
        type: "toggleDoneStatus",
        origin: origin,
        status: statusKey || "",
        statusName: statusName || ""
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

  if ((!taskId && !boardId) || !origin) {
    showError("Missing task/workboard ID or Phabricator origin.");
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
