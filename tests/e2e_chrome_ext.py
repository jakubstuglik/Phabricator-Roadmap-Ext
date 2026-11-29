"""
Headless Manifest V3 Chrome Extension E2E tests against the local Docker Phabricator demo.
Uses Playwright channel='chromium' + headless=True so zero visible windows appear.
Creates temporary tasks via Conduit without RoadmapPhabricatorRender, tests the full
Chrome extension lifecycle (Options, Test connection, Render roadmap toggle, multi-pattern
auto-detection, Set Fibonacci days, Phabricator-style Create Subtask modal, drag-and-drop
+ live F5 reload persistence, Enlarge + F11 fullscreen, server-extension step-aside on T34),
and cleans up every temporary task on exit.
"""

import json
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
CHROME_EXT_DIR = ROOT / "chrome-extension"
PARAMS_FILE = ROOT / "params.json"
PHAB_URL = "http://phabricator.localtest.me:8088"
CONTAINER = "phab-roadmap-phabricator-1"

passed = 0
failed = 0


def t_assert(cond, msg):
    global passed, failed
    if cond:
        passed += 1
    else:
        failed += 1
        print(f"  FAIL: {msg}")


def load_conduit_token():
    if not PARAMS_FILE.is_file():
        raise RuntimeError("Missing params.json with local Conduit token")
    data = json.loads(PARAMS_FILE.read_text(encoding="utf-8"))
    token = data.get("token")
    if not token:
        raise RuntimeError("params.json missing token")
    return token


def conduit_call(token, method, params):
    payload = dict(params or {})
    payload["__conduit__"] = {"token": token}
    body = urllib.parse.urlencode({"params": json.dumps(payload), "output": "json"}).encode("utf-8")
    req = urllib.request.Request(
        f"{PHAB_URL}/api/{method}",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if data.get("error_info"):
        raise RuntimeError(f"Conduit {method} error: {data['error_info']}")
    return data["result"]


def destroy_tasks(task_ids):
    if not task_ids:
        return
    ids_literal = ",".join(str(int(i)) for i in task_ids)
    php = f"""<?php
require_once '/srv/phabricator/scripts/__init_script__.php';
$viewer = PhabricatorUser::getOmnipotentUser();
$tasks = id(new ManiphestTaskQuery())->setViewer($viewer)->withIDs(array({ids_literal}))->execute();
foreach ($tasks as $t) {{
  try {{
    id(new PhabricatorDestructionEngine())->destroyObject($t);
  }} catch (Exception $ex) {{
    $conn = id(new ManiphestTask())->establishConnection('w');
    while ($conn->isInsideTransaction()) {{
      $conn->killTransaction();
    }}
  }}
}}
"""
    subprocess.run(
        ["docker", "exec", "-i", CONTAINER, "php"],
        input=php.encode("utf-8"),
        capture_output=True,
    )


def find_project_phid(token, name):
    res = conduit_call(token, "project.search", {"constraints": {"name": name}, "limit": 20})
    for row in res.get("data", []):
        if row.get("fields", {}).get("name") == name:
            return row["phid"]
    raise RuntimeError(f"Project {name!r} not found in local demo")


def main():
    print("--- Headless Chrome Extension (MV3) E2E Tests ---")
    token = load_conduit_token()
    created_ids = []

    try:
        p2120 = find_project_phid(token, "2.120")
        p2130 = find_project_phid(token, "2.130")

        # Create a plain epic (with EMPTY description, like T50!) + 2 subtasks WITHOUT RoadmapPhabricatorRender
        root_res = conduit_call(
            token,
            "maniphest.edit",
            {
                "transactions": [
                    {"type": "title", "value": "Chrome Ext Test Root"},
                    {"type": "description", "value": ""},
                    {"type": "projects.add", "value": [p2120]},
                ]
            },
        )
        root_id = int(root_res["object"]["id"])
        root_phid = root_res["object"]["phid"]
        created_ids.append(root_id)

        c1_res = conduit_call(
            token,
            "maniphest.edit",
            {
                "transactions": [
                    {"type": "title", "value": "Chrome Ext Child One"},
                    {"type": "projects.add", "value": [p2120]},
                    {"type": "parents.set", "value": [root_phid]},
                ]
            },
        )
        c1_id = int(c1_res["object"]["id"])
        created_ids.append(c1_id)

        c2_res = conduit_call(
            token,
            "maniphest.edit",
            {
                "transactions": [
                    {"type": "title", "value": "Chrome Ext Child Two"},
                    {"type": "projects.add", "value": [p2130]},
                    {"type": "parents.set", "value": [root_phid]},
                ]
            },
        )
        c2_id = int(c2_res["object"]["id"])
        created_ids.append(c2_id)

        with tempfile.TemporaryDirectory() as tmp_dir:
            with sync_playwright() as p:
                ctx = p.chromium.launch_persistent_context(
                    tmp_dir,
                    channel="chromium",
                    headless=True,
                    viewport={"width": 1360, "height": 840},
                    args=[
                        f"--disable-extensions-except={CHROME_EXT_DIR}",
                        f"--load-extension={CHROME_EXT_DIR}",
                    ],
                )
                try:
                    sws = ctx.service_workers
                    if not sws:
                        sw = ctx.wait_for_event("serviceworker", timeout=8000)
                        sws = [sw]
                    ext_id = sws[0].url.split("/")[2]
                    t_assert(bool(ext_id), f"MV3 extension loaded headless (id={ext_id})")

                    # 1. Configure multi-pattern profile via real options.html + Test connection
                    opt_page = ctx.new_page()
                    opt_page.goto(f"chrome-extension://{ext_id}/options.html", wait_until="load")
                    opt_page.fill("#f-name", "Local Demo")
                    opt_page.fill("#f-url", PHAB_URL)
                    opt_page.fill("#f-token", token)
                    opt_page.fill("#f-patterns", "Sprint-*\n2.#")
                    opt_page.click("#btn-test")
                    opt_page.wait_for_function(
                        "() => (document.getElementById('form-status').textContent || '').includes('Connected as @')",
                        timeout=8000,
                    )
                    status_txt = opt_page.locator("#form-status").text_content() or ""
                    t_assert("Connected as @admin" in status_txt, f"Options Test connection succeeds (got {status_txt!r})")
                    opt_page.click("#btn-save")
                    opt_page.wait_for_selector(".profile-item")
                    chips_text = opt_page.locator(".profile-item .chips").text_content() or ""
                    t_assert(
                        "Sprint-*" in chips_text and "2.#" in chips_text,
                        f"Options saves multi-pattern profile (got {chips_text!r})",
                    )
                    opt_page.close()

                    # 2. Login to local Phabricator
                    page = ctx.new_page()
                    page.goto(f"{PHAB_URL}/auth/login/password:self/", wait_until="networkidle")
                    page.fill('input[name="username"]', "admin")
                    page.fill('input[name="password"]', "Roadmap-Dev-2021")
                    page.click('button[type="submit"]')
                    page.wait_for_load_state("networkidle")

                    # 3. On the seeded root roadmap (where server PHP extension IS active), Chrome extension must step aside
                    root_file = ROOT / "out" / "root-task.txt"
                    demo_root = root_file.read_text(encoding="utf-8").strip() if root_file.is_file() else "T34"
                    page.goto(f"{PHAB_URL}/{demo_root}", wait_until="networkidle")
                    page.wait_for_selector("iframe.roadmap-frame")
                    page.wait_for_timeout(400)
                    t_assert(
                        page.locator('iframe.roadmap-frame[data-rm-chrome-ext="1"]').count() == 0
                        and page.locator("iframe.roadmap-frame").count() == 1,
                        f"Chrome extension steps aside cleanly when server PHP extension already rendered {demo_root}",
                    )

                    # 4. On plain task T<root_id> (NO trigger line): starts with NO roadmap
                    page.goto(f"{PHAB_URL}/T{root_id}", wait_until="networkidle")
                    page.wait_for_timeout(350)
                    t_assert(
                        page.locator("iframe.roadmap-frame").count() == 0,
                        f"Plain task T{root_id} starts without roadmap before Render roadmap toggle",
                    )

                    # 5. Flip "Render roadmap" ON via extension popup/service-worker message
                    #    (using service worker to locate the active Phabricator tab & call setTaskRender)
                    toggle_res = sws[0].evaluate(
                        """async ({ origin, taskId }) => {
                            const tabs = await chrome.tabs.query({ url: origin + '/T' + taskId + '*' });
                            const tabId = tabs[0] ? tabs[0].id : null;
                            const store = await chrome.storage.local.get({ taskRender: {} });
                            store.taskRender[origin + '#T' + taskId] = true;
                            await chrome.storage.local.set({ taskRender: store.taskRender });
                            if (tabId) {
                                await chrome.tabs.sendMessage(tabId, { type: 'renderSettingChanged', taskId, enabled: true });
                            }
                            return { tabId };
                        }""",
                        {"origin": PHAB_URL, "taskId": root_id},
                    )
                    t_assert(toggle_res["tabId"] is not None, "Active task tab found for Render roadmap toggle")

                    page.wait_for_selector('iframe.roadmap-frame[data-rm-chrome-ext="1"]', timeout=8000)
                    frame = page.locator('iframe.roadmap-frame[data-rm-chrome-ext="1"]').first.content_frame
                    frame.locator(f'.rm-card[data-id="{c1_id}"]').wait_for(timeout=8000)
                    # Regression checks:
                    # 1. Descriptionless task must mount roadmap above the timeline/comment form (not at page bottom!)
                    # 2. Loading overlay #rm-ext-status must be hidden so .rm-top is at the top of the iframe!
                    frame_pos = page.evaluate(
                        """() => {
                        const f = document.querySelector('iframe.roadmap-frame[data-rm-chrome-ext="1"]');
                        const tl = document.querySelector('.phui-timeline-view');
                        return {
                            frameTop: f ? Math.round(f.getBoundingClientRect().top) : 9999,
                            timelineTop: tl ? Math.round(tl.getBoundingClientRect().top) : 9999
                        };
                    }"""
                    )
                    t_assert(
                        frame_pos["frameTop"] < 450 and frame_pos["frameTop"] < frame_pos["timelineTop"],
                        f"Descriptionless task must mount roadmap above the fold & above timeline (got {frame_pos})",
                    )
                    header_box = frame.locator(".rm-top").bounding_box()
                    t_assert(
                        frame.locator("#rm-ext-status").is_hidden()
                        and header_box is not None
                        and header_box["y"] < 460,
                        f"Loading overlay must be hidden and board header at top of iframe (header_box={header_box})",
                    )
                    t_assert(
                        frame.locator(f'.rm-card[data-id="{c1_id}"]').count() == 1
                        and frame.locator(f'.rm-card[data-id="{c2_id}"]').count() == 1,
                        "Chrome extension auto-detected 2.# pattern and rendered both child tasks",
                    )
                    # Stock Related Objects task graph should be hidden
                    graph_hidden = page.evaluate(
                        """() => {
                        const t = document.querySelector('table.object-graph-table');
                        if (!t) return true;
                        const box = t.closest('.phui-object-box');
                        return box ? getComputedStyle(box).display === 'none' : true;
                    }"""
                    )
                    t_assert(graph_hidden, "Chrome extension hides stock Related Objects task graph")

                    # 6. Set Fibonacci days on child 1 via in-board modal -> live Conduit write
                    frame.locator(f'.rm-card[data-id="{c1_id}"]').click(button="right")
                    frame.locator('#rm-menu button', has_text="Set Fibonacci days").click()
                    frame.locator('.rm-modal select[name="days"]').select_option("5")
                    frame.locator('.rm-modal button[type="submit"]').click()
                    page.wait_for_timeout(800)
                    t_assert(
                        frame.locator(f'.rm-card[data-id="{c1_id}"] .rm-days').text_content() == "5d",
                        "Set Fibonacci days updates task via Conduit and refreshes badge to 5d",
                    )

                    # 7. Add subtask via Phabricator-style Create Task modal -> creates real task in Phabricator
                    frame.locator(f'.rm-card[data-id="{c1_id}"]').click(button="right")
                    frame.locator('#rm-menu button', has_text="Add subtask").click()
                    frame.locator(".rm-modal.rm-phab-dialog").wait_for(timeout=4000)
                    frame.locator('.rm-phab-dialog input[name="title"]').fill("Chrome Ext Created Subtask")
                    frame.locator('.rm-phab-dialog select[name="days"]').select_option("3")
                    frame.locator('.rm-phab-dialog button[type="submit"]').click()
                    frame.locator('.rm-card .rm-title', has_text="Chrome Ext Created Subtask").wait_for(timeout=8000)
                    new_sub_id = int(
                        frame.locator('.rm-card', has_text="Chrome Ext Created Subtask").first.get_attribute("data-id")
                    )
                    created_ids.append(new_sub_id)
                    t_assert(
                        new_sub_id > 0
                        and frame.locator(f'.rm-nest[data-fold="task:{c1_id}"] .rm-card[data-id="{new_sub_id}"]').count() == 1,
                        f"Phabricator-style Create Subtask modal created T{new_sub_id} under T{c1_id} and unfolded it",
                    )

                    # 8. Drag child 2 onto child 1 (moves from 2.130 -> 2.120 under c1) AND reload with F5 to prove live persistence!
                    frame_handle = page.locator('iframe.roadmap-frame[data-rm-chrome-ext="1"]').first.element_handle().content_frame()
                    frame_handle.evaluate(
                        f"""() => {{
                        const src = document.querySelector('.rm-card[data-id="{c2_id}"]');
                        const dst = document.querySelector('.rm-card[data-id="{c1_id}"]');
                        const r = dst.getBoundingClientRect();
                        const dt = new DataTransfer();
                        src.dispatchEvent(new DragEvent('dragstart', {{ bubbles: true, cancelable: true, dataTransfer: dt, clientX: 500, clientY: 200 }}));
                        dst.dispatchEvent(new DragEvent('dragover', {{ bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + 20 }}));
                        dst.dispatchEvent(new DragEvent('drop', {{ bubbles: true, cancelable: true, dataTransfer: dt }}));
                    }}"""
                    )
                    page.wait_for_timeout(1200)

                    # Reload page (F5)! Must STILL render automatically (pinned) AND show c1=5d, new_sub_id, and c2 nested under c1 in 2.120!
                    page.reload(wait_until="load")
                    page.wait_for_selector('iframe.roadmap-frame[data-rm-chrome-ext="1"]', timeout=8000)
                    frame2 = page.locator('iframe.roadmap-frame[data-rm-chrome-ext="1"]').first.content_frame
                    frame2.locator(f'.rm-card[data-id="{c1_id}"]').wait_for(timeout=8000)
                    # Unfold all to check nested children after fresh F5 load
                    frame2.locator("#rm-unfold").click()
                    page.wait_for_timeout(450)
                    t_assert(
                        frame2.locator(f'.rm-card[data-id="{c1_id}"] .rm-days').text_content() == "5d"
                        and frame2.locator(f'.rm-nest[data-fold="task:{c1_id}"] .rm-card[data-id="{c2_id}"]').count() == 1
                        and frame2.locator(f'.rm-nest[data-fold="task:{c1_id}"] .rm-card[data-id="{new_sub_id}"]').count() == 1,
                        "F5 reload fetches live persisted state from Phabricator (5d, dragged c2 under c1, and created subtask)",
                    )

                    # 9. Test Enlarge & F11 fullscreen via extension postMessage bridge
                    frame2.locator("#rm-enlarge").click()
                    page.wait_for_timeout(450)
                    t_assert(
                        page.locator('iframe.roadmap-frame[data-enlarged="1"]').count() == 1,
                        "Extension Enlarge button enlarges iframe on host Phabricator page",
                    )
                    frame2.locator("#rm-fullscreen").click()
                    page.wait_for_timeout(300)
                    f11_ok = page.evaluate(
                        """() => document.fullscreenElement === document.documentElement
                            && document.querySelector('iframe.roadmap-frame').getAttribute('data-fullscreen') === '1'"""
                    )
                    t_assert(f11_ok, "Extension F11 button enters browser fullscreen cleanly")
                    frame2.locator("#rm-fullscreen").click()
                    page.wait_for_timeout(250)
                    frame2.locator("#rm-enlarge").click()
                    page.wait_for_timeout(400)

                    # 10. Toggle Render roadmap OFF -> unmounts iframe and restores normal Phabricator page
                    sws[0].evaluate(
                        """async ({ origin, taskId }) => {
                            const tabs = await chrome.tabs.query({ url: origin + '/T' + taskId + '*' });
                            const tabId = tabs[0] ? tabs[0].id : null;
                            const store = await chrome.storage.local.get({ taskRender: {} });
                            store.taskRender[origin + '#T' + taskId] = false;
                            await chrome.storage.local.set({ taskRender: store.taskRender });
                            if (tabId) {
                                await chrome.tabs.sendMessage(tabId, { type: 'renderSettingChanged', taskId, enabled: false });
                            }
                        }""",
                        {"origin": PHAB_URL, "taskId": root_id},
                    )
                    page.wait_for_timeout(300)
                    t_assert(
                        page.locator('iframe.roadmap-frame[data-rm-chrome-ext="1"]').count() == 0,
                        "Toggling Render roadmap OFF unmounts iframe cleanly",
                    )
                finally:
                    ctx.close()
    finally:
        destroy_tasks(created_ids)

    print(f"\nChrome Extension E2E Summary: {passed} passed, {failed} failed.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
