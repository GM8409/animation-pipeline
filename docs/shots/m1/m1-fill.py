"""M1-02 手测：线坞「从选中边建面」的门槛与错误提示。

跑法：node tools/shots.mjs docs/shots/m1/m1-fill.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, edge_midpoint, open_proto, paint_url, subdivided_midpoints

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

        note("idle", {
            "count": text(page, "edit-selected-count"),
            "disabled": page.get_attribute('[data-testid="paint-fill-edges"]', "disabled") is not None,
        })

        # 先把上边（契约边 [0,1]）细分成 8 段，好在线模式里凑出 3 条不同的边
        click_scene(page, *edge_midpoint(PROTO, "board", [0, 1]))
        page.wait_for_timeout(150)
        page.fill('[data-testid="paint-sub-n"]', "8")
        page.click('[data-testid="paint-subdivide"]')
        page.wait_for_timeout(700)
        note("subdivided", {"count": text(page, "edit-selected-count")})

        # 三条相邻子边：细分后上边的第 2/3/4 段中点（局部坐标）
        mids = subdivided_midpoints(PROTO, "board", [0, 1], 8)
        click_scene(page, *mids[2])
        page.wait_for_timeout(150)
        note("one-edge", {"disabled": page.get_attribute('[data-testid="paint-fill-edges"]', "disabled") is not None})

        # Shift 累加到 3 条
        page.keyboard.down("Shift")
        for mid in (mids[1], mids[3]):
            click_scene(page, *mid)
            page.wait_for_timeout(80)
        page.keyboard.up("Shift")
        page.wait_for_timeout(150)
        note("three-edges", {
            "count": text(page, "edit-selected-count"),
            "disabled": page.get_attribute('[data-testid="paint-fill-edges"]', "disabled") is not None,
        })
        page.screenshot(path=str(OUT / "06-fill-three-edges.png"))

        # 面边不能围面：点了应报错而不是改坏
        page.click('[data-testid="paint-fill-edges"]')
        page.wait_for_timeout(600)
        note("reject", {"status": text(page, "paint-status"), "count": text(page, "edit-selected-count")})
        page.screenshot(path=str(OUT / "07-fill-reject.png"))

        (OUT / "report-fill.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
