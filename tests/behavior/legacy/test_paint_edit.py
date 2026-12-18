"""绘画台行为测试（二）：坞跟着模式 / 子态走、编辑会话（完成 / 取消）、边细分与撤销重做、
进编辑态画布真画出点 / 点中点选弹回点坞。

都是从 draw 搬来的口径：
- `tests/studio/test_ui_docks.py`：面板跟着事件走（选中 / 切子态 / 关那张卡即退出工具）；
- `tests/studio/test_edit_session.py`：没改过时「完成 / 取消」置灰；取消回滚；完成才落盘；
- 原 `tests/host/paint-subdivide.test.tsx` 的边细分行为（默认 4 段）改成这里的一组。

进编辑态画点 / 点中点选读渲染侧只读钩子 `window.__paintEdit()`（本帧编辑态构成快照），
不点 UI 造状态；点画布用真实鼠标事件，像素坐标取快照里的 sx/sy。
"""
import math

from conftest import disk_part, edit_view, parts, state


def _part(page, pid):
    return next((x for x in parts(page) if x["id"] == pid), None)


def _disabled(page, tid):
    return page.locator(f'[data-testid="{tid}"]').is_disabled()


def test_dock_follows_mode_and_sub(app):
    """坞跟着模式走：对象态实例属性 ↔ 编辑态点/线/面三张属性坞互斥 ↔ 编辑·骨只给「骨架结构」。"""
    page, errors = app
    pid = [x["id"] for x in parts(page)][0]
    assert page.evaluate("(id) => window.PAINTLAB.select(id)", pid) is True
    page.wait_for_function("() => window.PAINTLAB.state().docks.includes('shape')")

    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().docks.includes('edit-point')")
    d = set(state(page)["docks"])
    assert "shape" not in d, "进编辑后对象态的实例属性该让位"
    assert "edit-point" in d

    # 回归门禁：进编辑就要真画出点（原缺陷：rot≠0 时 partHandlesOf 不给点，编辑态画布空的）
    page.wait_for_function(
        "() => window.__paintEdit && window.__paintEdit().shown && window.__paintEdit().points.length > 0"
    )
    ev = edit_view(page)
    assert ev["shown"] is True and len(ev["points"]) > 0, f"进编辑画布应画出点：{ev}"

    for sub, want, others in (
        ("edge", "edit-edge", ("edit-point", "edit-face")),
        ("face", "edit-face", ("edit-point", "edit-edge")),
        ("point", "edit-point", ("edit-edge", "edit-face")),
    ):
        page.evaluate("(s) => window.PAINTLAB.sub(s)", sub)
        page.wait_for_function("(w) => window.PAINTLAB.state().docks.includes(w)", arg=want)
        d = set(state(page)["docks"])
        assert want in d, f"{sub} 子态应打开 {want}：{d}"
        assert not (set(others) & d), f"编辑三张属性坞互斥：{d}"

    page.evaluate("() => window.PAINTLAB.sub('bone')")
    page.wait_for_function("() => window.PAINTLAB.state().docks.includes('rig')")
    d = set(state(page)["docks"])
    assert "rig" in d, f"编辑·骨给「骨架结构」（draw enterEditBone 只开 rig）：{d}"
    assert not ({"edit-point", "edit-edge", "edit-face", "rigtree"} & d), f"编辑·骨时不该还挂着别人：{d}"

    page.evaluate("() => window.PAINTLAB.mode('object')")
    page.wait_for_function("() => window.PAINTLAB.state().docks.includes('shape')")
    d = set(state(page)["docks"])
    assert not ({"edit-point", "edit-edge", "edit-face", "rig", "rigtree"} & d), f"回对象态要把编辑坞关掉：{d}"
    assert not errors, errors[:3]


def test_edit_session_done_cancel(app, writer):
    """编辑会话：没改过时「完成 / 取消」置灰 → 改一下才亮 → 取消回滚不写盘 → 完成才落盘。"""
    page, errors = app
    pid = page.evaluate("() => window.PAINTLAB.create('rect', [[-60, -40], [60, 40]])")
    page.wait_for_timeout(300)
    assert page.evaluate("() => window.PAINTLAB.commit()") is True
    page.wait_for_function("(s) => window.PAINTLAB.parts().some((x) => x.id === s)", arg=pid)
    page.evaluate("(id) => window.PAINTLAB.select(id)", pid)
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.wait_for_timeout(200)

    assert _disabled(page, "paint-done") and _disabled(page, "paint-cancel"), "没改过什么时完成 / 取消应置灰"
    old_disk = disk_part(writer, pid)

    def bump():
        pts = page.evaluate("(id) => window.__paintPoints(id)", pid)
        moved = [[pts[0][0] + 30, pts[0][1]], *pts[1:]]
        page.evaluate("([id, p]) => window.PAINTLAB.setPoints(id, p)", [pid, moved])
        page.wait_for_function("() => !document.querySelector('[data-testid=\"paint-done\"]').disabled")
        return moved

    moved = bump()
    assert not _disabled(page, "paint-done") and not _disabled(page, "paint-cancel"), "改过了就该亮"

    # 取消：回滚草稿，盘上一个字节不动
    page.evaluate("() => window.PAINTLAB.cancelEdit()")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'")
    page.wait_for_timeout(200)
    assert disk_part(writer, pid) == old_disk, "取消不该写盘"
    assert _part(page, pid)["points"] == 4, "取消后画布上还是旧的 4 个点"

    # 再进编辑改一下，这次「完成」
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.wait_for_timeout(200)
    assert _disabled(page, "paint-done"), "重进编辑是新草稿，没改过还是置灰"
    bump()
    page.evaluate("() => window.PAINTLAB.commitEdit()")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'")
    page.wait_for_timeout(200)
    fresh = disk_part(writer, pid)
    assert fresh != old_disk, "完成应把草稿写盘"
    assert abs(fresh["paint"]["points"][0][0] - moved[0][0]) < 0.01, "盘上应是挪过的那颗点"
    assert not errors, errors[:3]


def test_edge_subdivide_undo_redo(app, writer):
    """边细分：进编辑选一条边 → 默认 4 段（点数 4→7）→ 撤销回 4（只在编辑会话里退）→ 重做回 7 → 完成写盘。"""
    page, errors = app
    pid = page.evaluate("() => window.PAINTLAB.create('rect', [[-60, -40], [60, 40]])")
    page.wait_for_timeout(300)
    assert page.evaluate("() => window.PAINTLAB.commit()") is True
    page.wait_for_function("(s) => window.PAINTLAB.parts().some((x) => x.id === s)", arg=pid)
    assert _part(page, pid)["points"] == 4

    page.evaluate("(id) => window.PAINTLAB.select(id)", pid)
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.evaluate("() => window.PAINTLAB.sub('edge')")
    page.wait_for_function("() => window.PAINTLAB.state().editSub === 'edge'")
    page.evaluate("() => window.PAINTLAB.edges([[0, 1]])")
    page.wait_for_timeout(150)

    page.evaluate("() => window.PAINTLAB.subdivide()")
    page.wait_for_function("(s) => (window.PAINTLAB.parts().find((x) => x.id === s) || {}).points === 7", arg=pid)

    page.evaluate("() => window.PAINTLAB.undo()")
    page.wait_for_function("(s) => (window.PAINTLAB.parts().find((x) => x.id === s) || {}).points === 4", arg=pid)
    assert state(page)["mode"] == "edit", "编辑态撤销只退一步，不出编辑"

    page.evaluate("() => window.PAINTLAB.redo()")
    page.wait_for_function("(s) => (window.PAINTLAB.parts().find((x) => x.id === s) || {}).points === 7", arg=pid)

    page.evaluate("() => window.PAINTLAB.commitEdit()")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'")
    page.wait_for_timeout(200)
    on_disk = disk_part(writer, pid)
    assert len(on_disk["paint"]["points"]) == 7, "完成写盘后盘上应是细分过的 7 个点"
    assert not errors, errors[:3]


def _canvas_box(page):
    return page.locator('[data-testid="paint-canvas"]').bounding_box()


def _assert_points_on_canvas(ev, box, expect_count=4):
    """快照里的点：下标连续 0..n-1、x/y 与 sx/sy 都有限、sx/sy 落在画布 CSS 框内。"""
    pts = ev["points"]
    assert [p["index"] for p in pts] == list(range(expect_count)), f"点下标应连续 0..{expect_count - 1}：{pts}"
    for p in pts:
        for k in ("x", "y", "sx", "sy"):
            v = p[k]
            assert isinstance(v, (int, float)) and math.isfinite(v), f"点 {p['index']} 的 {k} 应是有限数：{v}"
        assert 0 <= p["sx"] <= box["width"], f"点 {p['index']} 的 sx 落在画布外：{p['sx']}"
        assert 0 <= p["sy"] <= box["height"], f"点 {p['index']} 的 sy 落在画布外：{p['sy']}"
    return pts


def test_edit_shows_points_after_select(app):
    """进编辑态画布真画出构成：带自转的夹具 part1（rot=-161.83，正是原缺陷 rot≠0 不给点）
    与 rot=0 的干净矩形都要给 4 点 / ≥4 边 / ≥1 面，点的世界坐标与画布像素都对得上。"""
    page, errors = app
    pid = [x["id"] for x in parts(page)][0]
    assert page.evaluate("(id) => window.PAINTLAB.select(id)", pid) is True
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.__paintEdit && window.__paintEdit()?.shown")

    ev = edit_view(page)
    assert ev["part"] == pid, f"编辑态对象对不上：{ev}"
    assert ev["shown"] is True, "进编辑后编辑态画布应画出构成"
    box = _canvas_box(page)
    pts = _assert_points_on_canvas(ev, box, expect_count=4)
    assert len(ev["edges"]) >= 4, f"矩形至少 4 条边：{len(ev['edges'])}"
    assert len(ev["faces"]) >= 1, f"至少 1 个面：{len(ev['faces'])}"

    # (x,y) 走旋转后的世界坐标：与 __paintPoints 的原始骨局部点集不应逐点相同
    raw = page.evaluate("(id) => window.__paintPoints(id)", pid)
    moved = max(
        ((p["x"] - raw[i][0]) ** 2 + (p["y"] - raw[i][1]) ** 2) ** 0.5
        for i, p in enumerate(pts)
    )
    assert moved > 1, f"带自转的 part1 世界坐标应相对原始点集发生旋转位移：{moved}"

    # rot=0 的干净矩形（不依赖夹具）：放在当前视角看得见的 part1 中心附近，同样 4 点可见
    page.evaluate("() => window.PAINTLAB.mode('object')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'")
    center = page.evaluate("(id) => window.__paintPart(id)", pid)
    new = page.evaluate(
        "([cx, cy]) => window.PAINTLAB.create('rect', [[cx - 60, cy - 40], [cx + 60, cy + 40]])",
        [center["x"], center["y"]],
    )
    page.wait_for_timeout(300)
    assert page.evaluate("() => window.PAINTLAB.commit()") is True, "完成应被服务端收下"
    page.wait_for_function("(s) => window.PAINTLAB.parts().some((x) => x.id === s)", arg=new)
    page.evaluate("(id) => window.PAINTLAB.select(id)", new)
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.__paintEdit && window.__paintEdit()?.shown")
    ev2 = edit_view(page)
    assert ev2["part"] == new
    assert ev2["shown"] is True
    _assert_points_on_canvas(ev2, box, expect_count=4)
    assert len(ev2["edges"]) >= 4 and len(ev2["faces"]) >= 1
    # rot=0：世界坐标就是原始点集，不该再发生位移
    raw2 = page.evaluate("(id) => window.__paintPoints(id)", new)
    drift = max(
        ((p["x"] - raw2[i][0]) ** 2 + (p["y"] - raw2[i][1]) ** 2) ** 0.5
        for i, p in enumerate(ev2["points"])
    )
    assert drift < 1, f"rot=0 的矩形世界坐标应等于原始点集：{drift}"
    assert not errors, errors[:3]


def test_edit_field_shows_range_after_select(app):
    """进编辑态后选中引力场：不拖不点画布，鼠标周围立刻出现半径圈；鼠标移动时圈跟着走。"""
    page, errors = app
    pid = [x["id"] for x in parts(page)][0]
    assert page.evaluate("(id) => window.PAINTLAB.select(id)", pid) is True
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.wait_for_function("() => window.__paintEdit && window.__paintEdit()?.shown")

    # 没选引力场时不该有范围圈
    assert page.evaluate("() => window.__paintField ? window.__paintField() : null") is None

    box = _canvas_box(page)
    # 先把鼠标停在画布中间，再点工具条上的「引力场」：点按钮会移动鼠标，范围圈必须围绕当前鼠标位置
    page.mouse.move(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5)
    page.wait_for_timeout(80)
    field_btn = page.locator('[data-testid="paint-field"]').first
    btn = field_btn.bounding_box()
    field_btn.click()
    page.wait_for_function("() => window.__paintField && window.__paintField() !== null")

    fv = page.evaluate("() => window.__paintField()")
    assert fv["r"] > 0, f"半径圈应给出正的画布像素半径：{fv}"
    assert fv["r"] <= min(box["width"], box["height"]) * 0.4 + 1, f"半径圈不应超过画布短边 40%：{fv}"
    # 点按钮后没再动鼠标：圈心就在刚点的按钮位置（换算成画布 CSS px，浮工具条压在画布上）
    want_x = btn["x"] + btn["width"] / 2 - box["x"]
    want_y = btn["y"] + btn["height"] / 2 - box["y"]
    assert abs(fv["x"] - want_x) < 2 and abs(fv["y"] - want_y) < 2, (
        f"选中引力场应立即围绕当前鼠标位置画圈：got {fv}, want ({want_x:.1f}, {want_y:.1f})"
    )

    # 鼠标移到画布另一处：范围圈跟着走，半径保持一致
    mx, my = box["x"] + box["width"] * 0.35, box["y"] + box["height"] * 0.6
    page.mouse.move(mx, my)
    page.wait_for_function(
        "([x, y]) => { const f = window.__paintField && window.__paintField(); return f && Math.abs(f.x - x) < 2 && Math.abs(f.y - y) < 2; }",
        arg=[mx - box["x"], my - box["y"]],
    )
    fv2 = page.evaluate("() => window.__paintField()")
    assert abs(fv2["r"] - fv["r"]) < 0.01, f"同一半径下圈半径应稳定：{fv} -> {fv2}"

    # 关掉引力场：范围圈消失
    field_btn.click()
    page.wait_for_function("() => window.__paintField && window.__paintField() === null")
    assert not errors, errors[:3]


def test_edit_field_drag_moves_point(app):
    """引力场拖过点时点要持续跟手：多步拖动累积位移，松手后停在拖到的位置（回归：每帧只走最后一小步）。"""
    page, errors = app
    pid = [x["id"] for x in parts(page)][0]
    assert page.evaluate("(id) => window.PAINTLAB.select(id)", pid) is True
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.wait_for_function("() => window.__paintEdit && window.__paintEdit()?.shown")
    before = edit_view(page)
    p0 = before["points"][0]

    page.locator('[data-testid="paint-field"]').first.click()
    page.wait_for_function("() => window.__paintField && window.__paintField() !== null")
    box = _canvas_box(page)
    x, y = box["x"] + p0["sx"], box["y"] + p0["sy"]
    page.mouse.move(x, y)
    page.wait_for_timeout(60)
    page.mouse.down()
    page.mouse.move(x + 60, y + 20, steps=6)
    page.wait_for_timeout(80)
    during = edit_view(page)["points"][0]
    dx, dy = during["sx"] - p0["sx"], during["sy"] - p0["sy"]
    assert dx > 40 and dy > 10, f"多步拖动后点应累积跟到鼠标附近，不能只剩最后一小步：delta=({dx:.1f}, {dy:.1f})"
    assert dx < 75 and dy < 35, f"点不应被推过头：delta=({dx:.1f}, {dy:.1f})"

    page.mouse.up()
    page.wait_for_timeout(300)
    after = edit_view(page)["points"][0]
    assert abs(after["sx"] - during["sx"]) < 1 and abs(after["sy"] - during["sy"]) < 1, (
        f"松手后点应停在拖动末位置：during={during}, after={after}"
    )
    page.evaluate("() => window.PAINTLAB.cancelEdit()")
    assert not errors, errors[:3]


def test_pick_point_opens_point_dock(app):
    """关掉点属性坞 → 用真实鼠标点画布上的点 → 选中该点、坞弹回：
    「已选 1 / 4 点」、摘要「第 n 个点」；换点（points[2]）跟着变。"""
    page, errors = app
    pid = [x["id"] for x in parts(page)][0]
    page.evaluate("(id) => window.PAINTLAB.select(id)", pid)
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.__paintEdit && window.__paintEdit()?.shown")

    # 先把点属性坞关掉，证明后面点中是「重新弹回」，不是本来就开着
    page.evaluate("() => window.PAINTLAB.dock('edit-point', false)")
    page.wait_for_function("() => !window.PAINTLAB.state().docks.includes('edit-point')")

    box = _canvas_box(page)
    first = edit_view(page)["points"][0]
    page.mouse.click(box["x"] + first["sx"], box["y"] + first["sy"])
    page.wait_for_function("() => window.PAINTLAB.state().point === 0")
    page.wait_for_function("() => window.PAINTLAB.state().docks.includes('edit-point')")

    count = page.locator('[data-testid="edit-selected-count"]')
    summary = page.locator('[data-testid="paint-edit-summary"]')
    assert "已选 1 / 4 点" in count.inner_text(), count.inner_text()
    assert "第 1 个点" in summary.inner_text(), summary.inner_text()
    assert edit_view(page)["points"][0]["selected"] is True, "点 0 应在快照里标成选中"

    second = edit_view(page)["points"][2]
    page.mouse.click(box["x"] + second["sx"], box["y"] + second["sy"])
    page.wait_for_function("() => window.PAINTLAB.state().point === 2")
    assert "已选 1 / 4 点" in count.inner_text(), count.inner_text()
    assert "第 3 个点" in summary.inner_text(), summary.inner_text()
    assert edit_view(page)["points"][2]["selected"] is True, "点 2 应在快照里标成选中"
    assert not errors, errors[:3]