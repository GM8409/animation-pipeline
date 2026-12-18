"""绑定世界位置回归（2026-12-16）：骨→实例 / 实例→骨 两个方向都不能让实例飞走。

修复点在 `fig-struct.ts` 的 `rebind`：显式 `pivot` 随参照系一起换算、点集 shape 的
`rot` 不重复叠加、紧凑盒反解新支点。这里用真实点击走完整绑定链路，并从 `PAINTLAB.parts()`
读世界四角 / 世界中心（`worldCenter`/`worldBox`/`worldCorners`）对比绑前绑后。
"""
import time
import urllib.parse
from pathlib import Path

from conftest import disk, state, view

SHOT_DIR = Path(__file__).resolve().parents[2] / "docs" / "shots"
TOL = 1e-3


def _open_proto(page, kind):
    parts = urllib.parse.urlparse(page.url)
    query = dict(urllib.parse.parse_qsl(parts.query))
    query["proto"] = kind
    page.goto(urllib.parse.urlunparse(parts._replace(query=urllib.parse.urlencode(query))), wait_until="load")
    page.wait_for_function("() => !!window.PAINTLAB", timeout=30000)
    page.wait_for_timeout(400)


def _fit(page):
    page.evaluate("() => window.PAINTLAB.fitView()")
    page.wait_for_timeout(350)


def _screen(v, wx, wy):
    return wx * v["scale"] + v["ox"], wy * v["scale"] + v["oy"]


def _parts(page):
    return {item["id"]: item for item in page.evaluate("() => window.PAINTLAB.parts()")}


def _wait_disk_bone(writer, part_id, bone, kind="bind", timeout=6.0):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        data = disk(writer, kind)
        last = next((p for p in data.get("parts", []) if p.get("id") == part_id), None)
        if last is not None and (last.get("bone") == bone or bone in (last.get("binds") or [])):
            return data
        time.sleep(0.05)
    raise AssertionError(f"磁盘没等到 {part_id} 绑到 {bone}，最后读到 {last}")


def _bones_snapshot(data):
    return [
        (b.get("id"), b.get("parent"), b.get("x"), b.get("y"), b.get("ang"), b.get("len"))
        for b in data.get("bones", [])
    ]


def _assert_world_same(part_id, before, after):
    b, a = before[part_id], after[part_id]
    assert b["bound"] is False and a["bound"] is True, (part_id, b["bound"], a["bound"])
    for key in ("worldCenter", "worldBox"):
        for axis, value in b[key].items():
            assert abs(a[key][axis] - value) < TOL, f"{part_id}.{key}.{axis} 绑后漂了：{value} → {a[key][axis]}"
    assert len(a["worldCorners"]) == len(b["worldCorners"]) == 4
    for i, (c0, c1) in enumerate(zip(b["worldCorners"], a["worldCorners"])):
        assert abs(c1["x"] - c0["x"]) < TOL and abs(c1["y"] - c0["y"]) < TOL, (
            f"{part_id} 四角 #{i} 飞了：{c0} → {c1}"
        )


def _wait_bound(page, part_id):
    page.wait_for_function(
        "(id) => { const p = window.PAINTLAB.parts().find((x) => x.id === id); return !!p && p.bound === true; }",
        arg=part_id,
        timeout=6000,
    )
    page.wait_for_timeout(250)


def _shoot(page, name):
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOT_DIR / name))


def test_bind_bone_to_part_keeps_world_position(app, writer):
    """选中骨 → 点绑定 → 点实例：实例绑到 root 后世界四角 / 中心一格不动，bones 数值不变。"""
    page, errors = app
    _open_proto(page, "bind")
    _fit(page)

    assert page.evaluate("() => window.PAINTLAB.selectBone('root')") is True
    page.wait_for_function("() => window.PAINTLAB.state().bone === 'root'")
    before = _parts(page)
    assert before["part2"]["bound"] is False
    assert before["part2"]["worldCenter"]["x"] != 0 and len(before["part2"]["worldCorners"]) == 4
    bones_before = _bones_snapshot(disk(writer, "bind"))
    _shoot(page, "2026-12-16-bind-bone-to-part-before.png")

    v = view(page)
    center = before["part2"]["worldCenter"]
    pt = _screen(v, center["x"], center["y"])
    page.locator('[data-testid="paint-bind"]').click()
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-bind\"]').textContent === '取消绑定'"
    )
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    page.mouse.click(box["x"] + pt[0], box["y"] + pt[1])

    data = _wait_disk_bone(writer, "part2", "root")
    assert _bones_snapshot(data) == bones_before, "绑定不该改 proto.bones 任何数值"
    assert page.locator('[data-testid="paint-bind"]').text_content() == "绑定"
    _wait_bound(page, "part2")
    after = _parts(page)
    _assert_world_same("part2", before, after)
    _shoot(page, "2026-12-16-bind-bone-to-part-after.png")
    assert not errors, errors[:3]


def test_bind_part_to_bone_keeps_world_position(app, writer):
    """选中实例 → 点绑定 → 点 bone2：实例绑到子骨后世界四角 / 中心一格不动，bones 数值不变。"""
    page, errors = app
    _open_proto(page, "bind")
    _fit(page)

    assert page.evaluate("() => window.PAINTLAB.select('part1')") is True
    page.wait_for_function("() => window.PAINTLAB.state().part === 'part1'")
    before = _parts(page)
    assert before["part1"]["bound"] is False
    assert len(before["part1"]["worldCorners"]) == 4
    bones_before = _bones_snapshot(disk(writer, "bind"))
    _shoot(page, "2026-12-16-bind-part-to-bone-before.png")

    v = view(page)
    bone = page.evaluate("() => window.__paintBone('bone2')")
    # 根骨长 90、子骨静息角叠到 75°：子骨中段会钻到画布下沿/右坞下面，取靠近骨根 15% 处点。
    t = 0.15
    bx = bone["x1"] + (bone["x2"] - bone["x1"]) * t
    by = bone["y1"] + (bone["y2"] - bone["y1"]) * t
    pt = _screen(v, bx, by)
    page.locator('[data-testid="paint-bind"]').click()
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-bind\"]').textContent === '取消绑定'"
    )
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    page.mouse.click(box["x"] + pt[0], box["y"] + pt[1])

    data = _wait_disk_bone(writer, "part1", "bone2")
    assert _bones_snapshot(data) == bones_before, "绑定不该改 proto.bones 任何数值"
    assert page.locator('[data-testid="paint-bind"]').text_content() == "绑定"
    _wait_bound(page, "part1")
    after = _parts(page)
    _assert_world_same("part1", before, after)
    _shoot(page, "2026-12-16-bind-part-to-bone-after.png")
    assert not errors, errors[:3]