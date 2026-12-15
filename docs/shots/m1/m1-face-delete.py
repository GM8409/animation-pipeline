"""M1-07 手测：两档删面——「删除整面」专属边落 wire vs「删面清边」边一起清。

跑法：node tools/shots.mjs docs/shots/m1/m1-face-delete.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。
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


def status(page):
    return text(page, "paint-status") or ""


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
        # 点左方面心（契约面心，骨局部）选中
        click_scene(page, *face_centroid(PROTO, "board", 0))
        page.wait_for_timeout(300)
        note("picked", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:120], "status": status(page)})
        page.screenshot(path=str(OUT / "20-face-before.png"))

        page.click('[data-testid="paint-face-delete"]')
        page.wait_for_timeout(700)
        note("delete", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:120], "status": status(page)})
        page.screenshot(path=str(OUT / "21-face-delete.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo1", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:120], "status": status(page)})

        # 重新点左方面心，走「删面清边」
        click_scene(page, *face_centroid(PROTO, "board", 0))
        page.wait_for_timeout(300)
        note("repicked", {"count": text(page, "edit-selected-count"), "status": status(page)})
        page.click('[data-testid="paint-face-delete-clean"]')
        page.wait_for_timeout(700)
        note("clean", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:120], "status": status(page)})
        page.screenshot(path=str(OUT / "22-face-clean.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo2", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:120], "status": status(page)})
        page.screenshot(path=str(OUT / "23-face-clean-undo.png"))

        (OUT / "report-face-delete.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
