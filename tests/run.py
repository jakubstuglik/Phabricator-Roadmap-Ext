"""
Unified test runner for Phabricator-Roadmap-Ext:
  1. PHP 5.6 syntax lint on extension/, lib/, bin/, tests/
  2. Node syntax check on lib/roadmap.js (full + view-only stripped)
  3. PHP 5.6 unit tests (tests/php_unit.php)
  4. Live Phabricator integration tests (tests/phab_integration.php)
  5. Headless Playwright E2E tests (tests/e2e_board.py)
"""

import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTAINER = "phab-roadmap-phabricator-1"


def run_step(title, cmd, input_bytes=None):
    print(f"\n==================== {title} ====================")
    proc = subprocess.run(cmd, input=input_bytes, cwd=str(ROOT))
    return proc.returncode == 0


def php_lint_all():
    print("\n==================== PHP 5.6 Syntax Lint ====================")
    php_files = sorted(
        list((ROOT / "extension").glob("*.php"))
        + list((ROOT / "lib").glob("*.php"))
        + list((ROOT / "bin").glob("*.php"))
        + list((ROOT / "tests").glob("*.php"))
    )
    ok = True
    for f in php_files:
        proc = subprocess.run(
            ["docker", "exec", "-i", CONTAINER, "php", "-l"],
            input=f.read_bytes(),
            capture_output=True,
        )
        if proc.returncode != 0:
            print(f"  LINT FAIL: {f.relative_to(ROOT)}")
            print(proc.stdout.decode(errors="replace"))
            print(proc.stderr.decode(errors="replace"))
            ok = False
    if ok:
        print(f"  All {len(php_files)} PHP files passed php -l (PHP 5.6).")
    return ok


def js_syntax_check():
    print("\n==================== JS Syntax Check (Full + View-Only) ====================")
    js_path = ROOT / "lib" / "roadmap.js"
    js_text = js_path.read_text(encoding="utf-8")
    stripped = re.sub(
        r"^[ \t]*//<edit>\r?\n.*?^[ \t]*//</edit>\r?\n",
        "",
        js_text,
        flags=re.MULTILINE | re.DOTALL,
    )
    ok = True
    for label, content in [("full roadmap.js", js_text), ("stripped view-only roadmap.js", stripped)]:
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tmp:
            tmp.write(content)
            tmp_name = tmp.name
        try:
            proc = subprocess.run(["node", "--check", tmp_name], capture_output=True)
            if proc.returncode != 0:
                print(f"  JS SYNTAX FAIL ({label}):")
                print(proc.stderr.decode(errors="replace"))
                ok = False
            else:
                print(f"  OK: {label}")
        finally:
            Path(tmp_name).unlink(missing_ok=True)
    return ok


def main():
    only = set(sys.argv[1:])
    results = {}

    if not only or "lint" in only:
        results["php_lint"] = php_lint_all()
        results["js_lint"] = js_syntax_check()

    if not only or "unit" in only:
        results["php_unit"] = run_step(
            "PHP Unit Tests",
            ["docker", "exec", "-i", CONTAINER, "php"],
            input_bytes=(ROOT / "tests" / "php_unit.php").read_bytes(),
        )

    if not only or "integration" in only:
        results["phab_integration"] = run_step(
            "Phabricator Integration Tests",
            ["docker", "exec", "-i", CONTAINER, "php"],
            input_bytes=(ROOT / "tests" / "phab_integration.php").read_bytes(),
        )

    if not only or "e2e" in only:
        results["e2e"] = run_step(
            "Headless Playwright E2E Tests",
            [sys.executable, str(ROOT / "tests" / "e2e_board.py")],
        )

    print("\n==================== FINAL SUMMARY ====================")
    all_ok = True
    for name, passed in results.items():
        status = "PASS" if passed else "FAIL"
        print(f"  {name:20s}: {status}")
        if not passed:
            all_ok = False
    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
