"""A 簇 · 对象态骨实例交互：左键点骨 → 骨属性坞；右键菜单反映骨选择 → 删除骨树落盘。

旧的 `test_paint_object_bones.py` 只数全画布骨色像素，任何绿色 / 黄色像素（选中框、文字抗锯齿）
都会误判，也不验证骨真的出现在它世界坐标映射的像素上。这里改用 `window.__paintBone(id)`
拿这一帧真画出的骨段世界坐标，按 `__paintView` + dpr 映射到设备像素，沿线 / 关节邻域采样
`getImageData`，并在远离骨和部件盒的对照点采样，证明探针有区分力（覆盖层没画时 on 必须为 0）。

夹具 card：骨在 part1 盒外、适配只量部件盒，所以先用真实手势（滚轮缩小 / 中键平移）把目标骨
带进视野，再读 `__paintView` 重新映射——不点 UI 造状态，选中本身就是被测行为。
"""
import time

from conftest import disk, parts, state, view

TARGET = "bone2"  # 父骨；删它会连后代 bone3 一起没；夹具里只剩另一棵根骨 root


# ── 骨像素探针：沿线三分点 + 两端关节邻域，数骨色像素；对照点要求 0 ──────────────
_PROBE = """(boneId) => {
  const c = document.querySelector('canvas');
  if (!c) return { on: -1, off: -1 };
  const ctx = c.getContext('2d');
  const cam = window.__paintView;
  const stick = window.__paintBone(boneId);
  if (!cam || !stick) return { on: -1, off: -1 };
  const dpr = window.devicePixelRatio || 1;
  const w = c.width, h = c.height;
  const mx = (stick.x1 + stick.x2) / 2, my = (stick.y1 + stick.y2) / 2;
  const pts = [
    [stick.x1, stick.y1], [stick.x2, stick.y2],
    [mx, my],
    [stick.x1 * 0.75 + stick.x2 * 0.25, stick.y1 * 0.75 + stick.y2 * 0.25],
    [stick.x1 * 0.25 + stick.x2 * 0.75, stick.y1 * 0.25 + stick.y2 * 0.75],
  ];
  const boneColor = (d) => {
    const r = d[0], g = d[1], b = d[2];
    const green = g > r + 20 && g > b + 12 && g > 70;          // #39d98a 骨线 / #2a8a5c 关节
    const yellow = r > 170 && g > 140 && b < 170 && r - b > 40; // #ffd166 选中
    return green || yellow;
  };
  let on = 0;
  for (const [wx, wy] of pts) {
    const cx = Math.round((wx * cam.scale + cam.ox) * dpr);
    const cy = Math.round((wy * cam.scale + cam.oy) * dpr);
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const data = ctx.getImageData(x, y, 1, 1).data;
      if (boneColor(data)) on++;
    }
  }
  // 对照：画布左上角空白处（缩放后内容居中，角落不落骨也不落部件盒）。
  let off = 0;
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
    const x = Math.round(15 * dpr) + dx, y = Math.round(15 * dpr) + dy;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const data = ctx.getImageData(x, y, 1, 1).data;
    if (boneColor(data)) off++;
  }
  return { on, off };
}"""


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
    每步重读 cam 重新判断；不点 UI、不写状态。"""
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
        # 中键平移：一次拖满，把中点直接拉到画布中心（ox+dx 右移，dx 负则内容左移）。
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


def test_object_bone_pick_rightclick_menu_delete(app, writer):
    page, errors = app
    assert state(page)["mode"] == "object", "默认落在实例态（对象模式）"

    # 先把目标骨带进视野（真实手势：滚轮缩小 / 中键平移）。
    assert _bring_into_view(page, TARGET), "目标骨没能带进画布"

    # a) 探针：骨真的画在它世界坐标映射的像素上；对照点无骨色。
    probe = page.evaluate(_PROBE, TARGET)
    assert probe["on"] > 0, f"骨段邻域应采到骨色像素：{probe}"
    assert probe["off"] == 0, f"对照点不该有骨色像素：{probe}"

    # b) 左键真实点骨（中点），选中本身就是被测行为。
    stick = _stick(page, TARGET)
    x, y = _screen_xy(page, (stick["x1"] + stick["x2"]) / 2, (stick["y1"] + stick["y2"]) / 2)
    page.mouse.click(x, y)
    page.wait_for_timeout(400)
    page.wait_for_function("(id) => window.PAINTLAB.state().bone === id", arg=TARGET)

    # c) 骨属性坞可见：state 里 shape 坞开着，DOM 标题「骨属性」、面板在，不是「未选中」。
    st = state(page)
    assert "shape" in st["docks"], f"单选骨应开 shape 坞：{st['docks']}"
    dock = page.locator('[data-dock="shape"]:not([hidden])')
    assert dock.is_visible(), "骨属性坞应可见"
    assert "骨属性" in dock.inner_text(), f"坞标题应切成骨属性：{dock.inner_text()[:80]}"
    assert page.locator('[data-testid="paint-bone-dock"]').count() == 1, "骨属性面板应渲染"
    assert page.locator('[data-testid="paint-bone-id"]').count() == 1, "骨 id / 父只读行应在"

    # d) 右键同一根骨：菜单可见、走 draw pop 样式、反映已选骨（不是未选中），删除骨可点。
    page.mouse.click(x, y, button="right")
    menu = page.locator('[data-testid="paint-ops-menu"]')
    assert menu.is_visible(), "右键应打开操作菜单"
    cls = menu.get_attribute("class") or ""
    assert "pop" in cls, f"菜单外壳应走 draw 的 .pop：{cls}"
    assert menu.locator(".pop-btn").count() >= 1, "按钮应走 draw 的 .pop-btn"
    assert "未选中" not in menu.inner_text(), "菜单不该说未选中"
    delete = menu.locator('[data-testid="paint-ops-delete"]')
    assert delete.is_enabled(), "删除骨应可点"
    assert "删除骨" in delete.inner_text(), f"纯骨选择文案应为删除骨：{delete.inner_text()}"
    # 纯骨选择：实例项（置顶 / 置底 / 镜像 / 步长）隐藏。
    assert menu.locator('[data-testid="paint-ops-top"]').count() == 0, "纯骨不显示置于顶层"
    assert menu.locator('[data-testid="paint-ops-bottom"]').count() == 0, "纯骨不显示置于底层"
    assert menu.locator('[data-testid="paint-ops-mirror"]').count() == 0, "纯骨不显示镜像复制"
    assert menu.locator('[data-testid="paint-ops-step"]').count() == 0, "纯骨不显示步长区"

    # e) 点「删除骨」：state 清掉；落盘 proto.json 里 bone2 及后代 bone3 消失，另一棵根骨 root 保留。
    delete.click()
    page.wait_for_function("() => window.PAINTLAB.state().bone === null")
    proto = disk(writer, "card")
    ids = [bone["id"] for bone in proto["bones"]]
    assert TARGET not in ids, f"bone2 应从落盘 proto 消失：{ids}"
    assert "bone3" not in ids, f"后代 bone3 应随 bone2 一起没：{ids}"
    assert "root" in ids, f"另一棵根骨 root 不该被删：{ids}"
    assert not errors, errors[:3]


def test_object_delete_child_bone_deletes_whole_tree(app, writer):
    """对象态删子骨：回到根，整棵骨树（bone2 + bone3）一起删（draw 的 deleteBoneTrees → boneTreeIds）。

    对象态里骨是一个整体：选中的哪怕是最末端的子骨，也按它所在整棵骨树的范围删除，
    不会留下父骨孤零零挂着；夹具里另一棵根骨 root 一根不动。
    """
    page, errors = app
    assert state(page)["mode"] == "object", "默认落在实例态（对象模式）"
    CHILD, PARENT = "bone3", "bone2"

    assert _bring_into_view(page, CHILD), "目标子骨没能带进画布"
    stick = _stick(page, CHILD)
    x, y = _screen_xy(page, (stick["x1"] + stick["x2"]) / 2, (stick["y1"] + stick["y2"]) / 2)

    # 左键点中子骨（选中本身就是被测行为），再右键打开操作菜单。
    page.mouse.click(x, y)
    page.wait_for_function("(id) => window.PAINTLAB.state().bone === id", arg=CHILD)
    page.mouse.click(x, y, button="right")
    delete = page.locator('[data-testid="paint-ops-menu"] [data-testid="paint-ops-delete"]')
    assert delete.is_visible() and delete.is_enabled(), "右键菜单里的删除骨应可点"
    delete.click()
    page.wait_for_function("() => window.PAINTLAB.state().bone === null")
    page.wait_for_timeout(300)

    proto = disk(writer, "card")
    ids = [bone["id"] for bone in proto["bones"]]
    assert CHILD not in ids, f"子骨 {CHILD} 应被删：{ids}"
    assert PARENT not in ids, f"对象态删子骨应连根骨 {PARENT} 一起删（整棵树口径）：{ids}"
    assert "root" in ids, f"另一棵根骨 root 不该被删：{ids}"
    assert not errors, errors[:3]


def _open_layers(page):
    page.locator('[data-testid="paint-layers"]').click()
    page.wait_for_selector('[data-testid="paint-layer-skeleton"]')
    page.wait_for_timeout(200)


def test_bone_pick_enters_bone_edit(app):
    """选中骨点真实「编辑」按钮 → 编辑 · 骨（不是编辑 · 点）。

    对齐 draw `enterEditBone`：开 rig 坞、关点/线/面/骨架树坞，清实例选择、保留骨选择；
    画布这一帧真画出骨；点/边/面几何编辑路由被拦住（拖不出点、不改几何）。
    """
    page, errors = app
    assert state(page)["mode"] == "object", "默认落在实例态（对象模式）"

    assert _bring_into_view(page, TARGET), "目标骨没能带进画布"
    probe = page.evaluate(_PROBE, TARGET)
    assert probe["on"] > 0, f"骨段邻域应采到骨色像素：{probe}"
    assert probe["off"] == 0, f"对照点不该有骨色像素：{probe}"

    # 真实左键点骨选中。
    stick = _stick(page, TARGET)
    x, y = _screen_xy(page, (stick["x1"] + stick["x2"]) / 2, (stick["y1"] + stick["y2"]) / 2)
    page.mouse.click(x, y)
    page.wait_for_function("(id) => window.PAINTLAB.state().bone === id", arg=TARGET)

    # 真实点「编辑」按钮（走同一个 setMode 路径）。
    page.locator('[data-testid="paint-edit"]').click()
    page.wait_for_function(
        "() => window.PAINTLAB.state().mode === 'edit' && window.PAINTLAB.state().editSub === 'bone'"
    )

    st = state(page)
    assert st["part"] is None, "进编辑 · 骨应清掉实例选择"
    assert st["bone"] == TARGET, "骨选择应保留"
    docks = set(st["docks"])
    assert "rig" in docks, f"编辑 · 骨应开「骨架结构」坞：{docks}"
    assert not ({"edit-point", "edit-edge", "edit-face", "rigtree"} & docks), f"不该挂点/线/面/骨架树坞：{docks}"

    # 画布这一帧确实画出骨（骨色像素 on>0、对照点 off==0）。
    probe = page.evaluate(_PROBE, TARGET)
    assert probe["on"] > 0, f"编辑 · 骨下骨仍应画在画布上：{probe}"
    assert probe["off"] == 0, f"对照点不该有骨色像素：{probe}"

    # 几何编辑路由被拦住：编辑叠加层空（编辑 · 骨不画几何点，快照为 null 也算空）、没选中点；
    # 点实例盒也不进点拖拽。
    ev = page.evaluate("() => window.PAINTLAB.editView()")
    assert ev is None or ev["shown"] is False, f"编辑 · 骨不该画出几何点：{ev}"
    assert st["point"] is None, "不该选中几何点"

    pid = parts(page)[0]["id"]
    center = page.evaluate("(id) => window.__paintPart(id)", pid)
    if center is not None:
        px, py = _screen_xy(page, center["x"], center["y"])
        page.mouse.click(px, py)
        page.wait_for_timeout(200)
        after = state(page)
        assert after["editSub"] == "bone", f"点实例不该把骨架态切成点/线/面：{after}"
        assert after["point"] is None, "点实例不该选中几何点"
        ev2 = page.evaluate("() => window.PAINTLAB.editView()")
        assert ev2 is None or ev2["shown"] is False, f"点实例后仍不该画出几何点：{ev2}"

    assert not errors, errors[:3]


def test_edit_disabled_when_skeleton_hidden(app):
    """骨架隐藏时选中骨的「编辑」按钮禁用，原因同 draw `editView`：骨架当前隐藏，请先显示。"""
    page, errors = app
    assert _bring_into_view(page, TARGET), "目标骨没能带进画布"
    stick = _stick(page, TARGET)
    x, y = _screen_xy(page, (stick["x1"] + stick["x2"]) / 2, (stick["y1"] + stick["y2"]) / 2)
    page.mouse.click(x, y)
    page.wait_for_function("(id) => window.PAINTLAB.state().bone === id", arg=TARGET)

    _open_layers(page)
    eye = page.locator('[data-testid="paint-layer-skeleton-eye"]')
    eye.click()
    page.wait_for_function("() => window.PAINTLAB.state().bonesVisible === false")

    btn = page.locator('[data-testid="paint-edit"]')
    assert btn.is_disabled(), "骨架隐藏时选中骨的编辑按钮应禁用"
    assert "骨架当前隐藏" in (btn.get_attribute("title") or ""), f"禁用原因应同 draw 口径：{btn.get_attribute('title')}"

    # 再显示：按钮恢复可点。
    eye.click()
    page.wait_for_function("() => window.PAINTLAB.state().bonesVisible === true")
    assert not btn.is_disabled(), "骨架重新显示后编辑按钮应恢复"
    assert not errors, errors[:3]
