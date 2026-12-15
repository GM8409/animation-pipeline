"""M3-08 手测：方向键微移（对象态移实例、右键面板步长、锁层不动、撤销一步）。

判据直接读 `proto.json` 里**当前选中那块**的 `box`（屏幕 px → 素材单位 = px / 视图缩放，
所以断言只看方向与单调性，不写死数值）：
  · 未选实例时右键菜单**没有**步长那行（draw `#popStep` 只在 sel.shapes.length 时露出）；
  · 选 board → 菜单出现「步长」，默认 1，提示「方向键移动 <名字>」；
  · 步长改 5 → ArrowRight 两次 → box.x 变大、ArrowLeft 一次 → 变小；
  · Ctrl+Z 一步回到上一次按键前（一次按键 = 一条编辑）；
  · 锁住图层 1 后按方向键 → box 不动。

跑法：node tools/shots.mjs docs/shots/m3/m3-nudge.py --reset
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import click_scene, open_proto, paint_url, points_of, right_scene

ROOT = "E:/github/animation-pipeline/projects/_m0check"
PROTO = ROOT + "/prototypes/twoquad/proto.json"
BASE = paint_url(ROOT)
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def box_of(part_id):
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    target = next(item for item in proto["parts"] if item["id"] == part_id)
    return target["box"]


def lock_layer1(locked):
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    for layer in proto["layers"]:
        if layer["id"] != "layer1":
            continue
        if locked:
            layer["locked"] = True
        else:
            layer.pop("locked", None)
    pathlib.Path(PROTO).write_text(json.dumps(proto, ensure_ascii=False, indent=2), encoding="utf-8")


def selected(page):
    return page.get_attribute('[data-testid="paint-shell"]', 'data-part') or ''


def points_of_board():
    proto = json.loads(pathlib.Path(PROTO).read_text(encoding="utf-8"))
    target = next(item for item in proto["parts"] if item["id"] == "board")
    paint = target["paint"]
    return paint.get("points") if paint.get("type") == "shape" else None


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        open_proto(page)

        # 1) 没选实例：右键菜单有、步长那行没有
        right_scene(page, -200, -200)
        page.wait_for_timeout(300)
        note("menu-no-selection", {"menu": page.locator('[data-testid="paint-ops-menu"]').count(), "step_row": page.locator('[data-testid="paint-ops-step"]').count()})
        page.screenshot(path=str(OUT / "21-nudge-menu-empty.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)

        # 2) 选 board：走部件坞行点选（画布上点会被上层件截胡，不靠像素/中心猜）
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(300)
        note("pick", {"part": selected(page)})
        before = box_of('board')
        right_scene(page, 62.81, 47.02)
        page.wait_for_timeout(300)
        note("menu-selected", {"step_row": page.locator('[data-testid="paint-ops-step"]').count(), "step": page.input_value('[data-testid="paint-step-px"]'), "hint": page.inner_text('[data-testid="paint-ops-step-hint"]')})
        page.screenshot(path=str(OUT / "22-nudge-menu-step.png"))
        page.fill('[data-testid="paint-step-px"]', '5')
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)

        # 3) 方向键：右两次、左一次
        for _ in range(2):
            page.keyboard.press("ArrowRight")
            page.wait_for_timeout(600)
        right = box_of('board')
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(600)
        back = box_of('board')
        note("arrows", {"before": before, "after_right2": right, "after_left1": back})
        page.screenshot(path=str(OUT / "23-nudge-moved.png"))

        # 4) 撤销一步：回到上一次按键前（不是整段回滚）
        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(800)
        note("undo-one-press", {"box": box_of('board')})

        # 5) 锁层后方向键不动（draw 锁层直接 return）
        lock_layer1(True)
        page.wait_for_timeout(1500)
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(200)
        locked_before = box_of('board')
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(800)
        note("locked-layer", {"selected": selected(page), "before": locked_before, "after": box_of('board')})
        lock_layer1(False)
        page.wait_for_timeout(1500)

        # 6) 编辑态：没选点时方向键不动（编辑态只移点、不兜底移实例）
        page.click('[data-testid="dock-part-board"]')
        page.wait_for_timeout(200)
        page.click('[data-testid="paint-edit"]')
        page.wait_for_timeout(300)
        points_before = points_of_board()
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(600)
        note("edit-no-point", {"mode": page.get_attribute('[data-testid="paint-shell"]', 'data-mode'), "points_unchanged": points_of_board() == points_before})

        # 7) 编辑态选中一个点 → 方向键只挪它（点集按 __paintPoints 局部坐标逐个点）
        page.click('[data-testid="paint-sub-point"]')
        page.wait_for_timeout(300)
        picked = None
        for pt in (points_of(page, "board") or []):
            click_scene(page, pt[0], pt[1])
            page.wait_for_timeout(80)
            count = page.locator('[data-testid="edit-selected-count"]').inner_text() if page.locator('[data-testid="edit-selected-count"]').count() else ''
            if count.startswith('已选 1'):
                picked = pt
                break
        note("edit-pick-point", {"spot": picked, "count": page.locator('[data-testid="edit-selected-count"]').inner_text() if picked is not None else ''})
        if picked is not None:
            page.keyboard.press("ArrowRight")
            page.wait_for_timeout(800)
            note("edit-nudged", {"points": points_of_board()[:5]})
            page.screenshot(path=str(OUT / "24-nudge-edit-point.png"))

        (OUT / "report-nudge.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
