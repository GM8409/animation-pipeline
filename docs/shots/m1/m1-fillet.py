"""M1-05 / M1-06 手测：圆角实时预览 + 一步撤销 + 「应用」后叠加第二刀。

跑法：node tools/shots.mjs docs/shots/m1/m1-fillet.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, edge_midpoint, face_centroid, open_proto, paint_url

ROOT = "E:/github/animation-pipeline/projects/_m0check"
PROTO = ROOT + "/prototypes/twoquad/proto.json"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent

report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def status(page):
    return text(page, "paint-status") or ""


def text(page, tid):
    el = page.query_selector('[data-testid="{}"]'.format(tid))
    return None if el is None else (el.inner_text() or "").strip()


def dock(page, kind="edit-edge"):
    el = page.query_selector('[data-dock="{}"]'.format(kind))
    return None if el is None else (el.inner_text() or "").strip().replace("\n", " ")


def set_range(page, tid, value):
    page.eval_on_selector(
        '[data-testid="{}"]'.format(tid),
        """(el, v) => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(el, String(v));
            el.dispatchEvent(new Event('input', { bubbles: true }));
        }""",
        value,
    )
    page.wait_for_timeout(700)


def picked_edges(page):
    """从坞文案里抠出「（7-8 / 8-9）」这组选中边。"""
    import re
    m = re.search(r"（([\d\-]+(?: / [\d\-]+)*)）", dock(page) or "")
    if m is None:
        return []
    return [tuple(int(v) for v in item.split("-")) for item in m.group(1).split(" / ")]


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

        # 先点上边 [0,1]，再 Shift 点 [1,2]（共顶点 1 的两条邻边，圆角要共一个角）
        click_scene(page, *edge_midpoint(PROTO, "board", [0, 1]))
        page.wait_for_timeout(150)
        page.keyboard.down("Shift")
        click_scene(page, *edge_midpoint(PROTO, "board", [1, 2]))
        page.keyboard.up("Shift")
        page.wait_for_timeout(150)
        note("before", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:120], "status": status(page)})
        page.screenshot(path=str(OUT / "14-fillet-before.png"))

        pair = picked_edges(page)
        note("two-edges", {"edges": pair, "count": text(page, "edit-selected-count"), "status": status(page)})
        set_range(page, "paint-fillet-segs", 2)
        set_range(page, "paint-fillet-pct", 30)
        note("pct30", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:140], "status": status(page)})
        page.screenshot(path=str(OUT / "15-fillet-pct30.png"))

        set_range(page, "paint-fillet-pct", 40)
        note("pct40", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:140], "status": status(page)})
        page.screenshot(path=str(OUT / "16-fillet-pct40.png"))

        page.keyboard.press("Control+z")
        page.wait_for_timeout(600)
        note("undo1", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:140], "status": status(page)})
        page.screenshot(path=str(OUT / "17-fillet-undo.png"))

        # 面圆角：切面态，点面心选中，再拖幅度
        page.click('[data-testid="paint-sub-face"]')
        page.wait_for_timeout(200)
        click_scene(page, *face_centroid(PROTO, "board", 0))
        page.wait_for_timeout(300)
        note("face-picked", {"count": text(page, "edit-selected-count"), "dock": dock(page, "edit-face")[:120], "status": status(page)})
        set_range(page, "paint-fillet-pct", 30)
        note("face-pct30", {"count": text(page, "edit-selected-count"), "dock": dock(page, "edit-face")[:120], "status": status(page)})
        page.screenshot(path=str(OUT / "18-fillet-face.png"))

        # 「应用」结束会话后再拖：从圆角后的几何再倒一刀（叠加），而不是替换
        page.click('[data-testid="paint-fillet-apply"]')
        page.wait_for_timeout(300)
        set_range(page, "paint-fillet-pct", 40)
        note("face-apply-then-40", {"count": text(page, "edit-selected-count"), "dock": dock(page, "edit-face")[:120], "status": status(page)})
        page.screenshot(path=str(OUT / "19-fillet-face-stack.png"))

        (OUT / "report-fillet.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
