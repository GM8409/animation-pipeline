"""M1-05 / M1-06 手测：圆角实时预览 + 一步撤销 + 「应用」后叠加第二刀。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m1\\m1-fillet.py
前提：vite dev（本机占用在 localhost:5199，脚本里 PORT 可改）+ writer（127.0.0.1:5180，project=projects/_m0check）。
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

PORT = 5199
ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:{port}/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(port=PORT, root=ROOT.replace("/", "%2F"))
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


def pick_edge(page):
    box = page.query_selector("canvas").bounding_box()
    cx = box["x"] + box["width"] / 2
    y = box["y"] + 20
    while y < box["y"] + box["height"] - 20:
        page.mouse.click(cx, y)
        page.wait_for_timeout(40)
        if (text(page, "edit-selected-count") or "").startswith("已选 1 /"):
            return (cx, y)
        y += 6
    return None


def picked_edges(page):
    """从坞文案里抠出「（7-8 / 8-9）」这组选中边。"""
    import re
    m = re.search(r"（([\d\-]+(?: / [\d\-]+)*)）", dock(page) or "")
    if m is None:
        return []
    return [tuple(int(v) for v in item.split("-")) for item in m.group(1).split(" / ")]


def adjacent(pair):
    if len(pair) != 2:
        return False
    a, b = pair
    return len(set(a) & set(b)) == 1


def pick_adjacent(page, spot):
    """在第一条边附近 Shift 点，凑出两条共端点的边（圆角要两条邻边共一个角）。"""
    cx, y0 = spot
    for dx in range(-40, 41, 5):
        for dy in (-14, -8, -4, 0, 4, 8, 14):
            page.keyboard.down("Shift")
            page.mouse.click(cx + dx, y0 + dy)
            page.keyboard.up("Shift")
            page.wait_for_timeout(80)
            count = text(page, "edit-selected-count") or ""
            pair = picked_edges(page)
            if count.startswith("已选 2 /"):
                if adjacent(pair):
                    return pair
                page.keyboard.down("Shift")
                page.mouse.click(cx + dx, y0 + dy)
                page.keyboard.up("Shift")
                page.wait_for_timeout(80)
            elif count.startswith("已选 0 /"):
                page.mouse.click(cx, y0)
                page.wait_for_timeout(80)
    return picked_edges(page)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)

        page.query_selector('[data-testid^="dock-part-"]').click()
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-sub-edge"]')
        page.wait_for_timeout(200)
        spot = pick_edge(page)
        if spot is None:
            note("pick", {"ok": False, "dock": dock(page)})
            browser.close()
            return
        note("before", {"count": text(page, "edit-selected-count"), "dock": dock(page)[:120], "status": status(page)})
        page.screenshot(path=str(OUT / "14-fillet-before.png"))

        pair = pick_adjacent(page, spot)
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

        # 面圆角：切面态，点面中心选中，再拖幅度
        page.click('[data-testid="paint-sub-face"]')
        page.wait_for_timeout(200)
        box = page.query_selector("canvas").bounding_box()
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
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
