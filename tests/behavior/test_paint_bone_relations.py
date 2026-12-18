"""骨关系（多骨绑定）回归（2026-12-17）：夹具现场生成，不依赖 `_m5check`。

口径（docs/archs/arch-1.6.md「多骨绑定」）：
- 一个实例可以绑多节骨，但必须在同一条骨链上（互为祖先/后代）；
- 已绑第一根再绑第二根 = 追加关系，基准骨不变、世界几何不动，`binds` 同时保留两根；
- 分属两支的兄弟子骨混进来整批拒绝，原关系一格不动。
"""
from __future__ import annotations

from conftest import disk, disk_part, parts, state, view
from paint_scene import add_bone_chain, bind, build_fixture, create_instance, new_proto, relations_of


def test_helper_creates_instance_and_bone_chain(app, writer):
    """辅助生成函数真的走前端控制后门：造出实例 + 两节骨链并落到服务端 proto.json。"""
    page, errors = app
    kind = new_proto(page)
    part = create_instance(page, "rect")
    bones = add_bone_chain(page, 2)

    assert len(bones) == 2 and bones[0] != bones[1]
    snap = page.evaluate("() => window.PAINTLAB.bones()")
    assert [b["id"] for b in snap] == bones
    assert snap[0]["parent"] is None
    assert snap[1]["parent"] == bones[0]
    assert snap[1]["len"] > 0 and snap[1]["x2"] > snap[1]["x1"], snap[1]

    # 服务端真有一件 + 两节骨（不只是页面内存）
    full = disk(writer, kind)
    assert [p["id"] for p in full["parts"]] == [part]
    assert [b["id"] for b in full["bones"]] == bones
    assert full["bones"][1]["parent"] == bones[0]
    assert not errors, errors[:3]


def test_bind_first_then_second_accumulates_two_relations(app, writer):
    """绑定根骨 → 再绑第二根骨节：关系从 1 条变 2 条，基准骨与世界几何一格不动。"""
    page, errors = app
    fx = build_fixture(page, instances=[None], bones=2)
    kind, part = fx["proto"], fx["parts"][0]
    root, second = fx["bones"]

    assert bind(page, part, root) is True
    assert relations_of(page, part) == {"bone": root, "binds": [root]}
    saved = disk_part(writer, part, kind)
    assert saved["bone"] == root
    assert saved.get("binds") in (None, [root])

    before = next(p for p in parts(page) if p["id"] == part)
    before_center = before["worldCenter"]
    before_corners = before["worldCorners"]

    # 关键回归：已绑 root 不先解绑，直接绑第二根骨节 → 追加关系而不是换骨
    assert bind(page, part, second) is True, "第二根骨节应能追加绑定（同一条骨链）"
    rel = relations_of(page, part)
    assert rel["bone"] == root, "基准骨不应被换掉"
    assert rel["binds"] == [root, second], f"应保留两条骨关系：{rel}"
    saved = disk_part(writer, part, kind)
    assert saved["bone"] == root, "服务端 proto.json 的基准骨应仍是根骨"
    assert saved["binds"] == [root, second], f"服务端应落盘两条关系：{saved}"

    after = next(p for p in parts(page) if p["id"] == part)
    assert abs(after["worldCenter"]["x"] - before_center["x"]) < 1e-6, (before_center, after["worldCenter"])
    assert abs(after["worldCenter"]["y"] - before_center["y"]) < 1e-6, (before_center, after["worldCenter"])
    for c0, c1 in zip(before_corners, after["worldCorners"]):
        assert abs(c0["x"] - c1["x"]) < 1e-6 and abs(c0["y"] - c1["y"]) < 1e-6, (before_corners, after["worldCorners"])
    assert not errors, errors[:3]


def test_bind_second_then_root_also_keeps_both_relations(app, writer):
    """反向顺序同样成立：先第二根骨 → 再根骨，两条关系都在，基准骨保持第二根。"""
    page, errors = app
    fx = build_fixture(page, instances=[None], bones=2)
    kind, part = fx["proto"], fx["parts"][0]
    root, second = fx["bones"]

    assert bind(page, part, second) is True
    before = next(p for p in parts(page) if p["id"] == part)["worldCenter"]
    assert bind(page, part, root) is True
    rel = relations_of(page, part)
    assert rel["bone"] == second
    assert rel["binds"] == [second, root]
    saved = disk_part(writer, part, kind)
    assert saved["bone"] == second
    assert saved["binds"] == [second, root]
    after = next(p for p in parts(page) if p["id"] == part)["worldCenter"]
    assert abs(after["x"] - before["x"]) < 1e-6 and abs(after["y"] - before["y"]) < 1e-6
    assert not errors, errors[:3]


def test_cross_branch_sibling_bind_is_rejected(app, writer):
    """跨分支兄弟子骨：绑定被拒，已有骨关系与服务端数据都不动。"""
    page, _errors = app
    fx = build_fixture(page, instances=[None], bones=2)
    kind, part = fx["proto"], fx["parts"][0]
    root, second = fx["bones"]
    sibling = page.evaluate("(p) => window.PAINTLAB.addChild(p, 40)", root)
    assert sibling and sibling != second
    assert len(page.evaluate("() => window.PAINTLAB.bones()")) == 3

    assert bind(page, part, root) is True
    assert bind(page, part, second) is True
    before = next(p for p in parts(page) if p["id"] == part)["worldCenter"]

    ok = page.evaluate("([p, b]) => window.PAINTLAB.bind(p, b)", [part, sibling])
    assert ok is False, "兄弟分支的骨不在同一条骨链上，应拒绝"
    assert relations_of(page, part) == {"bone": root, "binds": [root, second]}
    saved = disk_part(writer, part, kind)
    assert saved["bone"] == root and saved["binds"] == [root, second]
    after = next(p for p in parts(page) if p["id"] == part)["worldCenter"]
    assert abs(after["x"] - before["x"]) < 1e-6 and abs(after["y"] - before["y"]) < 1e-6


def test_object_fit_includes_whole_bone_chain(app):
    """对象态 fit 纳入骨架：两节骨链（含末端）都落在画布视口内，第二根骨节点得到。"""
    page, _errors = app
    fx = build_fixture(page, instances=[None], bones=2)
    page.evaluate("() => window.PAINTLAB.fitView()")
    page.wait_for_timeout(200)
    v = view(page)
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    bones = page.evaluate("() => window.PAINTLAB.bones()")
    assert len(bones) == 2
    for b in bones:
        for x, y in ((b["x1"], b["y1"]), (b["x2"], b["y2"])):
            sx = x * v["scale"] + v["ox"] + box["x"]
            sy = y * v["scale"] + v["oy"] + box["y"]
            assert box["x"] <= sx <= box["x"] + box["width"], (b["id"], sx, box)
            assert box["y"] <= sy <= box["y"] + box["height"], (b["id"], sy, box)
    assert state(page)["mode"] == "object"