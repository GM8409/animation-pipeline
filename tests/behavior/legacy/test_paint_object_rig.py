"""实例态（对象模式）拖子骨回归：选中 bone3 拖动，整棵树跟着走、子骨关节不断开。

draw 口径（`apps/paint/src/rig/skeleton.js:171-207` `selectedBoneTreeIds`）：对象态选中任一骨，
外框与变换作用域覆盖该骨所在整棵树（回到根 + 展开全树），所以拖子骨时父骨一起动，
子骨关节始终贴在父骨末端（draw 测试 `tests/studio/test_objsel.py:383-425`）。

夹具 card 骨链：bone2(parent=null, len=75.3438) → bone3(parent=bone2, x=75.3438, y=0,
ang=-69.8837, len=41.6655)，子骨刚好接在父骨末端。

全链路走真实鼠标事件（`page.mouse`），不直接调 PAINTLAB 改骨数据；落盘结果读服务端
`proto.json`（`conftest.disk`，writer 每次请求重读盘）。

注：PAINTLAB 当前不暴露可读的 OBB / 作用域集合（`host/paint/paint-lab.ts` 的 state 只有
`bone` 单选 id），这里不为读不到的内部状态硬造钩子，作用域覆盖整树这件事由拖动结果
（父骨跟着走 + 关节没断开）间接锁住。
"""
import time

from conftest import disk, state, view

PARENT = "bone2"  # 父骨（根）；整棵树是 bone2 → bone3
CHILD = "bone3"   # 子骨：刚好接在 bone2 末端（x=75.3438, y=0）

# 关节贴末端的容差：proto 落盘 round4（4 位小数），留 1e-3 余量。
ATTACH_TOL = 1e-3
# 父骨位移判据：超过 1 个原型单位才算整树跟着走（排除 round4 抖动）。
MOVE_EPS = 1.0


def _canvas_box(page):
    return page.locator('[data-testid="paint-canvas"]').bounding_box()


def _screen_xy(page, wx, wy):
    """世界坐标 → 客户区坐标（cam = viewRef ?? fit，绘制坐标是 CSS px）。"""
    cam = view(page)
    box = _canvas_box(page)
    sx = wx * cam["scale"] + cam["ox"]
    sy = wy * cam["scale"] + cam["oy"]
    return box["x"] + sx, box["y"] + sy


def _stick(page, bone_id):
    return page.evaluate("(id) => window.__paintBone(id)", bone_id)


def _bring_into_view(page, bone_id, max_steps=80):
    """滚轮缩小 + 中键平移，把骨段中点搬进画布中央安全区（坞面板底下点不到）。
    每步重读 cam 重新判断；不点 UI、不写状态。口径照 test_paint_bone_select.py。"""
    box = _canvas_box(page)
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    deadline = time.time() + 12
    for _ in range(max_steps):
        if time.time() > deadline:
            return False
        stick = _stick(page, bone_id)
        cam = view(page)
        if stick is None or cam is None:
            page.wait_for_timeout(120)
            continue
        mx = (stick["x1"] + stick["x2"]) / 2 * cam["scale"] + cam["ox"]
        my = (stick["y1"] + stick["y2"]) / 2 * cam["scale"] + cam["oy"]
        inside = 0 <= mx <= box["width"] and 0 <= my <= box["height"]
        # 左边坞栏约 460px、右侧坞面板约 260px，上下留边；中央才是画布可点区。
        safe = 80 <= mx <= box["width"] - 300 and 80 <= my <= box["height"] - 80
        if safe:
            return True
        if not inside and cam["scale"] > 0.12:
            page.mouse.move(cx, cy)
            page.mouse.wheel(0, 400)  # deltaY>0 = 缩小（paint-canvas-zoom）
            page.wait_for_timeout(120)
            continue
        # 中键平移：一次拖满，把中点直接拉到画布中心。
        dx = box["width"] / 2 - mx
        dy = box["height"] / 2 - my
        page.mouse.move(cx, cy)
        page.mouse.down(button="middle")
        page.mouse.move(cx + dx, cy + dy, steps=12)
        # 必须显式 up(button="middle")：漏了 button 会把 Playwright 的鼠标状态卡在中键按下，
        # 之后所有 click 都只剩 click 事件、pointerdown 不再派发（左键点骨就选不中）。
        page.mouse.up(button="middle")
        page.wait_for_timeout(150)
    return False


def _bone_by_id(proto, bone_id):
    return next((b for b in proto["bones"] if b["id"] == bone_id), None)


def _wait_disk(writer, pred, label, timeout=4.0):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = disk(writer, "card")
        if pred(last):
            return last
        time.sleep(0.05)
    raise AssertionError(f"{label}：磁盘没等到预期更新，最后读到 {last}")


def test_object_drag_child_bone_moves_tree_and_keeps_joint(app, writer):
    """对象态点中子骨拖动：整棵树（含父骨）一起平移，子骨关节仍贴在父骨末端、不断开。"""
    page, errors = app
    assert state(page)["mode"] == "object", "默认落在实例态（对象模式）"

    # 先把目标子骨带进视野（真实手势：滚轮缩小 / 中键平移）。
    assert _bring_into_view(page, CHILD), "目标子骨没能带进画布"

    before = disk(writer, "card")
    b2_before = _bone_by_id(before, PARENT)
    b3_before = _bone_by_id(before, CHILD)
    assert b2_before is not None and b3_before is not None, f"夹具骨链缺失：{[b['id'] for b in before['bones']]}"
    # 前置：子骨本来就接在父骨末端。
    assert abs(b3_before["x"] - b2_before["len"]) < ATTACH_TOL, (
        f"夹具前提：bone3 应接在 bone2 末端：{b3_before}"
    )
    assert abs(b3_before["y"]) < ATTACH_TOL, f"夹具前提：bone3 的 y 应为 0：{b3_before}"

    # 左键真实点中子骨段中点（选中本身就是被测行为）。
    stick = _stick(page, CHILD)
    x, y = _screen_xy(page, (stick["x1"] + stick["x2"]) / 2, (stick["y1"] + stick["y2"]) / 2)
    page.mouse.move(x, y)
    page.wait_for_timeout(60)
    page.mouse.down()
    # 按住拖一段距离（右 60、下 30 CSS px，分步派发 move）。
    page.mouse.move(x + 60, y + 30, steps=6)
    page.wait_for_timeout(80)
    page.mouse.up()

    # 等落盘：writer 每次请求重读盘；拖动抬手才提交一条 rig 编辑。
    after = _wait_disk(
        writer,
        lambda proto: (lambda b2: b2 is not None and (
            abs(b2["x"] - b2_before["x"]) > MOVE_EPS or abs(b2["y"] - b2_before["y"]) > MOVE_EPS
        ))(_bone_by_id(proto, PARENT)),
        "松手后磁盘父骨跟着整树平移",
    )
    b2 = _bone_by_id(after, PARENT)
    b3 = _bone_by_id(after, CHILD)

    # a) 整棵树跟着走：父骨 bone2 不能原地不动（draw 作用域 = 整棵树，回到根 + 展开全树）。
    moved = abs(b2["x"] - b2_before["x"]) > MOVE_EPS or abs(b2["y"] - b2_before["y"]) > MOVE_EPS
    assert moved, (
        f"拖动子骨后父骨应随整棵树一起平移：bone2 ({b2_before['x']}, {b2_before['y']}) "
        f"→ ({b2['x']}, {b2['y']})"
    )

    # b) 关节没断开：bone3 仍接在 bone2 末端（x == bone2.len、y == 0），没从父骨末端滑脱。
    assert abs(b3["x"] - b2["len"]) < ATTACH_TOL, (
        f"bone3 应仍接在 bone2 末端：bone3.x={b3['x']}，bone2.len={b2['len']}，骨链={b3}"
    )
    assert abs(b3["y"]) < ATTACH_TOL, f"bone3 的 y 应为 0（关节贴末端）：{b3}"

    # c) 选择集不变：拖完仍选中 bone3（不松手就换选父骨 / 清空）。
    assert state(page)["bone"] == CHILD, f"松手后选中骨应仍是 {CHILD}：{state(page)['bone']}"
    assert not errors, errors[:3]
