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
  var daysEl = document.getElementById("f-days");
  var autoEl = document.getElementById("f-auto");
  var foldEl = document.getElementById("f-fold");
  var btnShowToken = document.getElementById("btn-show-token");
  var btnTest = document.getElementById("btn-test");
  var btnCancelEdit = document.getElementById("btn-cancel-edit");
  var statusEl = document.getElementById("form-status");

  var profiles = [];

  function setStatus(text, isErr) {
    statusEl.textContent = text || "";
    statusEl.className = "status " + (text ? (isErr ? "err" : "ok") : "");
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
    daysEl.value = "";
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
    daysEl.value = profile.daysField || "";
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
          dchip.textContent = "days:" + prof.daysField;
          chips.appendChild(dchip);
        }
        var rmTags = RoadmapConduitGraph.parseTagPatternList(prof.roadmapTags);
        if (rmTags.length) {
          var rchip = document.createElement("span");
          rchip.className = "chip";
          rchip.textContent = "roadmap:" + rmTags.join(", ");
          chips.appendChild(rchip);
        }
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
    var daysField = daysEl.value.trim();

    if (!name || !rawUrl || !token) {
      setStatus("Name, Base URL, and Conduit token are required.", true);
      return;
    }
    var baseUrl;
    try {
      var u = new URL(rawUrl);
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        throw new Error("URL must start with http:// or https://");
      }
      baseUrl = u.origin + u.pathname.replace(/\/+$/, "");
    } catch (err) {
      setStatus("Enter a valid http:// or https:// URL.", true);
      return;
    }
    if (!parsedPatterns.length) {
      setStatus("Enter at least one valid release tag pattern.", true);
      return;
    }
    if (daysField && !RoadmapConduitGraph.daysFieldOk(daysField)) {
      setStatus("Invalid custom days field key.", true);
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
      daysField: daysField || "",
      autoRender: autoEl.checked,
      foldTimeline: foldEl.checked,
      enabled: true
    };

    var updated = false;
    for (var i = 0; i < profiles.length; i++) {
      if (profiles[i].id === id) {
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

  chrome.storage.local.get({ profiles: [] }, function (data) {
    profiles = Array.isArray(data.profiles) ? data.profiles : [];
    renderProfiles();
  });
})();
