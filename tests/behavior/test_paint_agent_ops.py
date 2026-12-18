"""PAINTLAB agent 工具操作：原能力 vs 工具操作成对验收（一致性 + 耗时）。

每个能力先在两条独立素材上分别走「原能力操作」（真实 UI 鼠标 / 原 PAINTLAB 动作）和
「工具操作」（本轮新增的 PAINTLAB 方法），比较落盘结果；再打印两边耗时。
夹具全部用 `paint_scene` 现场生成，不读工程磁盘夹具。
"""
from __future__ import annotations

import json
import math
import time

from conftest import disk, view
from paint_scene import (
    add_bone_chain,
    create_instance,
    new_proto,
    open_proto,
    paint_strokes,
    reset_pose,
    set_ik,
    set_pose,
    solve_ik,
)


def _wait_disk(writer, kind: str, pred, timeout: float = 4.0):
    deadline = time.perf_counter() + timeout
    last = None
    while time.perf_counter() < deadline:
        try:
            last = disk(writer, kind)
            if pred(last):
                return last
        except (json.JSONDecodeError, OSError):
            pass
        time.sleep(0.05)
    raise AssertionError(f"等待落盘超时：{last}")


def _disk_part(writer, kind: str, part_id: str):
    return next((p for p in disk(writer, kind).get("parts", []) if p.get("id") == part_id), None)


def _pts_close(a, b, tol: float = 0.05) -> bool:
    return len(a) == len(b) and all(
        abs(p[0] - q[0]) <= tol and abs(p[1] - q[1]) <= tol for p, q in zip(a, b)
    )


def _client_of(page, wx: float, wy: float) -> tuple[float, float]:
    v = view(page)
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    return (box["x"] + wx * v["scale"] + v["ox"], box["y"] + wy * v["scale"] + v["oy"])


def _raw_points(page, pid: str):
    return page.evaluate("(id) => window.__paintPoints(id)", pid)


def _enter_edit_point(page, pid: str) -> None:
    page.evaluate("(id) => window.PAINTLAB.select(id)", pid)
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'edit'")
    page.evaluate("() => window.PAINTLAB.sub('point')")
    page.wait_for_function("() => { const v = window.PAINTLAB.editView(); return v && v.shown && v.points.length > 0; }")


def _ui_point_insert_mid(page) -> None:
    page.evaluate("() => window.PAINTLAB.sub('edge')")
    page.wait_for_function("() => window.PAINTLAB.state().editSub === 'edge'")
    page.wait_for_selector('[data-testid="paint-add-mid"]', state="visible")
    ev = page.evaluate("() => window.PAINTLAB.editView()")
    p0, p1 = ev["points"][0], ev["points"][1]
    mx, my = (p0["x"] + p1["x"]) / 2, (p0["y"] + p1["y"]) / 2
    page.locator('[data-testid="paint-add-mid"]').click()
    page.wait_for_function("() => document.querySelector('[data-testid=\"paint-add-mid\"]')?.getAttribute('data-state') === 'active'")
    cx, cy = _client_of(page, mx, my)
    page.mouse.click(cx, cy)


def _prepare_hole_ring(page, pid: str):
    """在矩形面内用工具加点并连成闭合 wire 环，作为挖洞前的同一份夹具。"""
    _enter_edit_point(page, pid)
    raw = _raw_points(page, pid)
    assert len(raw) == 4
    xs = [p[0] for p in raw]
    ys = [p[1] for p in raw]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    dx, dy = (max(xs) - min(xs)) * 0.18, (max(ys) - min(ys)) * 0.18
    ring_pts = [[cx - dx, cy - dy], [cx + dx, cy - dy], [cx + dx, cy + dy], [cx - dx, cy + dy]]
    start = len(raw)
    for i, point in enumerate(ring_pts):
        assert page.evaluate("([id, p]) => window.PAINTLAB.addPoint(id, p)", [pid, point]) is True
        page.wait_for_function(
            "([id, n]) => window.__paintPoints(id).length === n", arg=[pid, start + i + 1]
        )
    edges = [[start + i, start + (i + 1) % 4] for i in range(4)]
    for i, pair in enumerate(edges):
        assert page.evaluate("([id, e]) => window.PAINTLAB.connectPoints(id, e[0], e[1])", [pid, pair]) is True
        page.wait_for_function("(n) => (window.PAINTLAB.editView()?.edges.length ?? 0) >= n", arg=4 + i + 1)
    return edges


def _has_hole(proto_disk, pid: str) -> bool:
    part = next((p for p in proto_disk.get("parts", []) if p.get("id") == pid), {})
    return any(len(face.get("holes", [])) == 1 for face in part.get("paint", {}).get("faces", []))


def test_hole_cut_tool_matches_ui_original(app, writer):
    """挖洞（删除内面）：UI 选四条内环边 + 点「删除内面」 vs PAINTLAB.cutHole，落盘面/洞/边一致。"""
    page, errors = app
    kind_ui = new_proto(page)
    pid_ui = create_instance(page)
    kind_tool = new_proto(page)
    pid_tool = create_instance(page)

    # ── 原能力：真实 UI 点选内环边（Shift 加选）再点「删除内面」──
    open_proto(page, kind_ui)
    page.wait_for_timeout(200)
    ring_ui = _prepare_hole_ring(page, pid_ui)
    page.evaluate("() => window.PAINTLAB.sub('edge')")
    page.wait_for_function("() => window.PAINTLAB.state().editSub === 'edge'")
    page.wait_for_selector('[data-testid="paint-hole-cut"]', state="visible")
    raw_ui = _raw_points(page, pid_ui)
    assert len(raw_ui) == 8
    t0 = time.perf_counter()
    for i, (a, b) in enumerate(ring_ui):
        mx = (raw_ui[a][0] + raw_ui[b][0]) / 2
        my = (raw_ui[a][1] + raw_ui[b][1]) / 2
        if i == 0:
            page.mouse.click(*_client_of(page, mx, my))
        else:
            page.keyboard.down("Shift")
            page.mouse.click(*_client_of(page, mx, my))
            page.keyboard.up("Shift")
    page.wait_for_function("() => window.PAINTLAB.state().edges.length === 4")
    selected = {tuple(sorted(e)) for e in page.evaluate("() => window.PAINTLAB.state().edges")}
    assert selected == {tuple(sorted(e)) for e in ring_ui}, f"画布点选边不符：{selected}"
    hole_btn = page.locator('[data-testid="paint-hole-cut"]')
    assert hole_btn.is_enabled()
    hole_btn.click()
    page.wait_for_function(
        "() => { const v = window.PAINTLAB.editView(); return !!v && v.faces.some((f) => f.holes.length === 1); }"
    )
    ui_ms = (time.perf_counter() - t0) * 1000
    page.evaluate("() => window.PAINTLAB.commitEdit()")
    _wait_disk(writer, kind_ui, lambda d: _has_hole(d, pid_ui))

    # ── 工具操作：同一份内环夹具，直接 cutHole ──
    open_proto(page, kind_tool)
    page.wait_for_function("(k) => window.PAINTLAB.state().kind === k", arg=kind_tool)
    page.wait_for_timeout(200)
    ring_tool = _prepare_hole_ring(page, pid_tool)
    page.wait_for_timeout(100)
    t1 = time.perf_counter()
    assert page.evaluate("([id, e]) => window.PAINTLAB.cutHole(id, e)", [pid_tool, ring_tool]) is True
    page.wait_for_function(
        "() => { const v = window.PAINTLAB.editView(); return !!v && v.faces.some((f) => f.holes.length === 1); }"
    )
    tool_ms = (time.perf_counter() - t1) * 1000
    page.evaluate("() => window.PAINTLAB.commitEdit()")
    _wait_disk(writer, kind_tool, lambda d: _has_hole(d, pid_tool))

    part_ui = _disk_part(writer, kind_ui, pid_ui)["paint"]
    part_tool = _disk_part(writer, kind_tool, pid_tool)["paint"]
    assert len(part_ui["faces"]) == len(part_tool["faces"]) == 1
    assert part_ui["faces"] == part_tool["faces"], f"洞面不一致：UI={part_ui['faces']} tool={part_tool['faces']}"
    assert len(part_ui["faces"][0].get("holes", [])) == 1
    assert _pts_close(part_ui["points"], part_tool["points"], 1e-3)
    wires_ui = sorted(tuple(sorted(e)) for e in part_ui.get("wires", []))
    wires_tool = sorted(tuple(sorted(e)) for e in part_tool.get("wires", []))
    assert wires_ui == wires_tool and len(wires_ui) == 4
    print(f"\n[agent-ops] hole cut: UI {ui_ms:.1f} ms vs tool {tool_ms:.1f} ms")
    assert not errors, errors[:3]


def test_geometry_point_tools_match_ui_original(app, writer):
    """面内加点 / 边上插中点 / 删点：UI 点画布 vs PAINTLAB 点工具，落盘点集一致。"""
    page, errors = app
    kind_ui = new_proto(page)
    pid_ui = create_instance(page)
    kind_tool = new_proto(page)
    pid_tool = create_instance(page)

    # ── 原能力：真实 UI 操作（加点按钮 + 画布点击 / 边上中点点 / 删点按钮）──
    open_proto(page, kind_ui)
    page.wait_for_timeout(200)
    _enter_edit_point(page, pid_ui)
    raw0 = _raw_points(page, pid_ui)
    assert len(raw0) == 4
    raw_center = [
        (min(p[0] for p in raw0) + max(p[0] for p in raw0)) / 2,
        (min(p[1] for p in raw0) + max(p[1] for p in raw0)) / 2,
    ]
    t0 = time.perf_counter()
    center_world = page.evaluate("(id) => window.__paintPart(id)", pid_ui)
    page.locator('[data-testid="paint-add-inside"]').click()
    page.wait_for_function("() => document.querySelector('[data-testid=\"paint-add-inside\"]')?.getAttribute('data-state') === 'active'")
    cx, cy = _client_of(page, center_world["x"], center_world["y"])
    page.mouse.click(cx, cy)
    page.wait_for_function("(id) => window.__paintPoints(id).length === 5", arg=pid_ui)

    _ui_point_insert_mid(page)
    page.wait_for_function("(id) => window.__paintPoints(id).length === 6", arg=pid_ui)
    raw_mid = _raw_points(page, pid_ui)
    # 新插的点位于边 (0,1) 中点：取原始 0/1 中点来定位索引
    exp_mid = [(raw0[0][0] + raw0[1][0]) / 2, (raw0[0][1] + raw0[1][1]) / 2]
    inserted = next(i for i, p in enumerate(raw_mid) if abs(p[0] - exp_mid[0]) < 1e-3 and abs(p[1] - exp_mid[1]) < 1e-3)
    page.evaluate("() => window.PAINTLAB.sub('point')")
    page.wait_for_function("() => window.PAINTLAB.state().editSub === 'point'")
    page.wait_for_function("() => { const v = window.PAINTLAB.editView(); return v && v.shown; }")
    ev = page.evaluate("() => window.PAINTLAB.editView()")
    pt = ev["points"][inserted]
    page.mouse.click(*_client_of(page, pt["x"], pt["y"]))
    page.wait_for_function("(i) => window.PAINTLAB.state().selPoints.includes(i)", arg=inserted)
    page.locator('[data-testid="paint-delete-point"]').click()
    page.wait_for_function("(id) => window.__paintPoints(id).length === 5", arg=pid_ui)
    ui_ms = (time.perf_counter() - t0) * 1000
    ui_raw = _raw_points(page, pid_ui)
    page.evaluate("() => window.PAINTLAB.commitEdit()")
    _wait_disk(writer, kind_ui, lambda d: len(next(p for p in d["parts"] if p["id"] == pid_ui)["paint"]["points"]) == 5)

    # ── 工具操作：同一组操作走 PAINTLAB 新方法 ──
    open_proto(page, kind_tool)
    _enter_edit_point(page, pid_tool)
    page.wait_for_timeout(150)
    t1 = time.perf_counter()
    assert page.evaluate("([id, p]) => window.PAINTLAB.addPoint(id, p)", [pid_tool, raw_center]) is True
    page.wait_for_function("(id) => window.__paintPoints(id).length === 5", arg=pid_tool)
    assert page.evaluate("([id, a, b, p]) => window.PAINTLAB.insertPoint(id, a, b, p)", [pid_tool, 0, 1, exp_mid]) is True
    page.wait_for_function("(id) => window.__paintPoints(id).length === 6", arg=pid_tool)
    assert page.evaluate("([id, i]) => window.PAINTLAB.deletePoint(id, i)", [pid_tool, inserted]) is True
    page.wait_for_function("(id) => window.__paintPoints(id).length === 5", arg=pid_tool)
    tool_ms = (time.perf_counter() - t1) * 1000
    tool_raw = _raw_points(page, pid_tool)
    page.evaluate("() => window.PAINTLAB.commitEdit()")
    _wait_disk(writer, kind_tool, lambda d: len(next(p for p in d["parts"] if p["id"] == pid_tool)["paint"]["points"]) == 5)

    assert _pts_close(ui_raw, tool_raw, 0.05), f"点集不一致：UI={ui_raw} tool={tool_raw}"
    disk_ui = next(p for p in disk(writer, kind_ui)["parts"] if p["id"] == pid_ui)
    disk_tool = next(p for p in disk(writer, kind_tool)["parts"] if p["id"] == pid_tool)
    assert _pts_close(disk_ui["paint"]["points"], disk_tool["paint"]["points"], 0.05)
    assert len(disk_ui["paint"]["faces"]) == len(disk_tool["paint"]["faces"])
    print(f"\n[agent-ops] geometry points: UI {ui_ms:.1f} ms vs tool {tool_ms:.1f} ms")
    assert not errors, errors[:3]


def test_geometry_wire_tools(app, writer):
    """删边 / 连线 / 回填面：工具操作直接改草稿并落盘（结构变更走同一条 figEdit）。"""
    page, errors = app
    kind = new_proto(page)
    pid = create_instance(page)
    page.wait_for_timeout(200)
    _enter_edit_point(page, pid)
    ring = [[0, 1], [1, 2], [2, 3], [3, 0]]
    assert page.evaluate("([id]) => window.PAINTLAB.deleteEdge(id, [[0, 1]])", [pid]) is True
    page.wait_for_function("() => { const v = window.PAINTLAB.editView(); return v && v.faces.length === 0; }")
    assert page.evaluate("([id]) => window.PAINTLAB.connectPoints(id, 0, 1)", [pid]) is True
    assert page.evaluate("([id, e]) => window.PAINTLAB.fillEdges(id, e)", [pid, ring]) is True
    page.wait_for_function("() => { const v = window.PAINTLAB.editView(); return v && v.faces.length === 1; }")
    page.evaluate("() => window.PAINTLAB.commitEdit()")
    saved = _wait_disk(writer, kind, lambda d: len(next(p for p in d["parts"] if p["id"] == pid)["paint"]["faces"]) == 1)
    part = next(p for p in saved["parts"] if p["id"] == pid)["paint"]
    assert len(part["faces"]) == 1 and len(part["points"]) == 4
    assert not errors, errors[:3]


def test_brush_stroke_tool_matches_ui_original(app, writer):
    """手绘：UI 点画笔涂一笔 vs PAINTLAB.setBrush + paintStroke，落盘笔迹 / 盒一致。"""
    page, errors = app
    kind_ui = new_proto(page)
    create_instance(page)  # 给空白素材一个相同 fit 范围（两边同尺寸同视角）
    kind_tool = new_proto(page)
    create_instance(page)
    open_proto(page, kind_ui)
    page.wait_for_timeout(250)
    ui_view = view(page)

    color, width, alpha = "#d04b3c", 0.02, 0.6
    world = [(-40.0, -20.0), (-10.0, -5.0), (20.0, 10.0), (40.0, 20.0)]

    # ── 原能力：真实 UI 画笔 ──
    t0 = time.perf_counter()
    page.locator('[data-testid="paint-brush-tool"]').click()
    page.wait_for_function("() => window.PAINTLAB.brush().on === true")
    page.locator('[data-testid="paint-brush-color"]').evaluate(
        "(el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', {bubbles: true})); }",
        color,
    )
    page.locator('[aria-label="画笔粗细"]').evaluate(
        "(el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', {bubbles: true})); }",
        width,
    )
    page.locator('[data-testid="paint-brush-alpha"]').evaluate(
        "(el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', {bubbles: true})); }",
        round(alpha * 100),
    )
    page.wait_for_function(
        "([c, w, a]) => { const b = window.PAINTLAB.brush(); return b.color.toLowerCase() === c && Math.abs(b.width - w) < 1e-6 && Math.abs(b.alpha - a) < 1e-6 && b.on; }",
        arg=[color, width, alpha],
    )
    sx, sy = _client_of(page, *world[0])
    page.mouse.move(sx, sy)
    page.mouse.down()
    for wx, wy in world[1:]:
        page.mouse.move(*_client_of(page, wx, wy), steps=4)
    page.mouse.up()
    page.wait_for_function("() => window.PAINTLAB.brush().count >= 1")
    before_ui = {p["id"] for p in page.evaluate("() => window.PAINTLAB.parts()")}
    page.locator('[data-testid="paint-brush-done"]').click()
    page.wait_for_function(
        "(n) => window.PAINTLAB.parts().length === n + 1",
        arg=len(before_ui),
    )
    ui_pid = next(p["id"] for p in page.evaluate("() => window.PAINTLAB.parts()") if p["id"] not in before_ui)
    ui_ms = (time.perf_counter() - t0) * 1000
    _wait_disk(writer, kind_ui, lambda d: any(p["id"] == ui_pid for p in d["parts"]))

    # ── 工具操作：同一组参数 + 同一折线 ──
    page.evaluate("(k) => window.PAINTLAB.open(k)", kind_tool)
    page.wait_for_function("(k) => window.PAINTLAB.state().kind === k", arg=kind_tool)
    page.wait_for_timeout(200)
    assert view(page) == ui_view, "两块空白素材同视角，手绘宽度才可直接对比"
    t1 = time.perf_counter()
    page.evaluate("(p) => window.PAINTLAB.setBrush(p)", {"color": color, "width": width, "alpha": alpha})
    page.wait_for_function(
        "([c, w, a]) => { const b = window.PAINTLAB.brush(); return b.color.toLowerCase() === c && Math.abs(b.width - w) < 1e-6 && Math.abs(b.alpha - a) < 1e-6; }",
        arg=[color, width, alpha],
    )
    tool_pid = paint_strokes(page, [[[x, y] for x, y in world]], color=color, width=width, alpha=alpha)
    tool_ms = (time.perf_counter() - t1) * 1000
    _wait_disk(writer, kind_tool, lambda d: any(p["id"] == tool_pid for p in d["parts"]))

    ui_part = _disk_part(writer, kind_ui, ui_pid)
    tool_part = _disk_part(writer, kind_tool, tool_pid)
    assert ui_part["paint"]["type"] == tool_part["paint"]["type"] == "paint"
    assert ui_part.get("name") == tool_part.get("name") == "手绘 1"
    us, ts = ui_part["paint"]["strokes"], tool_part["paint"]["strokes"]
    assert len(us) == len(ts) == 1
    assert us[0]["color"].lower() == ts[0]["color"].lower() == color
    assert math.isclose(us[0]["width"], ts[0]["width"], abs_tol=1e-6)
    assert math.isclose(us[0].get("alpha", 1), ts[0].get("alpha", 1), abs_tol=1e-6)
    for key in ("x", "y", "w", "h"):
        assert math.isclose(ui_part["box"][key], tool_part["box"][key], abs_tol=0.5), (
            f"手绘盒 {key} 不一致：{ui_part['box']} vs {tool_part['box']}"
        )

    # 工具追加到已有手绘件（同一 strokeAdd 链）
    appended = page.evaluate(
        "([id, pts]) => window.PAINTLAB.paintStroke(pts, { part: id })",
        [tool_pid, [[10.0, -25.0], [10.0, 5.0]]],
    )
    assert appended == tool_pid
    page.wait_for_function("(id) => window.PAINTLAB.parts().find((p) => p.id === id)?.strokes === 2", arg=tool_pid)
    print(f"\n[agent-ops] brush stroke: UI {ui_ms:.1f} ms vs tool {tool_ms:.1f} ms")
    assert not errors, errors[:3]


def test_brush_toggle_tool_matches_ui_original(app, writer):
    """手绘开关：UI 工具条「手绘」点击 vs PAINTLAB.brushToggle，状态 / 落点 / 橡皮复位一致。"""
    page, errors = app
    kind_ui = new_proto(page)
    pid_ui = create_instance(page)
    kind_tool = new_proto(page)
    pid_tool = create_instance(page)
    btn = page.locator('[data-testid="paint-brush-tool"]')

    # ── 原能力：真实 UI 点工具条「手绘」开 / 关（先处于橡皮档，开手绘应自动切回笔刷）──
    open_proto(page, kind_ui)
    page.wait_for_timeout(200)
    _enter_edit_point(page, pid_ui)
    page.evaluate("() => window.PAINTLAB.setBrush({ eraser: 'fine' })")
    page.wait_for_function("() => window.PAINTLAB.brush().eraser === 'fine' && window.PAINTLAB.brush().on === false")
    before_ui = page.evaluate("() => window.PAINTLAB.brush()")
    t0 = time.perf_counter()
    btn.click()
    page.wait_for_function("() => window.PAINTLAB.brush().on === true && window.PAINTLAB.brush().eraser === 'off'")
    page.wait_for_function("() => document.querySelector('[data-testid=\"paint-brush-tool\"]')?.classList.contains('on')")
    ui_on = page.evaluate("() => window.PAINTLAB.brush()")
    btn.click()
    page.wait_for_function("() => window.PAINTLAB.brush().on === false")
    page.wait_for_function("() => !document.querySelector('[data-testid=\"paint-brush-tool\"]')?.classList.contains('on')")
    ui_off = page.evaluate("() => window.PAINTLAB.brush()")
    ui_ms = (time.perf_counter() - t0) * 1000
    assert ui_on["target"] is not None and ui_on["target"] == before_ui["target"]
    assert ui_off["target"] == ui_on["target"]

    # ── 工具操作：同一初始状态，brushToggle 开 / 关 ──
    open_proto(page, kind_tool)
    page.wait_for_function("(k) => window.PAINTLAB.state().kind === k", arg=kind_tool)
    page.wait_for_timeout(200)
    _enter_edit_point(page, pid_tool)
    page.evaluate("() => window.PAINTLAB.setBrush({ eraser: 'fine' })")
    page.wait_for_function("() => window.PAINTLAB.brush().eraser === 'fine' && window.PAINTLAB.brush().on === false")
    before_tool = page.evaluate("() => window.PAINTLAB.brush()")
    t1 = time.perf_counter()
    page.evaluate("() => window.PAINTLAB.brushToggle()")
    page.wait_for_function("() => window.PAINTLAB.brush().on === true && window.PAINTLAB.brush().eraser === 'off'")
    page.wait_for_function("() => document.querySelector('[data-testid=\"paint-brush-tool\"]')?.classList.contains('on')")
    tool_on = page.evaluate("() => window.PAINTLAB.brush()")
    page.evaluate("() => window.PAINTLAB.brushToggle()")
    page.wait_for_function("() => window.PAINTLAB.brush().on === false")
    page.wait_for_function("() => !document.querySelector('[data-testid=\"paint-brush-tool\"]')?.classList.contains('on')")
    tool_off = page.evaluate("() => window.PAINTLAB.brush()")
    tool_ms = (time.perf_counter() - t1) * 1000
    assert tool_on["target"] is not None and tool_on["target"] == before_tool["target"]
    assert tool_off["target"] == tool_on["target"]

    for key in ("on", "eraser", "color", "width", "alpha", "count"):
        assert before_ui[key] == before_tool[key], f"初始状态不一致 {key}: {before_ui} vs {before_tool}"
        assert ui_on[key] == tool_on[key], f"开手绘后 {key} 不一致: UI={ui_on} tool={tool_on}"
        assert ui_off[key] == tool_off[key], f"关手绘后 {key} 不一致: UI={ui_off} tool={tool_off}"
    print(f"\n[agent-ops] brush toggle: UI {ui_ms:.1f} ms vs tool {tool_ms:.1f} ms")
    assert not errors, errors[:3]


def test_pose_and_ik_tools_match_ui_original(app, writer):
    """姿态 FK 拖拽 / IK 拖尾：UI 鼠标拖骨 vs PAINTLAB.setPose / ikSolve。"""
    page, errors = app
    kind = new_proto(page)
    bones = add_bone_chain(page, 2)
    before_disk = disk(writer, kind)
    page.evaluate("() => window.PAINTLAB.mode('skeleton')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'skeleton'")
    page.wait_for_timeout(250)
    page.evaluate("() => window.PAINTLAB.fitView()")
    page.wait_for_timeout(250)
    rest = page.evaluate("() => window.PAINTLAB.posedBones()")
    leaf = next(b for b in rest if b["id"] == bones[1])
    joint = (leaf["x1"], leaf["y1"])
    rad = math.radians(35.0)
    dx, dy = leaf["x2"] - leaf["x1"], leaf["y2"] - leaf["y1"]
    target = (
        joint[0] + dx * math.cos(rad) - dy * math.sin(rad),
        joint[1] + dx * math.sin(rad) + dy * math.cos(rad),
    )

    # ── 原能力：骨架态拖叶骨末端（FK）──
    t0 = time.perf_counter()
    page.mouse.move(*_client_of(page, leaf["x2"], leaf["y2"]))
    page.mouse.down()
    page.mouse.move(*_client_of(page, *target), steps=6)
    page.mouse.up()
    page.wait_for_function("() => Object.keys(window.PAINTLAB.pose()).length > 0")
    ui_ms = (time.perf_counter() - t0) * 1000
    ui_pose = page.evaluate("() => window.PAINTLAB.pose()")
    ui_posed = page.evaluate("() => window.PAINTLAB.posedBones()")

    # 工具 setPose 同一姿态 → 骨段逐项一致；姿态不写盘
    reset_pose(page)
    t1 = time.perf_counter()
    set_pose(page, ui_pose)
    tool_ms = (time.perf_counter() - t1) * 1000
    tool_posed = page.evaluate("() => window.PAINTLAB.posedBones()")
    for a, b in zip(ui_posed, tool_posed):
        assert a["id"] == b["id"]
        for key in ("x1", "y1", "x2", "y2"):
            assert math.isclose(a[key], b[key], abs_tol=1e-3), f"pose 后骨段 {a['id']}.{key} 不一致"
    assert disk(writer, kind) == before_disk, "姿态是会话态，不该写盘"

    # ── IK：先设链，再比 UI 拖链尾 vs 工具 ikSolve ──
    chain = set_ik(page, bones[0])
    assert chain == bones
    assert page.evaluate("() => window.PAINTLAB.ik()") == {"chain": bones, "enabled": True}
    reset_pose(page)
    rest_ik = page.evaluate("() => window.PAINTLAB.posedBones()")
    root = next(b for b in rest_ik if b["id"] == bones[0])
    tail = next(b for b in rest_ik if b["id"] == bones[-1])
    total = sum(math.hypot(b["x2"] - b["x1"], b["y2"] - b["y1"]) for b in rest_ik if b["id"] in bones)
    ang = math.radians(25.0)
    ik_target = (root["x1"] + total * 0.72 * math.cos(ang), root["y1"] + total * 0.72 * math.sin(ang))

    t2 = time.perf_counter()
    page.mouse.move(*_client_of(page, tail["x2"], tail["y2"]))
    page.mouse.down()
    page.mouse.move(*_client_of(page, *ik_target), steps=6)
    page.mouse.up()
    page.wait_for_function("(id) => Object.prototype.hasOwnProperty.call(window.PAINTLAB.pose(), id)", arg=bones[-1])
    ui_ik_ms = (time.perf_counter() - t2) * 1000
    ui_ik_posed = page.evaluate("() => window.PAINTLAB.posedBones()")
    ui_tip = next(b for b in ui_ik_posed if b["id"] == bones[-1])
    assert math.dist((ui_tip["x2"], ui_tip["y2"]), ik_target) < 1.5, "UI IK 拖拽应把链尾带到目标附近"

    reset_pose(page)
    t3 = time.perf_counter()
    solve_ik(page, *ik_target)
    tool_ik_ms = (time.perf_counter() - t3) * 1000
    tool_ik_posed = page.evaluate("() => window.PAINTLAB.posedBones()")
    tool_tip = next(b for b in tool_ik_posed if b["id"] == bones[-1])
    assert math.dist((tool_tip["x2"], tool_tip["y2"]), ik_target) < 1.5, "ikSolve 应把链尾带到目标附近"
    assert math.dist((ui_tip["x2"], ui_tip["y2"]), (tool_tip["x2"], tool_tip["y2"])) < 1.0, "UI IK 与 ikSolve 落点应一致"

    assert page.evaluate("() => window.PAINTLAB.toggleIk()") is False
    page.wait_for_function("() => window.PAINTLAB.ik()?.enabled === false")
    assert page.evaluate("() => window.PAINTLAB.toggleIk()") is True
    page.wait_for_function("() => window.PAINTLAB.ik()?.enabled === true")
    assert page.evaluate("() => window.PAINTLAB.clearIk()") is True
    page.wait_for_function("() => window.PAINTLAB.ik() === null")

    print(
        f"\n[agent-ops] pose FK: UI {ui_ms:.1f} ms vs tool {tool_ms:.1f} ms; "
        f"IK: UI {ui_ik_ms:.1f} ms vs tool {tool_ik_ms:.1f} ms"
    )
    assert not errors, errors[:3]


def test_style_many_tool_matches_original(app, writer):
    """快速上色：逐块原 style 调用 vs styleMany 批量工具，落盘样式一致。"""
    page, errors = app
    kind_old = new_proto(page)
    p_old = [create_instance(page), create_instance(page)]
    kind_tool = new_proto(page)
    p_tool = [create_instance(page), create_instance(page)]
    style = {"fill": "#ff8800", "stroke": "#112233", "lineWidth": 3}

    open_proto(page, kind_old)
    t0 = time.perf_counter()
    for pid in p_old:
        page.evaluate("([id, s]) => window.PAINTLAB.style(id, s)", [pid, style])
    _wait_disk(writer, kind_old, lambda d: all(
        next((p for p in d["parts"] if p["id"] == pid), {}).get("paint", {}).get("fill") == style["fill"] for pid in p_old
    ))
    old_ms = (time.perf_counter() - t0) * 1000

    open_proto(page, kind_tool)
    t1 = time.perf_counter()
    ok = page.evaluate("([ids, s]) => window.PAINTLAB.styleMany(ids, s)", [p_tool, style])
    assert ok is True
    _wait_disk(writer, kind_tool, lambda d: all(
        next((p for p in d["parts"] if p["id"] == pid), {}).get("paint", {}).get("fill") == style["fill"] for pid in p_tool
    ))
    tool_ms = (time.perf_counter() - t1) * 1000

    old_parts = {p["id"]: p for p in disk(writer, kind_old)["parts"]}
    tool_parts = {p["id"]: p for p in disk(writer, kind_tool)["parts"]}
    for old_id, tool_id in zip(p_old, p_tool):
        for key, val in style.items():
            assert old_parts[old_id]["paint"].get(key) == tool_parts[tool_id]["paint"].get(key) == val
    print(f"\n[agent-ops] styleMany 2 parts: original {old_ms:.1f} ms vs tool {tool_ms:.1f} ms")
    assert not errors, errors[:3]