"""M1-08 手测：消融面 / 融并面（Shift 加选面）。

跑法：node tools/shots.mjs docs/shots/m1/m1-face-melt.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）；工程里备了 prototypes/twoquad（两个共用边的方块）。

修法说明（2026-12-15）：旧脚本按画布横向 frac 扫第二面，布局一变就落空；改成点契约面心
（face_centroid，骨局部）——左方面心 plain 点选，右方面心 Shift 加选。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, face_centroid, open_proto, paint_url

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


def dock(page, kind="edit-face"):
    el = page.query_selector('[data-dock="{}"]'.format(kind))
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
        page.click('[data-testid="paint-sub-face"]')
        page.wait_for_timeout(200)

        # 左方面心 plain 点选 → 已选 1；右方面心 Shift 加选 → 已选 2
        click_scene(page, *face_centroid(PROTO, "board", 0))
        page.wait_for_timeout(250)
        note("pick-first", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:110]})
        if not (text(page, "edit-selected-count") or "").startswith("已选 1"):
            raise SystemExit("没点中左方面")

        page.keyboard.down("Shift")
        click_scene(page, *face_centroid(PROTO, "board", 1))
        page.keyboard.up("Shift")
        page.wait_for_timeout(250)
        note("pick-second", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:110]})
        if not (text(page, "edit-selected-count") or "").startswith("已选 2"):
            raise SystemExit("Shift 没加选到第二面")
        page.screenshot(path=str(OUT / "24-twofaces.png"))

        page.click('[data-testid="paint-face-dissolve"]')
        page.wait_for_timeout(700)
        note("dissolve", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:130], "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "25-face-dissolve.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo-dissolve", {"dock": dock(page)[:130], "status": text(page, "paint-status")})

        # 重新点左方面心，走融并面
        click_scene(page, *face_centroid(PROTO, "board", 0))
        page.wait_for_timeout(250)
        note("repick", {"count": text(page, "edit-selected-count")})
        page.click('[data-testid="paint-face-melt"]')
        page.wait_for_timeout(700)
        note("melt", {"dock": dock(page)[:140], "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "26-face-melt.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo-melt", {"dock": dock(page)[:140], "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "27-face-melt-undo.png"))

        (OUT / "report-face-melt.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
