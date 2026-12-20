"""
Headless Playwright E2E tests for Phabricator Roadmap Extension.
Runs 100% headless (no visible windows, zero desktop interference).
"""

import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
LIB_DIR = ROOT / "lib"
SHOTS_DIR = ROOT / "out" / "test-shots"
BASE_URL = os.environ.get("PHAB_URL", "http://phabricator.localtest.me:8088")
PHAB_USER = os.environ.get("PHAB_USER", "admin")
PHAB_PASS = os.environ.get("PHAB_PASS", "Roadmap-Dev-2021")
CONTAINER = "phab-roadmap-phabricator-1"


def destroy_temp_tasks(task_ids):
    clean = [int(i) for i in task_ids if i]
    if not clean:
        return
    ids_literal = ",".join(str(i) for i in clean)
    php = f"""<?php
require_once '/srv/phabricator/scripts/init/init-script.php';
$viewer = PhabricatorUser::getOmnipotentUser();
$tasks = id(new ManiphestTaskQuery())->setViewer($viewer)->withIDs(array({ids_literal}))->execute();
foreach ($tasks as $t) {{
  try {{
    $pos_table = new PhabricatorProjectColumnPosition();
    queryfx($pos_table->establishConnection('w'), 'DELETE FROM %T WHERE objectPHID = %s', $pos_table->getTableName(), $t->getPHID());
    id(new PhabricatorDestructionEngine())->destroyObject($t);
  }} catch (Exception $ex) {{
    foreach (array($t, new ManiphestTransaction(), new PhabricatorProject(), new PhabricatorProjectColumnPosition()) as $dao) {{
      try {{
        $conn = $dao->establishConnection('w');
        while ($conn->isInsideTransaction()) {{ $conn->killTransaction(); }}
      }} catch (Exception $inner) {{}}
    }}
  }}
}}
"""
    subprocess.run(
        ["docker", "exec", "-i", CONTAINER, "php"],
        input=php.encode("utf-8"),
        capture_output=True,
    )

passed = 0
failed = 0


def t_assert(cond, msg):
    global passed, failed
    if cond:
        passed += 1
    else:
        failed += 1
        print(f"  FAIL: {msg}")


def strip_edit_blocks(js_text):
    return re.sub(
        r"^[ \t]*//<edit>\r?\n.*?^[ \t]*//</edit>\r?\n",
        "",
        js_text,
        flags=re.MULTILINE | re.DOTALL,
    )


def build_fixture_html(data, editable=True):
    css = (LIB_DIR / "roadmap.css").read_text(encoding="utf-8")
    js = (LIB_DIR / "roadmap.js").read_text(encoding="utf-8")
    if not editable:
        js = strip_edit_blocks(js)
    raw_json = json.dumps(data).replace("<", "\\u003c")
    return (
        '<!DOCTYPE html><html><head><meta charset="utf-8">'
        f"<title>Fixture</title><style>{css}</style></head><body>"
        '<div class="rm-app" id="rm-app">'
        '<header class="rm-top"><div>'
        '<div class="rm-kicker">Roadmap</div>'
        '<h1><a id="rm-title-link" href="#"><span id="rm-title">Roadmap</span></a></h1>'
        '</div><div class="rm-tools">'
        '<button type="button" id="rm-fold" class="rm-text">First level</button>'
        '<button type="button" id="rm-unfold" class="rm-text">Unfold all</button>'
        '<button type="button" id="rm-enlarge" class="rm-icon"></button>'
        '<button type="button" id="rm-fullscreen" class="rm-text" hidden>F11</button>'
        '</div></header>'
        '<div class="rm-scroll"><div class="rm-board" id="rm-board"></div></div>'
        '<div class="rm-menu" id="rm-menu" hidden></div>'
        '<div class="rm-panel" id="rm-panel" hidden></div>'
        '<div class="rm-toast" id="rm-toast" hidden></div>'
        '<iframe name="rm-sink" id="rm-sink" hidden></iframe>'
        "</div>"
        f'<script type="application/json" id="roadmap-data">{raw_json}</script>'
        f"<script>{js}</script></body></html>"
    )


def sample_fixture_data(editable=True):
    return {
        "mode": "standalone",
        "rootId": 1,
        "api": None,
        "csrf": None,
        "generatedAt": "2026-11-29T12:00:00Z",
        "conduit": {
            "endpoint": "https://phab.example",
            "token": "api-test-token",
            "capacityField": "custom.roadmap.capacity",
            "daysField": "custom.roadmap.fibonacci",
        } if editable else None,
        "releases": [
            {"name": "2.110", "phid": "PHID-PROJ-2110", "capacity": 8},
            {"name": "2.120", "phid": "PHID-PROJ-2120", "capacity": 21},
            {"name": "2.130", "phid": "PHID-PROJ-2130", "capacity": 13},
        ],
        "tasks": [
            {
                "id": 1, "phid": "PHID-TASK-1", "monogram": "T1", "title": "Root",
                "status": "open", "statusName": "Open", "closed": False, "owner": "admin",
                "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
                "dueEpoch": None, "fibonacci": None, "hasRoadmap": True,
                "releases": ["2.120"], "subtaskIds": [10, 12], "parentIds": [],
                "uri": "https://phab.example/T1", "isRoot": True, "locked": False,
            },
            {
                "id": 10, "phid": "PHID-TASK-10", "monogram": "T10", "title": "Closed Parent",
                "status": "resolved", "statusName": "Resolved", "closed": True, "owner": "alice",
                "priority": "High", "priorityValue": 80, "points": None, "due": None,
                "dueEpoch": None, "fibonacci": 3, "hasRoadmap": False,
                "releases": ["2.120"], "subtaskIds": [11], "parentIds": [1],
                "uri": "https://phab.example/T10", "isRoot": False, "locked": False,
            },
            {
                "id": 11, "phid": "PHID-TASK-11", "monogram": "T11", "title": "Open Child Under Closed Parent",
                "status": "open", "statusName": "Open", "closed": False, "owner": "bob",
                "priority": "Unbreak Now!", "priorityValue": 100, "points": None, "due": None,
                "dueEpoch": None, "fibonacci": 5, "hasRoadmap": False,
                "releases": ["2.120"], "subtaskIds": [], "parentIds": [10],
                "uri": "https://phab.example/T11", "isRoot": False, "locked": False,
            },
            {
                "id": 12, "phid": "PHID-TASK-12", "monogram": "T12", "title": "Future Target",
                "status": "open", "statusName": "Open", "closed": False, "owner": None,
                "priority": "Low", "priorityValue": 25, "points": None, "due": None,
                "dueEpoch": None, "fibonacci": 2, "hasRoadmap": False,
                "releases": ["2.130"], "subtaskIds": [], "parentIds": [1],
                "uri": "https://phab.example/T12", "isRoot": False, "locked": False,
            },
            {
                "id": 13, "phid": "PHID-TASK-13", "monogram": "T13", "title": "Past Done",
                "status": "resolved", "statusName": "Resolved", "closed": True, "owner": "dave",
                "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
                "dueEpoch": None, "fibonacci": 2, "hasRoadmap": False,
                "releases": ["2.110"], "subtaskIds": [], "parentIds": [1],
                "uri": "https://phab.example/T13", "isRoot": False, "locked": False,
            },
        ],
    }


def run_standalone_tests(browser):
    print("--- Standalone / Fixture Browser Tests ---")
    # 1. View-only mode (stripped //<edit>) has zero JS errors & starts in First level + Open only on unfolded bands
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_content(build_fixture_html(sample_fixture_data(editable=False), editable=False))
    page.wait_for_timeout(150)
    t_assert(len(errors) == 0, f"view-only stripped JS runs with zero page errors (got {errors})")
    t_assert(
        "Static" in page.title() and "Generated 2026-" in page.title(),
        f"view-only HTML <title> must indicate static snapshot and generation timestamp (got {page.title()!r})",
    )
    t_assert(
        page.locator(".rm-static-badge").count() == 1
        and "Static" in (page.locator(".rm-static-badge").text_content() or "")
        and "Generated 2026-" in (page.locator(".rm-static-badge").text_content() or ""),
        "view-only HTML header must show Static badge with generation timestamp",
    )

    # Default on fresh load: Open only is active on ALL release bands (including folded past bands)
    only_2120 = page.locator('.rm-col[data-release="2.120"] .rm-col-head button.rm-text')
    only_2130 = page.locator('.rm-col[data-release="2.130"] .rm-col-head button.rm-text')
    only_2110 = page.locator('.rm-col[data-release="2.110"] .rm-col-head button.rm-text')
    t_assert(only_2120.text_content() == "Show all", "Current band 2.120 starts in Open only mode")
    t_assert(only_2130.text_content() == "Show all", "Future band 2.130 starts in Open only mode")
    t_assert(only_2110.text_content() == "Show all", "Folded past band 2.110 also starts in Open only mode")

    # 2. Bug repro: T10 (closed parent) is collapsed by First level default, AND Open only is active -> open child T11 MUST stay visible!
    t11_card = page.locator('.rm-card[data-id="11"]')
    t_assert(
        t11_card.count() == 1 and t11_card.is_visible(),
        "Open child T11 stays visible on fresh load when closed parent T10 is collapsed and Open only is active",
    )
    # Task tile displays assigned owner username, or (none) when unassigned
    t_assert(
        page.locator('.rm-card[data-id="11"] .rm-owner').text_content() == "bob",
        "Assigned task tile T11 displays owner username 'bob'",
    )
    t_assert(
        page.locator('.rm-card[data-id="12"] .rm-owner').text_content() == "(none)",
        "Unassigned task tile T12 displays '(none)'",
    )
    # Clicking Show all reveals T10 with its nest still collapsed (First level default)
    only_2120.click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-nest[data-fold="task:10"].is-closed').count() == 1,
        "First level default collapses T10 same-release subtask nest on fresh load",
    )
    ctx.close()

    # 3. Standalone --edit mode: conduitForm fallback & Edit task URL & drag cancel cleanup
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    # Force fetch to https://phab.example/* to fail (simulating CORS block)
    page.route("https://phab.example/**", lambda route: route.abort())

    def install_edit_hooks():
        page.evaluate(
            """() => {
            window.__submittedForms = [];
            window.__openedUrls = [];
            window.__promptCalled = 0;
            HTMLFormElement.prototype.submit = function () {
                const paramsInput = this.querySelector('input[name="params"]');
                window.__submittedForms.push({
                    action: this.action,
                    params: paramsInput ? JSON.parse(paramsInput.value) : null
                });
            };
            window.open = function (url) {
                window.__openedUrls.push(String(url));
                return null;
            };
            window.prompt = function () {
                window.__promptCalled++;
                return "should never be called";
            };
        }"""
        )

    page.set_content(build_fixture_html(sample_fixture_data(editable=True), editable=True))
    page.wait_for_timeout(150)
    t_assert(len(errors) == 0, f"editable fixture runs with zero page errors (got {errors})")
    t_assert(
        page.locator(".rm-static-badge").count() == 0 and "Static" not in page.title(),
        f"editable standalone HTML must NOT show Static snapshot badge/title (got {page.title()!r})",
    )
    install_edit_hooks()

    # 3a. Edit task URL in standalone mode must include endpoint (not relative /maniphest/...)
    page.locator('.rm-card[data-id="11"]').click(button="right")
    page.locator('#rm-menu button', has_text="Edit task").click()
    page.wait_for_timeout(100)
    opened = page.evaluate("() => window.__openedUrls")
    t_assert(
        len(opened) == 1 and opened[0].startswith("https://phab.example/maniphest/task/edit/11/"),
        f"Edit task in standalone mode uses full endpoint URL (got {opened})",
    )

    # 3b. Release band menu in standalone --edit has Set Fibonacci days and uses styled modal (not window.prompt)
    page.locator('.rm-col[data-release="2.120"] .rm-col-head').click(button="right")
    set_days_btn = page.locator('#rm-menu button', has_text="Set Fibonacci days")
    t_assert(set_days_btn.count() == 1, "Standalone --edit release menu includes Set Fibonacci days")
    set_days_btn.click()
    page.wait_for_timeout(100)
    t_assert(page.locator(".rm-modal").count() == 1, "Set Fibonacci days opens styled .rm-modal in standalone --edit")
    page.locator('.rm-modal select[name="days"]').select_option("34")
    page.locator('.rm-modal button[type="submit"]').click()
    page.wait_for_timeout(200)
    submitted = page.evaluate("() => window.__submittedForms")
    t_assert(
        len(submitted) >= 1 and submitted[-1]["action"].endswith("/api/project.edit"),
        f"Set Fibonacci days submits to project.edit (got {submitted[-1] if submitted else None})",
    )
    if submitted:
        cap_txns = submitted[-1]["params"]["transactions"]
        t_assert(
            any(t.get("type") == "custom.roadmap.capacity" and t.get("value") == 34 for t in cap_txns),
            f"Set Fibonacci days sends custom.roadmap.capacity=34 (got {cap_txns})",
        )
    meta_text = page.locator('.rm-col[data-release="2.120"] .rm-col-meta').text_content()
    t_assert("/ 34 days" in meta_text, f"Column meter updates live to 34 days (got {meta_text!r})")

    # 3c. Task tile Set Fibonacci days in standalone --edit sets TASK days (not release capacity!)
    page.locator('.rm-card[data-id="11"]').click(button="right")
    task_days_btn = page.locator('#rm-menu button', has_text="Set Fibonacci days")
    t_assert(task_days_btn.count() == 1, "Standalone --edit task menu includes Set Fibonacci days")
    task_days_btn.click()
    page.wait_for_timeout(100)
    t_assert(
        "T11" in (page.locator(".rm-modal h2").text_content() or ""),
        "Task Set Fibonacci days modal is titled for T11, not the release band",
    )
    page.locator('.rm-modal select[name="days"]').select_option("8")
    page.locator('.rm-modal button[type="submit"]').click()
    page.wait_for_timeout(200)
    submitted = page.evaluate("() => window.__submittedForms")
    t_assert(
        len(submitted) >= 1 and submitted[-1]["action"].endswith("/api/maniphest.edit"),
        f"Task Set Fibonacci days submits to maniphest.edit (got {submitted[-1] if submitted else None})",
    )
    if submitted:
        td_txns = submitted[-1]["params"]["transactions"]
        t_assert(
            submitted[-1]["params"].get("objectIdentifier") == "PHID-TASK-11"
            and any(t.get("type") == "custom.roadmap.fibonacci" and t.get("value") == 8 for t in td_txns),
            f"Task Set Fibonacci days updates T11 custom.roadmap.fibonacci=8 (got {submitted[-1]['params']})",
        )
    t_assert(
        page.locator('.rm-card[data-id="11"] .rm-days').text_content() == "8d",
        "Task card badge updates live to 8d",
    )

    # 3d. Add task on release band & Add subtask on task tile open Phabricator's full native Create Task form
    page.locator('.rm-col[data-release="2.130"] .rm-col-head').click(button="right")
    page.locator('#rm-menu button', has_text="Add task").click()
    page.wait_for_timeout(100)
    opened = page.evaluate("() => window.__openedUrls")
    t_assert(
        opened[-1] == "https://phab.example/maniphest/task/edit/form/default/?parent=1&status=open&projects=PHID-PROJ-2130",
        f"Release band Add task opens native Phabricator create form with root parent & band release (got {opened[-1]})",
    )

    page.locator('.rm-card[data-id="11"]').click(button="right")
    page.locator('#rm-menu button', has_text="Add subtask").click()
    page.wait_for_timeout(100)
    opened = page.evaluate("() => window.__openedUrls")
    t_assert(
        opened[-1] == "https://phab.example/maniphest/task/edit/form/default/?parent=11&status=open&projects=PHID-PROJ-2120",
        f"Task tile Add subtask opens native Phabricator create form with task as parent & its release (got {opened[-1]})",
    )
    t_assert(page.evaluate("() => window.__promptCalled") == 0, "window.prompt is never called in standalone --edit")

    # 3e. Close task fallback to conduitForm must send status=resolved, NOT createTransactions!
    page.locator('.rm-card[data-id="11"]').click(button="right")
    page.locator('#rm-menu button', has_text="Close").first.click()
    page.wait_for_timeout(300)
    submitted = page.evaluate("() => window.__submittedForms")
    t_assert(len(submitted) >= 1, f"conduitForm fallback triggered on fetch failure (got {len(submitted)})")
    if submitted:
        txns = submitted[-1]["params"]["transactions"]
        has_resolved = any(t.get("type") == "status" and t.get("value") == "resolved" for t in txns)
        has_bad_title = any(t.get("type") == "title" for t in txns)
        has_bad_desc = any(t.get("type") == "description" for t in txns)
        t_assert(
            has_resolved and not has_bad_title and not has_bad_desc,
            f"conduitForm close must send status=resolved only (got {txns})",
        )

    # 3f. Same-release drag (reparenting T11 to main level of its OWN release 2.120) must NOT strip 2.120 tag!
    page.evaluate(
        """() => {
        window.__submittedForms = [];
        // Show all in 2.120 so T10 is visible, then drag T11 onto main level of 2.120
        document.querySelector('.rm-col[data-release="2.120"] .rm-col-head button.rm-text').click();
    }"""
    )
    page.wait_for_timeout(120)
    # Unfold T10 so T11 is visible under T10, then drag T11 to empty space in 2.120 (root parent, same release 2.120)
    page.locator('.rm-card[data-id="10"] button[data-fold="task:10"]').click()
    page.wait_for_timeout(420)
    page.evaluate(
        """() => {
        const src = document.querySelector('.rm-card[data-id="11"]');
        const col = document.querySelector('.rm-col[data-release="2.120"]');
        const stack = col.querySelector('.rm-cards');
        const dt = new DataTransfer();
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
        const r = stack.getBoundingClientRect();
        stack.dispatchEvent(new DragEvent('dragover', {
            bubbles: true, cancelable: true, dataTransfer: dt,
            clientX: r.left + 10, clientY: r.bottom + 40
        }));
        stack.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }"""
    )
    page.wait_for_timeout(250)
    submitted = page.evaluate("() => window.__submittedForms")
    t_assert(len(submitted) >= 1, "Same-release drag submits maniphest.edit")
    if submitted:
        drag_txns = submitted[-1]["params"]["transactions"]
        has_proj_remove = any(t.get("type") == "projects.remove" for t in drag_txns)
        has_proj_add = any(t.get("type") == "projects.add" for t in drag_txns)
        has_parents_set = any(t.get("type") == "parents.set" and t.get("value") == ["PHID-TASK-1"] for t in drag_txns)
        t_assert(
            has_parents_set and not has_proj_remove and not has_proj_add,
            f"Same-release drag must ONLY change parent and NOT remove/re-add the same release tag (got {drag_txns})",
        )

    # 3g. Subtask placeholder only on tile hover; gap right below tile lands flush-left at top level (parent = root)
    page.reload()
    page.set_content(build_fixture_html(sample_fixture_data(editable=True), editable=True))
    page.wait_for_timeout(150)
    install_edit_hooks()
    indent_check = page.evaluate(
        """() => {
        window.__submittedForms = [];
        const src = document.querySelector('.rm-card[data-id="11"]');
        const dst = document.querySelector('.rm-card[data-id="12"]');
        const col = document.querySelector('.rm-col[data-release="2.130"]');
        const stack = col.querySelector('.rm-cards');
        const dt = new DataTransfer();
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 120, clientY: 160 }));
        const dr = dst.getBoundingClientRect();
        dst.dispatchEvent(new DragEvent('dragover', {
            bubbles: true, cancelable: true, dataTransfer: dt,
            clientX: dr.left + 10, clientY: dr.top + 10
        }));
        const subLeft = document.querySelector('.rm-placeholder').getBoundingClientRect().left;
        // Hover only 6px below T12 on .rm-cards (gap between tiles): must be flush-left top-level, NOT subtask of T12
        stack.dispatchEvent(new DragEvent('dragover', {
            bubbles: true, cancelable: true, dataTransfer: dt,
            clientX: dr.left + 10, clientY: dr.bottom + 6
        }));
        const gapLeft = document.querySelector('.rm-placeholder').getBoundingClientRect().left;
        stack.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        return { dstLeft: Math.round(dr.left), subLeft: Math.round(subLeft), gapLeft: Math.round(gapLeft) };
    }"""
    )
    page.wait_for_timeout(200)
    t_assert(
        indent_check["subLeft"] >= indent_check["dstLeft"] + 30
        and abs(indent_check["gapLeft"] - indent_check["dstLeft"]) <= 2,
        f"Subtask placeholder must indent only on tile hover and stay flush-left in gap below tile (got {indent_check})",
    )
    submitted = page.evaluate("() => window.__submittedForms")
    t_assert(len(submitted) >= 1, "Drop in gap between tiles submits maniphest.edit")
    if submitted:
        gap_txns = submitted[-1]["params"]["transactions"]
        has_root_parent = any(t.get("type") == "parents.set" and t.get("value") == ["PHID-TASK-1"] for t in gap_txns)
        has_2130 = any(t.get("type") == "projects.add" and t.get("value") == ["PHID-PROJ-2130"] for t in gap_txns)
        t_assert(
            has_root_parent and has_2130,
            f"Drop between tiles must reparent to roadmap root T1 (not T12 or cross-release T10) in 2.130 (got {gap_txns})",
        )

    # 3h. Drag-and-drop cancel must NOT leave collapsed nest stuck open
    page.reload()
    page.set_content(build_fixture_html(sample_fixture_data(editable=True), editable=True))
    page.wait_for_timeout(150)
    # Show all in 2.120 so closed T10 (whose nest starts closed by First level default) is visible
    page.locator('.rm-col[data-release="2.120"] .rm-col-head button.rm-text').click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-nest[data-fold="task:10"].is-closed').count() == 1,
        "T10 nest starts closed before drag",
    )
    # Simulate drag of T12 over T10, then dragend (cancel without drop)
    page.evaluate(
        """() => {
        const src = document.querySelector('.rm-card[data-id="12"]');
        const dst = document.querySelector('.rm-card[data-id="10"]');
        const dt = new DataTransfer();
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
        const r = dst.getBoundingClientRect();
        dst.dispatchEvent(new DragEvent('dragover', {
            bubbles: true, cancelable: true, dataTransfer: dt,
            clientX: r.left + 10, clientY: r.top + 10
        }));
        src.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }"""
    )
    page.wait_for_timeout(100)
    nest_closed_after = page.locator('.rm-nest[data-fold="task:10"].is-closed').count() == 1
    t_assert(nest_closed_after, "Cancelled drag must restore collapsed nest back to is-closed")

    # 3i. Floating cursor hint follows drag; Right-click and Ctrl cancel drag without submitting or opening menu
    page.reload()
    page.set_content(build_fixture_html(sample_fixture_data(editable=True), editable=True))
    page.wait_for_timeout(150)
    install_edit_hooks()
    cancel_check = page.evaluate(
        """() => {
        window.__submittedForms = [];
        const src = document.querySelector('.rm-card[data-id="11"]');
        const dst = document.querySelector('.rm-card[data-id="12"]');
        const dr = dst.getBoundingClientRect();
        const dt = new DataTransfer();

        // Start drag and hover T12: hint must be visible and follow cursor
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 100, clientY: 140 }));
        dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: dr.left + 20, clientY: dr.top + 20 }));
        const hint = document.querySelector('.rm-drag-hint');
        const hintText = hint ? hint.textContent : '';
        const hintVisible = !!hint && getComputedStyle(hint).display !== 'none';
        const hintLeft1 = hint ? parseInt(hint.style.left, 10) : 0;
        dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: dr.left + 80, clientY: dr.top + 30 }));
        const hintLeft2 = hint ? parseInt(hint.style.left, 10) : 0;

        // Right-click during drag (buttons: 2 + contextmenu): cancels drag, clears placeholder, suppresses menu
        dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, buttons: 2, clientX: dr.left + 80, clientY: dr.top + 30 }));
        dst.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: dr.left + 80, clientY: dr.top + 30 }));
        const phAfterRight = !!document.querySelector('.rm-placeholder');
        const hintAfterRight = hint ? hint.textContent : '';
        const menuHiddenAfterRight = document.getElementById('rm-menu').hidden;
        dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        src.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
        const formsAfterRight = window.__submittedForms.length;
        const hintHiddenAfterEnd = !!hint && getComputedStyle(hint).display === 'none';

        // Ctrl during drag: also cancels drag cleanly without submitting on drop
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 100, clientY: 140 }));
        dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: dr.left + 20, clientY: dr.top + 20 }));
        dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, ctrlKey: true, clientX: dr.left + 20, clientY: dr.top + 20 }));
        const phAfterCtrl = !!document.querySelector('.rm-placeholder');
        const hintAfterCtrl = hint ? hint.textContent : '';
        dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        src.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
        const formsAfterCtrl = window.__submittedForms.length;

        return {
            hintVisible, hintText, hintMoved: hintLeft2 > hintLeft1,
            phAfterRight, hintAfterRight, menuHiddenAfterRight, formsAfterRight, hintHiddenAfterEnd,
            phAfterCtrl, hintAfterCtrl, formsAfterCtrl
        };
    }"""
    )
    t_assert(
        cancel_check["hintVisible"]
        and "Right-click" in cancel_check["hintText"]
        and "Ctrl" in cancel_check["hintText"]
        and cancel_check["hintMoved"],
        f"Drag hint must appear, mention Right-click & Ctrl, and follow cursor (got {cancel_check})",
    )
    t_assert(
        not cancel_check["phAfterRight"]
        and cancel_check["hintAfterRight"] == "Drag cancelled"
        and cancel_check["menuHiddenAfterRight"]
        and cancel_check["formsAfterRight"] == 0
        and cancel_check["hintHiddenAfterEnd"],
        f"Right-click while dragging must cancel cleanly without opening menu or submitting (got {cancel_check})",
    )
    t_assert(
        not cancel_check["phAfterCtrl"]
        and cancel_check["hintAfterCtrl"] == "Drag cancelled"
        and cancel_check["formsAfterCtrl"] == 0,
        f"Ctrl while dragging must cancel cleanly without submitting (got {cancel_check})",
    )

    # 3j. Dropping a tile under a folded parent unfolds all the way to the dropped tile,
    #     first subtask has a 12px gap below its parent (not glued),
    #     and clicking a breadcrumb to a closed task disables Open-only, unfolds, scrolls, and flashes it.
    data_3j = sample_fixture_data(editable=True)
    # Make T12 (2.130, open) have cross-release parent T10 (2.120, closed) and cross-release child T13 (2.110, closed)
    for t in data_3j["tasks"]:
        if t["id"] == 10:
            t["subtaskIds"] = [11, 12]
        elif t["id"] == 12:
            t["parentIds"] = [10]
            t["subtaskIds"] = [13]
        elif t["id"] == 13:
            t["parentIds"] = [12]
    page.reload()
    page.set_content(build_fixture_html(data_3j, editable=True))
    page.wait_for_timeout(150)
    install_edit_hooks()

    # 3j-1: Clicking breadcrumb T10 (closed, in 2.120 with Open only active) from T12 switches 2.120 to Show all & flashes T10
    t_assert(
        page.locator('.rm-card[data-id="10"]').count() == 0,
        "Closed T10 starts hidden in 2.120 under Open-only filter",
    )
    page.locator('.rm-card[data-id="12"] .rm-crumb button', has_text="T10").click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-card[data-id="10"]').count() == 1
        and page.locator('.rm-col[data-release="2.120"] .rm-col-head button.rm-text').text_content() == "Open only"
        and "rm-flash" in (page.locator('.rm-card[data-id="10"]').get_attribute("class") or ""),
        "Clicking breadcrumb to closed T10 must switch 2.120 to Show all, show T10, and flash it",
    )

    # 3j-2: Clicking breadcrumb T13 (closed, in FOLDED past release 2.110 with Open only active) unfolds 2.110, shows T13, and flashes it
    page.locator('.rm-card[data-id="12"] .rm-crumb button', has_text="T13").click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-card[data-id="13"]').count() == 1
        and page.locator('.rm-col[data-release="2.110"].is-folded').count() == 0
        and page.locator('.rm-col[data-release="2.110"] .rm-col-head button.rm-text').text_content() == "Open only"
        and "rm-flash" in (page.locator('.rm-card[data-id="13"]').get_attribute("class") or ""),
        "Clicking breadcrumb to closed T13 in folded 2.110 must unfold 2.110, switch to Show all, show T13, and flash it",
    )

    # 3j-3: Drag T12 onto FOLDED T10 -> T10 must unfold all the way to T12, and first subtask must have gap below parent
    t_assert(
        page.locator('.rm-nest[data-fold="task:10"].is-closed').count() == 1,
        "T10 starts folded before dropping T12 under it",
    )
    page.evaluate(
        """() => {
        const src = document.querySelector('.rm-card[data-id="12"]');
        const dst = document.querySelector('.rm-card[data-id="10"]');
        const r = dst.getBoundingClientRect();
        const dt = new DataTransfer();
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 500, clientY: 200 }));
        dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + 20 }));
        dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }"""
    )
    page.wait_for_timeout(150)
    gap_check = page.evaluate(
        """() => {
        const parent = document.querySelector('.rm-card[data-id="10"]');
        const nest = document.querySelector('.rm-nest[data-fold="task:10"]');
        const firstKid = nest ? nest.querySelector('.rm-card') : null;
        const dropped = document.querySelector('.rm-nest[data-fold="task:10"] .rm-card[data-id="12"]');
        return {
            nestClosed: nest ? nest.classList.contains('is-closed') : true,
            droppedInNest: !!dropped,
            droppedFlash: dropped ? dropped.classList.contains('rm-flash') : false,
            gap: (parent && firstKid) ? Math.round(firstKid.getBoundingClientRect().top - parent.getBoundingClientRect().bottom) : -1
        };
    }"""
    )
    t_assert(
        not gap_check["nestClosed"] and gap_check["droppedInNest"] and gap_check["droppedFlash"],
        f"Dropping T12 under folded T10 must unfold T10 all the way to T12 and flash it (got {gap_check})",
    )
    t_assert(
        gap_check["gap"] >= 10,
        f"First subtask tile must have a visible gap below its parent tile, not glued (got {gap_check})",
    )

    # 3k. Standalone fullscreen: #rm-fullscreen stays hidden, and Set Fibonacci days modal renders INSIDE fullscreen #rm-app
    t_assert(
        page.locator("#rm-fullscreen").is_hidden(),
        "Standalone HTML must keep #rm-fullscreen hidden (single fullscreen button via #rm-enlarge)",
    )
    page.locator("#rm-enlarge").click()
    page.wait_for_timeout(200)
    page.locator('.rm-card[data-id="11"]').click(button="right")
    page.locator('#rm-menu button', has_text="Set Fibonacci days").click()
    page.wait_for_timeout(150)
    fs_modal_check = page.evaluate(
        """() => {
        const fs = document.fullscreenElement;
        const backdrop = document.querySelector('.rm-modal-backdrop');
        const box = document.querySelector('.rm-modal');
        const r = box ? box.getBoundingClientRect() : null;
        const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
        return {
            fsId: fs ? fs.id : null,
            isInsideFs: !!(fs && backdrop && fs.contains(backdrop)),
            hitInsideModal: !!(box && hit && box.contains(hit))
        };
    }"""
    )
    t_assert(
        fs_modal_check["fsId"] == "rm-app"
        and fs_modal_check["isInsideFs"]
        and fs_modal_check["hitInsideModal"],
        f"Set Fibonacci days modal must be mounted inside #rm-app and interactive in standalone fullscreen (got {fs_modal_check})",
    )
    page.locator(".rm-modal button", has_text="Cancel").click()
    page.evaluate("() => document.exitFullscreen && document.exitFullscreen()")
    page.wait_for_timeout(150)

    # 3l. v2.0 Productivity features: health progress, search/filter auto-unfold, inline Fibonacci popover,
    #     compact density, backward dependency detection (crimson dashed wire + badge + drag guardrail), and + Add task footer.
    data_v2 = sample_fixture_data(editable=True)
    # Create a real Phabricator backward dependency:
    # T12 (parent, 2.120, open) is blocked by open subtask T14 scheduled LATER in 2.130 (unestimated!).
    # Also add a CLOSED subtask T16 in 2.110 (and another closed subtask T17 in 2.130) to prove:
    # - Subtask in earlier release (2.110 -> 2.120) is FORWARD (not a risk), and
    # - Closed subtasks NEVER trigger Back dep alarms!
    # Also push 2.130 over capacity (capacity 13; add an open 21d task in 2.130 -> +8d over!)
    for t in data_v2["tasks"]:
        if t["id"] == 12:
            t["releases"] = ["2.120"]
            t["fibonacci"] = 5
            t["subtaskIds"] = [14, 16, 17]
    data_v2["tasks"].extend([
        {
            "id": 14, "phid": "PHID-TASK-14", "monogram": "T14", "title": "Inverted Unestimated Blocker",
            "status": "progress", "statusName": "In Progress", "closed": False, "owner": None,
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": None, "hasRoadmap": False,
            "releases": ["2.130"], "subtaskIds": [], "parentIds": [12],
            "uri": "https://phab.example/T14", "isRoot": False, "locked": False,
        },
        {
            "id": 16, "phid": "PHID-TASK-16", "monogram": "T16", "title": "Earlier Shipped Blocker",
            "status": "resolved", "statusName": "Resolved", "closed": True, "owner": "alice",
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": 2, "hasRoadmap": False,
            "releases": ["2.110"], "subtaskIds": [], "parentIds": [12],
            "uri": "https://phab.example/T16", "isRoot": False, "locked": False,
        },
        {
            "id": 17, "phid": "PHID-TASK-17", "monogram": "T17", "title": "Closed Later Subtask",
            "status": "resolved", "statusName": "Resolved", "closed": True, "owner": "alice",
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": None, "hasRoadmap": False,
            "releases": ["2.130"], "subtaskIds": [], "parentIds": [12],
            "uri": "https://phab.example/T17", "isRoot": False, "locked": False,
        },
        {
            "id": 18, "phid": "PHID-TASK-18", "monogram": "T18", "title": "Heavy 2130 Feature",
            "status": "open", "statusName": "Open", "closed": False, "owner": "bob",
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": 21, "hasRoadmap": False,
            "releases": ["2.130"], "subtaskIds": [], "parentIds": [1],
            "uri": "https://phab.example/T18", "isRoot": False, "locked": False,
        },
    ])
    for t in data_v2["tasks"]:
        if t["id"] == 1:
            t["subtaskIds"].append(18)
    # Also add an open spillover risk task inside folded past release 2.110 (35 days stale!)
    data_v2["tasks"].append({
        "id": 15, "phid": "PHID-TASK-15", "monogram": "T15", "title": "Past Release Spillover",
        "status": "open", "statusName": "Open", "closed": False, "owner": "alice",
        "priority": "High", "priorityValue": 80, "points": None, "due": None,
        "dueEpoch": None, "dateModified": int(time.time()) - 35 * 86400, "fibonacci": 2, "hasRoadmap": False,
        "releases": ["2.110"], "subtaskIds": [], "parentIds": [1],
        "uri": "https://phab.example/T15", "isRoot": False, "locked": False,
    })
    page.reload()
    page.set_content(build_fixture_html(data_v2, editable=True))
    page.wait_for_timeout(200)
    install_edit_hooks()

    # Health bar, over-capacity (+8d over), unestimated pill, subtree rollup, In Progress pill, and backward dep alarm!
    t_assert(
        "done" in (page.locator("#rm-health").text_content() or "")
        and page.locator("#rm-health .rm-risk-pill").count() == 1,
        "Executive header shows roadmap progress and clickable risk pill",
    )
    t_assert(
        "+8d over" in (page.locator('.rm-col[data-release="2.130"] .rm-over-tag').text_content() or ""),
        "Over-capacity release band 2.130 shows +8d over warning",
    )
    t_assert(
        page.locator('.rm-col[data-release="2.130"] .rm-meta-pill', has_text="1 unest.").count() == 1,
        "Release band 2.130 shows clickable 1 unest. pill",
    )
    t_assert(
        page.locator('.rm-card[data-id="12"] .rm-subprog').count() == 1,
        "Parent card T12 shows subtree progress rollup",
    )
    t_assert(
        page.locator('.rm-card[data-id="14"] .rm-status-progress').count() == 1,
        "In-progress task T14 shows In Progress status pill",
    )
    t_assert(
        page.locator('.rm-card[data-id="14"] .rm-back-badge').count() == 1
        and page.locator('.rm-card[data-id="12"] .rm-back-badge').count() == 1
        and page.locator('.rm-card[data-id="16"] .rm-back-badge').count() == 0
        and page.locator('.rm-card[data-id="17"] .rm-back-badge').count() == 0
        and page.locator('#rm-wires path[data-wrong="1"][data-from="14"][data-to="12"]').count() == 1,
        "Backward dependency flags open blocker T14 (2.130) -> parent T12 (2.120) with crimson wire and ignores closed tasks",
    )

    # Search filter dims non-matches and Clear resets
    page.locator("#rm-search").fill("Inverted")
    page.wait_for_timeout(120)
    t_assert(
        page.locator('.rm-card[data-id="14"].is-match').count() == 1
        and page.locator('.rm-card[data-id="12"].is-dim').count() == 1,
        "Quick search highlights matching card and dims non-matching cards",
    )
    page.locator("#rm-filter-clear").click()
    page.wait_for_timeout(120)
    t_assert(page.locator(".rm-card.is-dim").count() == 0, "Clear filter removes dimming")

    # Risks filter auto-unfolds folded past release 2.110 to reveal spillover risk T15, and Clear re-folds 2.110
    t_assert(
        page.locator('.rm-col[data-release="2.110"].is-folded').count() == 1,
        "Past release 2.110 starts folded before Risks filter",
    )
    page.locator("#rm-chip-risks").click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-col[data-release="2.110"].is-folded').count() == 0
        and page.locator('.rm-col[data-release="2.110"] .rm-col-nest.is-closed').count() == 0
        and page.locator('.rm-card[data-id="15"].is-match').count() == 1,
        "Risks filter must auto-unfold folded past release 2.110 and highlight spillover risk T15",
    )
    page.locator("#rm-filter-clear").click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-col[data-release="2.110"].is-folded').count() == 1,
        "Clearing Risks filter must re-fold past release 2.110 automatically",
    )

    # Stale / aging task indicator (T15 untouched 35d): chip auto-unfolds 2.110, badge shows 35d, panel shows Last updated
    t_assert(
        "Stale (1)" in (page.locator("#rm-chip-stale").text_content() or ""),
        "Stale filter chip shows count of stale open tasks (14+ days)",
    )
    page.locator("#rm-chip-stale").click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-col[data-release="2.110"].is-folded').count() == 0
        and page.locator('.rm-card[data-id="15"].is-match .rm-stale-badge.is-old').count() == 1,
        "Stale filter auto-unfolds 2.110 and displays aged 30+d stale badge on T15",
    )
    page.locator('.rm-card[data-id="15"] .rm-more').click()
    page.wait_for_timeout(100)
    t_assert(
        "Last updated" in (page.locator("#rm-panel").text_content() or "")
        and "35 days ago" in (page.locator("#rm-panel").text_content() or ""),
        "Details panel displays Last updated timestamp and age in days",
    )
    page.locator("#rm-panel button", has_text="Close").click()
    page.locator("#rm-filter-clear").click()
    page.wait_for_timeout(150)

    # Owner Workload Breakdown drawer: opens via #rm-workload, shows owners & unassigned, 1-click filters board
    page.locator("#rm-workload").click()
    page.wait_for_timeout(120)
    wl_txt = page.locator("#rm-workload-drawer").text_content() or ""
    t_assert(
        page.locator("#rm-workload-drawer").is_visible()
        and "(unassigned)" in wl_txt
        and "@alice" in wl_txt,
        f"Workload drawer opens and lists assigned and unassigned owners (got {wl_txt[:120]!r})",
    )
    page.locator('#rm-workload-drawer tr[data-owner="__none__"] .rm-wl-owner').click()
    page.wait_for_timeout(120)
    t_assert(
        page.locator('.rm-card[data-id="14"].is-match').count() == 1
        and page.locator('.rm-card[data-id="12"].is-match').count() == 1
        and page.locator('.rm-card[data-id="11"].is-dim').count() == 1,
        "Clicking (unassigned) in Workload drawer filters board to unassigned tasks",
    )
    page.locator('#rm-workload-drawer tr[data-owner="__none__"] .rm-wl-owner').click()
    page.locator("#rm-workload").click()
    page.wait_for_timeout(120)
    t_assert(page.locator("#rm-workload-drawer").is_hidden(), "Clicking Workload button again closes drawer")

    # 1-Click Carry Over Spillover on past release 2.110 -> moves T15 to current release 2.120
    page.locator('.rm-col[data-release="2.110"] .rm-col-head .rm-chev').click()
    page.wait_for_timeout(150)
    carry_pill = page.locator('.rm-col[data-release="2.110"] .rm-carry-pill')
    t_assert(
        carry_pill.count() == 1 and "Move 1 to 2.120" in (carry_pill.text_content() or ""),
        "Past release 2.110 with 1 open task displays Move 1 to 2.120 carryover pill",
    )
    page.locator('.rm-col[data-release="2.110"] .rm-col-head').click(button="right")
    page.wait_for_timeout(100)
    t_assert(
        page.locator('#rm-menu button', has_text="Move 1 open task to 2.120").count() == 1,
        "Past release 2.110 context menu offers Move 1 open task to 2.120",
    )
    page.locator('#rm-menu button', has_text="Move 1 open task to 2.120").click()
    page.wait_for_timeout(200)
    t_assert(
        page.locator('.rm-col[data-release="2.120"] .rm-card[data-id="15"]').count() == 1
        and page.locator('.rm-col[data-release="2.110"] .rm-carry-pill').count() == 0,
        "Carryover action moves T15 from 2.110 to 2.120 and clears spillover button on 2.110",
    )

    # Inline 2-click Fibonacci estimator on unestimated T14 (+d -> 8)
    page.locator('.rm-card[data-id="14"] .rm-days-add').click()
    page.wait_for_timeout(100)
    page.locator('.rm-fib-pop button', has_text="8").click()
    page.wait_for_timeout(200)
    t_assert(
        page.locator('.rm-card[data-id="14"] .rm-days').text_content() == "8d",
        "Inline 2-click Fibonacci popover sets T14 to 8d",
    )

    # Real-time backward-dependency drag guardrail: dragging T12 (blocked by open T14 in 2.130) into 2.120 warns
    guardrail = page.evaluate(
        """() => {
        const src = document.querySelector('.rm-card[data-id="12"]');
        const col = document.querySelector('.rm-col[data-release="2.120"]');
        const stack = col.querySelector('.rm-cards');
        const sr = stack.getBoundingClientRect();
        const dt = new DataTransfer();
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 400, clientY: 200 }));
        stack.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sr.left + 20, clientY: sr.bottom - 10 }));
        const phWarn = document.querySelector('.rm-placeholder').classList.contains('is-warn');
        const hint = document.querySelector('.rm-drag-hint');
        const hintWarn = hint ? hint.classList.contains('is-warn') : false;
        const hintText = hint ? hint.textContent : '';
        src.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
        return { phWarn, hintWarn, hintText };
    }"""
    )
    t_assert(
        guardrail["phWarn"] and guardrail["hintWarn"] and "Earlier than blocker T14" in guardrail["hintText"],
        f"Dragging task into a release earlier than its open blocker must warn in placeholder and hint (got {guardrail})",
    )

    # Drag placeholder indicators: top-level concentric circle + label vs subtask anchor dot + SVG arrow + parent highlight
    drop_visuals = page.evaluate(
        """() => {
        const src = document.querySelector('.rm-card[data-id="12"]');
        const target = document.querySelector('.rm-card[data-id="11"]');
        const col2120 = document.querySelector('.rm-col[data-release="2.120"]');
        const stack = col2120.querySelector('.rm-cards');
        const tr = target.getBoundingClientRect();
        const sr = stack.getBoundingClientRect();
        const dt = new DataTransfer();
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 500, clientY: 200 }));

        // Hover over target card T11 -> subtask drop
        target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: tr.left + 30, clientY: tr.top + 20 }));
        const subGlyph = !!document.querySelector('.rm-placeholder .rm-ph-sub');
        const subLabel = (document.querySelector('.rm-placeholder .rm-ph-label') || {}).textContent || '';
        const wireParent = (document.querySelector('#rm-drop-wire path.rm-drop-path') || { getAttribute: () => '' }).getAttribute('data-parent');
        const parentRing = target.classList.contains('rm-drop-parent');

        // Hover over stack open space -> top-level drop
        stack.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sr.left + 10, clientY: sr.bottom - 5 }));
        const rootGlyph = !!document.querySelector('.rm-placeholder .rm-ph-root');
        const rootLabel = (document.querySelector('.rm-placeholder .rm-ph-label') || {}).textContent || '';
        const wireCleared = !document.querySelector('#rm-drop-wire');
        const ringCleared = !target.classList.contains('rm-drop-parent');

        src.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
        return { subGlyph, subLabel, wireParent, parentRing, rootGlyph, rootLabel, wireCleared, ringCleared };
    }"""
    )
    t_assert(
        drop_visuals["subGlyph"]
        and "Subtask of T11" in drop_visuals["subLabel"]
        and drop_visuals["wireParent"] == "11"
        and drop_visuals["parentRing"]
        and drop_visuals["rootGlyph"]
        and "Top level" in drop_visuals["rootLabel"]
        and drop_visuals["wireCleared"]
        and drop_visuals["ringCleared"],
        f"Drag placeholder must show subtask arrow/parent highlight vs top-level indicator and clear cleanly (got {drop_visuals})",
    )

    # Shift + Drag subtree move: live toggle mid-drag (stacked 3-card placeholder + pill) and moves ONLY same-release open descendants
    data_sub = sample_fixture_data(editable=True)
    data_sub["releases"].append({"name": "2.140", "phid": "PHID-PROJ-2140", "capacity": 13})
    data_sub["tasks"].extend([
        {
            "id": 20, "phid": "PHID-TASK-20", "monogram": "T20", "title": "Subtree Root 2130",
            "status": "open", "statusName": "Open", "closed": False, "owner": "alice",
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": 3, "hasRoadmap": False,
            "releases": ["2.130"], "subtaskIds": [21, 23, 24], "parentIds": [1],
            "uri": "https://phab.example/T20", "isRoot": False, "locked": False,
        },
        {
            "id": 21, "phid": "PHID-TASK-21", "monogram": "T21", "title": "Open Child 2130",
            "status": "open", "statusName": "Open", "closed": False, "owner": "alice",
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": 2, "hasRoadmap": False,
            "releases": ["2.130"], "subtaskIds": [22], "parentIds": [20],
            "uri": "https://phab.example/T21", "isRoot": False, "locked": False,
        },
        {
            "id": 22, "phid": "PHID-TASK-22", "monogram": "T22", "title": "Open Grandchild 2130",
            "status": "open", "statusName": "Open", "closed": False, "owner": "alice",
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": 1, "hasRoadmap": False,
            "releases": ["2.130"], "subtaskIds": [], "parentIds": [21],
            "uri": "https://phab.example/T22", "isRoot": False, "locked": False,
        },
        {
            "id": 23, "phid": "PHID-TASK-23", "monogram": "T23", "title": "Closed Child 2130",
            "status": "resolved", "statusName": "Resolved", "closed": True, "owner": "alice",
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": 1, "hasRoadmap": False,
            "releases": ["2.130"], "subtaskIds": [], "parentIds": [20],
            "uri": "https://phab.example/T23", "isRoot": False, "locked": False,
        },
        {
            "id": 24, "phid": "PHID-TASK-24", "monogram": "T24", "title": "Earlier Blocker Child 2110",
            "status": "open", "statusName": "Open", "closed": False, "owner": "bob",
            "priority": "Normal", "priorityValue": 50, "points": None, "due": None,
            "dueEpoch": None, "fibonacci": 2, "hasRoadmap": False,
            "releases": ["2.110"], "subtaskIds": [], "parentIds": [20],
            "uri": "https://phab.example/T24", "isRoot": False, "locked": False,
        },
    ])
    for t in data_sub["tasks"]:
        if t["id"] == 1:
            t["subtaskIds"].append(20)
    page.reload()
    page.set_content(build_fixture_html(data_sub, editable=True))
    page.wait_for_timeout(150)
    install_edit_hooks()

    shift_check = page.evaluate(
        """() => {
        const src = document.querySelector('.rm-card[data-id="20"]');
        const col2120 = document.querySelector('.rm-col[data-release="2.120"]');
        const stack = col2120.querySelector('.rm-cards');
        const sr = stack.getBoundingClientRect();
        const dt = new DataTransfer();

        // Start drag WITHOUT Shift into earlier release 2.120 -> warns for open blocker T21 still in 2.130, no stacked placeholder
        src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 400, clientY: 200, shiftKey: false }));
        stack.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sr.left + 15, clientY: sr.bottom - 5, shiftKey: false }));
        const phBefore = document.querySelector('.rm-placeholder');
        const beforeStacked = phBefore.classList.contains('is-subtree');
        const beforeWarn = phBefore.classList.contains('is-warn');
        const hintBefore = (document.querySelector('.rm-drag-hint') || {}).textContent || '';

        // Press Shift MID-DRAG (without moving mouse!) -> stacked 3-layer placeholder appears and warning clears!
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true, bubbles: true }));
        const afterStacked = phBefore.classList.contains('is-subtree');
        const afterWarn = phBefore.classList.contains('is-warn');
        const hasStacks = !!phBefore.querySelector('.rm-ph-stack-1') && !!phBefore.querySelector('.rm-ph-stack-2');
        const subBadge = (phBefore.querySelector('.rm-ph-subcount') || {}).textContent || '';
        const hintAfter = (document.querySelector('.rm-drag-hint') || {}).textContent || '';

        // Release Shift mid-drag -> reverts back to single task
        document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', shiftKey: false, bubbles: true }));
        const reverted = !phBefore.classList.contains('is-subtree');

        // Re-engage Shift and DROP into 2.120
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true, bubbles: true }));
        stack.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, shiftKey: true }));
        return { beforeStacked, beforeWarn, hintBefore, afterStacked, afterWarn, hasStacks, subBadge, hintAfter, reverted };
    }"""
    )
    page.wait_for_timeout(150)
    t_assert(
        not shift_check["beforeStacked"]
        and shift_check["beforeWarn"]
        and "Hold Shift" in shift_check["hintBefore"]
        and shift_check["afterStacked"]
        and not shift_check["afterWarn"]
        and shift_check["hasStacks"]
        and "+2 open subtasks" in shift_check["subBadge"]
        and "Moving subtree" in shift_check["hintAfter"]
        and shift_check["reverted"],
        f"Live Shift toggle mid-drag must show 3-layer stacked placeholder, clear moving-child warning, and revert on release (got {shift_check})",
    )
    # Unfold T20/T21 and Show all on 2.130 + unfold 2.110 to verify exact post-drop releases
    page.locator("#rm-unfold").click()
    page.wait_for_timeout(420)
    btn2130 = page.locator('.rm-col[data-release="2.130"] .rm-col-head .rm-text')
    if btn2130.text_content().strip() == "Show all":
        btn2130.click()
        page.wait_for_timeout(120)
    t_assert(
        page.locator('.rm-col[data-release="2.120"] .rm-card[data-id="20"]').count() == 1
        and page.locator('.rm-col[data-release="2.120"] .rm-card[data-id="21"]').count() == 1
        and page.locator('.rm-col[data-release="2.120"] .rm-card[data-id="22"]').count() == 1
        and page.locator('.rm-col[data-release="2.130"] .rm-card[data-id="23"]').count() == 1
        and page.locator('.rm-col[data-release="2.110"] .rm-card[data-id="24"]').count() == 1,
        "Shift+Drop must move T20 + open same-release descendants T21 & T22 to 2.120 while leaving closed T23 in 2.130 and T24 in 2.110",
    )

    # Real browser Shift-FIRST drag (hold Shift BEFORE mousedown -> move -> mouseup into 2.130) works despite Blink's native dragstart suppression!
    card20_box = page.locator('.rm-col[data-release="2.120"] .rm-card[data-id="20"]').bounding_box()
    col2130_box = page.locator('.rm-col[data-release="2.130"] .rm-cards').bounding_box()
    page.keyboard.down("Shift")
    page.mouse.move(card20_box["x"] + 90, card20_box["y"] + 30)
    page.mouse.down()
    page.mouse.move(col2130_box["x"] + 25, col2130_box["y"] + col2130_box["height"] - 8, steps=8)
    page.wait_for_timeout(120)
    shift_first_mid = page.evaluate(
        """() => ({
        ghost: !!document.querySelector('.rm-drag-ghost'),
        stacked: !!document.querySelector('.rm-placeholder.is-subtree'),
        badge: (document.querySelector('.rm-placeholder .rm-ph-subcount') || {}).textContent || ''
    })"""
    )
    page.mouse.up()
    page.keyboard.up("Shift")
    page.wait_for_timeout(180)
    t_assert(
        shift_first_mid["ghost"]
        and shift_first_mid["stacked"]
        and "+2 open subtasks" in shift_first_mid["badge"]
        and page.locator('.rm-col[data-release="2.130"] .rm-card[data-id="20"]').count() == 1
        and page.locator('.rm-col[data-release="2.130"] .rm-card[data-id="21"]').count() == 1
        and page.locator('.rm-col[data-release="2.130"] .rm-card[data-id="22"]').count() == 1,
        f"Holding Shift BEFORE mousedown must start pointer-drag with stacked placeholder and move subtree back to 2.130 (got {shift_first_mid})",
    )

    # Compact density mode & ? shortcut popover & + Add task footer button
    page.locator("#rm-compact").click()
    page.wait_for_timeout(100)
    t_assert(page.locator("#rm-app.is-compact").count() == 1, "Compact button toggles compact card density")
    page.locator("#rm-help").click()
    page.wait_for_timeout(100)
    t_assert(page.locator(".rm-help-pop").count() == 1, "? button opens keyboard shortcuts popover")
    page.keyboard.press("Escape")
    t_assert(page.locator(".rm-help-pop").count() == 0, "Escape closes shortcuts popover")
    page.locator('.rm-col[data-release="2.130"] .rm-col-add').click()
    page.wait_for_timeout(100)
    opened_v2 = page.evaluate("() => window.__openedUrls")
    t_assert(
        len(opened_v2) >= 1 and "projects=PHID-PROJ-2130" in opened_v2[-1],
        f"Column + Add task footer button opens create form for 2.130 (got {opened_v2})",
    )

    # 3n. Release window [-2 past, +10 future] + viewport-clamped Set release picker with Show all releases
    many_rels = [{"name": f"2.{n}", "phid": f"PHID-PROJ-2{n}", "capacity": 13} for n in range(85, 115)]
    data_win = {
        "mode": "conduit",
        "rootId": 1,
        "api": None,
        "csrf": None,
        "daysLabel": "Fibonacci days",
        "conduit": {"endpoint": "https://phab.example", "token": "t", "capacityField": "custom.roadmap.capacity", "daysField": "custom.roadmap.fibonacci"},
        "releases": many_rels,
        "tasks": [
            {"id": 1, "phid": "PHID-TASK-1", "monogram": "T1", "title": "Window Root", "status": "open", "statusName": "Open", "closed": False, "owner": "alice", "priority": "High", "priorityValue": 80, "points": None, "due": None, "dueEpoch": None, "fibonacci": None, "hasRoadmap": True, "releases": ["2.100"], "subtaskIds": [2, 3, 4], "parentIds": [], "uri": "https://phab.example/T1", "isRoot": True, "locked": False},
            {"id": 2, "phid": "PHID-TASK-2", "monogram": "T2", "title": "Current Task", "status": "open", "statusName": "Open", "closed": False, "owner": "alice", "priority": "Normal", "priorityValue": 50, "points": None, "due": None, "dueEpoch": None, "fibonacci": 3, "hasRoadmap": False, "releases": ["2.100"], "subtaskIds": [], "parentIds": [1], "uri": "https://phab.example/T2", "isRoot": False, "locked": False},
            {"id": 3, "phid": "PHID-TASK-3", "monogram": "T3", "title": "Old Closed Task 2.85", "status": "resolved", "statusName": "Resolved", "closed": True, "owner": "alice", "priority": "Normal", "priorityValue": 50, "points": None, "due": None, "dueEpoch": None, "fibonacci": 2, "hasRoadmap": False, "releases": ["2.85"], "subtaskIds": [], "parentIds": [1], "uri": "https://phab.example/T3", "isRoot": False, "locked": False},
            {"id": 4, "phid": "PHID-TASK-4", "monogram": "T4", "title": "Old Open Spillover 2.90", "status": "open", "statusName": "Open", "closed": False, "owner": "bob", "priority": "High", "priorityValue": 80, "points": None, "due": None, "dueEpoch": None, "fibonacci": 2, "hasRoadmap": False, "releases": ["2.90"], "subtaskIds": [], "parentIds": [1], "uri": "https://phab.example/T4", "isRoot": False, "locked": False},
        ],
    }
    page.reload()
    page.set_content(build_fixture_html(data_win, editable=True))
    page.wait_for_timeout(150)
    # Board columns hide closed-only ancient 2.85 while retaining open-task spillover 2.90 + current 2.100
    t_assert(
        page.locator('.rm-col[data-release="2.85"]').count() == 0
        and page.locator('.rm-col[data-release="2.90"]').count() == 1
        and page.locator('.rm-col[data-release="2.100"]').count() == 1,
        "Release window hides closed-only ancient releases (2.85) while retaining open-task releases (2.90) and current (2.100)",
    )
    # Open Set release menu -> capped at [-2, +10] (2.98..2.110 = 13 + No release + Show all = 15 buttons) and clamped inside viewport!
    page.locator('.rm-card[data-id="2"]').click(button="right")
    page.locator('#rm-menu button', has_text="Set release").click()
    page.wait_for_timeout(100)
    picker_info = page.evaluate(
        """() => {
        const m = document.getElementById('rm-menu');
        const r = m.getBoundingClientRect();
        const btns = Array.from(m.querySelectorAll('button')).map(b => b.textContent.trim());
        return {
            top: Math.round(r.top),
            bottom: Math.round(r.bottom),
            vh: window.innerHeight,
            count: btns.length,
            has298: btns.some(b => b.startsWith('2.98')),
            has297: btns.some(b => b.startsWith('2.97')),
            has2110: btns.some(b => b.startsWith('2.110')),
            has2111: btns.some(b => b.startsWith('2.111')),
            hasShowAll: btns.some(b => b.includes('Show all releases (30)'))
        };
    }"""
    )
    t_assert(
        picker_info["top"] >= 0
        and picker_info["bottom"] <= picker_info["vh"]
        and picker_info["has298"] and not picker_info["has297"]
        and picker_info["has2110"] and not picker_info["has2111"]
        and picker_info["hasShowAll"],
        f"Set release picker windows to [-2, +10] (2.98..2.110), stays inside viewport, and offers Show all releases (got {picker_info})",
    )
    # Clicking Show all releases reveals filter input and lets user find 2.85
    page.locator('#rm-menu button', has_text="Show all releases").click()
    page.wait_for_timeout(80)
    page.locator('#rm-menu input[type="text"]').fill("2.85")
    page.wait_for_timeout(60)
    t_assert(
        page.locator('#rm-menu button', has_text="2.85").count() == 1,
        "Show all releases expands picker with live filter input finding older release 2.85",
    )
    page.keyboard.press("Escape")

    # 3o. Breadcrumb flow (prerequisite -> [Self] -> parent), common-tag hiding + toggle,
    #     custom status pills + 2-click inline status picker, and soft-closed (Todeploy) behavior!
    data_v3 = {
        "mode": "conduit",
        "rootId": 1,
        "api": None,
        "csrf": None,
        "daysLabel": "Points",
        "daysUnit": "pts",
        "statuses": [
            {"value": "open", "name": "Open", "closed": False},
            {"value": "sprint", "name": "Sprint", "closed": False},
            {"value": "inprogress", "name": "Doing", "closed": False},
            {"value": "todeploy", "name": "Todeploy", "closed": False},
            {"value": "resolved", "name": "Done", "closed": True},
        ],
        "priorities": [
            {"value": 100, "keyword": "unbreak", "name": "Unbreak Now!", "color": "pink"},
            {"value": 90, "keyword": "triage", "name": "Needs Triage", "color": "violet"},
            {"value": 80, "keyword": "high", "name": "High", "color": "red"},
            {"value": 50, "keyword": "normal", "name": "Normal", "color": "orange"},
            {"value": 25, "keyword": "low", "name": "Low", "color": "yellow"},
        ],
        "doneStatuses": ["todeploy"],
        "conduit": {"endpoint": "https://phab.example", "token": "t", "capacityField": "custom.roadmap.capacity", "daysField": "points"},
        "releases": [
            {"name": "2.110", "phid": "PHID-PROJ-2110", "capacity": None},
            {"name": "2.111", "phid": "PHID-PROJ-2111", "capacity": None},
            {"name": "2.112", "phid": "PHID-PROJ-2112", "capacity": None},
        ],
        "tasks": [
            {"id": 1, "phid": "PHID-TASK-1", "monogram": "T1", "title": "Root Epic", "status": "sprint", "statusName": "Sprint", "closed": False, "owner": "alice", "priority": "Normal", "priorityValue": 50, "points": None, "due": None, "dueEpoch": None, "fibonacci": None, "hasRoadmap": True, "releases": ["2.112"], "tags": ["SharedA", "SharedB"], "subtaskIds": [2, 3], "parentIds": [], "uri": "https://phab.example/T1", "isRoot": True, "locked": False},
            {"id": 2, "phid": "PHID-TASK-2", "monogram": "T2", "title": "Prerequisite Shipped", "status": "resolved", "statusName": "Done", "closed": True, "owner": "alice", "priority": "Normal", "priorityValue": 50, "points": 2, "due": None, "dueEpoch": None, "fibonacci": 2, "hasRoadmap": False, "releases": ["2.110"], "tags": ["SharedA", "SharedB"], "subtaskIds": [], "parentIds": [3], "uri": "https://phab.example/T2", "isRoot": False, "locked": False},
            {"id": 3, "phid": "PHID-TASK-3", "monogram": "T3", "title": "Ready For Deploy Task", "status": "todeploy", "statusName": "Todeploy", "closed": False, "owner": "alice", "priority": "Normal", "priorityValue": 50, "points": 3, "due": None, "dueEpoch": None, "fibonacci": 3, "hasRoadmap": False, "releases": ["2.111"], "tags": ["SharedA", "SharedB", "UniqueTag"], "subtaskIds": [2], "parentIds": [1], "uri": "https://phab.example/T3", "isRoot": False, "locked": False},
            {"id": 4, "phid": "PHID-TASK-4", "monogram": "T4", "title": "Active Sprint Task", "status": "sprint", "statusName": "Sprint", "closed": False, "owner": "bob", "priority": "High", "priorityValue": 80, "points": 5, "due": None, "dueEpoch": None, "fibonacci": 5, "hasRoadmap": False, "releases": ["2.112"], "tags": ["SharedA", "SharedB"], "subtaskIds": [], "parentIds": [1], "uri": "https://phab.example/T4", "isRoot": False, "locked": False},
        ],
    }
    page.reload()
    page.set_content(build_fixture_html(data_v3, editable=True))
    page.wait_for_timeout(150)
    install_edit_hooks()

    # Unfold past 2.111 and 2.110 (with Show all on both so closed T2 and soft-closed T3 are visible)
    page.locator('.rm-col[data-release="2.111"] .rm-col-head .rm-chev').click()
    page.locator('.rm-col[data-release="2.110"] .rm-col-head .rm-chev').click()
    page.wait_for_timeout(120)
    # Before clicking Show all on 2.111, soft-closed T3 is hidden by Open only!
    t_assert(
        page.locator('.rm-card[data-id="3"]').count() == 0,
        "Soft-closed Todeploy T3 is hidden when Open only is active on 2.111",
    )
    page.locator('.rm-col[data-release="2.111"] .rm-col-head .rm-text').click()
    page.locator('.rm-col[data-release="2.110"] .rm-col-head .rm-text').click()
    page.wait_for_timeout(120)

    # 1. Breadcrumb direction: prerequisite T2 BEFORE [T3], and [T2] BEFORE dependent T3!
    crumb_t3 = (page.locator('.rm-card[data-id="3"] .rm-crumb').text_content() or "").strip()
    crumb_t2 = (page.locator('.rm-card[data-id="2"] .rm-crumb').text_content() or "").strip()
    t_assert(
        crumb_t3.startswith("T2") and crumb_t3.endswith("T3")
        and crumb_t2.startswith("T2") and crumb_t2.endswith("T3"),
        f"Breadcrumbs must show prerequisite -> [Self] -> dependent (T3={crumb_t3!r}, T2={crumb_t2!r})",
    )

    # 2. Soft-closed Todeploy behavior: visible under Open only, rm-soft-closed (grey, no line-through),
    #    0 open in 2.111, NO Move to 2.112 button, and 0 risks!
    soft_info = page.evaluate(
        """() => {
        const card = document.querySelector('.rm-card[data-id="3"]');
        const title = card ? card.querySelector('.rm-title') : null;
        const col2111 = document.querySelector('.rm-col[data-release="2.111"]');
        return {
            visible: !!card,
            isSoftClosed: card ? card.classList.contains('rm-soft-closed') : false,
            noStrike: title ? !getComputedStyle(title).textDecorationLine.includes('line-through') : false,
            openDot: col2111 ? (col2111.querySelector('.rm-open-dot').textContent || '').trim() : '',
            carryBtn: col2111 ? col2111.querySelectorAll('.rm-carry-btn').length : -1,
            riskPill: document.querySelectorAll('#rm-health .rm-risk-pill').length,
            healthText: (document.querySelector('#rm-health .rm-health-text') || {}).textContent || ''
        };
    }"""
    )
    t_assert(
        soft_info["visible"]
        and soft_info["isSoftClosed"]
        and soft_info["noStrike"]
        and soft_info["openDot"] == "0"
        and soft_info["carryBtn"] == 0
        and soft_info["riskPill"] == 0
        and "2 / 3 done" in soft_info["healthText"],
        f"Soft-closed Todeploy stays visible grey without strikethrough, counts as done (0 open, no Move to 2.112, 0 risks) (got {soft_info})",
    )

    # 3. Single-task tags hide common tags (SharedA, SharedB) by default, show UniqueTag, and toggle button reveals common tags!
    t_assert(
        page.locator('.rm-card[data-id="3"] .rm-tag-pill', has_text="UniqueTag").count() == 1
        and page.locator('.rm-card[data-id="3"] .rm-tag-pill', has_text="SharedA").count() == 0
        and "Show common tags (2)" in (page.locator("#rm-common-tags-btn").text_content() or ""),
        "Single-task view hides common tags shared across all tasks while showing UniqueTag and toggle button",
    )
    page.locator("#rm-common-tags-btn").click()
    page.wait_for_timeout(80)
    t_assert(
        page.locator('.rm-card[data-id="4"] .rm-tag-pill', has_text="SharedA").count() == 1
        and "Hide common tags (2)" in (page.locator("#rm-common-tags-btn").text_content() or ""),
        "Clicking Show common tags reveals shared tags on every card",
    )

    # 4. Status pill displays custom statusName and clicking opens 2-click inline Status picker!
    # First click Show all on 2.112 so T4 stays visible after becoming soft-closed Todeploy!
    page.locator('.rm-col[data-release="2.112"] .rm-col-head .rm-text').click()
    page.wait_for_timeout(80)
    t_assert(
        (page.locator('.rm-card[data-id="4"] .rm-status-pill').text_content() or "").strip() == "Sprint",
        "Card displays custom status pill (Sprint)",
    )
    page.locator('.rm-card[data-id="4"] .rm-status-pill.is-editable').click()
    page.wait_for_timeout(80)
    page.locator(".rm-quick-pop .rm-quick-item", has_text="Todeploy").click()
    page.wait_for_timeout(120)
    t_assert(
        (page.locator('.rm-card[data-id="4"] .rm-status-pill').text_content() or "").strip() == "Todeploy"
        and page.locator('.rm-card[data-id="4"].rm-soft-closed').count() == 1,
        "2-click inline Status picker changes T4 to Todeploy and applies soft-closed styling immediately",
    )

    # 5. Global toolbar "Show all" / "Open only" toggle placed before "First level" toggles closed & soft-closed tasks across all releases!
    g_btn = page.locator("#rm-show-all-global")
    t_assert(
        g_btn.count() == 1
        and (g_btn.text_content() or "").strip() == "Open only"
        and page.locator('.rm-card[data-id="2"]').count() == 1
        and page.locator('.rm-card[data-id="3"]').count() == 1,
        "Global toolbar shows 'Open only' once all columns are showing closed & soft-closed tasks",
    )
    g_btn.click()
    page.wait_for_timeout(80)
    t_assert(
        (g_btn.text_content() or "").strip() == "Show all"
        and page.locator('.rm-col[data-release="2.111"] .rm-col-head .rm-text').text_content().strip() == "Show all"
        and page.locator('.rm-card[data-id="2"]').count() == 0
        and page.locator('.rm-card[data-id="3"]').count() == 0,
        "Clicking global 'Open only' hides closed T2 and soft-closed T3 across all releases and switches buttons to 'Show all'",
    )
    g_btn.click()
    page.wait_for_timeout(80)
    t_assert(
        (g_btn.text_content() or "").strip() == "Open only"
        and page.locator('.rm-card[data-id="2"]').count() == 1
        and page.locator('.rm-card[data-id="3"]').count() == 1,
        "Clicking global 'Show all' reveals both closed T2 and soft-closed T3 across all releases",
    )

    # 6. Top-left priority button and task context menu "Set priority" open priority popover and update priority live!
    t4_prio_btn = page.locator('.rm-card[data-id="4"] .rm-prio-btn')
    t_assert(
        t4_prio_btn.count() == 1,
        "Editable card renders compact top-left priority button (.rm-prio-btn)",
    )
    t4_prio_btn.click()
    page.wait_for_timeout(80)
    page.locator(".rm-quick-pop .rm-quick-item", has_text="Unbreak Now!").click()
    page.wait_for_timeout(120)
    t4_rail_w = page.evaluate("() => document.querySelector('.rm-card[data-id=\"4\"]').style.borderLeftWidth")
    t_assert(
        t4_rail_w == "8px",
        f"Clicking top-left priority button and choosing Unbreak Now! updates T4 rail immediately (got {t4_rail_w!r})",
    )
    page.locator('.rm-card[data-id="4"]').click(button="right")
    page.wait_for_timeout(80)
    t_assert(
        page.locator("#rm-menu button", has_text="Set priority").count() == 1,
        "Task context menu includes 'Set priority' item",
    )
    page.locator("#rm-menu button", has_text="Set priority").click()
    page.wait_for_timeout(80)
    page.locator(".rm-quick-pop .rm-quick-item", has_text="Low").click()
    page.wait_for_timeout(120)
    t4_rail_low = page.evaluate("() => document.querySelector('.rm-card[data-id=\"4\"]').style.borderLeftWidth")
    t_assert(
        t4_rail_low == "3px",
        f"Choosing Low via context menu 'Set priority' updates T4 rail immediately (got {t4_rail_low!r})",
    )

    # 7. Opt-in Select Mode, column "Select all", floating bulk action bar, bulk priority & release move, Esc exit, and ultrawide .rm-top max-width
    top_max_w = page.evaluate("() => getComputedStyle(document.querySelector('.rm-top')).maxWidth")
    t_assert(
        top_max_w == "1520px",
        f"Top header caps horizontal spread at 1520px for ultrawide ergonomics (got {top_max_w!r})",
    )
    t_assert(
        page.locator(".rm-sel-check").count() == 0,
        "Checkboxes are hidden by default outside Select Mode",
    )
    page.locator("#rm-select-mode").click()
    page.wait_for_timeout(80)
    t_assert(
        page.locator(".rm-sel-check").count() >= 3
        and page.locator('.rm-card[data-id="4"]').get_attribute("draggable") == "false",
        "Entering Select Mode shows card checkboxes and temporarily disables drag-and-drop",
    )
    # Click card T3 and card T4 to select both
    page.locator('.rm-card[data-id="3"] .rm-title').click()
    page.locator('.rm-card[data-id="4"] .rm-title').click()
    page.wait_for_timeout(80)
    t_assert(
        page.locator("#rm-bulk-bar").is_visible()
        and "2 selected" in (page.locator("#rm-bulk-bar .rm-bulk-count").text_content() or ""),
        "Floating bulk action bar appears with '2 selected'",
    )
    # Clicking Release ▾ opens popover, and clicking Release ▾ again toggles it closed like a combobox!
    rel_bulk_btn = page.locator("#rm-bulk-bar button", has_text="Release")
    rel_bulk_btn.click()
    page.wait_for_timeout(60)
    t_assert(
        page.locator(".rm-quick-pop").count() == 1,
        "Clicking Release on floating bulk bar opens release picker popover",
    )
    rel_bulk_btn.click()
    page.wait_for_timeout(60)
    t_assert(
        page.locator(".rm-quick-pop").count() == 0,
        "Clicking Release a second time toggles the release picker popover closed",
    )
    # Apply bulk Priority -> High across T3 and T4
    page.locator("#rm-bulk-bar button", has_text="Priority").click()
    page.wait_for_timeout(80)
    page.locator(".rm-quick-pop .rm-quick-item", has_text="High").click()
    page.wait_for_timeout(150)
    both_high = page.evaluate(
        """() => {
        const w3 = document.querySelector('.rm-card[data-id="3"]').style.borderLeftWidth;
        const w4 = document.querySelector('.rm-card[data-id="4"]').style.borderLeftWidth;
        return w3 === '5px' && w4 === '5px';
    }"""
    )
    t_assert(
        both_high,
        "Bulk Priority -> High updates both selected cards T3 and T4 immediately",
    )
    # Undo button stays visible in floating bar after bulk op (with 0 selected)
    t_assert(
        page.locator("#rm-bulk-undo").is_visible(),
        "Undo button remains visible in floating bulk bar after first bulk operation",
    )
    # Select T3 & T4 again and click Close -> opens confirmation modal (Esc cancels modal without leaving Select Mode)
    page.locator('.rm-card[data-id="3"] .rm-title').click()
    page.locator('.rm-card[data-id="4"] .rm-title').click()
    page.wait_for_timeout(80)
    page.locator("#rm-bulk-bar button", has_text="Close").click()
    page.wait_for_timeout(80)
    t_assert(
        page.locator(".rm-modal").is_visible()
        and "Close 2 tasks?" in (page.locator(".rm-modal").text_content() or ""),
        "Bulk Close opens in-board confirmation modal listing count and monograms",
    )
    page.keyboard.press("Escape")
    page.wait_for_timeout(80)
    t_assert(
        page.locator(".rm-modal").count() == 0
        and page.locator(".rm-sel-check").count() >= 3
        and "2 selected" in (page.locator("#rm-bulk-bar .rm-bulk-count").text_content() or ""),
        "Pressing Esc closes confirmation modal without exiting Select Mode or losing selection",
    )
    # Confirm Bulk Close -> closes T3 & T4 and stacks a 2nd undo step ('Undo (2)')
    page.locator("#rm-bulk-bar button", has_text="Close").click()
    page.wait_for_timeout(80)
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-card[data-id="3"].rm-closed').count() == 1
        and page.locator('.rm-card[data-id="4"].rm-closed').count() == 1
        and "(2)" in (page.locator("#rm-bulk-undo").text_content() or ""),
        "Confirming bulk Close marks T3 & T4 closed and shows 2-step Undo (2) button",
    )
    # Undo step 1 (button click): restores T3 & T4 back to Todeploy (not closed!)
    page.locator("#rm-bulk-undo").click()
    page.wait_for_timeout(150)
    t_assert(
        page.locator('.rm-card[data-id="3"].rm-soft-closed').count() == 1
        and page.locator('.rm-card[data-id="4"].rm-soft-closed').count() == 1
        and "(2)" not in (page.locator("#rm-bulk-undo").text_content() or ""),
        "Clicking Undo reverses bulk Close back to prior soft-closed status and pops stack to 1 step",
    )
    # Undo step 2 (Ctrl+Z): restores T3 back to Normal (4px) and T4 back to Low (3px)!
    page.keyboard.press("Control+z")
    page.wait_for_timeout(150)
    restored_prios = page.evaluate(
        """() => {
        const w3 = document.querySelector('.rm-card[data-id="3"]').style.borderLeftWidth;
        const w4 = document.querySelector('.rm-card[data-id="4"]').style.borderLeftWidth;
        return w3 === '4px' && w4 === '3px';
    }"""
    )
    t_assert(
        restored_prios and page.locator("#rm-bulk-bar").is_hidden(),
        "Pressing Ctrl+Z reverses the earlier bulk Priority change per task (T3->4px, T4->3px) and hides empty bulk bar",
    )
    # Escape exits Select Mode cleanly
    page.keyboard.press("Escape")
    page.wait_for_timeout(80)
    t_assert(
        page.locator(".rm-sel-check").count() == 0
        and page.locator('.rm-card[data-id="4"]').get_attribute("draggable") == "true",
        "Pressing Esc exits Select Mode, hides checkboxes, and restores drag-and-drop",
    )

    # Inline Tag Editor + Bulk Tri-State Tags + Named Staging / Draft Mode (batches, Live<->Staged, Export/Import JSON, Conflict Push, Amber Rollback)
    data_stage = sample_fixture_data(editable=True)
    data_stage["mode"] = "phabricator"
    data_stage["api"] = "http://mock-roadmap.local/api"
    data_stage["csrf"] = "mock-csrf"
    data_stage["tags"] = ["Alpha", "Beta", "Gamma"]
    data_stage["tagPhids"] = {
        "Alpha": "PHID-PROJ-ALPHA",
        "Beta": "PHID-PROJ-BETA",
        "Gamma": "PHID-PROJ-GAMMA",
    }
    data_stage["priorities"] = [
        {"value": 100, "name": "Unbreak Now!", "keyword": "unbreak"},
        {"value": 80, "name": "High", "keyword": "high"},
        {"value": 50, "name": "Normal", "keyword": "normal"},
        {"value": 25, "name": "Low", "keyword": "low"},
    ]
    data_stage["statuses"] = [
        {"value": "open", "name": "Open", "closed": False},
        {"value": "resolved", "name": "Resolved", "closed": True},
    ]
    for t in data_stage["tasks"]:
        if t["id"] == 1:
            t["subtaskIds"] = [10, 11, 12]
        elif t["id"] == 10:
            t["closed"] = False
            t["status"] = "open"
            t["statusName"] = "Open"
            t["priority"] = "Normal"
            t["priorityValue"] = 50
            t["subtaskIds"] = []
            t["tags"] = ["Alpha"]
        elif t["id"] == 11:
            t["parentIds"] = [1]
            t["tags"] = ["Alpha", "Beta"]
        elif t["id"] == 12:
            t["tags"] = []

    mock_requests = []

    def handle_mock_api(route):
        body = json.loads(route.request.post_data or "{}")
        mock_requests.append(body)
        if body.get("action") == "searchProjects":
            route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "ok": True,
                    "projects": [
                        {"name": "Alpha", "phid": "PHID-PROJ-ALPHA"},
                        {"name": "Beta", "phid": "PHID-PROJ-BETA"},
                        {"name": "Gamma", "phid": "PHID-PROJ-GAMMA"},
                    ],
                }),
            )
            return
        route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({"ok": True}),
        )

    page.route("http://mock-roadmap.local/api", handle_mock_api)
    page.set_content(build_fixture_html(data_stage, editable=True))
    page.wait_for_selector(".rm-col")

    # 1. Single-task inline tag editor opens on .rm-tag-row click, adds Gamma, saves setTags
    page.locator('.rm-card[data-id="10"] .rm-tag-row').click()
    page.wait_for_selector(".rm-tag-pop", timeout=4000)
    page.locator(".rm-tag-pop .rm-quick-search").fill("Gam")
    page.wait_for_timeout(120)
    page.locator(".rm-tag-ac-item", has_text="Gamma").first.click()
    page.locator(".rm-tag-save-btn").click()
    page.wait_for_timeout(150)
    set_tag_calls = [r for r in mock_requests if r.get("action") == "setTags"]
    t_assert(
        len(set_tag_calls) == 1
        and "PHID-PROJ-GAMMA" in (set_tag_calls[0].get("addPhids") or [])
        and "Gamma" in (page.locator('.rm-card[data-id="10"] .rm-tag-row').text_content() or ""),
        f"Inline Tag Editor adds Gamma via autocomplete and sends setTags (calls={set_tag_calls})",
    )

    # 2. Multi-select Bulk tri-state Tags: T10 has Alpha+Gamma, T11 has Alpha+Beta -> click Beta (~ 1/2) -> + Add to all -> Apply -> Ctrl+Z restores
    page.locator("#rm-select-mode").click()
    page.wait_for_timeout(80)
    # Regression check: folded past column must hide its Select all button
    folded_sel_visible = page.evaluate("""() => {
        const b = document.querySelector('.rm-col.is-folded .rm-col-sel-btn');
        return !!b && b.offsetParent !== null;
    }""")
    t_assert(
        not folded_sel_visible,
        "Folded release columns must hide the Select all button",
    )
    page.locator('.rm-card[data-id="10"] .rm-title').click()
    page.locator('.rm-card[data-id="11"] .rm-title').click()
    page.wait_for_timeout(80)
    page.locator("#rm-bulk-bar button", has_text="Tags").click()
    page.wait_for_selector(".rm-tag-pop", timeout=4000)
    page.wait_for_timeout(150)
    # Regression check: Bulk Tags popover repositions cleanly ABOVE #rm-bulk-bar and inside viewport even after autocomplete expands
    tag_pop_geom = page.evaluate("""() => {
        const pop = document.querySelector('.rm-tag-pop').getBoundingClientRect();
        const bar = document.querySelector('#rm-bulk-bar').getBoundingClientRect();
        const save = document.querySelector('.rm-tag-save-btn').getBoundingClientRect();
        return {
            popBottom: pop.bottom,
            barTop: bar.top,
            saveBottom: save.bottom,
            vh: window.innerHeight
        };
    }""")
    t_assert(
        tag_pop_geom["popBottom"] <= tag_pop_geom["barTop"] + 2
        and tag_pop_geom["saveBottom"] <= tag_pop_geom["vh"] - 4,
        f"Bulk Tags popover must stay cleanly above #rm-bulk-bar and within viewport after autocomplete loads (got {tag_pop_geom})",
    )
    beta_chip = page.locator(".rm-tag-chip", has_text="Beta").first
    t_assert(
        "1/2" in (beta_chip.text_content() or ""),
        f"Bulk Tags shows mixed count (1/2) for Beta across T10 & T11 (got {beta_chip.text_content()!r})",
    )
    beta_chip.click()
    page.locator(".rm-tag-save-btn").click()
    page.wait_for_timeout(150)
    bulk_tag_calls = [r for r in mock_requests if r.get("action") == "bulk" and r.get("op") == "editTags"]
    t_assert(
        len(bulk_tag_calls) == 1
        and "PHID-PROJ-BETA" in (bulk_tag_calls[0].get("addPhids") or [])
        and "Beta" in (page.locator('.rm-card[data-id="10"] .rm-tag-row').text_content() or ""),
        f"Bulk tri-state Tags adds Beta to T10 cleanly (calls={bulk_tag_calls})",
    )
    page.keyboard.press("Control+z")
    page.wait_for_timeout(150)
    t_assert(
        "Beta" not in (page.locator('.rm-card[data-id="10"] .rm-tag-row').text_content() or "")
        and "Beta" in (page.locator('.rm-card[data-id="11"] .rm-tag-row').text_content() or ""),
        "Bulk Tags Ctrl+Z restores exact per-task original tags (removes Beta from T10, keeps Beta on T11)",
    )
    page.keyboard.press("Escape")
    page.wait_for_timeout(80)

    # 3. Named Staging / Draft Mode: zero Phabricator writes until Push, silent Undo/Redo, Live<->Staged toggle, Review drawer, Export/Import JSON, Coalesced Push + Amber Rollback
    mock_requests.clear()
    page.locator("#rm-draft-toggle").click()
    page.wait_for_selector("#rm-draft-bar:not([hidden])", timeout=4000)
    # Rename plan
    page.locator("#rm-draft-rename").click()
    page.wait_for_selector(".rm-modal input", timeout=3000)
    page.locator(".rm-modal input").fill("Q4 Release Cleanup")
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(80)
    t_assert(
        "Q4 Release Cleanup" in (page.locator("#rm-draft-plan-sel").text_content() or ""),
        "Named Staging Plan can be renamed via in-board modal",
    )

    # Stage 2 changes on T10 (priority -> High AND release -> 2.130) -> verify ZERO network writes & coalesced summary!
    page.locator('.rm-card[data-id="10"] .rm-prio-btn').click()
    page.locator(".rm-quick-pop .rm-quick-item", has_text="High").first.click()
    page.wait_for_timeout(100)
    page.locator('.rm-card[data-id="10"]').click(button="right")
    page.locator("#rm-menu button", has_text="Set release").click()
    page.locator("#rm-menu button", has_text="2.130").first.click()
    page.wait_for_timeout(100)
    t_assert(
        len(mock_requests) == 0
        and page.locator('.rm-col[data-release="2.130"] .rm-card[data-id="10"].is-staged').count() == 1
        and "1 task" in (page.locator("#rm-draft-summary").text_content() or "")
        and "2 edits" in (page.locator("#rm-draft-summary").text_content() or ""),
        f"Draft Mode stages multiple edits on T10 with 0 network calls and coalesces into 1 push (reqs={len(mock_requests)}, sum={page.locator('#rm-draft-summary').text_content()!r})",
    )

    # Toggle Live vs Staged view
    page.locator("#rm-draft-view-live").click()
    page.wait_for_timeout(80)
    t_assert(
        page.locator('.rm-col[data-release="2.120"] .rm-card[data-id="10"]').count() == 1,
        "Live view toggle shows T10 still in original release 2.120",
    )
    page.locator("#rm-draft-view-staged").click()
    page.wait_for_timeout(80)
    t_assert(
        page.locator('.rm-col[data-release="2.130"] .rm-card[data-id="10"]').count() == 1,
        "Staged view toggle restores simulated T10 position in 2.130",
    )

    # Silent Ctrl+Z undo & Ctrl+Y redo in Draft Mode (still 0 network calls!)
    page.keyboard.press("Control+z")
    page.wait_for_timeout(80)
    t_assert(
        len(mock_requests) == 0
        and page.locator('.rm-col[data-release="2.120"] .rm-card[data-id="10"]').count() == 1,
        "Draft Mode Ctrl+Z silently undoes T10 release move back to 2.120 with 0 network calls",
    )
    page.keyboard.press("Control+y")
    page.wait_for_timeout(80)
    t_assert(
        page.locator('.rm-col[data-release="2.130"] .rm-card[data-id="10"]').count() == 1,
        "Draft Mode Ctrl+Y silently redoes T10 release move to 2.130",
    )

    # Regression check: Adding a 2nd named draft plan and switching back to the 1st preserves the 1st plan's Undo stack
    plan1_id = page.locator("#rm-draft-plan-sel").input_value()
    page.locator("#rm-draft-new").click()
    page.wait_for_selector(".rm-modal input", timeout=3000)
    page.locator(".rm-modal input").fill("Second Plan")
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(80)
    t_assert(
        page.locator("#rm-draft-undo").is_disabled(),
        "Brand-new second draft plan starts with Undo disabled",
    )
    page.locator("#rm-draft-plan-sel").select_option(plan1_id)
    page.wait_for_timeout(80)
    t_assert(
        not page.locator("#rm-draft-undo").is_disabled(),
        "Switching back to first draft plan preserves its Undo stack (Undo button stays enabled)",
    )

    # Export JSON & Import external logical batch JSON into a new named plan
    page.locator("#rm-draft-export").click()
    page.wait_for_timeout(80)
    exported_plan = json.loads(page.evaluate("() => window.__rmLastExportedPlanJson || '{}'"))
    t_assert(
        exported_plan.get("schemaVersion") == 1
        and exported_plan.get("planName") == "Q4 Release Cleanup"
        and len(exported_plan.get("batches") or []) == 1,
        f"Export Plan JSON produces valid schemaVersion 1 payload (got {exported_plan})",
    )

    sample_ai_plan = json.dumps({
        "schemaVersion": 1,
        "planName": "Imported Triage Plan",
        "batches": [
            {
                "id": "ai-batch-1",
                "title": "Priority deflation",
                "source": "ai",
                "rationale": "Demote routine task to Normal and move to 2.130",
                "items": [
                    {
                        "taskId": 10,
                        "rationale": "Non-blocking enhancement",
                        "changes": {"release": "2.130", "priority": "low"},
                    }
                ],
            }
        ],
    })
    page.locator("#rm-draft-import").click()
    page.wait_for_selector("#rm-import-plan-json", timeout=3000)
    page.locator("#rm-import-plan-json").fill(sample_ai_plan)
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(120)
    t_assert(
        page.locator("#rm-stage-drawer").is_visible()
        and "Priority deflation" in (page.locator("#rm-stage-drawer").text_content() or "")
        and "Open Task Release Impact" in (page.locator("#rm-stage-drawer").text_content() or ""),
        "Importing Plan JSON opens Staging Review Drawer with logical batch card and release impact summary",
    )

    # Push coalesced batch -> sends ONE commitBatch request + displays distinct amber Rollback banner
    page.locator("#rm-draft-push").click()
    page.wait_for_selector(".rm-modal", timeout=3000)
    t_assert(
        "1 single Phabricator notification" in (page.locator(".rm-modal").text_content() or ""),
        "Push modal confirms coalesced single-notification update count",
    )
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(150)
    commit_calls = [r for r in mock_requests if r.get("action") == "commitBatch"]
    t_assert(
        len(commit_calls) == 1
        and len(commit_calls[0].get("items") or []) == 1
        and commit_calls[0]["items"][0].get("release") == "2.130"
        and commit_calls[0]["items"][0].get("priority") == "low"
        and page.locator("#rm-rollback-banner").is_visible()
        and page.locator("#rm-rollback-push-btn").is_visible(),
        f"Push sends ONE coalesced commitBatch call and shows distinct amber post-push Rollback banner (calls={commit_calls})",
    )

    # Clicking Rollback last push opens explicit confirmation modal and sends inverse commitBatch
    page.locator("#rm-rollback-push-btn").click()
    page.wait_for_selector(".rm-modal", timeout=3000)
    t_assert(
        "notifications from the original push were already sent" in (page.locator(".rm-modal").text_content() or ""),
        "Post-push Rollback modal explicitly warns that notifications were already sent",
    )
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(150)
    commit_calls2 = [r for r in mock_requests if r.get("action") == "commitBatch"]
    t_assert(
        len(commit_calls2) == 2
        and commit_calls2[1]["items"][0].get("release") == "2.120"
        and page.locator("#rm-rollback-banner").is_hidden(),
        f"Confirming Rollback sends inverse commitBatch restoring 2.120 and hides banner (calls={commit_calls2})",
    )
    page.unroute("http://mock-roadmap.local/api")

    # Regression check: Cross-column wires on Workboard with 2 subtasks moved in Draft Mode + scroll away & scroll back
    wb_wire_data = {
        "boardType": "workboard",
        "mode": "standalone",
        "projectId": 99,
        "projectName": "Wire Regression Board",
        "projectUri": "https://phab.example/project/board/99/",
        "rootId": 0,
        "pattern": "2.#",
        "currentRelease": "2.120",
        "conduit": {"endpoint": "https://phab.example", "token": "tok", "daysField": "points"},
        "releases": [
            {"name": "2.120", "phid": "PHID-PROJ-2120", "capacity": 20},
            {"name": "2.130", "phid": "PHID-PROJ-2130", "capacity": 20},
        ],
        "columns": [{"phid": "PHID-COL-1", "name": "Sprint"}],
        "priorities": [{"value": 50, "name": "Normal", "keyword": "normal"}],
        "statuses": [{"value": "open", "name": "Open", "closed": False}],
        "tasks": [
            {
                "id": 500, "phid": "PHID-TASK-500", "monogram": "T500", "title": "Parent of Two",
                "status": "open", "statusName": "Open", "closed": False, "owner": "alice",
                "priority": "Normal", "priorityValue": 50, "points": None, "due": None, "dueEpoch": None,
                "fibonacci": 3, "hasRoadmap": False, "releases": ["2.120"], "tags": [],
                "columnPHID": "PHID-COL-1", "columnName": "Sprint",
                "subtaskIds": [501, 502], "parentIds": [], "uri": "https://phab.example/T500",
                "isRoot": False, "locked": False,
            },
            {
                "id": 501, "phid": "PHID-TASK-501", "monogram": "T501", "title": "Child One",
                "status": "open", "statusName": "Open", "closed": False, "owner": "bob",
                "priority": "Normal", "priorityValue": 50, "points": None, "due": None, "dueEpoch": None,
                "fibonacci": 2, "hasRoadmap": False, "releases": ["2.120"], "tags": [],
                "columnPHID": "PHID-COL-1", "columnName": "Sprint",
                "subtaskIds": [], "parentIds": [500], "uri": "https://phab.example/T501",
                "isRoot": False, "locked": False,
            },
            {
                "id": 502, "phid": "PHID-TASK-502", "monogram": "T502", "title": "Child Two",
                "status": "open", "statusName": "Open", "closed": False, "owner": "carol",
                "priority": "Normal", "priorityValue": 50, "points": None, "due": None, "dueEpoch": None,
                "fibonacci": 2, "hasRoadmap": False, "releases": ["2.120"], "tags": [],
                "columnPHID": "PHID-COL-1", "columnName": "Sprint",
                "subtaskIds": [], "parentIds": [500], "uri": "https://phab.example/T502",
                "isRoot": False, "locked": False,
            },
        ] + [
            {
                "id": 600 + k, "phid": f"PHID-TASK-{600 + k}", "monogram": f"T{600 + k}", "title": f"Filler {k}",
                "status": "open", "statusName": "Open", "closed": False, "owner": None,
                "priority": "Low", "priorityValue": 25, "points": None, "due": None, "dueEpoch": None,
                "fibonacci": 1, "hasRoadmap": False, "releases": ["2.120"], "tags": [],
                "columnPHID": "PHID-COL-1", "columnName": "Sprint",
                "subtaskIds": [], "parentIds": [], "uri": f"https://phab.example/T{600 + k}",
                "isRoot": False, "locked": False,
            }
            for k in range(20)
        ],
    }
    page.set_content(build_fixture_html(wb_wire_data, editable=True))
    page.wait_for_selector('.rm-card[data-id="500"]', timeout=4000)
    page.locator("#rm-draft-toggle").click()
    page.wait_for_selector("#rm-draft-bar:not([hidden])", timeout=4000)
    page.locator('.rm-card[data-id="500"]').click(button="right")
    page.locator("#rm-menu button", has_text="Set release").click()
    page.locator("#rm-menu button", has_text="2.130").first.click()
    page.wait_for_timeout(200)
    both_arrows_count = page.locator('#rm-wires path[data-to="500"]').count()
    t_assert(
        both_arrows_count == 2,
        f"Moving parent T500 of 2 subtasks to 2.130 in Draft Mode must draw both cross-column arrows (got {both_arrows_count})",
    )
    # Scroll 2.120 column all the way down so T501 & T502 leave viewport (0 visible wires), then scroll back to top -> both arrows must return!
    page.evaluate("""() => {
        const nest = document.querySelector('.rm-col[data-release="2.120"] .rm-col-nest');
        nest.scrollTop = nest.scrollHeight;
        nest.dispatchEvent(new Event('scroll'));
    }""")
    page.wait_for_timeout(150)
    page.evaluate("""() => {
        const nest = document.querySelector('.rm-col[data-release="2.120"] .rm-col-nest');
        nest.scrollTop = 0;
        nest.dispatchEvent(new Event('scroll'));
    }""")
    page.wait_for_timeout(150)
    arrows_after_scroll = page.locator('#rm-wires path[data-to="500"]').count()
    t_assert(
        arrows_after_scroll == 2,
        f"Scrolling Workboard column away (0 visible wires) and back must restore both cross-column arrows (got {arrows_after_scroll})",
    )
    # Regression check: Importing a cyclic parentId in Draft Mode must never blow out column width
    cyclic_plan = json.dumps({
        "schemaVersion": 1,
        "planName": "Cyclic Guard Plan",
        "batches": [{
            "id": "b-cyc",
            "title": "Bad cycle",
            "source": "import",
            "items": [
                {"taskId": 500, "changes": {"parentId": 501}}
            ],
        }],
    })
    page.locator("#rm-draft-import").click()
    page.wait_for_selector("#rm-import-plan-json", timeout=3000)
    page.locator("#rm-import-plan-json").fill(cyclic_plan)
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(150)
    col_w = page.evaluate("() => document.querySelector('.rm-col[data-release=\"2.120\"]').getBoundingClientRect().width")
    t_assert(
        col_w <= 500,
        f"Cyclic parentId in Draft Mode must be guarded and keep column width normal (got {col_w}px)",
    )
    # Regression check: Delete button works both for multi-plan delete and sole-plan reset
    t_assert(
        page.locator("#rm-draft-delete").is_visible() and not page.locator("#rm-draft-delete").is_disabled(),
        "Delete button is visible and enabled in Draft bar whenever the active plan has staged edits",
    )
    # Delete imported Plan 2 -> switches back to Plan 1 (which still has T500 moved)
    page.locator("#rm-draft-delete").click()
    page.wait_for_selector(".rm-modal button[type='submit']", timeout=3000)
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(100)
    # Now only 1 plan remains — Delete must STILL be visible & enabled, and confirming clears it to empty!
    t_assert(
        page.locator("#rm-draft-delete").is_visible() and not page.locator("#rm-draft-delete").is_disabled(),
        "Delete button remains visible and enabled even when only one plan exists with staged edits",
    )
    page.locator("#rm-draft-delete").click()
    page.wait_for_selector(".rm-modal button[type='submit']", timeout=3000)
    page.locator(".rm-modal button[type='submit']").click()
    page.wait_for_timeout(100)
    t_assert(
        "No staged changes" in (page.locator("#rm-draft-summary").text_content() or ""),
        "Confirming Delete on the sole remaining plan clears and resets it cleanly",
    )
    ctx.close()


def run_live_tests(browser):
    print("--- Live Phabricator Browser Tests ---")
    SHOTS_DIR.mkdir(parents=True, exist_ok=True)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))

    # Login to Phabricator
    page.goto(f"{BASE_URL}/auth/start/", wait_until="domcontentloaded")
    if page.locator('input[name="username"]').count() > 0:
        page.fill('input[name="username"]', PHAB_USER)
        page.fill('input[name="password"]', PHAB_PASS)
        page.click('button[type="submit"], input[type="submit"]')
        page.wait_for_load_state("networkidle")

    root_file = ROOT / "out" / "root-task.txt"
    root_monogram = root_file.read_text().strip() if root_file.is_file() else "T34"
    root_id = int(re.sub(r"\D", "", root_monogram) or "34")

    # 1. Check X-Frame-Options header on /roadmap/embed/<id>/
    embed_resp = page.request.get(f"{BASE_URL}/roadmap/embed/{root_id}/")
    xfo = (embed_resp.headers.get("x-frame-options") or "").upper()
    t_assert(xfo == "SAMEORIGIN", f"/roadmap/embed/{root_id}/ should send X-Frame-Options: SAMEORIGIN (got {xfo!r})")

    # 2. Load the task page with embedded roadmap
    page.goto(f"{BASE_URL}/{root_monogram}", wait_until="networkidle")
    frame_el = page.locator('iframe[src*="/roadmap/embed/"]').first
    t_assert(frame_el.count() == 1, f"Roadmap iframe embedded on /{root_monogram}")
    frame = frame_el.content_frame
    frame.locator(".rm-col").first.wait_for(timeout=10000)
    page.wait_for_timeout(300)

    t_assert(len(errors) == 0, f"Live /{root_monogram} has zero page errors (got {errors})")
    stock_graph_hidden = page.evaluate("""() => { const t = document.querySelector('table.object-graph-table'); return !t || t.offsetParent === null; }""")
    t_assert(stock_graph_hidden, f"Stock Related Objects task graph is hidden on /{root_monogram}")
    t_assert(frame.locator(".rm-col.rm-current").count() >= 1, "Current release column rendered")
    t_assert(frame.locator(".rm-col.rm-past.is-folded").count() >= 1, "Past release columns start folded")
    t_assert(frame.locator("#rm-wires path").count() >= 1, "Cross-release SVG arrows rendered")
    # Default fresh load: First level (same-release subtask nests closed) + Open only on all unfolded bands
    t_assert(
        frame.locator(".rm-col.rm-current .rm-nest.is-closed").count() >= 1,
        "Live board starts in First level (same-release subtasks folded)",
    )
    t_assert(
        frame.locator('.rm-col.rm-current .rm-col-head button.rm-text').text_content() == "Show all",
        "Live current release band starts with Open only enabled",
    )
    t_assert(
        frame.locator('.rm-col.rm-future .rm-col-head button.rm-text').first.text_content() == "Show all",
        "Live future release bands start with Open only enabled",
    )
    t_assert(
        frame.locator('.rm-col.rm-past .rm-col-head button.rm-text').first.text_content() == "Show all",
        "Live folded past release bands also start with Open only enabled",
    )

    # 2a. Non-comment timeline history on /T34 starts folded behind .rm-history-toggle,
    # expands & collapses on click, and never hides comments (.phui-timeline-major-event)
    toggle = page.locator(".rm-history-toggle").first
    t_assert(toggle.count() == 1 and toggle.is_visible(), "Timeline history toggle button is visible on /T34")
    t_assert("Show " in (toggle.text_content() or ""), f"Toggle starts folded with Show label (got {toggle.text_content()!r})")
    minor_visible_before = page.evaluate("""() => Array.from(document.querySelectorAll('.phui-timeline-minor-event')).filter(el => el.offsetParent !== null).length""")
    t_assert(minor_visible_before == 0, f"All minor history events start hidden (visible={minor_visible_before})")
    toggle.click()
    page.wait_for_timeout(100)
    minor_visible_after = page.evaluate("""() => Array.from(document.querySelectorAll('.phui-timeline-minor-event')).filter(el => el.offsetParent !== null).length""")
    t_assert(minor_visible_after > 0, f"Clicking history toggle unfolds minor events (visible={minor_visible_after})")
    t_assert("Hide " in (toggle.text_content() or ""), "Expanded toggle label switches to Hide")
    toggle.click()
    page.wait_for_timeout(100)
    minor_visible_refolded = page.evaluate("""() => Array.from(document.querySelectorAll('.phui-timeline-minor-event')).filter(el => el.offsetParent !== null).length""")
    t_assert(minor_visible_refolded == 0, "Clicking history toggle again re-folds minor events")
    # Verify folded minor events do not leave stacked spacers (no large empty gap)
    visible_spacers_between = page.evaluate("""() => {
        const firstToggle = document.querySelector('.rm-history-shell');
        if (!firstToggle) return 0;
        let count = 0;
        let cur = firstToggle.nextElementSibling;
        while (cur && !cur.querySelector('.phui-timeline-major-event') && !cur.classList.contains('rm-history-shell')) {
            if (cur.classList.contains('phui-timeline-spacer') && cur.offsetParent !== null) count++;
            cur = cur.nextElementSibling;
        }
        return count;
    }""")
    t_assert(visible_spacers_between <= 1, f"Folded history hides internal spacers (found {visible_spacers_between} visible spacers)")
    # Any comment (.phui-timeline-major-event) present in the timeline must stay visible
    major_hidden = page.evaluate("""() => Array.from(document.querySelectorAll('.phui-timeline-major-event')).filter(el => el.closest('.rm-history-hidden')).length""")
    t_assert(major_hidden == 0, "Major comment events are never hidden by history folding")

    # 2b. Verify real Phabricator dialogs open with exact parent/release/target context
    # Release band Add task -> full Phabricator Create Task dialog with Parent = T34 & Tag = 2.120
    frame.locator(".rm-col.rm-current .rm-col-head").click(button="right")
    frame.locator("#rm-menu button", has_text="Add task").click()
    dlg = page.locator(".aphront-dialog-view").first
    dlg.wait_for(state="visible", timeout=5000)
    dlg_text = dlg.text_content() or ""
    t_assert(
        "Create Task" in dlg_text and f"T{root_id}:" in dlg_text and "Description" in dlg_text and "2.120" in dlg_text,
        f"Release band Add task opens full Phabricator Create Task dialog with parent T{root_id} and tag 2.120",
    )
    dlg.locator("a, button", has_text="Cancel").first.click()
    page.wait_for_timeout(300)

    # Task tile Add subtask -> full Phabricator Create Task dialog with Parent = that tile & Tag = 2.120
    cur_card = frame.locator(".rm-col.rm-current .rm-card").first
    cur_card_id = cur_card.get_attribute("data-id")
    cur_card.click(button="right")
    frame.locator("#rm-menu button", has_text="Add subtask").click()
    dlg_sub = page.locator(".aphront-dialog-view").first
    dlg_sub.wait_for(state="visible", timeout=5000)
    dlg_sub_text = dlg_sub.text_content() or ""
    t_assert(
        "Create Task" in dlg_sub_text and f"T{cur_card_id}:" in dlg_sub_text and "Description" in dlg_sub_text and "2.120" in dlg_sub_text,
        f"Task tile Add subtask opens full Phabricator Create Task dialog with parent T{cur_card_id} and tag 2.120",
    )
    dlg_sub.locator("a, button", has_text="Cancel").first.click()
    page.wait_for_timeout(300)

    # Release band Set Fibonacci days -> Release 2.120 capacity dialog
    frame.locator(".rm-col.rm-current .rm-col-head").click(button="right")
    frame.locator("#rm-menu button", has_text="Set Fibonacci days").click()
    dlg2 = page.locator(".aphront-dialog-view").first
    dlg2.wait_for(state="visible", timeout=5000)
    t_assert("Release 2.120" in (dlg2.text_content() or ""), "Release band Set Fibonacci days opens Release 2.120 dialog")
    dlg2.locator("a, button", has_text="Cancel").first.click()
    page.wait_for_timeout(300)

    # Task tile Set Fibonacci days -> task days dialog (NOT Release capacity!)
    cur_card.click(button="right")
    frame.locator("#rm-menu button", has_text="Set Fibonacci days").click()
    dlg3 = page.locator(".aphront-dialog-view").first
    dlg3.wait_for(state="visible", timeout=5000)
    dlg3_text = dlg3.text_content() or ""
    t_assert(f"T{cur_card_id}" in dlg3_text and "Release 2.120" not in dlg3_text, f"Task tile Set Fibonacci days opens T{cur_card_id} dialog, not Release dialog (got {dlg3_text[:80]!r})")
    dlg3.locator("a, button", has_text="Cancel").first.click()
    page.wait_for_timeout(300)
    t_assert(len(errors) == 0, f"Opening/cancelling Phabricator dialogs produces zero page errors (got {errors})")

    # 3. CSRF protection test on /roadmap/api/<id>/ (cross-site simple POST with no CSRF header!)
    csrf_no_header = page.evaluate(
        """async (id) => {
        const res = await fetch('/roadmap/api/' + id + '/', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({ action: 'move', taskId: 999999, release: '' })
        });
        const text = await res.text();
        return { status: res.status, text };
    }""",
        root_id,
    )
    # Without CSRF validation, it tries to load task 999999 ("Task T999999 was not found.")
    # With proper CSRF validation, it MUST reject with CSRF error / HTTP 403 BEFORE touching task 999999!
    csrf_rejected = (
        csrf_no_header["status"] in (400, 403)
        or "csrf" in csrf_no_header["text"].lower()
    )
    t_assert(
        csrf_rejected,
        f"POST /roadmap/api/{root_id}/ without CSRF token must be rejected as CSRF error (got status={csrf_no_header['status']} body={csrf_no_header['text'][:120]})",
    )

    csrf_bad_header = page.evaluate(
        """async (id) => {
        const res = await fetch('/roadmap/api/' + id + '/', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-Phabricator-Csrf': 'invalid-token' },
            body: JSON.stringify({ action: 'move', taskId: 999999, release: '' })
        });
        const text = await res.text();
        return { status: res.status, text };
    }""",
        root_id,
    )
    csrf_bad_rejected = (
        csrf_bad_header["status"] in (400, 403)
        or "csrf" in csrf_bad_header["text"].lower()
    )
    t_assert(
        csrf_bad_rejected,
        f"POST /roadmap/api/{root_id}/ with invalid CSRF token must be rejected (got status={csrf_bad_header['status']} body={csrf_bad_header['text'][:120]})",
    )

    # 4. Enlarge & shrink must NOT reload iframe or wipe openOnly filter
    # Current band starts in Open only ("Show all"); toggle it to "Open only" and verify enlarge/shrink keeps it!
    cur_only = frame.locator('.rm-col.rm-current .rm-col-head button.rm-text')
    cur_only.click()
    page.wait_for_timeout(100)
    t_assert(cur_only.text_content() == "Open only", "Open only toggled off before enlarge")
    frame.locator("#rm-enlarge").click()
    page.wait_for_timeout(500)
    # Re-acquire frame handle in case DOM moved
    frame_after = page.locator('iframe[src*="/roadmap/embed/"]').first.content_frame
    only_after_enlarge = frame_after.locator('.rm-col.rm-current .rm-col-head button.rm-text').text_content()
    t_assert(
        only_after_enlarge == "Open only",
        f"Enlarge must preserve in-memory state like openOnly filter (got {only_after_enlarge!r})",
    )
    page.screenshot(path=str(SHOTS_DIR / "live-enlarged.png"))
    # While enlarged, opening Set Fibonacci days must appear ON TOP of the enlarged iframe (z-index 9 < 14)
    frame_after.locator(".rm-card").first.click(button="right")
    frame_after.locator('#rm-menu button', has_text="Set Fibonacci days").click()
    page.wait_for_selector(".aphront-dialog-view")
    page.wait_for_timeout(150)
    enlarge_dlg_top = page.evaluate(
        """() => {
        const dlg = document.querySelector('.aphront-dialog-view');
        const r = dlg.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!(hit && dlg.contains(hit));
    }"""
    )
    t_assert(enlarge_dlg_top, "Native Phabricator dialog must render on top of enlarged iframe")
    page.locator(".aphront-dialog-view a, .aphront-dialog-view button", has_text="Cancel").first.click()
    page.wait_for_timeout(150)

    frame_after.locator("#rm-enlarge").click()
    page.wait_for_timeout(500)
    frame_back = page.locator('iframe[src*="/roadmap/embed/"]').first.content_frame
    only_after_shrink = frame_back.locator('.rm-col.rm-current .rm-col-head button.rm-text').text_content()
    t_assert(
        only_after_shrink == "Open only",
        f"Shrink must preserve in-memory state like openOnly filter (got {only_after_shrink!r})",
    )

    # 5. Embedded F11 browser fullscreen button enters parent fullscreen, keeps native dialogs clickable on top,
    #    and exits cleanly back to normal embedded view.
    f11_btn = frame_back.locator("#rm-fullscreen")
    t_assert(
        f11_btn.is_visible() and f11_btn.text_content() == "F11",
        "Embedded Phabricator board must show F11 fullscreen button",
    )
    f11_btn.click()
    page.wait_for_timeout(300)
    f11_state = page.evaluate(
        """() => {
        const fs = document.fullscreenElement;
        const f = document.querySelector('iframe.roadmap-frame');
        const r = f.getBoundingClientRect();
        return {
            fsTag: fs ? fs.tagName : null,
            dataFs: f.getAttribute('data-fullscreen'),
            w: Math.round(r.width), h: Math.round(r.height),
            winW: window.innerWidth, winH: window.innerHeight
        };
    }"""
    )
    t_assert(
        f11_state["fsTag"] == "HTML"
        and f11_state["dataFs"] == "1"
        and f11_state["w"] == f11_state["winW"]
        and f11_state["h"] == f11_state["winH"],
        f"F11 button must fullscreen parent HTML with roadmap iframe filling 100% viewport (got {f11_state})",
    )
    frame_back.locator(".rm-card").first.click(button="right")
    frame_back.locator('#rm-menu button', has_text="Set Fibonacci days").click()
    page.wait_for_selector(".aphront-dialog-view")
    page.wait_for_timeout(150)
    f11_dlg_top = page.evaluate(
        """() => {
        const dlg = document.querySelector('.aphront-dialog-view');
        const r = dlg.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
            fsTag: document.fullscreenElement ? document.fullscreenElement.tagName : null,
            hitInsideDialog: !!(hit && dlg.contains(hit))
        };
    }"""
    )
    t_assert(
        f11_dlg_top["fsTag"] == "HTML" and f11_dlg_top["hitInsideDialog"],
        f"Native Set Fibonacci days dialog must render on top inside F11 fullscreen (got {f11_dlg_top})",
    )
    page.locator(".aphront-dialog-view a, .aphront-dialog-view button", has_text="Cancel").first.click()
    page.wait_for_timeout(150)
    frame_back.locator("#rm-fullscreen").click()
    page.wait_for_timeout(300)
    f11_exited = page.evaluate(
        """() => {
        const f = document.querySelector('iframe.roadmap-frame');
        return {
            fs: !!document.fullscreenElement,
            dataFs: f.getAttribute('data-fullscreen'),
            hasSlot: !!document.getElementById('roadmap-frame-slot')
        };
    }"""
    )
    t_assert(
        not f11_exited["fs"] and f11_exited["dataFs"] == "0" and not f11_exited["hasSlot"],
        f"Clicking F11 again must exit fullscreen and restore embedded iframe cleanly (got {f11_exited})",
    )

    # 6. Live Risks filter auto-unfolds folded past release 2.110 and re-folds when cleared
    t_assert(
        frame_back.locator('.rm-col[data-release="2.110"].is-folded').count() == 1,
        "Live board starts with past release 2.110 folded",
    )
    frame_back.locator("#rm-chip-risks").click()
    page.wait_for_timeout(200)
    t_assert(
        frame_back.locator('.rm-col[data-release="2.110"].is-folded').count() == 0
        and frame_back.locator('.rm-col[data-release="2.110"] .rm-card.is-match').count() >= 1,
        "Live Risks filter must auto-unfold past release 2.110 to reveal matching risk task",
    )
    frame_back.locator("#rm-filter-clear").click()
    page.wait_for_timeout(200)
    t_assert(
        frame_back.locator('.rm-col[data-release="2.110"].is-folded').count() == 1,
        "Clearing live Risks filter must re-fold past release 2.110",
    )

    # 7. Live 2-click inline Fibonacci estimator saves via POST /roadmap/api/<id>/ (action=taskDays) without error
    days_card = frame_back.locator('.rm-col.rm-current .rm-card:has(.rm-days.is-editable)').first
    days_card_id = days_card.get_attribute("data-id")
    orig_days_txt = days_card.locator(".rm-days.is-editable").text_content().strip()
    orig_days = re.sub(r"\D", "", orig_days_txt) or "3"
    new_days = "5" if orig_days != "5" else "8"

    with page.expect_response(lambda r: f"/roadmap/api/{root_id}/" in r.url and r.request.method == "POST") as resp_info:
        days_card.locator(".rm-days.is-editable").click()
        frame_back.locator(".rm-fib-pop button", has_text=re.compile(f"^{new_days}$")).click()
    api_resp = resp_info.value
    api_json = api_resp.json()
    toast_txt = (frame_back.locator("#rm-toast").text_content() or "").strip()
    page.wait_for_timeout(250)
    updated_days_txt = frame_back.locator(f'.rm-card[data-id="{days_card_id}"] .rm-days.is-editable').text_content().strip()
    t_assert(
        api_resp.status == 200 and api_json.get("ok") is True and "Unknown action" not in toast_txt and updated_days_txt == f"{new_days}d",
        f"Live 2-click inline Fibonacci estimator must save via taskDays API (status={api_resp.status}, ok={api_json.get('ok')}, toast={toast_txt!r}, card={updated_days_txt!r})",
    )
    # Restore original estimate cleanly
    with page.expect_response(lambda r: f"/roadmap/api/{root_id}/" in r.url and r.request.method == "POST") as restore_info:
        frame_back.locator(f'.rm-card[data-id="{days_card_id}"] .rm-days.is-editable').click()
        frame_back.locator(".rm-fib-pop button", has_text=re.compile(f"^{orig_days}$")).click()
    t_assert(
        restore_info.value.status == 200 and restore_info.value.json().get("ok") is True,
        "Live 2-click inline Fibonacci estimator restores original value cleanly",
    )

    # 8. Live Owner Workload drawer opens and lists @admin workload across active releases
    frame_back.locator("#rm-workload").click()
    page.wait_for_timeout(150)
    live_wl = frame_back.locator("#rm-workload-drawer").text_content() or ""
    t_assert(
        frame_back.locator("#rm-workload-drawer").is_visible() and "@admin" in live_wl and "2.120" in live_wl,
        f"Live Workload drawer must display @admin open days across releases (got {live_wl[:120]!r})",
    )
    frame_back.locator("#rm-workload").click()
    page.wait_for_timeout(100)

    # 9. Live 1-click Carry Over Spillover on past release 2.110 moves open task to 2.120 via carryover API and restores cleanly
    frame_back.locator('.rm-col[data-release="2.110"] .rm-col-head .rm-chev').click()
    page.wait_for_timeout(200)
    spill_card_id = frame_back.locator('.rm-col[data-release="2.110"] .rm-card').first.get_attribute("data-id")
    with page.expect_response(lambda r: f"/roadmap/api/{root_id}/" in r.url and r.request.method == "POST") as carry_resp:
        frame_back.locator('.rm-col[data-release="2.110"] .rm-carry-pill').click()
    carry_json = carry_resp.value.json()
    page.wait_for_timeout(250)
    t_assert(
        carry_resp.value.status == 200
        and carry_json.get("ok") is True
        and frame_back.locator(f'.rm-col[data-release="2.120"] .rm-card[data-id="{spill_card_id}"]').count() == 1,
        f"Live Carryover button must move T{spill_card_id} from 2.110 to 2.120 via carryover API",
    )
    # Restore T{spill_card_id} cleanly back to 2.110
    with page.expect_response(lambda r: f"/roadmap/api/{root_id}/" in r.url and r.request.method == "POST") as move_back:
        frame_back.locator(f'.rm-card[data-id="{spill_card_id}"]').click(button="right")
        frame_back.locator('#rm-menu button', has_text="Set release").click()
        frame_back.locator('#rm-menu button', has_text="2.110").click()
    t_assert(
        move_back.value.status == 200 and move_back.value.json().get("ok") is True,
        f"Live carryover cleanup restores T{spill_card_id} back to 2.110",
    )

    # 10. Live Shift+Drag on Q Cache warmup (2.120) -> 2.140 moves warmup + open child + open grandchild, keeps closed child in 2.120 and other-release child in 2.130, then restores cleanly
    warmup_card = frame_back.locator('.rm-col[data-release="2.120"] .rm-card', has_text="Q Cache warmup").first
    if warmup_card.count() == 1:
        warmup_id = warmup_card.get_attribute("data-id")
        with page.expect_response(lambda r: f"/roadmap/api/{root_id}/" in r.url and r.request.method == "POST") as sh_resp:
            frame_back.locator("body").evaluate(
                """(el, wid) => {
                const src = document.querySelector('.rm-card[data-id="' + wid + '"]');
                const col2140 = document.querySelector('.rm-col[data-release="2.140"]');
                const stack = col2140.querySelector('.rm-cards');
                const sr = stack.getBoundingClientRect();
                const dt = new DataTransfer();
                src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 400, clientY: 200, shiftKey: true }));
                stack.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sr.left + 15, clientY: sr.bottom - 5, shiftKey: true }));
                stack.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, shiftKey: true }));
            }""",
                warmup_id,
            )
        sh_json = sh_resp.value.json()
        page.wait_for_timeout(250)
        moved_tasks = {t["title"]: t["releases"] for t in (sh_json.get("graph", {}).get("tasks") or [])}
        t_assert(
            sh_resp.value.status == 200
            and sh_json.get("ok") is True
            and moved_tasks.get("Q Cache warmup") == ["2.140"]
            and moved_tasks.get("Q Warmup loader") == ["2.140"]
            and moved_tasks.get("Q Warmup metrics") == ["2.140"]
            and moved_tasks.get("Q Warmup spec") == ["2.120"]
            and moved_tasks.get("Q Warmup rollout") == ["2.130"],
            f"Live Shift+Drag must move Q Cache warmup + open 2.120 descendants to 2.140 while leaving closed spec in 2.120 and rollout in 2.130 (got { {k: moved_tasks.get(k) for k in ('Q Cache warmup','Q Warmup loader','Q Warmup metrics','Q Warmup spec','Q Warmup rollout')} })",
        )
        # Restore Q Cache warmup + 2 open descendants back to 2.120 cleanly (keeping Q Speed as parent and Q Warmup rollout untouched in 2.130!)
        speed_id = frame_back.locator('.rm-card', has_text="Q Speed").first.get_attribute("data-id")
        sh_back = frame_back.locator("body").evaluate(
            """async (el, [wid, sid]) => {
            const data = JSON.parse(document.getElementById('roadmap-data').textContent);
            const r = await fetch(data.api, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json', 'X-Phabricator-Csrf': data.csrf },
              body: JSON.stringify({ action: 'place', taskId: Number(wid), parentId: Number(sid), release: '2.120', withSubtasks: true })
            });
            return { status: r.status, json: await r.json() };
        }""",
            [warmup_id, speed_id],
        )
        t_assert(
            sh_back["status"] == 200 and sh_back["json"].get("ok") is True,
            f"Live Shift+Drag cleanup restores Q Cache warmup subtree back to 2.120 cleanly (got {sh_back})",
        )

    # 10b. Single-task roadmap (/T35): 2-click inline Assign + Set Parent menu item parity (ADR 0004 shared PM actions)
    page.reload(wait_until="networkidle")
    page.wait_for_selector('iframe[src*="/roadmap/embed/"]', timeout=10000)
    frame_back = page.locator('iframe[src*="/roadmap/embed/"]').first.content_frame
    frame_back.locator(".rm-card").first.wait_for(timeout=8000)
    st_card = frame_back.locator('.rm-card:not(.rm-locked)', has_text="Q Speed").first
    st_id = st_card.get_attribute("data-id")
    st_orig_owner = (st_card.locator(".rm-owner").text_content() or "").strip()
    st_next_owner = "alice" if st_orig_owner != "alice" else "admin"
    with page.expect_response(lambda r: f"/roadmap/api/{root_id}/" in r.url and r.request.method == "POST") as st_assign:
        st_card.locator(".rm-owner.is-editable").click()
        frame_back.locator(".rm-quick-pop .rm-quick-item", has_text=f"@{st_next_owner}").first.click()
    page.wait_for_timeout(250)
    t_assert(
        st_assign.value.status == 200
        and st_assign.value.json().get("ok") is True
        and (frame_back.locator(f'.rm-card[data-id="{st_id}"] .rm-owner').text_content() or "").strip() == st_next_owner,
        f"Single-task roadmap 2-click inline Assign updates T{st_id} owner to {st_next_owner}",
    )
    # Restore single-task owner cleanly (scroll .rm-scroll to top so sticky header never overlaps top card)
    frame_back.locator(".rm-scroll").evaluate("el => { el.scrollTop = 0; }")
    page.wait_for_timeout(120)
    with page.expect_response(lambda r: f"/roadmap/api/{root_id}/" in r.url and r.request.method == "POST"):
        frame_back.locator(f'.rm-card[data-id="{st_id}"] .rm-owner.is-editable').click()
        if st_orig_owner == "(none)":
            frame_back.locator(".rm-quick-pop .rm-quick-item", has_text="(Unassigned)").first.click()
        else:
            frame_back.locator(".rm-quick-pop .rm-quick-item", has_text=f"@{st_orig_owner}").first.click()
    page.wait_for_timeout(150)

    # Verify single-task context menu exposes Assign to..., Set parent..., and Mark as Roadmap
    frame_back.locator(f'.rm-card[data-id="{st_id}"]').click(button="right")
    page.wait_for_timeout(100)
    st_menu_txt = frame_back.locator("#rm-menu").text_content() or ""
    t_assert(
        "Assign to" in st_menu_txt and "Set parent" in st_menu_txt,
        f"Single-task context menu includes Assign to... and Set parent... (got {st_menu_txt!r})",
    )
    page.keyboard.press("Escape")

    page.screenshot(path=str(SHOTS_DIR / "live-board.png"))

    # 11. Live Workboard Roadmap tests against seeded Project #10 Core Workflow
    wb_id_file = ROOT / "out" / "workboard-id.txt"
    if wb_id_file.is_file():
        wb_id = int(wb_id_file.read_text(encoding="utf-8").strip())
        # 11a. Stock Phabricator /project/board/<id>/ and /project/view/<id>/ show high-contrast Roadmap View navbar pill
        page.goto(f"{BASE_URL}/project/board/{wb_id}/", wait_until="networkidle")
        wb_link = page.locator(f'a.rm-nav-roadmap-btn[href="/roadmap/board/{wb_id}/"]')
        t_assert(
            wb_link.count() >= 1 and wb_link.first.is_visible(),
            f"Stock Phabricator /project/board/{wb_id}/ displays high-contrast top-bar Roadmap View pill",
        )
        page.goto(f"{BASE_URL}/project/view/{wb_id}/", wait_until="networkidle")
        t_assert(
            page.locator(f'a.rm-nav-roadmap-btn[href="/roadmap/board/{wb_id}/"]').count() >= 1,
            f"Stock Phabricator /project/view/{wb_id}/ also displays top-bar Roadmap View pill",
        )

        # 11b. Dedicated /roadmap/board/<id>/ loads Core Workflow with 200-task multi-user PM controls
        page.goto(f"{BASE_URL}/roadmap/board/{wb_id}/", wait_until="networkidle")
        page.wait_for_selector("#rm-board .rm-col", timeout=10000)
        page.wait_for_timeout(300)
        t_assert(
            "Core Workflow" in (page.locator("#rm-title").text_content() or "")
            and page.locator("#rm-app.is-workboard").count() == 1
            and page.locator("#rm-colbar .rm-col-chip").count() >= 7
            and page.locator("#rm-current-rel").count() == 1
            and "REL (2.#)" in (page.locator("#rm-pattern-btn").text_content() or "")
            and page.locator("#rm-new-roadmap").is_visible()
            and page.locator("#rm-closed-btn").is_visible(),
            "Workboard roadmap renders Core Workflow header, column strip, current release picker, pattern badge, + New Roadmap, and + Closed",
        )
        health_txt = page.locator("#rm-health .rm-health-text").text_content() or ""
        t_assert(
            not health_txt.startswith("0 /") and "done (" in health_txt and "open" in health_txt,
            f"Workboard health strip includes closedAvailableCount instead of showing 0 done (got {health_txt!r})",
        )
        # Distinct column color classes on column chips & card badges
        col_tones = page.evaluate(
            """() => {
            const set = new Set();
            document.querySelectorAll('#rm-colbar .rm-col-chip').forEach(el => {
                const m = el.className.match(/rm-ctone-[a-z]+/);
                if (m) set.add(m[0]);
            });
            return set.size;
        }"""
        )
        t_assert(col_tones >= 6, f"Workboard column chips use distinct color schemes (got {col_tones} tones)")

        # Set Parent modal options must not squish vertically
        page.locator('.rm-col[data-release="REL (2.120)"] .rm-card').first.click(button="right")
        page.locator("#rm-menu button", has_text="Set parent").click()
        page.wait_for_selector(".rm-parent-opt", timeout=4000)
        opt_heights = page.evaluate(
            """() => Array.from(document.querySelectorAll('.rm-parent-opt')).slice(0, 6).map(el => Math.round(el.getBoundingClientRect().height))"""
        )
        t_assert(
            len(opt_heights) >= 4 and all(h >= 24 for h in opt_heights),
            f"Set Parent picker rows must keep full readable height >=24px (got {opt_heights})",
        )
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)

        # Cross-release breadcrumb click in REL (2.120) must NOT reset REL (2.120)'s scrollTop to 0!
        scroll_check = page.evaluate(
            """() => {
            const col120 = document.querySelector('.rm-col[data-release="REL (2.120)"] .rm-col-nest');
            const crumbBtn = document.querySelector('.rm-col[data-release="REL (2.120)"] .rm-crumb button');
            if (!col120 || !crumbBtn) return null;
            col120.scrollTop = 360;
            const before = col120.scrollTop;
            crumbBtn.click();
            return { before, afterImmediate: document.querySelector('.rm-col[data-release="REL (2.120)"] .rm-col-nest').scrollTop };
        }"""
        )
        page.wait_for_timeout(200)
        after_settle = page.evaluate(
            """() => {
            const col120 = document.querySelector('.rm-col[data-release="REL (2.120)"] .rm-col-nest');
            return col120 ? col120.scrollTop : -1;
        }"""
        )
        if scroll_check is not None:
            t_assert(
                scroll_check["before"] >= 200 and after_settle >= scroll_check["before"] - 10,
                f"Clicking cross-release breadcrumb must NOT scroll source column REL (2.120) back to top (before={scroll_check}, after={after_settle})",
            )
            page.evaluate("""() => { const n = document.querySelector('.rm-col[data-release="REL (2.120)"] .rm-col-nest'); if (n) n.scrollTop = 0; }""")

        # 11c. Clicking a workboard column filter chip (Incoming) filters out non-matching cards cleanly
        incoming_chip = page.locator("#rm-colbar .rm-col-chip", has_text="Incoming").first
        incoming_chip.click()
        page.wait_for_timeout(200)
        filtered_cards = page.locator("#rm-board .rm-card").count()
        t_assert(
            incoming_chip.evaluate("el => el.classList.contains('on')")
            and 10 <= filtered_cards <= 30,
            f"Incoming column filter isolates incoming tasks cleanly (got {filtered_cards} visible cards)",
        )
        page.locator("#rm-filter-clear").click()
        page.wait_for_timeout(200)

        # 11d. 2-click inline Assign popover on a card's owner badge + restore
        sample_card = page.locator('.rm-col[data-release="REL (2.120)"] .rm-card').first
        sample_id = sample_card.get_attribute("data-id")
        orig_owner = (sample_card.locator(".rm-owner").text_content() or "").strip()
        target_user = "bob" if orig_owner != "bob" else "alice"
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as assign_resp:
            sample_card.locator(".rm-owner.is-editable").click()
            page.locator(".rm-quick-pop .rm-quick-item", has_text=f"@{target_user}").first.click()
        page.wait_for_timeout(250)
        t_assert(
            assign_resp.value.status == 200
            and assign_resp.value.json().get("ok") is True
            and (page.locator(f'.rm-card[data-id="{sample_id}"] .rm-owner').text_content() or "").strip() == target_user,
            f"2-click inline Assign updates T{sample_id} owner to {target_user}",
        )
        # Restore original owner cleanly
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST"):
            page.locator(f'.rm-card[data-id="{sample_id}"] .rm-owner.is-editable').click()
            if orig_owner == "(none)":
                page.locator(".rm-quick-pop .rm-quick-item", has_text="(Unassigned)").first.click()
            else:
                page.locator(".rm-quick-pop .rm-quick-item", has_text=f"@{orig_owner}").first.click()
        page.wait_for_timeout(200)

        # 11e. 2-click inline Set Column popover on a card's column badge + restore
        orig_col = (page.locator(f'.rm-card[data-id="{sample_id}"] .rm-col-badge').text_content() or "").strip()
        target_col = "On Hold" if orig_col != "On Hold" else "Doing"
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as col_resp:
            page.locator(f'.rm-card[data-id="{sample_id}"] .rm-col-badge.is-editable').click()
            page.locator(".rm-quick-pop .rm-quick-item", has_text=target_col).first.click()
        page.wait_for_timeout(250)
        t_assert(
            col_resp.value.status == 200
            and col_resp.value.json().get("ok") is True
            and (page.locator(f'.rm-card[data-id="{sample_id}"] .rm-col-badge').text_content() or "").strip() == target_col,
            f"2-click inline Set Column moves T{sample_id} to {target_col}",
        )
        # Restore original column
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST"):
            page.locator(f'.rm-card[data-id="{sample_id}"] .rm-col-badge.is-editable').click()
            page.locator(".rm-quick-pop .rm-quick-item", has_text=orig_col).first.click()
        page.wait_for_timeout(200)

        # 11f. Scoped + Closed loader loads ONLY selected release closed tasks, then hides them again
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as closed_resp:
            page.locator("#rm-closed-btn").click()
            page.locator('.rm-closed-pop input[value="REL (2.100)"]').check()
            page.locator(".rm-closed-pop button.rm-btn-primary").click()
        page.wait_for_timeout(250)
        closed_data = closed_resp.value.json()
        closed_in_graph = [t for t in (closed_data.get("graph", {}).get("tasks") or []) if t.get("closed")]
        t_assert(
            closed_resp.value.status == 200
            and len(closed_in_graph) > 0
            and "1 scope" in (page.locator("#rm-closed-btn").text_content() or ""),
            f"Scoped + Closed loader fetched {len(closed_in_graph)} closed tasks for REL (2.100)",
        )
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST"):
            page.locator("#rm-closed-btn").click()
            page.locator(".rm-closed-pop button", has_text="Hide closed").click()
        page.wait_for_timeout(200)

        # 11g. Tag dropdown, Needs Triage, Unassigned, and Roadmaps filter chips (ADR 0004)
        page.locator("#rm-tag-filter").select_option("Bug")
        page.wait_for_timeout(150)
        bug_matches = page.locator("#rm-board .rm-card.is-match").count()
        bug_tagged = page.locator("#rm-board .rm-card.is-match .rm-tag-pill", has_text="Bug").count()
        t_assert(
            bug_matches > 0 and bug_tagged == bug_matches,
            f"Tag dropdown ('Bug') isolates Bug-tagged cards (matches={bug_matches}, tagged={bug_tagged})",
        )
        page.locator("#rm-filter-clear").click()
        page.wait_for_timeout(120)

        page.locator("#rm-chip-roadmaps").click()
        page.wait_for_timeout(150)
        rm_cards = page.locator("#rm-board .rm-card").count()
        rm_badges = page.locator("#rm-board .rm-card .rm-badge").count()
        t_assert(
            rm_cards >= 4 and rm_badges == rm_cards,
            f"Roadmaps chip isolates roadmap epics cleanly (cards={rm_cards}, badges={rm_badges})",
        )
        page.locator("#rm-filter-clear").click()
        page.wait_for_timeout(120)

        page.locator("#rm-chip-triage").click()
        page.wait_for_timeout(150)
        triage_cards = page.locator("#rm-board .rm-card").count()
        t_assert(triage_cards >= 10, f"Needs Triage chip isolates triage tasks (got {triage_cards})")
        page.locator("#rm-filter-clear").click()
        page.wait_for_timeout(120)

        page.locator("#rm-chip-unassigned").click()
        page.wait_for_timeout(150)
        unass_cards = page.locator("#rm-board .rm-card").count()
        unass_none = page.locator("#rm-board .rm-card .rm-owner.is-none").count()
        t_assert(
            unass_cards >= 10 and unass_none >= unass_cards - 3,
            f"Unassigned chip isolates unassigned tasks (cards={unass_cards}, none={unass_none})",
        )
        page.locator("#rm-filter-clear").click()
        page.wait_for_timeout(150)

        # 11h. Progressive 50-card cap (Show more / All) + No release triage Sort dropdown
        no_rel_col = page.locator('.rm-col[data-release=""]')
        initial_no_rel_branches = no_rel_col.locator(".rm-cards > .rm-branch").count()
        show_all_btn = no_rel_col.locator(".rm-show-more", has_text="All (")
        t_assert(
            initial_no_rel_branches == 50 and show_all_btn.count() == 1,
            f"No release column progressively caps initial render at 50 top-level branches with All button (got {initial_no_rel_branches})",
        )
        if show_all_btn.count() == 1:
            show_all_btn.click()
            page.wait_for_timeout(150)
            expanded_branches = no_rel_col.locator(".rm-cards > .rm-branch").count()
            t_assert(
                expanded_branches > initial_no_rel_branches,
                f"Clicking All expands No release beyond 50-branch cap ({initial_no_rel_branches} -> {expanded_branches})",
            )
        page.locator("#rm-unplanned-sort").select_option("unassigned")
        page.wait_for_timeout(150)
        first_unplanned_owner = (no_rel_col.locator(".rm-card .rm-owner").first.text_content() or "").strip()
        t_assert(
            first_unplanned_owner == "(none)",
            f"No release Sort='Unassigned first' puts unassigned task first (got {first_unplanned_owner!r})",
        )
        page.locator("#rm-unplanned-sort").select_option("priority")
        page.wait_for_timeout(120)

        # 11i. Current Release dropdown + localStorage persistence across reload + restore
        orig_cur_rel = page.locator("#rm-current-rel").input_value()
        alt_cur_rel = "REL (2.130)" if orig_cur_rel != "REL (2.130)" else "REL (2.120)"
        page.locator("#rm-current-rel").select_option(alt_cur_rel)
        page.wait_for_timeout(200)
        t_assert(
            page.locator(f'.rm-col[data-release="{alt_cur_rel}"].rm-current').count() == 1,
            f"Changing Current Release selector promotes {alt_cur_rel} to green current band",
        )
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#rm-current-rel", timeout=10000)
        t_assert(
            page.locator("#rm-current-rel").input_value() == alt_cur_rel,
            f"Current Release selection ({alt_cur_rel}) persists in localStorage across reload",
        )
        page.locator("#rm-current-rel").select_option(orig_cur_rel)
        page.wait_for_timeout(180)

        # 11j. Pattern Editor modal switches release pattern live and restores cleanly
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST"):
            page.locator("#rm-pattern-btn").click()
            page.locator(".rm-modal input[type='text']").fill("REL (2.120),REL (2.130)")
            page.locator(".rm-modal button[type='submit']").click()
        page.wait_for_timeout(250)
        rel_cols_after = page.locator("#rm-board .rm-col").count()
        t_assert(
            rel_cols_after == 3 and "REL (2.120),REL (2.130)" in (page.locator("#rm-pattern-btn").text_content() or ""),
            f"Pattern editor reloads board with exact selected release list (cols={rel_cols_after})",
        )
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST"):
            page.locator("#rm-pattern-btn").click()
            page.locator(".rm-modal input[type='text']").fill("REL (2.#)")
            page.locator(".rm-modal button[type='submit']").click()
        page.wait_for_timeout(250)

        # 11k. External parent link (↗ T35) on CW-081 + Details panel shows Column, Tags, External parents
        page.locator("#rm-search").fill("CW-081")
        page.wait_for_timeout(180)
        ext_link = page.locator("#rm-board .rm-card .rm-ext-links a").first
        t_assert(
            ext_link.count() == 1 and "\u2197" in (ext_link.text_content() or ""),
            "CW-081 renders clickable external parent link outside workboard",
        )
        page.locator("#rm-board .rm-card .rm-more").first.click()
        page.wait_for_timeout(120)
        panel_txt = page.locator("#rm-panel").text_content() or ""
        t_assert(
            "Workboard column" in panel_txt and "External parents" in panel_txt,
            f"Workboard + Details panel displays Workboard column and External parents (got {panel_txt[:160]!r})",
        )
        page.keyboard.press("Escape")
        page.locator("#rm-filter-clear").click()
        page.wait_for_timeout(150)

        # 11l. Workboard Workload Drawer lists multi-user matrix and 1-click filters
        page.locator("#rm-workload").click()
        page.wait_for_timeout(150)
        wb_wl_txt = page.locator("#rm-workload-drawer").text_content() or ""
        t_assert(
            "@alice" in wb_wl_txt and "@frank" in wb_wl_txt and "(unassigned)" in wb_wl_txt,
            "Workboard Workload drawer shows multi-user open days matrix including (unassigned)",
        )
        page.locator("#rm-workload").click()
        page.wait_for_timeout(100)

        # 11m. Workboard in-board Set Fibonacci days (2-click popover) & Set capacity modal (no JX.Workflow) + restore
        days_card = page.locator('.rm-col[data-release="REL (2.120)"] .rm-card:has(.rm-days.is-editable)').first
        days_card_id = days_card.get_attribute("data-id")
        orig_days_txt = (days_card.locator(".rm-days").text_content() or "").strip()
        orig_days_num = orig_days_txt.replace("d", "")
        next_days_num = "5" if orig_days_num != "5" else "8"
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as d_resp:
            days_card.locator(".rm-days.is-editable").click()
            page.locator(".rm-fib-pop button", has_text=next_days_num).first.click()
        page.wait_for_timeout(200)
        t_assert(
            d_resp.value.status == 200
            and (page.locator(f'.rm-card[data-id="{days_card_id}"] .rm-days').text_content() or "").strip() == f"{next_days_num}d",
            f"Workboard inline Fibonacci popover updates T{days_card_id} to {next_days_num}d",
        )
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST"):
            page.locator(f'.rm-card[data-id="{days_card_id}"] .rm-days.is-editable').click()
            page.locator(".rm-fib-pop button", has_text=orig_days_num).first.click()
        page.wait_for_timeout(150)

        page.locator('.rm-col[data-release="REL (2.130)"] .rm-col-head').click(button="right")
        page.locator("#rm-menu button", has_text="Set Fibonacci days").click()
        page.wait_for_selector('.rm-modal select[name="days"]', timeout=4000)
        orig_cap = page.locator('.rm-modal select[name="days"]').input_value()
        next_cap = "34" if orig_cap != "34" else "55"
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as cap_resp:
            page.locator('.rm-modal select[name="days"]').select_option(next_cap)
            page.locator('.rm-modal button[type="submit"]').click()
        page.wait_for_timeout(200)
        t_assert(
            cap_resp.value.status == 200 and f"/ {next_cap} days" in (page.locator('.rm-col[data-release="REL (2.130)"] .rm-col-meta').text_content() or ""),
            f"Workboard release-band Set capacity in-board modal updates REL (2.130) capacity to {next_cap}d",
        )
        page.locator('.rm-col[data-release="REL (2.130)"] .rm-col-head').click(button="right")
        page.locator("#rm-menu button", has_text="Set Fibonacci days").click()
        with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST"):
            page.locator('.rm-modal select[name="days"]').select_option(orig_cap)
            page.locator('.rm-modal button[type="submit"]').click()
        page.wait_for_timeout(150)

        # 11n + 11o. + New Roadmap, + Add task, Mark as Roadmap, Set Parent (Show all + search + save + detach), and Workboard Drag-and-Drop (with guaranteed cleanup)
        temp_wb_ids = []
        try:
            # Create a temporary Roadmap via + New Roadmap modal
            with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as nr_resp:
                page.locator("#rm-new-roadmap").click()
                page.wait_for_selector('.rm-phab-dialog input[name="title"]', timeout=4000)
                page.locator('.rm-phab-dialog input[name="title"]').fill("[E2E] Temp Workboard Epic")
                page.locator('.rm-phab-dialog select').nth(0).select_option("REL (2.130)")
                page.locator('.rm-phab-dialog button[type="submit"]').click()
            nr_json = nr_resp.value.json()
            epic_id = int(nr_json.get("createdId") or 0)
            if epic_id:
                temp_wb_ids.append(epic_id)
            page.wait_for_timeout(250)
            t_assert(
                epic_id > 0
                and page.locator(f'.rm-col[data-release="REL (2.130)"] .rm-card[data-id="{epic_id}"] .rm-badge').count() == 1,
                f"+ New Roadmap modal creates T{epic_id} in REL (2.130) with ROADMAP badge",
            )

            # Create a regular task via column + Add task footer button
            with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as nt_resp:
                page.locator('.rm-col[data-release="REL (2.130)"] .rm-col-add').click()
                page.wait_for_selector('.rm-phab-dialog input[name="title"]', timeout=4000)
                page.locator('.rm-phab-dialog input[name="title"]').fill("[E2E] Temp Workboard Child")
                page.locator('.rm-phab-dialog button[type="submit"]').click()
            nt_json = nt_resp.value.json()
            child_id = int(nt_json.get("createdId") or 0)
            if child_id:
                temp_wb_ids.append(child_id)
            page.wait_for_timeout(250)
            t_assert(
                child_id > 0
                and page.locator(f'.rm-card[data-id="{child_id}"] .rm-badge').count() == 0,
                f"+ Add task footer creates regular task T{child_id} without ROADMAP badge",
            )

            # Set Parent modal: test Show All button, search for epic_id, attach child_id -> epic_id, then detach back to Top level
            page.locator(f'.rm-card[data-id="{child_id}"]').click(button="right")
            page.locator("#rm-menu button", has_text="Set parent").click()
            page.wait_for_selector(".rm-parent-more", timeout=4000)
            before_more = page.locator(".rm-parent-opt").count()
            page.locator(".rm-parent-more").click()
            page.wait_for_timeout(120)
            after_more = page.locator(".rm-parent-opt").count()
            t_assert(
                after_more > before_more and after_more > 80,
                f"Set Parent 'click to show all' expands full task list ({before_more} -> {after_more})",
            )
            page.locator('.rm-modal input[type="search"]').fill(f"T{epic_id}")
            page.wait_for_timeout(100)
            page.locator(".rm-parent-opt", has_text=f"T{epic_id}").first.click()
            with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as sp_resp:
                page.locator('.rm-modal button[type="submit"]').click()
            page.wait_for_timeout(250)
            t_assert(
                sp_resp.value.status == 200
                and page.locator(f'.rm-nest[data-fold="task:{epic_id}"] .rm-card[data-id="{child_id}"]').count() == 1,
                f"Set Parent attaches T{child_id} under roadmap T{epic_id}",
            )

            # Mark as Roadmap context menu action on child_id
            with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as mr_resp:
                page.locator(f'.rm-card[data-id="{child_id}"]').click(button="right")
                page.locator("#rm-menu button", has_text="Mark as Roadmap").click()
            page.wait_for_timeout(250)
            t_assert(
                mr_resp.value.status == 200
                and page.locator(f'.rm-card[data-id="{child_id}"] .rm-badge').count() == 1,
                f"Mark as Roadmap promotes T{child_id} and renders ROADMAP badge",
            )

            # Workboard Drag-and-Drop to open column space (REL (2.140)) detaches parentId=0 and moves release!
            with page.expect_response(lambda r: f"/roadmap/board/api/{wb_id}/" in r.url and r.request.method == "POST") as wb_drag:
                page.evaluate(
                    """(cid) => {
                    const src = document.querySelector('.rm-card[data-id="' + cid + '"]');
                    const col140 = document.querySelector('.rm-col[data-release="REL (2.140)"]');
                    const stack = col140.querySelector('.rm-cards');
                    const sr = stack.getBoundingClientRect();
                    const dt = new DataTransfer();
                    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 500, clientY: 200 }));
                    stack.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: sr.left + 15, clientY: sr.bottom - 5 }));
                    stack.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
                }""",
                    str(child_id),
                )
            page.wait_for_timeout(250)
            drag_graph_tasks = wb_drag.value.json().get("graph", {}).get("tasks") or []
            dragged_rec = next((t for t in drag_graph_tasks if int(t["id"]) == child_id), None)
            t_assert(
                wb_drag.value.status == 200
                and dragged_rec is not None
                and dragged_rec.get("releases") == ["REL (2.140)"]
                and dragged_rec.get("parentIds") == [],
                f"Workboard drag to REL (2.140) open space moves T{child_id} and detaches in-board parent cleanly (got {dragged_rec})",
            )
        finally:
            destroy_temp_tasks(temp_wb_ids)

        # 11p. Live Draft Mode persistence: Undo stack survives full page reload (F5)
        page.evaluate("() => { Object.keys(localStorage).filter(k => k.startsWith('rm-staging-v1:')).forEach(k => localStorage.removeItem(k)); }")
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#rm-draft-toggle", timeout=10000)
        page.locator("#rm-draft-toggle").click()
        page.wait_for_selector("#rm-draft-bar:not([hidden])", timeout=4000)
        first_card = page.locator('.rm-col[data-release="REL (2.120)"] .rm-card').first
        first_card_id = first_card.get_attribute("data-id")
        first_card.locator(".rm-prio-btn").click()
        page.locator(".rm-quick-pop .rm-quick-item", has_text="Low").first.click()
        page.wait_for_timeout(120)
        t_assert(
            not page.locator("#rm-draft-undo").is_disabled(),
            "Live Draft Mode enables Undo immediately after staging an edit",
        )
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#rm-draft-toggle", timeout=10000)
        page.locator("#rm-draft-toggle").click()
        page.wait_for_selector("#rm-draft-bar:not([hidden])", timeout=4000)
        t_assert(
            not page.locator("#rm-draft-undo").is_disabled()
            and page.locator(f'.rm-card[data-id="{first_card_id}"].is-staged').count() == 1,
            "Draft Mode Undo button and staged edits persist cleanly across full page reload (F5)",
        )
        page.locator("#rm-draft-undo").click()
        page.wait_for_timeout(120)
        t_assert(
            "No staged changes" in (page.locator("#rm-draft-summary").text_content() or ""),
            "Clicking persisted Undo after reload reverts the staged edit cleanly",
        )
        page.locator("#rm-draft-toggle").click()
        page.evaluate("() => { Object.keys(localStorage).filter(k => k.startsWith('rm-staging-v1:')).forEach(k => localStorage.removeItem(k)); }")

        # 11q. Opt-in Layout Mode: hidden by default, single-column drag, Shift+Drag role resize, F5 persistence, Reset all, Esc exit
        page.evaluate("() => { Object.keys(localStorage).filter(k => k.startsWith('rm-col-widths-v1:')).forEach(k => localStorage.removeItem(k)); }")
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#rm-layout-toggle", timeout=10000)
        resizer_hidden_default = page.evaluate("""() => {
            const h = document.querySelector('.rm-col[data-release="REL (2.140)"] > .rm-col-resizer');
            return !h || h.offsetParent === null;
        }""")
        t_assert(
            resizer_hidden_default,
            "Column resize handles stay hidden by default when Layout Mode is OFF",
        )
        w140_def = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.140)"]').getBoundingClientRect().width)""")
        w150_def = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.150)"]').getBoundingClientRect().width)""")
        t_assert(
            w140_def >= 315 and w150_def >= 315,
            f"Improved Future default column widths start >= 320px (got 2.140={w140_def}px, 2.150={w150_def}px)",
        )
        page.locator("#rm-layout-toggle").click()
        page.wait_for_selector("#rm-layout-bar:not([hidden])", timeout=4000)
        folded_resizer_hidden = page.evaluate("""() => {
            const h = document.querySelector('.rm-col.is-folded > .rm-col-resizer');
            return !h || h.offsetParent === null;
        }""")
        t_assert(
            folded_resizer_hidden,
            "Folded past-release rails keep resize handles hidden even in Layout Mode",
        )
        # Single-column REAL mouse drag on REL (2.120) by +60px -> changes ONLY 2.120, NOT 2.130
        w120_def = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.120)"]').getBoundingClientRect().width)""")
        w130_def = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.130)"]').getBoundingClientRect().width)""")
        h120 = page.locator('.rm-col[data-release="REL (2.120)"] > .rm-col-resizer')
        box120 = h120.bounding_box()
        page.mouse.move(box120["x"] + box120["width"] / 2, box120["y"] + 80)
        page.mouse.down()
        page.mouse.move(box120["x"] + box120["width"] / 2 + 60, box120["y"] + 80, steps=4)
        page.mouse.up()
        page.wait_for_timeout(120)
        w120_single = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.120)"]').getBoundingClientRect().width)""")
        w130_single = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.130)"]').getBoundingClientRect().width)""")
        t_assert(
            abs(w120_single - (w120_def + 60)) <= 4 and abs(w130_single - w130_def) <= 4,
            f"Real mouse drag resizes only REL (2.120) ({w120_def}->{w120_single}) leaving REL (2.130) at {w130_single}",
        )
        # Real double-click on REL (2.120) resizer resets REL (2.120) back to default!
        h120.dblclick(position={"x": 6, "y": 80})
        page.wait_for_timeout(120)
        w120_dbl = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.120)"]').getBoundingClientRect().width)""")
        t_assert(
            abs(w120_dbl - w120_def) <= 4,
            f"Real double-click on resizer resets REL (2.120) width back to default ({w120_dbl}px vs {w120_def}px)",
        )
        # Real Shift+Drag on REL (2.120) by -40px -> resizes ALL unfolded columns uniformly (2.120, 2.130, 2.140, 2.150) and persists across F5!
        box120_b = h120.bounding_box()
        page.keyboard.down("Shift")
        page.mouse.move(box120_b["x"] + box120_b["width"] / 2, box120_b["y"] + 80)
        page.mouse.down()
        page.mouse.move(box120_b["x"] + box120_b["width"] / 2 - 40, box120_b["y"] + 80, steps=4)
        page.mouse.up()
        page.keyboard.up("Shift")
        page.wait_for_timeout(120)
        w120_all = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.120)"]').getBoundingClientRect().width)""")
        w130_all = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.130)"]').getBoundingClientRect().width)""")
        w140_all = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.140)"]').getBoundingClientRect().width)""")
        t_assert(
            abs(w120_all - (w120_def - 40)) <= 4 and abs(w130_all - w120_all) <= 2 and abs(w140_all - w120_all) <= 2,
            f"Real Shift+Drag on REL (2.120) resizes ALL unfolded columns uniformly (2.120={w120_all}, 2.130={w130_all}, 2.140={w140_all})",
        )
        # Reload and verify persistence + Reset all + Esc exit
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#rm-layout-toggle", timeout=10000)
        w120_reloaded = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.120)"]').getBoundingClientRect().width)""")
        w140_reloaded = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.140)"]').getBoundingClientRect().width)""")
        t_assert(
            abs(w120_reloaded - w120_all) <= 2 and abs(w140_reloaded - w140_all) <= 2,
            f"Custom column widths persist across full reload (2.120={w120_reloaded}px, 2.140={w140_reloaded}px)",
        )
        page.locator("#rm-layout-toggle").click()
        page.wait_for_selector("#rm-layout-reset", timeout=4000)
        page.locator("#rm-layout-reset").click()
        page.wait_for_timeout(120)
        w140_reset = page.evaluate("""() => Math.round(document.querySelector('.rm-col[data-release="REL (2.140)"]').getBoundingClientRect().width)""")
        page.keyboard.press("Escape")
        page.wait_for_timeout(80)
        t_assert(
            abs(w140_reset - w140_def) <= 4 and page.locator("#rm-layout-bar").is_hidden(),
            f"Reset all restores default column widths ({w140_reset}px vs {w140_def}px) and Esc exits Layout Mode",
        )

        page.screenshot(path=str(SHOTS_DIR / "live-workboard.png"))

    ctx.close()


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            if mode in ("all", "standalone"):
                run_standalone_tests(browser)
            if mode in ("all", "live"):
                run_live_tests(browser)
        finally:
            browser.close()

    print(f"\nPlaywright E2E Summary: {passed} passed, {failed} failed.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
