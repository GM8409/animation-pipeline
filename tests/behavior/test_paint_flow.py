"""绘画台行为测试（一）：创建 / 对象↔编辑的视角 / 实色预览。

（「选中 → 实例属性坞弹回」已并入 test_paint_props.py 的面板用例。）

**一组行为一条用例，状态靠 `window.PAINTLAB` 造，不点 UI。**
落盘结果用服务端口径验证：直接读 writer 工程目录里的 `proto.json`，不只信页面状态。

对照 draw：`tests/serial/test_mode_isolation.py::test_edit_fit_only_on_fresh_entry`
（首进编辑才 fit / 编辑内换子态不动 / 带草稿重进恢复编辑视角 / 出编辑还原对象态视角）。
"""
import json

from conftest import disk_part, parts, state, view
from paint_scene import create_instance, new_proto


def _box_close(a, b, tol=0.5):
    return all(abs(a[k] - b[k]) < tol for k in ("w", "h"))


def test_create_rect(app, writer):
    """创建矩形：创建坞自己开 → 新件自动选中 → 完成落盘（服务端读得到）→ 盒对 → 视角没被重排。"""
    page, errors = app
    before = view(page)
    pid = page.evaluate("() => window.PAINTLAB.create('rect', [[-60, -40], [60, 40]])")
    assert pid is not None
    page.wait_for_function("(s) => window.PAINTLAB.state().part === s", arg=pid)
    st = state(page)
    assert "create" in st["docks"], f"创建坞应该自己开着，不用手点：{st['docks']}"
    assert st["pending"] == pid, "待定实例应挂上"
    assert st["createOpen"] is True and st["createTool"] == "rect", "落件后创建仍开着，选项还得能接着调"

    assert page.evaluate("() => window.PAINTLAB.commit()") is True, "完成应被服务端收下"
    page.wait_for_function("(s) => window.PAINTLAB.parts().some((x) => x.id === s)", arg=pid)
    page.wait_for_function("() => !window.PAINTLAB.state().docks.includes('create')")
    st = state(page)
    assert st["createOpen"] is False and st["createTool"] is None and st["pending"] is None, "完成后退创建"
    assert st["part"] == pid, "落盘后新件仍选中（完成不该把选择也清掉）"
    assert "shape" in st["docks"], f"退出创建后回到实例属性：{st['docks']}"
    made = next(x for x in parts(page) if x["id"] == pid)
    assert _box_close(made["box"], {"w": 120, "h": 80}), "盒就是拖出来的那块 120×80：" + json.dumps(made["box"])
    assert view(page) == before, "创建不该把视角重排（fit 只在没 fit 或画布尺寸变时算）"

    on_disk = disk_part(writer, pid)
    assert on_disk is not None, "服务端应读得到刚创建的那块"
    assert _box_close(on_disk["box"], {"w": 120, "h": 80})
    assert not errors, errors[:3]


def test_create_dock_flow(app):
    """创建坞三步（2026-12-17 口径）：
    1) 点「创建」不预选类型 —— 坞里先只有「类型」一行；
    2) 选中类别 → 级联选项 + 完成 / 取消一起出现，但还没件，两颗按钮灰色；
    3) 落了待定件 → 完成 / 取消可点，级联选项仍能改（调圆角实时重建这件）。
    """
    page, errors = app
    page.evaluate("() => window.PAINTLAB.createToggle()")
    page.wait_for_function("() => window.PAINTLAB.state().createOpen === true")
    st = state(page)
    assert st["createTool"] is None, "点「创建」不该替用户预选类型"
    assert "create" in st["docks"]
    dock = page.locator('.dock[data-dock="create"]')
    assert dock.is_visible()
    assert dock.locator(".seg button").count() == 5, "五类可创建类别都在（线 / 矩形 / 圆形 / 多边形 / 骨）"
    assert page.locator('[data-testid="paint-opt-fillet"]').count() == 0, "没选类别时不该有级联内容"
    assert page.locator('[data-testid="paint-create-done"]').count() == 0, "没选类别时不该有完成"
    assert page.locator('[data-testid="paint-create-cancel"]').count() == 0, "没选类别时不该有取消"

    page.evaluate("() => window.PAINTLAB.createPick('rect')")
    page.wait_for_function("() => window.PAINTLAB.state().createTool === 'rect'")
    assert page.locator('[data-testid="paint-opt-square"]').is_visible(), "选中矩形后级联选项同时出现"
    assert page.locator('[data-testid="paint-opt-fillet"]').is_visible()
    done = page.locator('[data-testid="paint-create-done"]')
    cancel = page.locator('[data-testid="paint-create-cancel"]')
    assert done.is_visible() and cancel.is_visible(), "完成 / 取消同时存在"
    assert done.is_disabled() and cancel.is_disabled(), "还没创建，所以都是灰的"

    pid = page.evaluate("() => window.PAINTLAB.create('rect', [[-60, -40], [60, 40]])")
    page.wait_for_function("(s) => window.PAINTLAB.state().pending === s", arg=pid)
    assert not done.is_disabled() and not cancel.is_disabled(), "落件后完成 / 取消可点"
    assert page.locator('[data-testid="paint-opt-fillet"]').is_visible(), "落了件选项还在，还能接着调"
    before = next(x for x in parts(page) if x["id"] == pid)["points"]
    page.evaluate("() => window.PAINTLAB.options('rect', { fillet: 20 })")
    page.wait_for_function("([s, n]) => { const p = window.PAINTLAB.parts().find((x) => x.id === s); return p && p.points !== n; }", arg=[pid, before])
    assert next(x for x in parts(page) if x["id"] == pid)["points"] > before, "调圆角实时重建待定件"
    assert not errors, errors[:3]


def test_edit_fit_only_on_fresh_entry(app):
    """照 draw 的口径：进编辑首进才 fit；编辑内换子态不动；出编辑还原；带草稿重进恢复编辑视角。"""
    page, errors = app
    pid = page.evaluate("() => window.PAINTLAB.create('rect', [[-60, -40], [60, 40]])")
    page.wait_for_timeout(300)
    assert page.evaluate("() => window.PAINTLAB.commit()") is True
    page.wait_for_function("(s) => window.PAINTLAB.parts().some((x) => x.id === s)", arg=pid)
    page.evaluate("(id) => window.PAINTLAB.select(id)", pid)
    page.evaluate("() => window.PAINTLAB.fitView()")
    page.wait_for_timeout(200)
    fit = view(page)

    # 用滚轮把对象态视角挪开（用户会做的事），这样"首进编辑 = fit"才看得出来
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(cx, cy)
    page.mouse.wheel(0, -300)
    page.wait_for_timeout(200)
    moved = view(page)
    assert moved != fit, "滚轮应该改了对象态视角"

    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.wait_for_timeout(200)
    entered = view(page)
    assert entered == fit, "首进编辑要 fit（回到适配）"

    for sub in ("edge", "face", "point"):
        page.evaluate("(s) => window.PAINTLAB.sub(s)", sub)
        page.wait_for_timeout(150)
        assert view(page) == entered, f"编辑内换子态（{sub}）不该动视角"

    # 编辑态里滚轮缩放一下 → 这就是"上次离开编辑时的编辑视角"
    page.mouse.move(cx, cy)
    page.mouse.wheel(0, -200)
    page.wait_for_timeout(200)
    edit_zoomed = view(page)
    assert edit_zoomed != entered

    # 改一下草稿（挪一个点）→ 出编辑：还原对象态视角，不是 fit
    pts = page.evaluate("(id) => window.__paintPoints(id)", pid)
    changed = [[pts[0][0] + 30, pts[0][1]], *pts[1:]]
    # 工具替换：原 setPoints 整表替换 → movePoint 增量挪点（结果应与原测试一致：草稿变脏）
    page.evaluate("([id, p]) => window.PAINTLAB.movePoint(id, 0, p)", [pid, changed[0]])
    page.wait_for_timeout(200)
    page.evaluate("() => window.PAINTLAB.mode('object')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'")
    page.wait_for_timeout(200)
    assert view(page) == moved, "出编辑要还原对象态视角（不 fit）"

    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.wait_for_timeout(200)
    assert view(page) == edit_zoomed, "带未提交草稿重进编辑：恢复上次编辑视角，不 fit"

    page.evaluate("() => window.PAINTLAB.mode('object')")
    page.wait_for_timeout(300)
    assert view(page) == moved, "再出编辑：还是对象态视角"
    assert not errors, errors[:3]


def test_edit_eye_hide_show_roundtrip(app, writer):
    """编辑态图层树读草稿：隐藏后图标变 off，再点能显示回来；草稿取消不落盘，完成才落盘。"""
    page, errors = app
    kind = new_proto(page)
    a = create_instance(page, "rect", [[-220, -40], [-120, 40]])
    b = create_instance(page, "rect", [[20, -30], [80, 30]])
    # 侧栏默认在素材清单；点进当前素材的图层树再操作眼睛
    page.locator(f'[data-testid="asset-{kind}"]').click()
    page.wait_for_selector('[data-testid="paint-parts"]')
    page.evaluate("(id) => window.PAINTLAB.select(id)", b)
    page.wait_for_function("(id) => window.PAINTLAB.state().part === id", arg=b)
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.wait_for_timeout(150)

    canvas = page.locator('[data-testid="paint-canvas"]')
    eye = page.locator(f'[data-testid="paint-part-eye-{b}"]')
    page.wait_for_timeout(250)
    before = canvas.screenshot()
    assert page.locator(f'[data-testid="paint-part-{b}"]').get_attribute("data-visible") == "1"

    # 第一次点：隐藏进草稿；侧栏图标必须跟着草稿变成 off，画布随之变化
    eye.click()
    page.wait_for_selector(f'[data-testid="paint-part-{b}"][data-visible="0"]')
    page.wait_for_timeout(250)
    assert "off" in (eye.get_attribute("class") or ""), "隐藏后眼睛应变成 off"
    hidden = canvas.screenshot()
    assert hidden != before, "隐藏后画布应变化"
    done = page.locator('[data-testid="paint-done"]')
    cancel = page.locator('[data-testid="paint-cancel"]')
    assert not done.is_disabled() and not cancel.is_disabled(), "显隐属于编辑草稿，完成 / 取消应可用"

    # 第二次点：必须能重新显示（此前读已提交旧值，会一直重复发隐藏）
    eye.click()
    page.wait_for_selector(f'[data-testid="paint-part-{b}"][data-visible="1"]')
    page.wait_for_timeout(250)
    assert "off" not in (eye.get_attribute("class") or "")
    shown = canvas.screenshot()
    assert shown != hidden, "再点一次应恢复显示，画面不再是隐藏态"

    # 隐藏后取消：草稿丢弃，磁盘上的 visible 不变
    eye.click()
    page.wait_for_selector(f'[data-testid="paint-part-{b}"][data-visible="0"]')
    cancel.click()
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'")
    assert (disk_part(writer, b, kind) or {}).get("visible") is not False, "取消应丢弃显隐草稿"

    # 隐藏后完成：写盘；对象态再点眼睛可以恢复显示
    page.evaluate("(id) => window.PAINTLAB.select(id)", a)
    page.wait_for_function("(id) => window.PAINTLAB.state().part === id", arg=a)
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.wait_for_selector(f'[data-testid="paint-part-{b}"][data-visible="1"]')
    eye.click()
    page.wait_for_selector(f'[data-testid="paint-part-{b}"][data-visible="0"]')
    done.click()
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'")
    page.wait_for_timeout(150)
    assert disk_part(writer, b, kind).get("visible") is False, "完成应提交显隐"
    eye.click()
    page.wait_for_selector(f'[data-testid="paint-part-{b}"][data-visible="1"]')
    page.wait_for_timeout(200)
    assert disk_part(writer, b, kind).get("visible") is not False, "对象态眼睛仍能把隐藏的实例显示回来"
    assert not errors, errors[:3]


def test_solid_preview(app):
    """实色预览：开关只是显示态（所有实例恢复不透明），不写盘、不报错。"""
    page, errors = app
    before = parts(page)
    page.evaluate("() => window.PAINTLAB.solid(true)")
    page.wait_for_function("() => window.PAINTLAB.state().solid === true")
    assert parts(page) == before, "实色预览不该动数据"
    page.evaluate("() => window.PAINTLAB.solid(false)")
    page.wait_for_function("() => window.PAINTLAB.state().solid === false")
    assert not errors, errors[:3]