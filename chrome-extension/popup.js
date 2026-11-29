/* global chrome */
(function () {
  "use strict";

  var profilePill = document.getElementById("profile-pill");
  var unconfiguredEl = document.getElementById("state-unconfigured");
  var notTaskEl = document.getElementById("state-not-task");
  var serverEl = document.getElementById("state-server");
  var controlsEl = document.getElementById("state-controls");
  var taskHeading = document.getElementById("task-heading");
  var taskSub = document.getElementById("task-sub");
  var toggleRender = document.getElementById("toggle-render");
  var patternSelect = document.getElementById("pattern-select");
  var btnRefresh = document.getElementById("btn-refresh");
  var btnOptions = document.getElementById("btn-options");

  var activeTabId = null;
  var activeOrigin = null;
  var activeTaskId = 0;

  btnOptions.addEventListener("click", function () {
    chrome.runtime.openOptionsPage();
  });

  function sendBg(msg) {
    return new Promise(function (resolve, reject) {
      chrome.runtime.sendMessage(msg, function (resp) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(resp);
      });
    });
  }

  function queryTabStatus(tabId) {
    return new Promise(function (resolve) {
      chrome.tabs.sendMessage(tabId, { type: "getTabStatus" }, function (resp) {
        if (chrome.runtime.lastError || !resp) {
          resolve(null);
          return;
        }
        resolve(resp);
      });
    });
  }

  async function init() {
    var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    var tab = tabs && tabs[0];
    if (!tab || !tab.url) {
      profilePill.textContent = "No tab";
      unconfiguredEl.hidden = false;
      return;
    }
    activeTabId = tab.id;
    var taskMatch = tab.url.match(/\/T([1-9]\d*)(?:[/?#]|$)/);
    activeTaskId = taskMatch ? parseInt(taskMatch[1], 10) : 0;

    var cfg = await sendBg({
      type: "getConfigForPage",
      url: tab.url,
      taskId: activeTaskId
    });

    if (!cfg || !cfg.matched) {
      profilePill.textContent = "Not set up";
      unconfiguredEl.hidden = false;
      return;
    }

    activeOrigin = cfg.origin;
    profilePill.textContent = cfg.profileName;

    if (!activeTaskId) {
      notTaskEl.hidden = false;
      return;
    }

    var tabStatus = await queryTabStatus(activeTabId);
    if (tabStatus && tabStatus.serverRendered) {
      serverEl.hidden = false;
      return;
    }

    controlsEl.hidden = false;
    btnRefresh.hidden = false;
    taskHeading.textContent = "T" + activeTaskId;

    var isRendered = false;
    if (tabStatus) {
      isRendered = !!tabStatus.active;
    } else if (cfg.pinnedPref !== null) {
      isRendered = !!cfg.pinnedPref;
    }
    toggleRender.checked = isRendered;
    taskSub.textContent = isRendered ? "Roadmap active on this task" : "Render roadmap inline";

    // Populate release pattern override options from matched profile
    var patterns = cfg.patterns || [];
    for (var i = 0; i < patterns.length; i++) {
      var opt = document.createElement("option");
      opt.value = patterns[i];
      opt.textContent = patterns[i];
      if (cfg.overridePattern && cfg.overridePattern === patterns[i]) {
        opt.selected = true;
      }
      patternSelect.appendChild(opt);
    }

    toggleRender.addEventListener("change", async function () {
      var enabled = toggleRender.checked;
      taskSub.textContent = enabled ? "Roadmap active on this task" : "Render roadmap inline";
      await sendBg({
        type: "setTaskRender",
        origin: activeOrigin,
        taskId: activeTaskId,
        enabled: enabled,
        tabId: activeTabId
      });
    });

    patternSelect.addEventListener("change", async function () {
      await sendBg({
        type: "setTaskPattern",
        origin: activeOrigin,
        taskId: activeTaskId,
        pattern: patternSelect.value || "",
        tabId: activeTabId
      });
    });

    btnRefresh.addEventListener("click", function () {
      chrome.tabs.sendMessage(activeTabId, {
        type: "refreshBoard",
        taskId: activeTaskId,
        overridePattern: patternSelect.value || null
      });
    });
  }

  init().catch(function () {
    profilePill.textContent = "Error";
    unconfiguredEl.hidden = false;
  });
})();
