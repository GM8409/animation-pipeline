"""M1-04 手测：线坞「删边+端点」——边与两端点一起没、面随之销毁，一次 Ctrl+Z 复原。

跑法：node tools/shots.mjs docs/shots/m1/m1-edge-points.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import edge_candidates, open_proto, paint_url, scan_click

ROOT = "E:/github/animation-pipeline/projects/_m0check"
PROTO = ROOT + "/prototypes/twoquad/proto.json"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent

report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def text(page, tid):
    el = page.query_selector('[data-testid="{}"]'.format(tid))
    return None if el is None else (el.inner_text() or "").strip()


def dock(page):
    el = page.query_selector('[data-dock="edit-edge"]')
    return None if el is None else (el.inner_text() or "").strip().replace("\n", " ")


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)

        open_proto(page)
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-sub-edge"]')
        page.wait_for_timeout(200)

        # 边模式：按契约边中点（骨局部）逐个点，谁被选中就停——不写画布像素
        scan_click(page, edge_candidates(PROTO, "board"),
                   lambda: (text(page, "edit-selected-count") or "").startswith("已选 1 /"))
        note("before", {"count": text(page, "edit-selected-count"), "dock": dock(page)})
        page.screenshot(path=str(OUT / "11-edge-points-before.png"))

        page.click('[data-testid="paint-edge-points-delete"]')
        page.wait_for_timeout(700)
        note("after", {"count": text(page, "edit-selected-count"), "dock": dock(page)})
        page.screenshot(path=str(OUT / "12-edge-points-after.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo", {"count": text(page, "edit-selected-count"), "dock": dock(page)})
        page.screenshot(path=str(OUT / "13-edge-points-undo.png"))

        (OUT / "report-edge-points.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
