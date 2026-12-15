"""M2-06 手绘撤销实测：一次完成 / 一次擦除各一步，会话内多笔不炸批。

跑法：node tools/shots.mjs docs/shots/m2/m2-stroke-undo.py --reset
前提：runner 起 vite（SHOTS_VITE）+ writer（SHOTS_WRITER）。

修法说明（2026-12-15）：旧脚本擦除落点按固定画布像素，布局一变就落空、paint-done 一直禁用；
改成按 part1 契约首笔中段的局部坐标点（click_scene），不再写像素。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, open_proto, paint_url, scene_center, stroke_scene

ROOT = "E:/github/animation-pipeline/projects/_m0check"
PROTO = ROOT + "/prototypes/twoquad/proto.json"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def strokes_of(part_id, proto=PROTO):
    data = json.loads(pathlib.Path(proto).read_text(encoding="utf-8"))
    for part in data["parts"]:
        if part["id"] == part_id:
            paint = part.get("paint") or {}
            return len(paint.get("strokes") or [])
    return None


def ids(proto):
    data = json.loads(pathlib.Path(proto).read_text(encoding="utf-8"))
    return [part["id"] for part in data["parts"]]


def ensure_edit(page, part_id):
    page.click('[data-testid="dock-part-{}"]'.format(part_id))
    page.wait_for_timeout(200)
    if page.get_attribute('[data-testid="paint-shell"]', "data-mode") != "edit":
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(400)
    elif page.get_attribute('[data-testid="paint-shell"]', "data-part") != part_id:
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(300)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        open_proto(page)

        base = strokes_of("part1")
        note("start", {"strokes": base})

        # 编辑 part1 → 会话内连画两笔 → 完成：只落一次
        ensure_edit(page, "part1")
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        # 落笔落在画布上：画布中心世界坐标小幅摆动，不写屏幕像素
        cx, cy = scene_center(page)
        stroke_scene(page, [(cx - 20, cy - 20), (cx + 30, cy + 10)])
        stroke_scene(page, [(cx - 20, cy + 20), (cx + 30, cy + 40)])
        note("draft", {"disk": strokes_of("part1")})
        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(400)
        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        after = strokes_of("part1")
        note("committed", {"strokes": after})

        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(900)
        note("undo-commit", {"strokes": strokes_of("part1"), "status": page.inner_text('[data-testid="paint-status"]')})

        # 擦一笔再撤销：点刚落笔的中心区域（局部坐标，不写屏幕像素）
        ensure_edit(page, "part1")
        page.click('[data-testid="paint-eraser-whole"]')
        page.wait_for_timeout(200)
        before_erase = strokes_of("part1")
        click_scene(page, 10, 10)  # 点 part1 首笔 (2,2)-(18,18) 中段（局部坐标）
        page.click('[data-testid="paint-done"]')
        page.wait_for_timeout(900)
        note("erased", {"before": before_erase, "after": strokes_of("part1")})
        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(900)
        note("undo-erase", {"strokes": strokes_of("part1")})

        # 对象态另起一块：完成一次 → 撤销整批不留残件
        page.click('[data-testid="asset-arm"]')
        page.wait_for_timeout(600)
        arm = pathlib.Path(PROTO).parent.parent / "arm" / "proto.json"
        before_ids = ids(arm)
        page.click('[data-testid="paint-brush"]')
        page.wait_for_timeout(200)
        cx, cy = scene_center(page)
        stroke_scene(page, [(cx - 20, cy - 20), (cx + 30, cy + 10)])
        stroke_scene(page, [(cx - 20, cy + 20), (cx + 30, cy + 40)])
        page.click('[data-testid="paint-brush-done"]')
        page.wait_for_timeout(900)
        made = ids(arm)
        note("batch", {"before": len(before_ids), "after": len(made), "status": page.inner_text('[data-testid="paint-status"]')})
        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(900)
        note("undo-batch", {"ids": ids(arm), "status": page.inner_text('[data-testid="paint-status"]')})

        (OUT / "report-stroke-undo.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
