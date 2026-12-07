/* global chrome, RoadmapConduitGraph */
(function () {
  "use strict";

  var listEl = document.getElementById("profile-list");
  var form = document.getElementById("profile-form");
  var headingEl = document.getElementById("form-heading");
  var editIdEl = document.getElementById("edit-id");
  var nameEl = document.getElementById("f-name");
  var urlEl = document.getElementById("f-url");
  var tokenEl = document.getElementById("f-token");
  var patternsEl = document.getElementById("f-patterns");
  var roadmapTagsEl = document.getElementById("f-roadmap-tags");
  var markModeEl = document.getElementById("f-mark-mode");
  var daysEl = document.getElementById("f-days");
  var doneStatusesEl = document.getElementById("f-done-statuses");
  var autoEl = document.getElementById("f-auto");
  var foldEl = document.getElementById("f-fold");
  var btnShowToken = document.getElementById("btn-show-token");
  var btnTest = document.getElementById("btn-test");
  var btnCancelEdit = document.getElementById("btn-cancel-edit");
  var statusEl = document.getElementById("form-status");

  // Migration UI elements
  var migEmptyEl = document.getElementById("mig-empty");
  var migBodyEl = document.getElementById("mig-body");
  var migProfileEl = document.getElementById("mig-profile");
  var migCommandsEl = document.getElementById("mig-commands");
  var btnCopyCmds = document.getElementById("btn-copy-cmds");
  var migCopyStatusEl = document.getElementById("mig-copy-status");
  var migPinsCountEl = document.getElementById("mig-pins-count");
  var migPinsListEl = document.getElementById("mig-pins-list");
  var migPinModeEl = document.getElementById("mig-pin-mode");
  var migTagNameEl = document.getElementById("mig-tag-name");
  var migClearPinsEl = document.getElementById("mig-clear-pins");
  var btnMigPins = document.getElementById("btn-mig-pins");
  var migPinsStatusEl = document.getElementById("mig-pins-status");
  var migCapsCountEl = document.getElementById("mig-caps-count");
  var migCapsListEl = document.getElementById("mig-caps-list");
  var migClearCapsEl = document.getElementById("mig-clear-caps");
  var btnMigCaps = document.getElementById("btn-mig-caps");
  var migCapsStatusEl = document.getElementById("mig-caps-status");

  // Export / Import UI elements
  var btnExportJson = document.getElementById("btn-export-json");
  var btnImportJson = document.getElementById("btn-import-json");
  var importFileEl = document.getElementById("import-file");
  var exportStatusEl = document.getElementById("export-status");

  var profiles = [];

  function setStatusEl(el, text, isErr) {
    if (!el) {
      return;
    }
    el.textContent = text || "";
    el.className = "status " + (text ? (isErr ? "err" : "ok") : "");
  }

  function setStatus(text, isErr) {
    setStatusEl(statusEl, text, isErr);
  }

  function sendBg(msg) {
    return new Promise(function (resolve, reject) {
      chrome.runtime.sendMessage(msg, function (resp) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!resp || resp.ok === false) {
          reject(new Error((resp && resp.error) || "Request failed"));
          return;
        }
        resolve(resp);
      });
    });
  }

  function normalizeBaseUrl(raw) {
    try {
      var u = new URL(String(raw || "").trim());
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        return null;
      }
      return u.origin + u.pathname.replace(/\/+$/, "");
    } catch (err) {
      return null;
    }
  }

  function resetForm() {
    editIdEl.value = "";
    headingEl.textContent = "Add Phabricator Instance";
    nameEl.value = "";
    urlEl.value = "";
    tokenEl.value = "";
    tokenEl.type = "password";
    btnShowToken.textContent = "Show";
    patternsEl.value = "Sprint-*";
    roadmapTagsEl.value = "";
    markModeEl.value = "pin";
    daysEl.value = "";
    doneStatusesEl.value = "";
    autoEl.checked = true;
    foldEl.checked = true;
    btnCancelEdit.hidden = true;
  }

  function populateForm(profile) {
    editIdEl.value = profile.id;
    headingEl.textContent = "Edit Profile: " + profile.name;
    nameEl.value = profile.name || "";
    urlEl.value = profile.baseUrl || "";
    tokenEl.value = profile.token || "";
    patternsEl.value = Array.isArray(profile.patterns)
      ? profile.patterns.join("\n")
      : (profile.patterns || "Sprint-*");
    roadmapTagsEl.value = Array.isArray(profile.roadmapTags)
      ? profile.roadmapTags.join(", ")
      : (profile.roadmapTags || "");
    markModeEl.value = profile.roadmapMarkMode || "pin";
    daysEl.value = profile.daysField || "";
    doneStatusesEl.value = Array.isArray(profile.doneStatuses)
      ? profile.doneStatuses.join(", ")
      : (profile.doneStatuses || "");
    autoEl.checked = profile.autoRender !== false;
    foldEl.checked = profile.foldTimeline !== false;
    btnCancelEdit.hidden = false;
    setStatus("");
    nameEl.focus();
  }

  function renderProfiles() {
    listEl.innerHTML = "";
    if (!profiles.length) {
      var p = document.createElement("p");
      p.className = "empty";
      p.textContent = "No Phabricator instances configured yet. Add one below.";
      listEl.appendChild(p);
      renderMigrationSection();
      return;
    }
    for (var i = 0; i < profiles.length; i++) {
      (function (prof) {
        var item = document.createElement("div");
        item.className = "profile-item";
        item.setAttribute("data-profile-id", prof.id);

        var meta = document.createElement("div");
        meta.className = "profile-meta";
        var nm = document.createElement("div");
        nm.className = "profile-name";
        nm.textContent = prof.name + (prof.enabled === false ? " (disabled)" : "");
        var ur = document.createElement("div");
        ur.className = "profile-url";
        ur.textContent = prof.baseUrl;
        meta.appendChild(nm);
        meta.appendChild(ur);

        var chips = document.createElement("div");
        chips.className = "chips";
        if (!prof.token) {
          var tchip = document.createElement("span");
          tchip.className = "chip warn";
          tchip.textContent = "token required";
          chips.appendChild(tchip);
        }
        var pats = RoadmapConduitGraph.parsePatternList(prof.patterns);
        for (var j = 0; j < pats.length; j++) {
          var chip = document.createElement("span");
          chip.className = "chip";
          chip.textContent = pats[j];
          chips.appendChild(chip);
        }
        if (prof.daysField) {
          var dchip = document.createElement("span");
          dchip.className = "chip";
          dchip.textContent = "effort:" + prof.daysField;
          chips.appendChild(dchip);
        }
        var rmTags = RoadmapConduitGraph.parseTagPatternList(prof.roadmapTags);
        if (rmTags.length) {
          var rchip = document.createElement("span");
          rchip.className = "chip";
          rchip.textContent = "roadmap:" + rmTags.join(", ");
          chips.appendChild(rchip);
        }
        var doneSt = RoadmapConduitGraph.parseTagPatternList(prof.doneStatuses);
        if (doneSt.length) {
          var dsChip = document.createElement("span");
          dsChip.className = "chip";
          dsChip.textContent = "done:" + doneSt.join(", ");
          chips.appendChild(dsChip);
        }
        var mchip = document.createElement("span");
        mchip.className = "chip";
        mchip.textContent = "mark:" + (prof.roadmapMarkMode || "pin");
        chips.appendChild(mchip);
        meta.appendChild(chips);
        item.appendChild(meta);

        var actions = document.createElement("div");
        actions.className = "profile-actions";
        var btnEdit = document.createElement("button");
        btnEdit.type = "button";
        btnEdit.textContent = "Edit";
        btnEdit.addEventListener("click", function () {
          populateForm(prof);
        });
        var btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "danger";
        btnDel.textContent = "Delete";
        btnDel.addEventListener("click", async function () {
          profiles = profiles.filter(function (x) { return x.id !== prof.id; });
          await saveProfiles();
          if (editIdEl.value === prof.id) {
            resetForm();
          }
          setStatus("Profile removed.");
        });
        actions.appendChild(btnEdit);
        actions.appendChild(btnDel);
        item.appendChild(actions);

        listEl.appendChild(item);
      })(profiles[i]);
    }
    renderMigrationSection();
  }

  async function refreshMigrationSummary() {
    var pid = migProfileEl.value;
    if (!pid) {
      return;
    }
    try {
      var extraTag = migPinModeEl.value === "tag" ? migTagNameEl.value.trim() : "";
      var summary = await sendBg({
        type: "getMigrationSummary",
        profileId: pid,
        extraTagName: extraTag
      });
      if (summary.primaryRoadmapTag && !migTagNameEl.dataset.userEdited) {
        migTagNameEl.value = summary.primaryRoadmapTag;
      }
      var cmds = summary.serverConfigCommands || [];
      migCommandsEl.textContent = cmds.length
        ? cmds.join("\n")
        : "# No custom overrides needed — Phabricator defaults match your profile.";

      var pins = summary.pinnedTaskIds || [];
      migPinsCountEl.textContent = String(pins.length);
      if (pins.length) {
        var preview = pins.slice(0, 20).map(function (id) { return "T" + id; }).join(", ");
        if (pins.length > 20) {
          preview += " (+" + (pins.length - 20) + " more)";
        }
        migPinsListEl.textContent = "Pinned tasks: " + preview;
        btnMigPins.disabled = false;
      } else {
        migPinsListEl.textContent = "No locally pinned roadmap tasks for this instance.";
        btnMigPins.disabled = true;
      }

      var caps = summary.localCapacities || {};
      var capKeys = Object.keys(caps);
      migCapsCountEl.textContent = String(capKeys.length);
      if (capKeys.length) {
        migCapsListEl.textContent = "Local capacities: " + capKeys.map(function (k) {
          return k + " (" + caps[k] + ")";
        }).join(", ");
        btnMigCaps.disabled = false;
      } else {
        migCapsListEl.textContent = "No local browser capacity budgets for this instance.";
        btnMigCaps.disabled = true;
      }
    } catch (err) {
      migCommandsEl.textContent = "# " + (err && err.message ? err.message : String(err));
    }
  }

  function renderMigrationSection() {
    var prevVal = migProfileEl.value;
    migProfileEl.innerHTML = "";
    if (!profiles.length) {
      migEmptyEl.hidden = false;
      migBodyEl.hidden = true;
      return;
    }
    migEmptyEl.hidden = true;
    migBodyEl.hidden = false;
    var foundPrev = false;
    for (var i = 0; i < profiles.length; i++) {
      var opt = document.createElement("option");
      opt.value = profiles[i].id;
      opt.textContent = profiles[i].name + " (" + profiles[i].baseUrl + ")";
      if (profiles[i].id === prevVal) {
        opt.selected = true;
        foundPrev = true;
      }
      migProfileEl.appendChild(opt);
    }
    if (!foundPrev && profiles.length) {
      migProfileEl.value = profiles[0].id;
    }
    refreshMigrationSummary();
  }

  async function saveProfiles() {
    await chrome.storage.local.set({ profiles: profiles });
    await sendBg({ type: "syncScripts" });
    renderProfiles();
  }

  btnShowToken.addEventListener("click", function () {
    if (tokenEl.type === "password") {
      tokenEl.type = "text";
      btnShowToken.textContent = "Hide";
    } else {
      tokenEl.type = "password";
      btnShowToken.textContent = "Show";
    }
  });

  btnCancelEdit.addEventListener("click", function () {
    resetForm();
    setStatus("");
  });

  btnTest.addEventListener("click", async function () {
    setStatus("Testing connection\u2026");
    btnTest.disabled = true;
    try {
      var res = await sendBg({
        type: "testConnection",
        baseUrl: urlEl.value.trim(),
        token: tokenEl.value.trim()
      });
      setStatus("Connected as @" + res.userName + (res.realName ? " (" + res.realName + ")" : ""));
    } catch (err) {
      setStatus(err && err.message ? err.message : "Connection failed", true);
    } finally {
      btnTest.disabled = false;
    }
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    var name = nameEl.value.trim();
    var rawUrl = urlEl.value.trim();
    var token = tokenEl.value.trim();
    var parsedPatterns = RoadmapConduitGraph.parsePatternList(patternsEl.value);
    var parsedRoadmapTags = RoadmapConduitGraph.parseTagPatternList(roadmapTagsEl.value);
    var parsedDoneStatuses = RoadmapConduitGraph.parseTagPatternList(doneStatusesEl.value);
    var markMode = markModeEl.value || "pin";
    var daysField = daysEl.value.trim();

    if (!name || !rawUrl || !token) {
      setStatus("Name, Base URL, and Conduit token are required.", true);
      return;
    }
    var baseUrl = normalizeBaseUrl(rawUrl);
    if (!baseUrl) {
      setStatus("Enter a valid http:// or https:// URL.", true);
      return;
    }
    if (!parsedPatterns.length) {
      setStatus("Enter at least one valid release tag pattern.", true);
      return;
    }
    if (daysField && daysField.toLowerCase() !== "points" && !RoadmapConduitGraph.daysFieldOk(daysField)) {
      setStatus("Invalid effort field key.", true);
      return;
    }
    if (markMode === "tag" && !RoadmapConduitGraph.firstConcreteTag(parsedRoadmapTags)) {
      setStatus("Enter at least one concrete (non-wildcard) Roadmap Tag to use Tag mark mode.", true);
      return;
    }

    var id = editIdEl.value || ("prof-" + Date.now() + "-" + Math.floor(Math.random() * 10000));
    var entry = {
      id: id,
      name: name,
      baseUrl: baseUrl,
      token: token,
      patterns: parsedPatterns,
      roadmapTags: parsedRoadmapTags,
      doneStatuses: parsedDoneStatuses,
      roadmapMarkMode: markMode,
      daysField: daysField || "",
      autoRender: autoEl.checked,
      foldTimeline: foldEl.checked,
      enabled: true
    };

    var updated = false;
    var entryOrigin = "";
    try { entryOrigin = new URL(baseUrl).origin; } catch (eOrig) { entryOrigin = ""; }
    for (var i = 0; i < profiles.length; i++) {
      var pOrig = "";
      try { pOrig = new URL(profiles[i].baseUrl).origin; } catch (eP) { pOrig = ""; }
      if (profiles[i].id === id || (!editIdEl.value && entryOrigin && pOrig === entryOrigin)) {
        entry.id = profiles[i].id;
        profiles[i] = entry;
        updated = true;
        break;
      }
    }
    if (!updated) {
      profiles.push(entry);
    }

    await saveProfiles();
    resetForm();
    setStatus(updated ? "Profile updated." : "Profile saved.");
  });

  // Migration event handlers
  migProfileEl.addEventListener("change", function () {
    delete migTagNameEl.dataset.userEdited;
    setStatusEl(migPinsStatusEl, "");
    setStatusEl(migCapsStatusEl, "");
    refreshMigrationSummary();
  });

  migPinModeEl.addEventListener("change", function () {
    migTagNameEl.hidden = migPinModeEl.value !== "tag";
    refreshMigrationSummary();
  });

  migTagNameEl.addEventListener("input", function () {
    migTagNameEl.dataset.userEdited = "1";
    refreshMigrationSummary();
  });

  btnCopyCmds.addEventListener("click", async function () {
    var txt = migCommandsEl.textContent || "";
    try {
      await navigator.clipboard.writeText(txt);
      setStatusEl(migCopyStatusEl, "Copied to clipboard.");
    } catch (err) {
      setStatusEl(migCopyStatusEl, "Copy manually from the box above.", true);
    }
  });

  btnMigPins.addEventListener("click", async function () {
    var pid = migProfileEl.value;
    if (!pid) { return; }
    btnMigPins.disabled = true;
    setStatusEl(migPinsStatusEl, "Transferring pinned tasks\u2026");
    try {
      var resp = await sendBg({
        type: "migratePinnedTasks",
        profileId: pid,
        mode: migPinModeEl.value,
        tagName: migTagNameEl.value.trim(),
        clearLocalPins: migClearPinsEl.checked
      });
      var r = resp.result || { migrated: [], skipped: [], errors: [] };
      var msg = "Transferred " + r.migrated.length + ", already set " + r.skipped.length;
      if (r.errors.length) {
        msg += ", errors " + r.errors.length + " (" + r.errors[0] + ")";
      }
      setStatusEl(migPinsStatusEl, msg, r.errors.length > 0 && r.migrated.length === 0);
      await refreshMigrationSummary();
    } catch (err) {
      setStatusEl(migPinsStatusEl, err && err.message ? err.message : "Transfer failed", true);
      btnMigPins.disabled = false;
    }
  });

  btnMigCaps.addEventListener("click", async function () {
    var pid = migProfileEl.value;
    if (!pid) { return; }
    btnMigCaps.disabled = true;
    setStatusEl(migCapsStatusEl, "Transferring release capacities\u2026");
    try {
      var resp = await sendBg({
        type: "migrateLocalCapacities",
        profileId: pid,
        clearLocalCapacities: migClearCapsEl.checked
      });
      var r = resp.result || { migrated: [], skipped: [], errors: [] };
      var msg = "Transferred " + r.migrated.length + ", already matched " + r.skipped.length;
      if (r.errors.length) {
        msg += ", errors " + r.errors.length + " (" + r.errors[0] + ")";
      }
      setStatusEl(migCapsStatusEl, msg, r.errors.length > 0 && r.migrated.length === 0);
      await refreshMigrationSummary();
    } catch (err) {
      setStatusEl(migCapsStatusEl, err && err.message ? err.message : "Transfer failed", true);
      btnMigCaps.disabled = false;
    }
  });

  // Export / Import JSON (strictly excludes Conduit API tokens!)
  function buildExportPayload(store) {
    var safeProfiles = (store.profiles || []).map(function (p) {
      return {
        name: p.name || "",
        baseUrl: p.baseUrl || "",
        patterns: RoadmapConduitGraph.parsePatternList(p.patterns),
        roadmapTags: RoadmapConduitGraph.parseTagPatternList(p.roadmapTags),
        doneStatuses: RoadmapConduitGraph.parseTagPatternList(p.doneStatuses),
        roadmapMarkMode: p.roadmapMarkMode || "pin",
        daysField: p.daysField || "",
        autoRender: p.autoRender !== false,
        foldTimeline: p.foldTimeline !== false,
        enabled: p.enabled !== false
      };
    });
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profiles: safeProfiles,
      taskRender: store.taskRender || {},
      taskPattern: store.taskPattern || {},
      boardRender: store.boardRender || {},
      boardPattern: store.boardPattern || {},
      localCapacities: store.localCapacities || {}
    };
  }

  async function importPayload(rawObj) {
    if (!rawObj || typeof rawObj !== "object" || !Array.isArray(rawObj.profiles)) {
      throw new Error("Invalid settings JSON (missing profiles array).");
    }
    var cur = await chrome.storage.local.get({
      profiles: [],
      taskRender: {},
      taskPattern: {},
      boardRender: {},
      boardPattern: {},
      localCapacities: {}
    });
    var existing = Array.isArray(cur.profiles) ? cur.profiles.slice() : [];
    var added = 0;
    var updated = 0;
    for (var i = 0; i < rawObj.profiles.length; i++) {
      var imp = rawObj.profiles[i];
      if (!imp || typeof imp !== "object") { continue; }
      var normUrl = normalizeBaseUrl(imp.baseUrl);
      if (!normUrl) { continue; }
      var pats = RoadmapConduitGraph.parsePatternList(imp.patterns);
      if (!pats.length) { pats = ["Sprint-*"]; }
      var tags = RoadmapConduitGraph.parseTagPatternList(imp.roadmapTags);
      var doneStImp = RoadmapConduitGraph.parseTagPatternList(imp.doneStatuses);
      var markMode = (imp.roadmapMarkMode === "pin" || imp.roadmapMarkMode === "tag" || imp.roadmapMarkMode === "trigger")
        ? imp.roadmapMarkMode
        : "pin";
      var daysVal = String(imp.daysField || "").trim();
      if (daysVal && daysVal.toLowerCase() !== "points" && !RoadmapConduitGraph.daysFieldOk(daysVal)) {
        daysVal = "";
      }
      var matchIdx = -1;
      for (var j = 0; j < existing.length; j++) {
        if (normalizeBaseUrl(existing[j].baseUrl) === normUrl) {
          matchIdx = j;
          break;
        }
      }
      if (matchIdx !== -1) {
        // Preserve existing local Conduit token when updating matching URL!
        existing[matchIdx] = Object.assign({}, existing[matchIdx], {
          name: String(imp.name || existing[matchIdx].name || normUrl),
          baseUrl: normUrl,
          patterns: pats,
          roadmapTags: tags,
          doneStatuses: doneStImp,
          roadmapMarkMode: markMode,
          daysField: daysVal,
          autoRender: imp.autoRender !== false,
          foldTimeline: imp.foldTimeline !== false,
          enabled: imp.enabled !== false
        });
        updated++;
      } else {
        existing.push({
          id: "prof-" + Date.now() + "-" + Math.floor(Math.random() * 10000) + "-" + i,
          name: String(imp.name || normUrl),
          baseUrl: normUrl,
          token: "",
          patterns: pats,
          roadmapTags: tags,
          doneStatuses: doneStImp,
          roadmapMarkMode: markMode,
          daysField: daysVal,
          autoRender: imp.autoRender !== false,
          foldTimeline: imp.foldTimeline !== false,
          enabled: imp.enabled !== false
        });
        added++;
      }
    }

    var mergeObj = function (base, extra) {
      var out = Object.assign({}, (base && typeof base === "object") ? base : {});
      if (extra && typeof extra === "object" && !Array.isArray(extra)) {
        Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
      }
      return out;
    };

    profiles = existing;
    await chrome.storage.local.set({
      profiles: profiles,
      taskRender: mergeObj(cur.taskRender, rawObj.taskRender),
      taskPattern: mergeObj(cur.taskPattern, rawObj.taskPattern),
      boardRender: mergeObj(cur.boardRender, rawObj.boardRender),
      boardPattern: mergeObj(cur.boardPattern, rawObj.boardPattern),
      localCapacities: mergeObj(cur.localCapacities, rawObj.localCapacities)
    });
    await sendBg({ type: "syncScripts" });
    renderProfiles();
    return { added: added, updated: updated };
  }

  btnExportJson.addEventListener("click", async function () {
    try {
      var store = await chrome.storage.local.get({
        profiles: [],
        taskRender: {},
        taskPattern: {},
        boardRender: {},
        boardPattern: {},
        localCapacities: {}
      });
      var payload = buildExportPayload(store);
      var jsonStr = JSON.stringify(payload, null, 2);
      window.__rmLastExportJson = jsonStr;
      var blob = new Blob([jsonStr], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "phabricator-roadmap-settings.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      setStatusEl(exportStatusEl, "Exported " + payload.profiles.length + " profile(s) (API tokens excluded).");
    } catch (err) {
      setStatusEl(exportStatusEl, err && err.message ? err.message : "Export failed", true);
    }
  });

  btnImportJson.addEventListener("click", function () {
    importFileEl.value = "";
    importFileEl.click();
  });

  importFileEl.addEventListener("change", function () {
    var file = importFileEl.files && importFileEl.files[0];
    if (!file) {
      return;
    }
    var reader = new FileReader();
    reader.onload = async function () {
      try {
        var parsed = JSON.parse(String(reader.result || ""));
        var res = await importPayload(parsed);
        var msg = "Imported: " + res.added + " added, " + res.updated + " updated.";
        if (res.added > 0) {
          msg += " Click Edit on newly added profiles to enter your Conduit API token.";
        }
        setStatusEl(exportStatusEl, msg);
      } catch (err) {
        setStatusEl(exportStatusEl, err && err.message ? err.message : "Invalid JSON file", true);
      }
    };
    reader.readAsText(file);
  });

  chrome.storage.local.get({ profiles: [] }, function (data) {
    profiles = Array.isArray(data.profiles) ? data.profiles : [];
    renderProfiles();
  });
})();
