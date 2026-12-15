"""M1-01 手测：边细分（2–32 段）+ 改段数从基准重刷 + 一次编辑一步撤销。

跑法：node tools/shots.mjs docs/shots/m1/m1-subdivide.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, edge_midpoint, open_proto, paint_url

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

        note("before", {"count": text(page, "edit-selected-count"), "dock": text(page, "paint-subdivide")})
        page.screenshot(path=str(OUT / "01-edge-empty.png"))

        # 点上边（契约边 [0,1]）中点：局部坐标，不扫画布像素
        click_scene(page, *edge_midpoint(PROTO, "board", [0, 1]))
        page.wait_for_timeout(150)
        note("edge-hit", {"count": text(page, "edit-selected-count"), "has-sub": page.query_selector('[data-testid="paint-subdivide"]') is not None})
        page.screenshot(path=str(OUT / "02-edge-selected.png"))
        if not (text(page, "edit-selected-count") or "").startswith("已选 1 /"):
            raise SystemExit("没点到边")

        # 段数 8 → 细分
        page.fill('[data-testid="paint-sub-n"]', "8")
        page.click('[data-testid="paint-subdivide"]')
        page.wait_for_timeout(700)
        after8 = text(page, "edit-selected-count") or ""
        note("after-8", {"detail": after8, "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "03-after-8.png"))

        # 改段数 4 → 应从原边重刷成 4 段（点表 32+3，而不是在 8 段上再分）
        page.fill('[data-testid="paint-sub-n"]', "4")
        page.click('[data-testid="paint-subdivide"]')
        page.wait_for_timeout(700)
        after4 = text(page, "edit-selected-count") or ""
        note("after-4", {"detail": after4, "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "04-after-4-rerun.png"))

        # 两次 Ctrl+Z：一次编辑退一步
        page.keyboard.press("Control+z")
        page.wait_for_timeout(500)
        undo1 = text(page, "edit-selected-count") or ""
        page.keyboard.press("Control+z")
        page.wait_for_timeout(500)
        undo2 = text(page, "edit-selected-count") or ""
        note("undo", {"once": undo1, "twice": undo2})
        page.screenshot(path=str(OUT / "05-after-undo2.png"))

        (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
