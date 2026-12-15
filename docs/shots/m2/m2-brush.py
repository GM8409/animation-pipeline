"""M2-01 手测：画笔 → 画两笔 → 完成生成手绘实例；清空不落盘。

跑法：node tools/shots.mjs docs/shots/m2/m2-brush.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）+ prototypes/twoquad。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import open_proto, paint_url, stroke_scene

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent
OUT.mkdir(parents=True, exist_ok=True)
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def text(page, tid):
    el = page.query_selector('[data-testid="{}"]'.format(tid))
    return None if el is None else (el.inner_text() or "").strip()


def rows(page):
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
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        note("brush-on", {"note": text(page, "paint-brush-note"), "rows": rows(page)})

        # 局部坐标落笔（世界量），不写画布像素
        stroke_scene(page, [(250, 150), (320, 180), (390, 160)])
        stroke_scene(page, [(270, 260), (350, 280), (420, 250)])
        note("strokes", {"note": text(page, "paint-brush-note")})
        page.screenshot(path=str(OUT / "01-brush-preview.png"))

        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(900)
        note("done", {"rows": rows(page), "part": page.get_attribute('[data-testid="paint-shell"]', "data-part"), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "02-brush-done.png"))

        # 清空不落盘：再画一笔后清空，部件数不变
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        if (page.get_attribute('[data-testid="paint-brush"]', "data-on") or "") != "1":
            page.click('[data-testid="paint-brush"]')
        stroke_scene(page, [(450, 200), (510, 240)])
        before = len(rows(page))
        page.click('[data-testid="paint-brush-clear"]')
        page.wait_for_timeout(300)
        note("clear", {"rows": rows(page), "same": len(rows(page)) == before, "note": text(page, "paint-brush-note")})

        (OUT / "report-brush.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
