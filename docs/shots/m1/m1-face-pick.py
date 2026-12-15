"""M1-09 · E11 手测：对象态「拆出面…」拾取 → 点一个面 → 拆成新部件。

跑法：node tools/shots.mjs docs/shots/m1/m1-face-pick.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）+ prototypes/twoquad。

修法说明（2026-12-15）：旧脚本点画布中心，命中的是 part3（paint，0 面），所以
「拆出面」按钮（PartPointFields 只在 faceCount ≥ 2 时给）根本不渲染，脚本报"没有拆出面按钮"。
这是选中件不对，不是断言写错：先显式选中 board（2 面），按钮才可达；拾取点改点右方面心。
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
        # 显式选中 board（2 面）：part3 是 paint 0 面，按钮不渲染
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(300)
        note("select", {"part": page.get_attribute('[data-testid="paint-shell"]', "data-part"), "rows": part_rows(page)})
        page.screenshot(path=str(OUT / "31-pick-before.png"))

        btn = page.query_selector('[data-testid="part-face-split"]')
        print("button:", None if btn is None else (btn.inner_text() or "").strip())
        if btn is None:
            raise SystemExit("没有拆出面按钮（选中件的 faceCount < 2）")
        btn.click()
        page.wait_for_timeout(300)
        note("enter", {"label": (page.inner_text('[data-testid="part-face-split"]') or "").strip()})

        # 拾取中：点右方面心（契约面心，骨局部）拆出
        click_scene(page, *face_centroid(PROTO, "board", 1))
        page.wait_for_timeout(700)
        note("pick", {"rows": part_rows(page), "part": page.get_attribute('[data-testid="paint-shell"]', "data-part"), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "32-pick-split.png"))

        note("label-after", {"label": (page.inner_text('[data-testid="part-face-split"]') or "").strip() if page.query_selector('[data-testid="part-face-split"]') else None})
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        page.keyboard.press("Control+z")
        page.wait_for_timeout(800)
        note("undo", {"rows": part_rows(page), "part": page.get_attribute('[data-testid="paint-shell"]', "data-part"), "status": text(page, "paint-status")})
        page.screenshot(path=str(OUT / "33-pick-undo.png"))

        (OUT / "report-face-pick.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
