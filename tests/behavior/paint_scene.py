"""绘画台行为测试的**场景生成辅助函数**（agent 工具级，不是浏览器手画）。

全部只调 `window.PAINTLAB`（真实前端控制后门，与 UI 共用同一条动作 / 写盘链）：
- 不播放鼠标事件、不猜坐标，只描述"要什么状态"；
- 场景从空白工程现场生成，不读 `projects/_m5check` 任何文件。

典型用法：
    from paint_scene import new_proto, create_instance, add_bone_chain, bind

    def test_xxx(app, writer):
        page, errors = app
        new_proto(page)                       # 新建空白原型
        part = create_instance(page)          # 拖一个默认矩形（走 create+commit 写盘）
        bone1, bone2 = add_bone_chain(page, 2)
        assert bind(page, part, bone1)
        assert bind(page, part, bone2)
        assert relations_of(page, part)["binds"] == [bone1, bone2]
"""
from __future__ import annotations

from typing import Iterable, Sequence

# 默认矩形：世界（= 新建原型 unit=1 的局部）坐标，120×80；对象态 fit 后会完整落在画布里。
DEFAULT_RECT = ((-60.0, -40.0), (60.0, 40.0))


def new_proto(page) -> str:
    """新建空白原型并选中（与素材栏「＋」同一动作）；返回新 kind。"""
    kind = page.evaluate("() => window.PAINTLAB.newProto()")
    assert kind, "新建原型失败"
    page.wait_for_function(
        "(k) => { const s = window.PAINTLAB.state(); return s.kind === k && s.mode === 'object' && window.PAINTLAB.parts().length === 0; }",
        arg=kind,
    )
    return kind


def open_proto(page, kind: str) -> None:
    """切到指定素材（不点素材栏）。"""
    ok = page.evaluate("(k) => window.PAINTLAB.open(k)", kind)
    assert ok is True, f"素材不存在：{kind}"
    page.wait_for_function("(k) => window.PAINTLAB.state().kind === k", arg=kind)
    page.wait_for_timeout(150)


def create_instance(
    page,
    kind: str = "rect",
    pts: Sequence[Sequence[float]] | None = None,
    *,
    proto: str | None = None,
) -> str:
    """在当前（或指定）素材里直接造一个实例并提交落盘；返回 part id。

    走 PAINTLAB.create（待定件挂到创建会话）→ 等 React 把待定件渲染进去 → PAINTLAB.commit
    （与坞里「完成」同一条 commitPending 写盘链），所以必须在两次 evaluate 之间等一拍。
    """
    if proto is not None:
        open_proto(page, proto)
    real_kind = "poly" if kind == "poly" else kind
    coords = list(pts) if pts is not None else [[x, y] for x, y in DEFAULT_RECT]
    before = {p["id"] for p in page.evaluate("() => window.PAINTLAB.parts()")}
    pid = page.evaluate("([k, p]) => window.PAINTLAB.create(k, p)", [real_kind, coords])
    assert pid, f"create({real_kind}) 没返回待定件 id"
    page.wait_for_function(
        "(id) => { const s = window.PAINTLAB.state(); return s.pending === id && s.createOpen === true; }",
        arg=pid,
    )
    ok = page.evaluate("() => window.PAINTLAB.commit()")
    assert ok is True, f"commit 失败：{pid}"
    page.wait_for_function(
        "([id, before]) => { const s = window.PAINTLAB.state(); return !s.pending && window.PAINTLAB.parts().some((p) => p.id === id) && window.PAINTLAB.parts().length === before.length + 1; }",
        arg=[pid, list(before)],
    )
    return pid


def add_bone_chain(page, count: int = 2, *, root_len: float | None = None) -> list[str]:
    """在对象态加一条 `count` 根骨链（默认 2：根 + 子骨）；返回骨 id 列表，直接落盘。"""
    assert count >= 1
    ids: list[str] = []
    root = page.evaluate("() => window.PAINTLAB.addRoot()")
    assert root, "加根骨失败"
    if root_len is not None:
        res = page.evaluate(
            "([bone, len]) => window.PAINTLAB.editBone({ k: 'len', bone, len })",
            [root, root_len],
        )
        assert res.get("ok") is True, f"改根骨长度失败：{res}"
    ids.append(root)
    for _ in range(count - 1):
        parent = ids[-1]
        # addChild 也走 state 更新，等前一根骨出现在 bones() 里再接着加下一根（链式父骨要已落盘）
        page.wait_for_function("(id) => window.PAINTLAB.bones().some((b) => b.id === id)", arg=parent)
        child = page.evaluate("(p) => window.PAINTLAB.addChild(p)", parent)
        assert child, f"在 {parent} 下加子骨失败"
        ids.append(child)
    page.wait_for_function("(n) => window.PAINTLAB.bones().length >= n", arg=count)
    return ids


def relations_of(page, part_id: str) -> dict:
    """读取一块实例的骨关系：`bone` 是基准骨，`binds` 是全部绑定关系（含基准骨）。"""
    p = next((x for x in page.evaluate("() => window.PAINTLAB.parts()") if x["id"] == part_id), None)
    assert p is not None, f"页面里没有实例：{part_id}"
    return {"bone": p["bone"], "binds": list(p["binds"])}


def bind(page, part_id: str, bone_id: str) -> bool:
    """追加绑到指定骨（同链多骨累积，跨链拒绝；几何保持）；返回是否成功并等关系生效。"""
    ok = page.evaluate("([p, b]) => window.PAINTLAB.bind(p, b)", [part_id, bone_id])
    if ok:
        page.wait_for_function(
            "([p, b]) => window.PAINTLAB.parts().some((x) => x.id === p && Array.isArray(x.binds) && x.binds.includes(b))",
            arg=[part_id, bone_id],
        )
    return bool(ok)


def part_of(page, part_id: str) -> dict:
    """读一块实例的页面快照（PAINTLAB.parts() 的一项）。"""
    item = next((x for x in page.evaluate("() => window.PAINTLAB.parts()") if x["id"] == part_id), None)
    assert item is not None, f"页面里没有实例：{part_id}"
    return item


def paint_strokes(
    page,
    strokes: Sequence[Sequence[Sequence[float]]],
    *,
    proto: str | None = None,
    color: str | None = None,
    width: float | None = None,
    alpha: float | None = None,
    part: str | None = None,
    create_new: bool = False,
    **extra,
) -> str:
    """用 agent 工具注入一批手绘笔迹并等落盘；返回落点部件 id（默认新建一件）。

    `strokes` 是折线数组（素材局部坐标）；与画笔坞「完成」同一条 `onBrushCommit` 链。
    """
    if proto is not None:
        open_proto(page, proto)
    opts: dict = dict(extra)
    if color is not None:
        opts["color"] = color
    if width is not None:
        opts["width"] = width
    if alpha is not None:
        opts["alpha"] = alpha
    if create_new:
        opts["part"] = None
    elif part is not None:
        opts["part"] = part
    before = len(page.evaluate("() => window.PAINTLAB.parts()"))
    inputs = [{"points": [[float(x), float(y)] for x, y in line]} for line in strokes]
    pid = page.evaluate("([s, o]) => window.PAINTLAB.paintStrokes(s, o)", [inputs, opts])
    assert pid, "paintStrokes 没返回落点部件"
    if opts.get("part") is not None:
        page.wait_for_function(
            "([id, n]) => window.PAINTLAB.parts().some((p) => p.id === id && p.strokes >= n)",
            arg=[pid, len(strokes)],
        )
    else:
        page.wait_for_function(
            "([id, n]) => { const ps = window.PAINTLAB.parts(); return ps.length === n + 1 && ps.some((p) => p.id === id); }",
            arg=[pid, before],
        )
    return pid


def set_pose(page, pose: dict[str, float]) -> dict[str, float]:
    """整表设置会话姿态（骨 id → 增量度，不写盘），等 PAINTLAB.pose() 回读一致。"""
    out = page.evaluate("(p) => window.PAINTLAB.setPose(p)", pose)
    page.wait_for_function(
        "(p) => JSON.stringify(window.PAINTLAB.pose()) === JSON.stringify(p)",
        arg=out,
    )
    return out


def reset_pose(page) -> None:
    page.evaluate("() => window.PAINTLAB.resetPose()")
    page.wait_for_function("() => Object.keys(window.PAINTLAB.pose()).length === 0")


def set_ik(page, root_bone: str) -> list[str]:
    """以 root_bone 为根设 IK 链，等待状态回读；返回链。"""
    ok = page.evaluate("(b) => window.PAINTLAB.setIk(b)", root_bone)
    assert ok is True, f"设 IK 链失败：{root_bone}"
    page.wait_for_function("() => window.PAINTLAB.ik() !== null")
    return list(page.evaluate("() => window.PAINTLAB.ik().chain"))


def solve_ik(page, x: float, y: float) -> dict[str, float]:
    """用当前 IK 链把链尾解算到目标点，返回并等待姿态表更新。"""
    out = page.evaluate("([x, y]) => window.PAINTLAB.ikSolve(x, y)", [float(x), float(y)])
    assert out is not None, "IK 解算失败（无 IK 链或目标非法）"
    page.wait_for_function(
        "(p) => JSON.stringify(window.PAINTLAB.pose()) === JSON.stringify(p)",
        arg=out,
    )
    return out


def build_fixture(
    page,
    *,
    proto: str | None = None,
    instances: Iterable[Sequence[Sequence[float]] | None] | None = None,
    bones: int = 0,
    binds: Iterable[tuple[str, str]] = (),
) -> dict:
    """一次造好一套典型夹具：可选新建原型 → N 个矩形实例 → M 根骨链 → 若干绑定。

    返回 `{"proto": kind, "parts": [id...], "bones": [id...]}`。
    """
    if proto is None:
        proto = new_proto(page)
    else:
        open_proto(page, proto)
    part_ids = [create_instance(page, "rect", pts) for pts in (instances if instances is not None else [None])]
    bone_ids = add_bone_chain(page, bones) if bones > 0 else []
    for part_id, bone_id in binds:
        assert bind(page, part_id, bone_id), f"绑定失败：{part_id} → {bone_id}"
    return {"proto": proto, "parts": part_ids, "bones": bone_ids}