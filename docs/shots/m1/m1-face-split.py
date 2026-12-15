"""M1-09 手测：拆出选中面 → 新部件，源部件消融这几面。

跑法：node tools/shots.mjs docs/shots/m1/m1-face-split.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）+ prototypes/twoquad。

修法说明（2026-12-15）：旧脚本按画布横向 frac 扫面、拆完还按旧几何期望 dock 行；
改成点契约面心选中左方面，再点「拆出选中面」。dock 文案可能为 None，note 前先兜底。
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


def part_rows(page):
    els = page.query_selector_all('[data-testid^="dock-part-"]')
    return [(e.get_attribute("data-testid"), (e.inner_text() or "").strip().replace("\n", " ")) for e in els]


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
        page.wait_for_timeout(250)
        note("pick", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:130] if dock(page) else None, "parts": part_rows(page)})
        if not (text(page, "edit-selected-count") or "").startswith("已选 1"):
            raise SystemExit("没点中面")
        page.screenshot(path=str(OUT / "28-split-before.png"))

        page.click('[data-testid="paint-face-split"]')
        page.wait_for_timeout(900)
        note("split", {"dock": dock(page)[:140] if dock(page) else None, "parts": part_rows(page), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "29-face-split.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(700)
        note("undo", {"dock": dock(page)[:140] if dock(page) else None, "parts": part_rows(page), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "30-face-split-undo.png"))

        (OUT / "report-face-split.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
