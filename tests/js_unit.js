"use strict";

var assert = require("assert");
var cg = require("../chrome-extension/conduit_graph.js");

var passed = 0;
var failed = 0;

function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(function () {
      passed++;
    })
    .catch(function (err) {
      failed++;
      console.error("  FAIL:", name, "->", err && err.message ? err.message : err);
    });
}

async function run() {
  console.log("=== Chrome Extension JS Unit Tests ===");

  await test("release glob wildcards (*, #, ?, comma-list)", function () {
    assert.strictEqual(cg.isReleaseName("Sprint-12", "Sprint-*"), true);
    assert.strictEqual(cg.isReleaseName("Sprint-", "Sprint-*"), false);
    assert.strictEqual(cg.isReleaseName("2.120", "2.#"), true);
    assert.strictEqual(cg.isReleaseName("2.abc", "2.#"), false);
    assert.strictEqual(cg.isReleaseName("Q1-2026", "Q?-####"), true);
    assert.strictEqual(cg.isReleaseName("2.120", "2.100,2.120,2.140"), true);
    assert.strictEqual(cg.isReleaseName("2.130", "2.100,2.120,2.140"), false);
    assert.strictEqual(cg.isReleaseName("2.120", "/^2\\.\\d+$/"), true);
    assert.strictEqual(cg.isReleaseName("Other", "/^2\\.\\d+$/"), false);
  });

  await test("trigger line parsing matches PHP Roadmap.php", function () {
    assert.deepStrictEqual(cg.parseTriggerLine("RoadmapPhabricatorRender"), {
      task: 0, pattern: null, days: null
    });
    assert.deepStrictEqual(cg.parseTriggerLine("RoadmapPhabricatorRender T34 releases:2.# days:roadmap.fibonacci"), {
      task: 34, pattern: "2.#", days: "roadmap.fibonacci"
    });
    assert.deepStrictEqual(cg.parseTriggerLine('RoadmapPhabricatorRender releases:"Release *"'), {
      task: 0, pattern: "Release *", days: null
    });
    assert.deepStrictEqual(cg.parseTriggerLine("RoadmapPhabricatorRender /^2\\.\\d+$/"), {
      task: 0, pattern: "/^2\\.\\d+$/", days: null
    });
    assert.strictEqual(cg.parseTriggerLine("Not a trigger RoadmapPhabricatorRender"), null);
  });

  await test("multi-pattern list parsing keeps comma-lists intact per line", function () {
    var list = cg.parsePatternList("Sprint-*\n2.#\n2.100,2.120,2.140\n\n");
    assert.deepStrictEqual(list, ["Sprint-*", "2.#", "2.100,2.120,2.140"]);
  });

  await test("pickReleasePattern picks root-matching pattern first, else most-matched in tree", function () {
    var projects = {
      "PHID-PROJ-1": "2.120",
      "PHID-PROJ-2": "2.130",
      "PHID-PROJ-3": "Sprint-4"
    };
    var tasksA = {
      "PHID-TASK-1": { id: 1, projectPHIDs: ["PHID-PROJ-1"] },
      "PHID-TASK-2": { id: 2, projectPHIDs: ["PHID-PROJ-2"] }
    };
    assert.strictEqual(
      cg.pickReleasePattern(tasksA, projects, 1, ["Sprint-*", "2.#"], null),
      "2.#"
    );

    var tasksB = {
      "PHID-TASK-1": { id: 1, projectPHIDs: [] },
      "PHID-TASK-2": { id: 2, projectPHIDs: ["PHID-PROJ-3"] },
      "PHID-TASK-3": { id: 3, projectPHIDs: ["PHID-PROJ-3"] }
    };
    assert.strictEqual(
      cg.pickReleasePattern(tasksB, projects, 1, ["2.#", "Sprint-*"], null),
      "Sprint-*"
    );

    // Explicit override always wins
    assert.strictEqual(
      cg.pickReleasePattern(tasksA, projects, 1, ["Sprint-*", "2.#"], "Sprint-*"),
      "Sprint-*"
    );
  });

  await test("loadRoadmapGraph crawls BFS tree, resolves LOCKED tasks, and never exposes token", async function () {
    var mockCall = async function (method, params) {
      if (method === "maniphest.query" && params.ids) {
        return {
          "PHID-TASK-1": {
            id: 1,
            phid: "PHID-TASK-1",
            title: "Root Epic",
            status: "open",
            statusName: "Open",
            isClosed: false,
            priority: "High",
            ownerPHID: "PHID-USER-1",
            projectPHIDs: ["PHID-PROJ-2120"],
            dependsOnTaskPHIDs: ["PHID-TASK-2", "PHID-TASK-LOCKED"],
            auxiliary: { "std:maniphest:roadmap.fibonacci": 5 },
            description: "Plain description without trigger"
          }
        };
      }
      if (method === "maniphest.query" && params.phids) {
        return {
          "PHID-TASK-2": {
            id: 2,
            phid: "PHID-TASK-2",
            title: "Child Task",
            status: "open",
            statusName: "Open",
            isClosed: false,
            priority: "Normal",
            ownerPHID: null,
            projectPHIDs: ["PHID-PROJ-2130"],
            dependsOnTaskPHIDs: [],
            auxiliary: { "std:maniphest:roadmap.fibonacci": 3 },
            description: ""
          }
        };
      }
      if (method === "phid.query") {
        return {
          "PHID-TASK-LOCKED": {
            phid: "PHID-TASK-LOCKED",
            name: "T99",
            uri: "https://phab.example/T99"
          }
        };
      }
      if (method === "project.query") {
        return {
          data: {
            "PHID-PROJ-2120": { phid: "PHID-PROJ-2120", name: "2.120" },
            "PHID-PROJ-2130": { phid: "PHID-PROJ-2130", name: "2.130" }
          }
        };
      }
      if (method === "user.query") {
        return [{ phid: "PHID-USER-1", userName: "alice" }];
      }
      if (method === "project.search") {
        return {
          data: [
            { phid: "PHID-PROJ-2120", fields: { name: "2.120", "custom.roadmap.capacity": 21 } },
            { phid: "PHID-PROJ-2130", fields: { name: "2.130", "custom.roadmap.capacity": 13 } }
          ],
          cursor: { after: null }
        };
      }
      return {};
    };

    var graph = await cg.loadRoadmapGraph(mockCall, 1, {
      baseUrl: "https://phab.example",
      patterns: ["Sprint-*", "2.#"]
    });

    assert.strictEqual(graph.mode, "extension");
    assert.strictEqual(graph.pattern, "2.#");
    assert.strictEqual(graph.conduit.token, null);
    assert.strictEqual(graph.tasks.length, 3);
    var locked = graph.tasks.find(function (t) { return t.id === 99; });
    assert.ok(locked && locked.locked && locked.title === "LOCKED");
    var root = graph.tasks.find(function (t) { return t.id === 1; });
    assert.strictEqual(root.owner, "alice");
    assert.strictEqual(root.fibonacci, 5);
    assert.strictEqual(root.priorityValue, 80);
    assert.deepStrictEqual(root.releases, ["2.120"]);
    assert.strictEqual(graph.releases.length, 2);
    assert.strictEqual(graph.releases[0].capacity, 21);
  });

  await test("buildReleaseTransactions never removes and re-adds same release PHID", function () {
    var releases = [
      { name: "2.120", phid: "PHID-PROJ-2120" },
      { name: "2.130", phid: "PHID-PROJ-2130" }
    ];
    var same = cg.buildReleaseTransactions({ releases: ["2.120"] }, "2.120", releases);
    assert.deepStrictEqual(same, []);

    var moved = cg.buildReleaseTransactions({ releases: ["2.120"] }, "2.130", releases);
    assert.deepStrictEqual(moved, [
      { type: "projects.remove", value: ["PHID-PROJ-2120"] },
      { type: "projects.add", value: ["PHID-PROJ-2130"] }
    ]);
  });

  await test("computePreservedParents preserves external parents outside current roadmap", async function () {
    var mockCall = async function (method) {
      if (method === "edge.search") {
        return {
          data: [
            { destinationPHID: "PHID-TASK-EXTERNAL" },
            { destinationPHID: "PHID-TASK-OLD-INTERNAL" }
          ]
        };
      }
      return {};
    };
    var kept = await cg.computePreservedParents(
      mockCall,
      "PHID-TASK-CHILD",
      "PHID-TASK-NEW-PARENT",
      { "PHID-TASK-OLD-INTERNAL": true, "PHID-TASK-NEW-PARENT": true, "PHID-TASK-CHILD": true }
    );
    assert.deepStrictEqual(kept, ["PHID-TASK-EXTERNAL", "PHID-TASK-NEW-PARENT"]);
  });

  await test("loadRoadmapGraph exposes dateModified only on visible tasks and carryover moves only open past tasks", async function () {
    var edited = [];
    var tasksByPhid = {
      "PHID-TASK-1": {
        id: "1", phid: "PHID-TASK-1", title: "Root", status: "open", statusName: "Open",
        isClosed: false, priority: "Normal", dateModified: "1700000000",
        projectPHIDs: ["PHID-PROJ-2120"],
        dependsOnTaskPHIDs: ["PHID-TASK-2", "PHID-TASK-3", "PHID-TASK-LOCKED"],
        auxiliary: {}, description: "RoadmapPhabricatorRender releases:2.#"
      },
      "PHID-TASK-2": {
        id: "2", phid: "PHID-TASK-2", title: "Open Past Spillover", status: "open", statusName: "Open",
        isClosed: false, priority: "High", dateModified: "1690000000",
        projectPHIDs: ["PHID-PROJ-2110"], dependsOnTaskPHIDs: [], auxiliary: {}, description: ""
      },
      "PHID-TASK-3": {
        id: "3", phid: "PHID-TASK-3", title: "Closed Past Task", status: "resolved", statusName: "Resolved",
        isClosed: true, priority: "Normal", dateModified: "1690000000",
        projectPHIDs: ["PHID-PROJ-2110"], dependsOnTaskPHIDs: [], auxiliary: {}, description: ""
      }
    };
    var mockCall = async function (method, params) {
      if (method === "maniphest.query") {
        var out = {};
        if (params.ids) {
          Object.keys(tasksByPhid).forEach(function (k) {
            if (params.ids.indexOf(Number(tasksByPhid[k].id)) !== -1) { out[k] = tasksByPhid[k]; }
          });
        } else if (params.phids) {
          params.phids.forEach(function (p) { if (tasksByPhid[p]) { out[p] = tasksByPhid[p]; } });
        }
        return out;
      }
      if (method === "phid.query") {
        return { "PHID-TASK-LOCKED": { phid: "PHID-TASK-LOCKED", name: "T99", uri: "https://phab.example/T99" } };
      }
      if (method === "project.query") {
        return {
          data: {
            "PHID-PROJ-2110": { phid: "PHID-PROJ-2110", name: "2.110" },
            "PHID-PROJ-2120": { phid: "PHID-PROJ-2120", name: "2.120" }
          }
        };
      }
      if (method === "user.query") { return []; }
      if (method === "project.search") {
        return {
          data: [
            { phid: "PHID-PROJ-2110", fields: { name: "2.110" } },
            { phid: "PHID-PROJ-2120", fields: { name: "2.120" } }
          ],
          cursor: { after: null }
        };
      }
      if (method === "maniphest.edit") {
        edited.push(params);
        if (params.objectIdentifier === "PHID-TASK-2") {
          tasksByPhid["PHID-TASK-2"].projectPHIDs = ["PHID-PROJ-2120"];
        }
        return { object: { phid: params.objectIdentifier } };
      }
      return {};
    };

    var g1 = await cg.loadRoadmapGraph(mockCall, 1, { baseUrl: "https://phab.example", patterns: ["2.#"] });
    var t2 = g1.tasks.find(function (t) { return t.id === 2; });
    var tLocked = g1.tasks.find(function (t) { return t.id === 99; });
    assert.strictEqual(t2.dateModified, 1690000000);
    assert.strictEqual(tLocked.dateModified, null);

    var res = await cg.applyMutation(mockCall, 1, {
      action: "carryover", fromRelease: "2.110", toRelease: "2.120"
    }, { baseUrl: "https://phab.example", patterns: ["2.#"] });
    assert.strictEqual(edited.length, 1);
    assert.strictEqual(edited[0].objectIdentifier, "PHID-TASK-2");
    var t2After = res.graph.tasks.find(function (t) { return t.id === 2; });
    assert.deepStrictEqual(t2After.releases, ["2.120"]);
  });

  await test("place with withSubtasks=true moves only same-release open descendants", async function () {
    var editedPhids = [];
    var tasksByPhid = {
      "PHID-TASK-1": {
        id: "1", phid: "PHID-TASK-1", title: "Root", status: "open", statusName: "Open",
        isClosed: false, priority: "Normal", projectPHIDs: ["PHID-PROJ-2120"],
        dependsOnTaskPHIDs: ["PHID-TASK-2"], auxiliary: {}, description: "RoadmapPhabricatorRender releases:2.#"
      },
      "PHID-TASK-2": {
        id: "2", phid: "PHID-TASK-2", title: "Parent 2120", status: "open", statusName: "Open",
        isClosed: false, priority: "Normal", projectPHIDs: ["PHID-PROJ-2120"],
        dependsOnTaskPHIDs: ["PHID-TASK-20", "PHID-TASK-22", "PHID-TASK-23"], auxiliary: {}, description: ""
      },
      "PHID-TASK-20": {
        id: "20", phid: "PHID-TASK-20", title: "Open Child 2120", status: "open", statusName: "Open",
        isClosed: false, priority: "Normal", projectPHIDs: ["PHID-PROJ-2120"],
        dependsOnTaskPHIDs: ["PHID-TASK-21"], auxiliary: {}, description: ""
      },
      "PHID-TASK-21": {
        id: "21", phid: "PHID-TASK-21", title: "Open Grandchild 2120", status: "open", statusName: "Open",
        isClosed: false, priority: "Normal", projectPHIDs: ["PHID-PROJ-2120"],
        dependsOnTaskPHIDs: [], auxiliary: {}, description: ""
      },
      "PHID-TASK-22": {
        id: "22", phid: "PHID-TASK-22", title: "Closed Child 2120", status: "resolved", statusName: "Resolved",
        isClosed: true, priority: "Normal", projectPHIDs: ["PHID-PROJ-2120"],
        dependsOnTaskPHIDs: [], auxiliary: {}, description: ""
      },
      "PHID-TASK-23": {
        id: "23", phid: "PHID-TASK-23", title: "Open Child Other Release 2130", status: "open", statusName: "Open",
        isClosed: false, priority: "Normal", projectPHIDs: ["PHID-PROJ-2130"],
        dependsOnTaskPHIDs: [], auxiliary: {}, description: ""
      }
    };
    var mockCall = async function (method, params) {
      if (method === "maniphest.query") {
        var out = {};
        if (params.ids) {
          Object.keys(tasksByPhid).forEach(function (k) {
            if (params.ids.indexOf(Number(tasksByPhid[k].id)) !== -1) { out[k] = tasksByPhid[k]; }
          });
        } else if (params.phids) {
          params.phids.forEach(function (p) { if (tasksByPhid[p]) { out[p] = tasksByPhid[p]; } });
        }
        return out;
      }
      if (method === "edge.search") { return { data: [] }; }
      if (method === "project.query") {
        return {
          data: {
            "PHID-PROJ-2120": { phid: "PHID-PROJ-2120", name: "2.120" },
            "PHID-PROJ-2130": { phid: "PHID-PROJ-2130", name: "2.130" },
            "PHID-PROJ-2140": { phid: "PHID-PROJ-2140", name: "2.140" }
          }
        };
      }
      if (method === "user.query") { return []; }
      if (method === "project.search") {
        return {
          data: [
            { phid: "PHID-PROJ-2120", fields: { name: "2.120" } },
            { phid: "PHID-PROJ-2130", fields: { name: "2.130" } },
            { phid: "PHID-PROJ-2140", fields: { name: "2.140" } }
          ],
          cursor: { after: null }
        };
      }
      if (method === "maniphest.edit") {
        editedPhids.push(params.objectIdentifier);
        var tObj = tasksByPhid[params.objectIdentifier];
        if (tObj) {
          tObj.projectPHIDs = ["PHID-PROJ-2140"];
        }
        return { object: { phid: params.objectIdentifier } };
      }
      return {};
    };

    await cg.applyMutation(mockCall, 1, {
      action: "place", taskId: 2, parentId: 1, release: "2.140", withSubtasks: true
    }, { baseUrl: "https://phab.example", patterns: ["2.#"] });

    assert.deepStrictEqual(editedPhids.sort(), ["PHID-TASK-2", "PHID-TASK-20", "PHID-TASK-21"]);
    assert.deepStrictEqual(tasksByPhid["PHID-TASK-22"].projectPHIDs, ["PHID-PROJ-2120"]);
    assert.deepStrictEqual(tasksByPhid["PHID-TASK-23"].projectPHIDs, ["PHID-PROJ-2130"]);
  });

  await test("parenthesized release patterns, autoDetectReleasePattern, and appendTriggerLine", function () {
    assert.strictEqual(cg.isReleaseName("REL (2.120)", "REL (2.#)"), true);
    assert.strictEqual(cg.isReleaseName("REL (2.abc)", "REL (2.#)"), false);
    assert.strictEqual(
      cg.autoDetectReleasePattern(["Bug", "Feature", "REL (2.100)", "REL (2.110)", "REL (2.120)"]),
      "REL (2.#)"
    );
    assert.strictEqual(
      cg.appendTriggerLine("Initial spec.", "REL (2.#)"),
      'Initial spec.\n\nRoadmapPhabricatorRender releases:"REL (2.#)"'
    );
    assert.strictEqual(
      cg.appendTriggerLine("RoadmapPhabricatorRender releases:2.#", "REL (2.#)"),
      "RoadmapPhabricatorRender releases:2.#"
    );
  });

  await test("loadWorkboardGraph & applyWorkboardMutation (assign, setColumn, markRoadmap, detach parent)", async function () {
    var edits = [];
    var taskMap = {
      "PHID-TASK-101": {
        id: 101,
        phid: "PHID-TASK-101",
        fields: {
          name: "Workboard Item A",
          status: { value: "open", name: "Open" },
          priority: { value: 90, name: "Needs Triage" },
          ownerPHID: null,
          points: null,
          dateModified: 1700000000,
          description: { raw: "Spec A" },
          "custom.roadmap.fibonacci": 3
        },
        attachments: {
          projects: { projectPHIDs: ["PHID-PROJ-WB", "PHID-PROJ-REL1", "PHID-PROJ-TAG1"] },
          columns: { boards: { "PHID-PROJ-WB": { columns: [{ id: 1, phid: "PHID-PCOL-1", name: "Incoming" }] } } }
        }
      },
      "PHID-TASK-102": {
        id: 102,
        phid: "PHID-TASK-102",
        fields: {
          name: "Workboard Child B",
          status: { value: "open", name: "Open" },
          priority: { value: 50, name: "Normal" },
          ownerPHID: "PHID-USER-1",
          points: null,
          dateModified: 1700000000,
          description: { raw: "" },
          "custom.roadmap.fibonacci": 2
        },
        attachments: {
          projects: { projectPHIDs: ["PHID-PROJ-WB", "PHID-PROJ-REL2"] },
          columns: { boards: { "PHID-PROJ-WB": { columns: [{ id: 2, phid: "PHID-PCOL-2", name: "Sprint" }] } } }
        }
      }
    };
    var mockCall = async function (method, params) {
      if (method === "project.search" && params.constraints && params.constraints.ids) {
        return { data: [{ id: 10, phid: "PHID-PROJ-WB", fields: { name: "Core Workflow" } }], cursor: { after: null } };
      }
      if (method === "project.column.search") {
        return {
          data: [
            { id: 2, phid: "PHID-PCOL-2", fields: { name: "Sprint", isHidden: false } },
            { id: 1, phid: "PHID-PCOL-1", fields: { name: "Incoming", isHidden: false } }
          ],
          cursor: { after: null }
        };
      }
      if (method === "maniphest.search") {
        if (params.constraints && params.constraints.statuses) {
          return { data: [{ id: 199, phid: "PHID-TASK-199", fields: { name: "Done task", status: { value: "resolved", name: "Resolved" } }, attachments: {} }], cursor: { after: null } };
        }
        return { data: [taskMap["PHID-TASK-101"], taskMap["PHID-TASK-102"]], cursor: { after: null } };
      }
      if (method === "edge.search") {
        if (params.types.indexOf("task.parent") !== -1) {
          return {
            data: [
              { edgeType: "task.parent", sourcePHID: "PHID-TASK-102", destinationPHID: "PHID-TASK-101" },
              { edgeType: "task.parent", sourcePHID: "PHID-TASK-102", destinationPHID: "PHID-TASK-EXT" }
            ]
          };
        }
        return { data: [] };
      }
      if (method === "phid.query") {
        return { "PHID-TASK-EXT": { phid: "PHID-TASK-EXT", name: "T35", fullName: "T35: External Epic", uri: "https://phab.example/T35" } };
      }
      if (method === "project.query") {
        return {
          data: {
            "PHID-PROJ-WB": { phid: "PHID-PROJ-WB", name: "Core Workflow" },
            "PHID-PROJ-REL1": { phid: "PHID-PROJ-REL1", name: "REL (2.110)" },
            "PHID-PROJ-REL2": { phid: "PHID-PROJ-REL2", name: "REL (2.120)" },
            "PHID-PROJ-TAG1": { phid: "PHID-PROJ-TAG1", name: "Bug" }
          }
        };
      }
      if (method === "project.search") {
        return {
          data: [
            { phid: "PHID-PROJ-REL1", fields: { name: "REL (2.110)", "custom.roadmap.capacity": 13 } },
            { phid: "PHID-PROJ-REL2", fields: { name: "REL (2.120)", "custom.roadmap.capacity": 21 } }
          ],
          cursor: { after: null }
        };
      }
      if (method === "user.search") {
        return {
          data: [{ phid: "PHID-USER-1", fields: { username: "alice", realName: "Alice", roles: [] } }],
          cursor: { after: null }
        };
      }
      if (method === "maniphest.query") {
        return { "PHID-TASK-101": { id: "101", phid: "PHID-TASK-101", description: "Spec A" } };
      }
      if (method === "maniphest.edit") {
        edits.push(params);
        return { object: { id: 101, phid: params.objectIdentifier || "PHID-TASK-NEW" } };
      }
      return {};
    };

    var wg = await cg.loadWorkboardGraph(mockCall, 10, { baseUrl: "https://phab.example", patterns: ["Sprint-*"] });
    assert.strictEqual(wg.boardType, "workboard");
    assert.strictEqual(wg.projectName, "Core Workflow");
    assert.strictEqual(wg.pattern, "REL (2.#)");
    assert.strictEqual(wg.currentRelease, "REL (2.120)");
    assert.strictEqual(wg.closedAvailableCount, 1);
    assert.strictEqual(wg.columns.length, 2);
    assert.strictEqual(wg.columns[0].name, "Incoming");
    assert.deepStrictEqual(wg.tags, ["Bug"]);
    var t102 = wg.tasks.find(function (t) { return t.id === 102; });
    assert.deepStrictEqual(t102.parentIds, [101]);
    assert.strictEqual(t102.externalParents.length, 1);
    assert.strictEqual(t102.externalParents[0].monogram, "T35");

    // Assign, setColumn, markRoadmap, and detach parentId=0 (preserving PHID-TASK-EXT!)
    await cg.applyWorkboardMutation(mockCall, 10, { action: "assign", taskId: 101, ownerPHID: "PHID-USER-1" }, { baseUrl: "https://phab.example" });
    await cg.applyWorkboardMutation(mockCall, 10, { action: "setColumn", taskId: 101, columnPHID: "PHID-PCOL-2" }, { baseUrl: "https://phab.example" });
    await cg.applyWorkboardMutation(mockCall, 10, { action: "markRoadmap", taskId: 101, pattern: "REL (2.#)" }, { baseUrl: "https://phab.example" });
    await cg.applyWorkboardMutation(mockCall, 10, { action: "place", taskId: 102, parentId: 0, release: "REL (2.120)" }, { baseUrl: "https://phab.example" });

    assert.deepStrictEqual(edits[0].transactions, [{ type: "owner", value: "PHID-USER-1" }]);
    assert.deepStrictEqual(edits[1].transactions, [{ type: "column", value: ["PHID-PCOL-2"] }]);
    assert.ok(edits[2].transactions[0].value.indexOf('RoadmapPhabricatorRender releases:"REL (2.#)"') !== -1);
    assert.deepStrictEqual(edits[3].transactions, [{ type: "parents.set", value: ["PHID-TASK-EXT"] }]);

    // Closed column loading uses server-side columnPHIDs + order:"newest" and populates closedLoaded.columns
    var sawColFilter = false;
    var mockClosedCall = async function (method, params) {
      if (method === "maniphest.search" && params.constraints && params.constraints.columnPHIDs) {
        sawColFilter = params.order === "newest" && params.constraints.columnPHIDs[0] === "PHID-PCOL-1";
      }
      return mockCall(method, params);
    };
    var wgClosed = await cg.loadWorkboardGraph(mockClosedCall, 10, {
      baseUrl: "https://phab.example",
      patterns: ["REL (2.#)"],
      closedColumns: ["PHID-PCOL-1"]
    });
    assert.strictEqual(sawColFilter, true, "closedColumns queries maniphest.search with columnPHIDs and order:newest");
    assert.deepStrictEqual(wgClosed.closedLoaded.columns, ["PHID-PCOL-1"]);
    assert.ok(wgClosed.tasks.some(function (t) { return t.id === 199 && t.closed; }), "Closed task T199 loaded for requested column");
  });

  await test("pinnedTaskIds and roadmapTags mark tasks with hasRoadmap=true in task & workboard graphs", async function () {
    assert.deepStrictEqual(cg.parseTagPatternList("Roadmap, Epic\nMilestone-*, roadmap"), ["Roadmap", "Epic", "Milestone-*"]);
    assert.strictEqual(cg.matchesRoadmapTag("epic", ["Roadmap", "Epic"]), true);
    assert.strictEqual(cg.matchesRoadmapTag("Milestone-Q3", "Roadmap, Milestone-*"), true);
    assert.strictEqual(cg.matchesRoadmapTag("Bug", "Roadmap, Epic"), false);

    var mockCall = async function (method, params) {
      if (method === "project.search" && params.constraints && params.constraints.ids) {
        return { data: [{ id: 10, phid: "PHID-PROJ-WB", fields: { name: "Core Workflow" } }], cursor: { after: null } };
      }
      if (method === "project.column.search") {
        return { data: [{ id: 1, phid: "PHID-PCOL-1", fields: { name: "Sprint", isHidden: false } }], cursor: { after: null } };
      }
      if (method === "maniphest.search") {
        if (params.constraints && params.constraints.statuses) {
          return { data: [], cursor: { after: null } };
        }
        return {
          data: [
            {
              id: 201, phid: "PHID-TASK-201",
              fields: { name: "Pinned Task", status: { value: "open", name: "Open" }, priority: { value: 50, name: "Normal" }, description: { raw: "" } },
              attachments: { projects: { projectPHIDs: ["PHID-PROJ-WB", "PHID-PROJ-REL1"] }, columns: {} }
            },
            {
              id: 202, phid: "PHID-TASK-202",
              fields: { name: "Tag Roadmap Task", status: { value: "open", name: "Open" }, priority: { value: 50, name: "Normal" }, description: { raw: "" } },
              attachments: { projects: { projectPHIDs: ["PHID-PROJ-WB", "PHID-PROJ-REL1", "PHID-PROJ-EPIC"] }, columns: {} }
            },
            {
              id: 203, phid: "PHID-TASK-203",
              fields: { name: "Plain Task", status: { value: "open", name: "Open" }, priority: { value: 50, name: "Normal" }, description: { raw: "" } },
              attachments: { projects: { projectPHIDs: ["PHID-PROJ-WB", "PHID-PROJ-REL1"] }, columns: {} }
            }
          ],
          cursor: { after: null }
        };
      }
      if (method === "edge.search") { return { data: [] }; }
      if (method === "project.query") {
        return {
          data: {
            "PHID-PROJ-WB": { phid: "PHID-PROJ-WB", name: "Core Workflow" },
            "PHID-PROJ-REL1": { phid: "PHID-PROJ-REL1", name: "REL (2.120)" },
            "PHID-PROJ-EPIC": { phid: "PHID-PROJ-EPIC", name: "Epic-Core" }
          }
        };
      }
      if (method === "project.search") {
        return { data: [{ phid: "PHID-PROJ-REL1", fields: { name: "REL (2.120)" } }], cursor: { after: null } };
      }
      if (method === "user.search") { return { data: [], cursor: { after: null } }; }
      return {};
    };

    var wg = await cg.loadWorkboardGraph(mockCall, 10, {
      baseUrl: "https://phab.example",
      pinnedTaskIds: { "201": true },
      roadmapTags: ["Roadmap", "Epic-*"]
    });
    var t201 = wg.tasks.find(function (t) { return t.id === 201; });
    var t202 = wg.tasks.find(function (t) { return t.id === 202; });
    var t203 = wg.tasks.find(function (t) { return t.id === 203; });
    assert.strictEqual(t201.hasRoadmap, true);
    assert.strictEqual(t202.hasRoadmap, true);
    assert.strictEqual(t203.hasRoadmap, false);
  });

  await test("stock Phabricator fallback: built-in Points effort & local release capacities", async function () {
    var edits = [];
    var savedCaps = {};
    var mockCall = async function (method, params) {
      if (method === "maniphest.query" && params.ids) {
        return {
          "PHID-TASK-1": {
            id: 1, phid: "PHID-TASK-1", title: "Stock Epic", status: "open", statusName: "Open",
            isClosed: false, priority: "Normal", points: 5,
            projectPHIDs: ["PHID-PROJ-S1"], dependsOnTaskPHIDs: ["PHID-TASK-2"],
            auxiliary: {}, description: ""
          }
        };
      }
      if (method === "maniphest.query" && params.phids) {
        return {
          "PHID-TASK-2": {
            id: 2, phid: "PHID-TASK-2", title: "Stock Child", status: "open", statusName: "Open",
            isClosed: false, priority: "Normal", points: 3,
            projectPHIDs: ["PHID-PROJ-S1"], dependsOnTaskPHIDs: [],
            auxiliary: {}, description: ""
          }
        };
      }
      if (method === "project.query") {
        return { data: { "PHID-PROJ-S1": { phid: "PHID-PROJ-S1", name: "Sprint-1" } } };
      }
      if (method === "project.search") {
        // Stock Phabricator: NO custom.roadmap.capacity field at all!
        return { data: [{ phid: "PHID-PROJ-S1", fields: { name: "Sprint-1" } }], cursor: { after: null } };
      }
      if (method === "user.query") { return []; }
      if (method === "user.search") { return { data: [], cursor: { after: null } }; }
      if (method === "maniphest.edit") {
        edits.push(params);
        return { object: { id: 2, phid: params.objectIdentifier } };
      }
      if (method === "project.edit") {
        throw new Error("Should not call project.edit when server has no capacity field");
      }
      return {};
    };

    var g = await cg.loadRoadmapGraph(mockCall, 1, {
      baseUrl: "https://phab.example",
      patterns: ["Sprint-*"],
      localCapacities: { "Sprint-1": 13 }
    });
    assert.strictEqual(g.daysLabel, "Points");
    assert.strictEqual(g.daysUnit, "pts");
    assert.strictEqual(g.conduit.daysField, "points");
    assert.strictEqual(g.conduit.hasServerCapacityField, false);
    assert.strictEqual(g.tasks.find(function (t) { return t.id === 2; }).fibonacci, 3);
    assert.strictEqual(g.releases[0].capacity, 13);
    assert.strictEqual(g.releases[0].capacitySource, "local");

    await cg.applyMutation(mockCall, 1, { action: "taskDays", taskId: 2, days: 8 }, {
      baseUrl: "https://phab.example",
      patterns: ["Sprint-*"]
    });
    assert.deepStrictEqual(edits[0].transactions, [{ type: "points", value: 8 }]);

    var capRes = await cg.applyMutation(mockCall, 1, { action: "capacity", release: "Sprint-1", days: 21 }, {
      baseUrl: "https://phab.example",
      patterns: ["Sprint-*"],
      localCapacities: savedCaps,
      onSaveLocalCapacity: async function (rel, days) { savedCaps[rel] = days; }
    });
    assert.strictEqual(savedCaps["Sprint-1"], 21);
    assert.strictEqual(capRes.graph.releases[0].capacity, 21);
  });

  await test("roadmapMarkMode (pin / tag) + unmarkRoadmap + migration helpers", async function () {
    var edits = [];
    var pins = {};
    var taskProjects = { "PHID-TASK-1": ["PHID-PROJ-S1"], "PHID-TASK-2": ["PHID-PROJ-S1"] };
    var mockCall = async function (method, params) {
      if (method === "maniphest.query") {
        var all = {
          "PHID-TASK-1": {
            id: 1, phid: "PHID-TASK-1", title: "Root", status: "open", statusName: "Open",
            isClosed: false, priority: "Normal", projectPHIDs: taskProjects["PHID-TASK-1"],
            dependsOnTaskPHIDs: ["PHID-TASK-2"], auxiliary: {}, description: ""
          },
          "PHID-TASK-2": {
            id: 2, phid: "PHID-TASK-2", title: "Child", status: "open", statusName: "Open",
            isClosed: false, priority: "Normal", projectPHIDs: taskProjects["PHID-TASK-2"],
            dependsOnTaskPHIDs: [], auxiliary: {}, description: "Plain desc"
          }
        };
        if (params.ids) {
          var out = {};
          Object.keys(all).forEach(function (k) {
            if (params.ids.indexOf(all[k].id) !== -1) { out[k] = all[k]; }
          });
          return out;
        }
        return { "PHID-TASK-2": all["PHID-TASK-2"] };
      }
      if (method === "project.query") {
        return {
          data: {
            "PHID-PROJ-S1": { phid: "PHID-PROJ-S1", name: "Sprint-1" },
            "PHID-PROJ-RM": { phid: "PHID-PROJ-RM", name: "Roadmap" }
          }
        };
      }
      if (method === "project.search") {
        if (params.constraints && params.constraints.name === "Roadmap") {
          return { data: [{ phid: "PHID-PROJ-RM", fields: { name: "Roadmap" } }], cursor: { after: null } };
        }
        return {
          data: [
            { phid: "PHID-PROJ-S1", fields: { name: "Sprint-1", "custom.roadmap.capacity": null } },
            { phid: "PHID-PROJ-RM", fields: { name: "Roadmap", "custom.roadmap.capacity": null } }
          ],
          cursor: { after: null }
        };
      }
      if (method === "user.query") { return []; }
      if (method === "user.search") { return { data: [], cursor: { after: null } }; }
      if (method === "maniphest.edit") {
        edits.push(params);
        params.transactions.forEach(function (tx) {
          if (tx.type === "projects.add") {
            taskProjects[params.objectIdentifier] = taskProjects[params.objectIdentifier].concat(tx.value);
          } else if (tx.type === "projects.remove") {
            taskProjects[params.objectIdentifier] = taskProjects[params.objectIdentifier].filter(function (p) {
              return tx.value.indexOf(p) === -1;
            });
          }
        });
        return { object: { phid: params.objectIdentifier } };
      }
      if (method === "project.edit") {
        edits.push(params);
        return { object: { phid: params.objectIdentifier } };
      }
      return {};
    };

    // 1. Mark mode = pin: pins locally with zero Conduit writes
    var rPin = await cg.applyMutation(mockCall, 1, { action: "markRoadmap", taskId: 2 }, {
      baseUrl: "https://phab.example",
      patterns: ["Sprint-*"],
      roadmapMarkMode: "pin",
      pinnedTaskIds: pins,
      onPinTask: async function (id, en) { if (en) { pins[String(id)] = true; } else { delete pins[String(id)]; } }
    });
    assert.strictEqual(edits.length, 0);
    assert.strictEqual(pins["2"], true);
    var t2Pin = rPin.graph.tasks.find(function (t) { return t.id === 2; });
    assert.strictEqual(t2Pin.hasRoadmap, true);
    assert.strictEqual(t2Pin.canUnmarkRoadmap, true);

    // 2. Unmark Roadmap unpins cleanly
    var rUnpin = await cg.applyMutation(mockCall, 1, { action: "unmarkRoadmap", taskId: 2 }, {
      baseUrl: "https://phab.example",
      patterns: ["Sprint-*"],
      roadmapMarkMode: "pin",
      pinnedTaskIds: pins,
      onPinTask: async function (id, en) { if (en) { pins[String(id)] = true; } else { delete pins[String(id)]; } }
    });
    assert.strictEqual(pins["2"], undefined);
    assert.strictEqual(rUnpin.graph.tasks.find(function (t) { return t.id === 2; }).hasRoadmap, false);

    // 3. Mark mode = tag adds Roadmap tag via projects.add, and unmarkRoadmap removes it via projects.remove
    var rTag = await cg.applyMutation(mockCall, 1, { action: "markRoadmap", taskId: 2 }, {
      baseUrl: "https://phab.example",
      patterns: ["Sprint-*"],
      roadmapTags: ["Roadmap"],
      roadmapMarkMode: "tag"
    });
    assert.deepStrictEqual(edits[0].transactions, [{ type: "projects.add", value: ["PHID-PROJ-RM"] }]);
    assert.strictEqual(rTag.graph.tasks.find(function (t) { return t.id === 2; }).hasRoadmap, true);

    await cg.applyMutation(mockCall, 1, { action: "unmarkRoadmap", taskId: 2 }, {
      baseUrl: "https://phab.example",
      patterns: ["Sprint-*"],
      roadmapTags: ["Roadmap"],
      roadmapMarkMode: "tag"
    });
    assert.deepStrictEqual(edits[1].transactions, [{ type: "projects.remove", value: ["PHID-PROJ-RM"] }]);

    // 4. Migration helpers: server config commands + pinned tasks -> tag + local capacities -> project.edit
    var cmds = cg.buildServerConfigCommands({
      patterns: ["REL (2.#)"],
      roadmapTags: ["Roadmap", "Epic-*"],
      daysField: "roadmap.fibonacci"
    });
    assert.strictEqual(cmds.length, 3);
    assert.ok(cmds[0].indexOf("roadmap.release-pattern 'REL (2.#)'") !== -1);
    assert.ok(cmds[1].indexOf("roadmap.roadmap-tags 'Roadmap, Epic-*'") !== -1);
    assert.ok(cmds[2].indexOf("roadmap.days-field 'roadmap.fibonacci'") !== -1);

    var migPins = await cg.migratePinnedTasksToPhabricator(mockCall, [2], "tag", { tagName: "Roadmap" });
    assert.deepStrictEqual(migPins.migrated, [2]);
    assert.strictEqual(migPins.errors.length, 0);

    var migCaps = await cg.migrateLocalCapacitiesToPhabricator(mockCall, { "Sprint-1": 21 });
    assert.deepStrictEqual(migCaps.migrated, ["Sprint-1"]);
    assert.strictEqual(migCaps.errors.length, 0);
  });

  await test("extractReleaseSearchPrefix & custom closed statuses (e.g. archived) via maniphest.querystatuses", async function () {
    assert.strictEqual(cg.extractReleaseSearchPrefix("2.#"), "2.");
    assert.strictEqual(cg.extractReleaseSearchPrefix("Sprint-*"), "Sprint-");
    assert.strictEqual(cg.extractReleaseSearchPrefix("REL (2.#)"), "REL (2.");
    assert.strictEqual(cg.extractReleaseSearchPrefix("2.100,2.120,2.140"), "2.1");
    assert.strictEqual(cg.extractReleaseSearchPrefix("/^2\\.\\d+$/"), null);
    assert.strictEqual(cg.extractReleaseSearchPrefix("*"), null);

    var seenSearchConstraints = [];
    var seenClosedStatuses = null;
    var mockCall = async function (method, params) {
      if (method === "project.search" && params.constraints && params.constraints.ids) {
        return { data: [{ id: 10, phid: "PHID-PROJ-WB", fields: { name: "Custom Workflow" } }], cursor: { after: null } };
      }
      if (method === "project.search") {
        seenSearchConstraints.push(params.constraints || null);
        return {
          data: [
            { phid: "PHID-PROJ-2110", fields: { name: "2.110" } },
            { phid: "PHID-PROJ-2111", fields: { name: "2.111" } }
          ],
          cursor: { after: null }
        };
      }
      if (method === "project.column.search") {
        return { data: [{ id: 1, phid: "PHID-PCOL-1", fields: { name: "Sprint", isHidden: false } }], cursor: { after: null } };
      }
      if (method === "maniphest.querystatuses") {
        return {
          openStatuses: ["open", "sprint", "todeploy"],
          closedStatuses: { "1": "resolved", "2": "archived" }
        };
      }
      if (method === "maniphest.search") {
        if (params.constraints && params.constraints.statuses) {
          seenClosedStatuses = params.constraints.statuses;
          return {
            data: [{
              id: 302, phid: "PHID-TASK-302",
              fields: { name: "Archived Task", status: { value: "archived", name: "Archived" }, priority: { value: 50, name: "Normal" }, description: { raw: "" } },
              attachments: { projects: { projectPHIDs: ["PHID-PROJ-WB", "PHID-PROJ-2110"] }, columns: {} }
            }],
            cursor: { after: null }
          };
        }
        return {
          data: [{
            id: 301, phid: "PHID-TASK-301",
            fields: { name: "Active Sprint Task", status: { value: "todeploy", name: "To Deploy" }, priority: { value: 50, name: "Normal" }, description: { raw: "" } },
            attachments: { projects: { projectPHIDs: ["PHID-PROJ-WB", "PHID-PROJ-2111"] }, columns: {} }
          }],
          cursor: { after: null }
        };
      }
      if (method === "project.query") {
        return {
          data: {
            "PHID-PROJ-WB": { phid: "PHID-PROJ-WB", name: "Custom Workflow" },
            "PHID-PROJ-2110": { phid: "PHID-PROJ-2110", name: "2.110" },
            "PHID-PROJ-2111": { phid: "PHID-PROJ-2111", name: "2.111" }
          }
        };
      }
      if (method === "edge.search") { return { data: [] }; }
      if (method === "user.search") { return { data: [], cursor: { after: null } }; }
      return {};
    };

    var wg = await cg.loadWorkboardGraph(mockCall, 10, {
      baseUrl: "https://phab.example",
      patterns: ["2.#"],
      closedReleases: ["2.110"]
    });
    assert.deepStrictEqual(seenClosedStatuses, ["resolved", "archived"]);
    assert.ok(seenSearchConstraints.some(function (c) { return c && c.name === "2."; }));
    var t301 = wg.tasks.find(function (t) { return t.id === 301; });
    var t302 = wg.tasks.find(function (t) { return t.id === 302; });
    assert.strictEqual(t301.closed, false);
    assert.strictEqual(t302.closed, true);
  });

  await test("single-task tags, statuses, setStatus, and doneStatuses skip in carryover", async function () {
    var edits = [];
    var tasksByPhid = {
      "PHID-TASK-1": {
        id: 1, phid: "PHID-TASK-1", title: "Root", status: "open", statusName: "Open",
        isClosed: false, priority: "Normal", projectPHIDs: ["PHID-PROJ-2112", "PHID-PROJ-COMMON"],
        dependsOnTaskPHIDs: ["PHID-TASK-2", "PHID-TASK-3"], auxiliary: {}, description: ""
      },
      "PHID-TASK-2": {
        id: 2, phid: "PHID-TASK-2", title: "Ready To Deploy", status: "todeploy", statusName: "Todeploy",
        isClosed: false, priority: "Normal", projectPHIDs: ["PHID-PROJ-2111", "PHID-PROJ-COMMON"],
        dependsOnTaskPHIDs: [], auxiliary: {}, description: ""
      },
      "PHID-TASK-3": {
        id: 3, phid: "PHID-TASK-3", title: "Still Open Work", status: "sprint", statusName: "Sprint",
        isClosed: false, priority: "High", projectPHIDs: ["PHID-PROJ-2111", "PHID-PROJ-COMMON", "PHID-PROJ-FE"],
        dependsOnTaskPHIDs: [], auxiliary: {}, description: ""
      }
    };
    var mockCall = async function (method, params) {
      if (method === "maniphest.query") {
        var out = {};
        Object.keys(tasksByPhid).forEach(function (k) {
          if ((params.ids && params.ids.indexOf(tasksByPhid[k].id) !== -1)
              || (params.phids && params.phids.indexOf(k) !== -1)) {
            out[k] = tasksByPhid[k];
          }
        });
        return out;
      }
      if (method === "maniphest.querystatuses") {
        return {
          allStatuses: ["open", "sprint", "todeploy", "resolved"],
          closedStatuses: ["resolved"],
          statusMap: { open: "Open", sprint: "Sprint", todeploy: "Todeploy", resolved: "Done" }
        };
      }
      if (method === "maniphest.priority.search") {
        return {
          data: [
            { value: 100, keywords: ["unbreak"], name: "Unbreak Now!", color: "pink" },
            { value: 80, keywords: ["high"], name: "High", color: "red" },
            { value: 50, keywords: ["normal"], name: "Normal", color: "orange" }
          ]
        };
      }
      if (method === "project.query") {
        return {
          data: {
            "PHID-PROJ-2111": { phid: "PHID-PROJ-2111", name: "2.111" },
            "PHID-PROJ-2112": { phid: "PHID-PROJ-2112", name: "2.112" },
            "PHID-PROJ-COMMON": { phid: "PHID-PROJ-COMMON", name: "SharedBoard" },
            "PHID-PROJ-FE": { phid: "PHID-PROJ-FE", name: "Frontend" }
          }
        };
      }
      if (method === "project.search") {
        return {
          data: [
            { phid: "PHID-PROJ-2111", fields: { name: "2.111" } },
            { phid: "PHID-PROJ-2112", fields: { name: "2.112" } }
          ],
          cursor: { after: null }
        };
      }
      if (method === "maniphest.search") {
        return {
          data: [
            { id: 1, phid: "PHID-TASK-1", fields: { points: null } },
            { id: 2, phid: "PHID-TASK-2", fields: { points: "2" } },
            { id: 3, phid: "PHID-TASK-3", fields: { points: "5" } }
          ],
          cursor: { after: null }
        };
      }
      if (method === "user.query") { return []; }
      if (method === "user.search") { return { data: [], cursor: { after: null } }; }
      if (method === "maniphest.edit") {
        edits.push(params);
        return { object: { phid: params.objectIdentifier } };
      }
      return {};
    };

    var g = await cg.loadRoadmapGraph(mockCall, 1, {
      baseUrl: "https://phab.example",
      patterns: ["2.#"],
      doneStatuses: ["To Deploy"]
    });
    assert.strictEqual(g.statuses.length, 4);
    assert.strictEqual(g.priorities.length, 3);
    assert.strictEqual(g.priorities[0].keyword, "unbreak");
    assert.deepStrictEqual(g.doneStatuses, ["To Deploy"]);
    assert.strictEqual(g.daysUnit, "pts");
    var t2 = g.tasks.find(function (t) { return t.id === 2; });
    var t3 = g.tasks.find(function (t) { return t.id === 3; });
    assert.deepStrictEqual(t3.tags, ["Frontend", "SharedBoard"]);
    assert.strictEqual(t2.fibonacci, 2, "points hydrated from maniphest.search for T2");
    assert.strictEqual(t3.fibonacci, 5, "points hydrated from maniphest.search for T3");

    // Carryover 2.111 -> 2.112 must move ONLY T3 (sprint) and SKIP T2 (todeploy even when configured as 'To Deploy')!
    await cg.applyMutation(mockCall, 1, { action: "carryover", fromRelease: "2.111", toRelease: "2.112" }, {
      baseUrl: "https://phab.example",
      patterns: ["2.#"],
      doneStatuses: ["To Deploy"]
    });
    assert.strictEqual(edits.length, 1);
    assert.strictEqual(edits[0].objectIdentifier, "PHID-TASK-3");

    // setStatus writes status transaction
    await cg.applyMutation(mockCall, 1, { action: "setStatus", taskId: 3, status: "todeploy" }, {
      baseUrl: "https://phab.example",
      patterns: ["2.#"]
    });
    assert.deepStrictEqual(edits[1].transactions, [{ type: "status", value: "todeploy" }]);

    // setPriority writes priority transaction
    await cg.applyMutation(mockCall, 1, { action: "setPriority", taskId: 3, priority: "unbreak" }, {
      baseUrl: "https://phab.example",
      patterns: ["2.#"]
    });
    assert.deepStrictEqual(edits[2].transactions, [{ type: "priority", value: "unbreak" }]);

    // bulk fast-path setPriority via taskPhids + bulk move preserving non-release tags
    var beforeBulk = edits.length;
    await cg.applyMutation(mockCall, 1, {
      action: "bulk",
      op: "setPriority",
      taskIds: [2, 3],
      taskPhids: ["PHID-TASK-2", "PHID-TASK-3"],
      priority: "high"
    }, { baseUrl: "https://phab.example", patterns: ["2.#"] });
    assert.strictEqual(edits.length, beforeBulk + 2);
    assert.deepStrictEqual(edits[beforeBulk].transactions, [{ type: "priority", value: "high" }]);
    assert.deepStrictEqual(edits[beforeBulk + 1].transactions, [{ type: "priority", value: "high" }]);

    var beforeMoveBulk = edits.length;
    await cg.applyMutation(mockCall, 1, {
      action: "bulk",
      op: "move",
      taskIds: [2, 3],
      release: "2.112"
    }, { baseUrl: "https://phab.example", patterns: ["2.#"] });
    assert.strictEqual(edits.length, beforeMoveBulk + 2);
    assert.deepStrictEqual(edits[beforeMoveBulk].transactions, [
      { type: "projects.remove", value: ["PHID-PROJ-2111"] },
      { type: "projects.add", value: ["PHID-PROJ-2112"] }
    ]);

    // bulkUndo restores per-task individual priorities via fast-path
    var beforeUndoBulk = edits.length;
    await cg.applyMutation(mockCall, 1, {
      action: "bulkUndo",
      op: "setPriority",
      items: [
        { taskId: 2, taskPhid: "PHID-TASK-2", priority: "normal" },
        { taskId: 3, taskPhid: "PHID-TASK-3", priority: "unbreak" }
      ]
    }, { baseUrl: "https://phab.example", patterns: ["2.#"] });
    assert.strictEqual(edits.length, beforeUndoBulk + 2);
    assert.deepStrictEqual(edits[beforeUndoBulk].transactions, [{ type: "priority", value: "normal" }]);
    assert.deepStrictEqual(edits[beforeUndoBulk + 1].transactions, [{ type: "priority", value: "unbreak" }]);

    // Migration commands include roadmap.done-statuses
    var cmds = cg.buildServerConfigCommands({ patterns: ["2.#"], doneStatuses: ["todeploy", "qa"] });
    assert.ok(cmds.some(function (c) { return c.indexOf("roadmap.done-statuses 'todeploy, qa'") !== -1; }));
  });

  await test("tag delta builders, searchProjects release exclusion, and coalesced commitBatch transactions", async function () {
    var relSet = { "PHID-PROJ-2111": true, "PHID-PROJ-2112": true };
    // Never emits release PHIDs and never emits same PHID in both add and remove
    var delta = cg.buildTagDeltaTxns(
      ["PHID-PROJ-TAGA", "PHID-PROJ-2112"],
      ["PHID-PROJ-TAGB", "PHID-PROJ-TAGA", "PHID-PROJ-2111"],
      relSet
    );
    assert.deepStrictEqual(delta, [
      { type: "projects.remove", value: ["PHID-PROJ-TAGB"] },
      { type: "projects.add", value: ["PHID-PROJ-TAGA"] }
    ]);

    // Coalesced commitBatch merges release move + tagsAdd + tagsRemove + priority + status + days into ONE transaction list
    var mockGraph = {
      releases: [
        { name: "2.111", phid: "PHID-PROJ-2111" },
        { name: "2.112", phid: "PHID-PROJ-2112" }
      ],
      conduit: { daysField: "points" }
    };
    var mockTask = { id: 10, phid: "PHID-TASK-10", releases: ["2.111"], tags: ["Legacy"] };
    var txns = cg.buildCommitBatchItemTxns({
      taskId: 10,
      release: "2.112",
      priority: "high",
      status: "inprogress",
      days: 5,
      tagsAdd: ["PHID-PROJ-TAGA", "PHID-PROJ-2111"],
      tagsRemove: ["PHID-PROJ-TAGB"]
    }, mockTask, mockGraph);
    var types = txns.map(function (t) { return t.type; });
    assert.strictEqual(types.filter(function (x) { return x === "projects.add"; }).length, 1);
    assert.strictEqual(types.filter(function (x) { return x === "projects.remove"; }).length, 1);
    var remTxn = txns.find(function (t) { return t.type === "projects.remove"; });
    var addTxn = txns.find(function (t) { return t.type === "projects.add"; });
    assert.deepStrictEqual(remTxn.value.sort(), ["PHID-PROJ-2111", "PHID-PROJ-TAGB"]);
    assert.deepStrictEqual(addTxn.value.sort(), ["PHID-PROJ-2112", "PHID-PROJ-TAGA"]);
    assert.ok(txns.some(function (t) { return t.type === "priority" && t.value === "high"; }));
    assert.ok(txns.some(function (t) { return t.type === "status" && t.value === "inprogress"; }));
    assert.ok(txns.some(function (t) { return t.type === "points" && t.value === 5; }));

    // searchProjects filters out release-pattern projects
    var found = await cg.searchProjects(async function (method) {
      assert.strictEqual(method, "project.search");
      return {
        data: [
          { phid: "PHID-PROJ-2111", fields: { name: "2.111" } },
          { phid: "PHID-PROJ-TAGA", fields: { name: "Alpha" } },
          { phid: "PHID-PROJ-TAGB", fields: { name: "Beta" } }
        ]
      };
    }, "a", "2.#");
    assert.deepStrictEqual(found, [
      { name: "Alpha", phid: "PHID-PROJ-TAGA" },
      { name: "Beta", phid: "PHID-PROJ-TAGB" }
    ]);
  });

  console.log("\nJS Unit Summary: " + passed + " passed, " + failed + " failed.");
  process.exit(failed ? 1 : 0);
}

run();
