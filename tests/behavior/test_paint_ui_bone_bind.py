"""纯 UI 点击能力确认（2026-12-17）：不调用任何造状态的辅助函数，全部真实点击 / 拖框。

用户要求：写辅助生成夹具之前，先确认不用辅助工具、UI 上的能力确实能点——
1. 新建空白原型 → 创建矩形 → 完成落盘；
2. 进骨架编辑 → 添加根骨 → 加第二根骨（子骨）→ 完成落盘；
3. 对象态真实点选实例 → 点「绑定」→ 点根骨完成第一次绑定（1 条关系）；
4. 不解绑，直接再点「绑定」→ 点第二根骨节：应变成 2 条关系（不是换骨），
   基准骨保持第一根，世界几何不动，服务端 proto.json 同时保留两根骨。
"""
from __future__ import annotations

import time

from conftest import disk, disk_part, parts, state, view


def _disk_relations(saved):
    """读服务端部件的有效关系：`binds` 缺省时退回基准骨 `bone`（单骨旧形状）。"""
    if saved is None:
        return []
    binds = saved.get("binds")
    if binds:
        return list(binds)
    return [saved["bone"]] if saved.get("bone") else []


def _wait_disk_relations(writer, part_id, expected, kind, timeout=5.0):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = disk_part(writer, part_id, kind)
        if _disk_relations(last) == expected:
            return last
        time.sleep(0.05)
    raise AssertionError(f"等落盘超时：binds={_disk_relations(last)}，期望 {expected}")


def _canvas_box(page):
    return page.locator('[data-testid="paint-canvas"]').bounding_box()


def _screen_of(world, view_state, box):
    return (
        world["x"] * view_state["scale"] + view_state["ox"] + box["x"],
        world["y"] * view_state["scale"] + view_state["oy"] + box["y"],
    )


def test_ui_only_new_proto_bones_and_multi_bind(app, writer):
    page, errors = app
    box = _canvas_box(page)

    # 1) 新建空白原型（点素材栏「＋」）
    before = state(page)["kind"]
    page.locator('[data-testid="paint-add-proto"]').click()
    page.wait_for_function(
        "(prev) => { const s = window.PAINTLAB.state(); return s.kind && s.kind !== prev && window.PAINTLAB.parts().length === 0; }",
        arg=before,
        timeout=10000,
    )
    page.wait_for_timeout(300)
    kind = state(page)["kind"]
    assert kind != before

    # 2) 创建矩形：点「创建」→ 选矩形 → 画布真实拖框 → 点「完成」
    page.evaluate("() => window.PAINTLAB.fitView()")
    page.wait_for_timeout(250)
    page.locator('[data-testid="paint-tool-create"]').click()
    page.locator('[data-testid="paint-rect"]').first.click()
    page.wait_for_timeout(200)
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(cx - 90, cy - 60)
    page.mouse.down()
    page.mouse.move(cx + 90, cy + 60, steps=10)
    page.wait_for_timeout(120)
    page.mouse.up()
    page.wait_for_function("() => !!window.PAINTLAB.state().pending", timeout=5000)
    page.wait_for_timeout(150)
    page.locator('[data-testid="paint-create-done"]').click()
    page.wait_for_function(
        "() => window.PAINTLAB.parts().length === 1 && !window.PAINTLAB.state().pending",
        timeout=6000,
    )
    page.wait_for_timeout(250)
    part_id = page.evaluate("() => window.PAINTLAB.parts()[0].id")
    assert len(disk(writer, kind).get("parts", [])) == 1

    # 3) 骨架编辑：点「骨架」→「进入骨架编辑」→「添加根骨」→ 加子骨 →「完成」
    page.locator('[data-testid="paint-skeleton"]').click()
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'skeleton'")
    page.locator('[data-testid="paint-enter-bone"]').click()
    page.wait_for_function("() => window.PAINTLAB.state().editSub === 'bone'")
    page.locator('[data-testid="paint-add-root"]').click()
    page.wait_for_selector('[data-testid="add-bone-bone1"]', timeout=6000)
    page.wait_for_timeout(200)
    page.locator('[data-testid="add-bone-bone1"]').click()
    page.wait_for_function("() => window.PAINTLAB.bones().length >= 2", timeout=6000)
    page.wait_for_selector('[data-testid="paint-bone-bone2"]', state="attached", timeout=6000)
    page.wait_for_timeout(200)
    page.locator('[data-testid="paint-done"]').click()
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'", timeout=6000)
    page.wait_for_timeout(300)
    saved = disk(writer, kind)
    bone_ids = [b["id"] for b in saved.get("bones", [])]
    assert bone_ids == ["bone1", "bone2"], saved.get("bones")
    assert saved["bones"][1]["parent"] == "bone1"
    assert saved["bones"][1]["len"] > 0
    assert saved["parts"][0].get("bone") is None

    # 4) 对象态：真实点选实例（画布中心）
    page.wait_for_timeout(250)
    v = view(page)
    p0 = next(p for p in parts(page) if p["id"] == part_id)
    # 根骨从实例中心竖直长出；点实例盒偏右下的内部，避开骨头（对象态骨优先命中）
    wb = p0["worldBox"]
    pick = {"x": wb["x"] + wb["w"] * 0.8, "y": wb["y"] + wb["h"] * 0.65}
    px, py = _screen_of(pick, v, box)
    page.mouse.click(px, py)
    page.wait_for_function("(id) => window.PAINTLAB.state().part === id", arg=part_id, timeout=6000)

    # 5) 点「绑定」→ 点根骨骨段中点 → 落盘 part.bone = bone1
    def click_bone(bone_id):
        vv = view(page)
        b = next(x for x in page.evaluate("() => window.PAINTLAB.bones()") if x["id"] == bone_id)
        mid_w = {"x": (b["x1"] + b["x2"]) / 2, "y": (b["y1"] + b["y2"]) / 2}
        mx, my = _screen_of(mid_w, vv, box)
        assert box["x"] <= mx <= box["x"] + box["width"] and box["y"] <= my <= box["y"] + box["height"], (bone_id, mx, my, box)
        page.mouse.click(mx, my)

    page.locator('[data-testid="paint-bind"]').click()
    page.wait_for_timeout(200)
    click_bone("bone1")
    _wait_disk_relations(writer, part_id, ["bone1"], kind)
    page.wait_for_function(
        "(p) => window.PAINTLAB.parts().some((x) => x.id === p && x.binds.length === 1 && x.binds[0] === 'bone1')",
        arg=part_id,
        timeout=5000,
    )
    page.wait_for_timeout(150)

    before_center = next(p for p in parts(page) if p["id"] == part_id)["worldCenter"]

    # 6) 不解绑，直接再点「绑定」→ 点第二根骨节 → 追加关系：两根都在、基准骨不变、世界中心不动
    page.locator('[data-testid="paint-bind"]').click()
    page.wait_for_timeout(200)
    click_bone("bone2")
    saved = _wait_disk_relations(writer, part_id, ["bone1", "bone2"], kind)
    assert saved["bone"] == "bone1", f"基准骨应保持第一根：{saved}"
    page.wait_for_function(
        "(p) => { const x = window.PAINTLAB.parts().find((q) => q.id === p); return x && x.bone === 'bone1' && x.binds.includes('bone1') && x.binds.includes('bone2') && x.binds.length === 2; }",
        arg=part_id,
        timeout=5000,
    )
    page.wait_for_timeout(150)
    after_center = next(p for p in parts(page) if p["id"] == part_id)["worldCenter"]
    assert abs(after_center["x"] - before_center["x"]) < 1e-6 and abs(after_center["y"] - before_center["y"]) < 1e-6
    assert not errors, errors[:5]