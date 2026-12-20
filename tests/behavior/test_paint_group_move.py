"""绘画台对象态组合拖动：整组一次原子写盘、一次撤销整组回来。"""
from __future__ import annotations

import json
import time

from conftest import disk, parts, state, view
from paint_scene import create_instance, new_proto
from write_watch import WriteWatch


def _client_of(page, wx: float, wy: float) -> tuple[float, float]:
    v = view(page)
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    return (box["x"] + wx * v["scale"] + v["ox"], box["y"] + wy * v["scale"] + v["oy"])


def _wait_disk_part(writer, kind: str, part_id: str, pred, timeout: float = 5.0):
    deadline = time.perf_counter() + timeout
    last = None
    while time.perf_counter() < deadline:
        try:
            last = next((p for p in disk(writer, kind).get("parts", []) if p.get("id") == part_id), None)
            if last is not None and pred(last):
                return last
        except (json.JSONDecodeError, OSError):
            pass
        time.sleep(0.05)
    raise AssertionError(f"等待落盘超时：{last}")


def test_group_drag_is_atomic_and_undoes_once(app, writer):
    page, errors = app
    kind = new_proto(page)
    a = create_instance(page, "rect", [[-160, -40], [-60, 40]])
    b = create_instance(page, "rect", [[40, -40], [140, 40]])
    page.evaluate("() => window.PAINTLAB.fitView()")
    page.wait_for_timeout(200)

    # 真实 UI 多选：先点中 A，再 Shift 点中 B。
    # 点 B 左侧而不是中心：右侧属性面板会盖住画布右缘，B 中心正好落在面板上。
    page.evaluate("(id) => window.PAINTLAB.select(id)", a)
    page.wait_for_function("(id) => window.PAINTLAB.state().selParts.length === 1 && window.PAINTLAB.state().selParts[0] === id", arg=a)
    bx, by = _client_of(page, 60, 20)
    page.keyboard.down("Shift")
    page.mouse.click(bx, by)
    page.keyboard.up("Shift")
    page.wait_for_function(
        "(ids) => { const got = window.PAINTLAB.state().selParts; return ids.every((id) => got.includes(id)); }",
        arg=[a, b],
    )
    assert len(state(page)["selParts"]) == 2, f"Shift 点选 B 没并入选择：{state(page)['selParts']}"

    page.locator('[data-testid="paint-selection-group"]').click()
    deadline = time.perf_counter() + 5
    while time.perf_counter() < deadline:
        groups = (disk(writer, kind).get("layers") or [{}])[0].get("groups") or []
        if groups:
            break
        time.sleep(0.05)
    layer = (disk(writer, kind).get("layers") or [{}])[0]
    groups = layer.get("groups") or []
    assert len(groups) == 1 and set(groups[0]["shapeIds"]) == {a, b}, f"组合没落盘：{groups}"

    before = {p["id"]: p["box"] for p in parts(page)}
    watch = WriteWatch(page, writer["url"])
    try:
        mark = watch.mark()

        # 真实拖动已选中的整组（按在成员 A 的中心，整组应一起预览、一起落盘）
        center_a = next(p for p in parts(page) if p["id"] == a)["worldCenter"]
        sx, sy = _client_of(page, center_a["x"], center_a["y"])
        page.mouse.move(sx, sy)
        page.mouse.down()
        page.mouse.move(sx + 70, sy + 35, steps=8)
        page.mouse.up()
        page.wait_for_timeout(150)

        moved_a = _wait_disk_part(writer, kind, a, lambda p: abs(p["box"]["x"] - before[a]["x"]) > 1)
        moved_b = _wait_disk_part(writer, kind, b, lambda p: abs(p["box"]["x"] - before[b]["x"]) > 1)
        dx_a = moved_a["box"]["x"] - before[a]["x"]
        dx_b = moved_b["box"]["x"] - before[b]["x"]
        assert abs(dx_a - dx_b) < 0.01 and abs(dx_a) > 1, f"两块应同步位移：{dx_a} vs {dx_b}"
        # 同步 Playwright 事件只在 API 往返里派发：断言前再等一拍，保证 /op 请求事件已入账。
        page.wait_for_timeout(80)
        watch.expect(1, "整组拖动", mark=mark)

        # 一次撤销就回到拖动前，两块一起回来
        page.keyboard.press("Control+z")
        for pid in (a, b):
            deadline = time.perf_counter() + 5
            while time.perf_counter() < deadline:
                cur = next((p for p in disk(writer, kind).get("parts", []) if p.get("id") == pid), None)
                if cur is not None and abs(cur["box"]["x"] - before[pid]["x"]) < 0.01:
                    break
                page.wait_for_timeout(50)
            else:
                raise AssertionError(f"一次撤销后 {pid} 未回到原位")
    finally:
        watch.detach()
    assert not errors, errors[:3]