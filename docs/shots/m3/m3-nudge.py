"""M3-08 手测：方向键微移（对象态移实例、右键面板步长、锁层不动、撤销一步）。

判据直接读 `proto.json` 里**当前选中那块**的 `box`（屏幕 px → 素材单位 = px / 视图缩放，
所以断言只看方向与单调性，不写死数值）：
  · 未选实例时右键菜单**没有**步长那行（draw `#popStep` 只在 sel.shapes.length 时露出）；
  · 选 board → 菜单出现「步长」，默认 1，提示「方向键移动 <名字>」；
  · 步长改 5 → ArrowRight 两次 → box.x 变大、ArrowLeft 一次 → 变小；
  · Ctrl+Z 一步回到上一次按键前（一次按键 = 一条编辑）；
  · 锁住图层 1 后按方向键 → box 不动。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m3\\m3-nudge.py
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:5199/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(root=ROOT.replace("/", "%2F"))
PROTO = pathlib.Path("E:/github/animation-pipeline/projects/_m0check/prototypes/twoquad/proto.json")
OUT = pathlib.Path(__file__).parent
report = []


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def box_of(part_id):
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    target = next(item for item in proto["parts"] if item["id"] == part_id)
    return target["box"]


def lock_layer1(locked):
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    for layer in proto["layers"]:
        if layer["id"] != "layer1":
            continue
        if locked:
            layer["locked"] = True
        else:
            layer.pop("locked", None)
    PROTO.write_text(json.dumps(proto, ensure_ascii=False, indent=2), encoding="utf-8")


def selected(page):
    return page.get_attribute('[data-testid="paint-shell"]', 'data-part') or ''


def points_of(part_id):
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    target = next(item for item in proto["parts"] if item["id"] == part_id)
    paint = target["paint"]
    return paint.get("points") if paint.get("type") == "shape" else None


def pick_board(page, box):
    """左半有手绘锯齿，逐格点过去直到选中 board。"""
    for gy in range(300, 660, 60):
        for gx in range(160, 760, 40):
            spot = (box["x"] + gx, box["y"] + gy)
            page.mouse.click(*spot)
            page.wait_for_timeout(120)
            if selected(page) == 'board':
                return spot
    return None


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)

        canvas = page.locator('[data-testid="paint-shell"] canvas')
        box = canvas.bounding_box()

        # 1) 没选实例：右键菜单有、步长那行没有
        page.mouse.click(box["x"] + 700, box["y"] + 60, button="right")
        page.wait_for_timeout(300)
        note("menu-no-selection", {"menu": page.locator('[data-testid="paint-ops-menu"]').count(), "step_row": page.locator('[data-testid="paint-ops-step"]').count()})
        page.screenshot(path=str(OUT / "21-nudge-menu-empty.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)

        # 2) 选 board，右键看步长行
        spot = pick_board(page, box)
        note("pick", {"part": selected(page), "spot": spot})
        before = box_of('board')
        if spot is not None:
            page.mouse.click(*spot, button="right")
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
        pick_board(page, box)
        locked_before = box_of('board')
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(800)
        note("locked-layer", {"selected": selected(page), "before": locked_before, "after": box_of('board')})
        lock_layer1(False)
        page.wait_for_timeout(1500)

        # 6) 编辑态：没选点时方向键不动（编辑态只移点、不兜底移实例）
        page.mouse.click(*spot)
        page.wait_for_timeout(300)
        page.keyboard.press("Tab")
        page.wait_for_timeout(600)
        points_before = points_of('board')
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(600)
        note("edit-no-point", {"mode": page.get_attribute('[data-testid="paint-shell"]', 'data-mode'), "points_unchanged": points_of('board') == points_before})

        # 7) 编辑态选中一个点 → 方向键只挪它
        picked = None
        for gy in range(240, 700, 24):
            for gx in range(120, 780, 24):
                candidate = (box["x"] + gx, box["y"] + gy)
                page.mouse.click(*candidate)
                page.wait_for_timeout(80)
                count = page.locator('[data-testid="edit-selected-count"]').inner_text() if page.locator('[data-testid="edit-selected-count"]').count() else ''
                if count.startswith('已选 1'):
                    picked = candidate
                    break
            if picked is not None:
                break
        note("edit-pick-point", {"spot": picked, "count": page.locator('[data-testid="edit-selected-count"]').inner_text() if picked is not None else ''})
        if picked is not None:
            page.keyboard.press("ArrowRight")
            page.wait_for_timeout(800)
            note("edit-nudged", {"points": points_of('board')[:5]})
            page.screenshot(path=str(OUT / "24-nudge-edit-point.png"))

        (OUT / "report-nudge.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
