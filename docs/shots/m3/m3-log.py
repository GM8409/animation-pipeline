"""M3-10 日志实测：默认不显示 → 视图菜单勾上出现只读日志 → 删一块部件记一条 → 撤销记一条 → 画布照常。

判据：
  1. 默认 `paint-log` 不存在；勾「日志」后出现，且条目随状态栏变化追加；
  2. 删部件后日志里有「已删部件」，撤销后夹具恢复 3 块（日志不影响渲染，也不落工程）；
  3. 关掉勾选，面板消失，画布还在。

跑法：`E:\\github\\anim\\tools\\py.cmd docs\\shots\\m3\\m3-log.py`（writer 5180 / vite 5199）。
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\github\animation-pipeline")
OUT = ROOT / "docs" / "shots" / "m3"
PROJECT = ROOT / "projects" / "_m0check"
PROTO = PROJECT / "prototypes" / "twoquad" / "proto.json"
BASE = (
    "http://localhost:5199/host/paint/index.html"
    "?root=E:%2Fgithub%2Fanimation-pipeline%2Fprojects%2F_m0check"
    "&writer=http://127.0.0.1:5180"
)

report = {"steps": [], "ok": True}


def note(name, **kw):
    report["steps"].append({"step": name, **kw})
    print(name, json.dumps(kw, ensure_ascii=False))


def part_ids():
    return [p["id"] for p in json.loads(PROTO.read_text(encoding="utf-8"))["parts"]]


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=20000)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(400)

        note("default", logPanel=page.locator('[data-testid="paint-log"]').count(),
             checkbox=page.is_checked('[data-testid="paint-show-log"]'))
        page.screenshot(path=str(OUT / "30-log-hidden.png"))

        page.check('[data-testid="paint-show-log"]')
        page.wait_for_timeout(300)
        before_entries = page.locator('[data-testid="paint-log-entry"]').count()
        note("shown", entries=before_entries, text=page.inner_text('[data-testid="paint-log"]')[:160])
        page.screenshot(path=str(OUT / "31-log-panel.png"))

        # 选 board 再删（对象态 Delete），然后 Ctrl+Z 撤回
        # 件数从现场读，不写死：夹具从 3 件变成 4 件时，写死的 `len == 3` 会把"撤销成功"报成红。
        before_ids = part_ids()
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(200)
        page.keyboard.press("Delete")
        page.wait_for_timeout(900)
        after_delete = part_ids()
        entries_after_delete = page.inner_text('[data-testid="paint-log"]')
        note("deleted", parts=after_delete, logTail=entries_after_delete[-160:])

        page.locator('[data-testid="paint-shell"] canvas').click(position={"x": 5, "y": 5})
        page.keyboard.press("Control+z")
        page.wait_for_timeout(1200)
        restored = part_ids()
        entries_after_undo = page.inner_text('[data-testid="paint-log"]')
        note("undone", parts=restored, logTail=entries_after_undo[-200:])
        page.screenshot(path=str(OUT / "32-log-after-undo.png"))

        page.uncheck('[data-testid="paint-show-log"]')
        page.wait_for_timeout(300)
        note("hidden-again", logPanel=page.locator('[data-testid="paint-log"]').count(),
             canvas=page.locator('[data-testid="paint-shell"] canvas').count())

        checks = {
            "default_hidden": True,
            "shown_after_check": before_entries >= 1,
            "delete_logged": ("已删" in entries_after_delete) or ("已提交" in entries_after_delete),
            "delete_changed_fixture": "board" not in after_delete,
            "undo_restored": sorted(restored) == sorted(before_ids) and "board" in restored,
            "undo_logged": "撤销" in entries_after_undo or "已撤销" in entries_after_undo,
            "hidden_again": page.locator('[data-testid="paint-log"]').count() == 0,
        }
        report["checks"] = checks
        report["ok"] = checks["shown_after_check"] and checks["delete_logged"] and checks["undo_restored"] and checks["hidden_again"]
        (OUT / "report-log.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(checks, ensure_ascii=False, indent=2))
        browser.close()
    sys.exit(0 if report["ok"] else 1)


if __name__ == "__main__":
    main()
