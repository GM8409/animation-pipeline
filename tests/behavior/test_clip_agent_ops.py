"""剪辑区 CLIPLAB 行为验收（真实浏览器 + 真实前端控制面 + 真实写盘）。

原则与 `test_paint_agent_ops.py` 一致：不测「函数有没有被调用」，而是测同一件动作走 UI
（真实鼠标点按钮 / 填数值）和走 `window.CLIPLAB`（agent 工具）最后落盘结果一致、且可被工程读回。
"""
from __future__ import annotations

import pytest

from clip_scene import (
    ARM_KIND,
    INTRO2_FILE,
    INTRO_FILE,
    EMPTY_KIND,
    add_card,
    add_instance,
    add_text,
    call,
    clip,
    disk_clip,
    disk_project,
    focus_camera,
    key_pose,
    open_clip,
    state,
    wait_disk_clip,
    wait_disk_project,
)


def _inst(doc: dict, iid: str) -> dict:
    for item in doc["instances"]:
        if item["id"] == iid:
            return item
    raise AssertionError(f"片段里找不到实例 {iid}：{doc}")


def _frame_inst(frame: dict, iid: str) -> dict:
    for item in frame["instances"]:
        if item["id"] == iid:
            return item
    raise AssertionError(f"frame 里找不到实例 {iid}：{frame}")


def _pose(inst: dict, key: str = "upper") -> float:
    return float(inst["pose"].get(key, 0.0))


# ── 1. UI 与工具成对验收 ──────────────────────────────────────────────────


def test_add_materials_matches_ui(clip_app, writer):
    """从左栏点素材（UI）与 CLIPLAB.addInstance/addText/addCard 落盘一致。"""
    page, errors = clip_app

    page.locator('[data-testid="material-arm"]').click()
    wait_disk_clip(writer, INTRO_FILE, lambda d: [i["id"] for i in d["instances"]] == ["arm"])
    page.locator('[data-testid="add-textbox"]').click()
    wait_disk_clip(writer, INTRO_FILE, lambda d: [i["id"] for i in d["instances"]] == ["arm", "text"])
    page.locator('[data-testid="add-card"]').click()
    ui_disk = wait_disk_clip(
        writer, INTRO_FILE, lambda d: [i["id"] for i in d["instances"]] == ["arm", "text", "card"]
    )
    assert state(page)["selectedId"] == "card"

    # 另一段空片段上走工具，完全相同的三个动作
    open_clip(page, INTRO2_FILE)
    assert add_instance(page, ARM_KIND, 0.0) == "arm"
    assert add_text(page, 0.0) == "text"
    assert add_card(page, 0.0) == "card"
    tool_disk = wait_disk_clip(
        writer, INTRO2_FILE, lambda d: [i["id"] for i in d["instances"]] == ["arm", "text", "card"]
    )

    assert ui_disk["instances"] == tool_disk["instances"]
    assert ui_disk["exit"] == tool_disk["exit"] == {"kind": "cut"}
    assert state(page)["selectedId"] == "card"
    snap = page.evaluate("() => window.CLIPLAB.instances()")
    assert [i["id"] for i in snap] == ["arm", "text", "card"]
    assert [i["z"] for i in snap] == [0, 1, 2]
    assert all(i["materialIssue"] is None for i in snap)
    assert errors == []


def test_autokey_bone_edit_matches_tool_key_pose(clip_app, writer):
    """UI 勾「自动落帧」后改右栏骨角度，与 CLIPLAB.keyPose 写出的关键帧一致。"""
    page, errors = clip_app

    page.locator('[data-testid="material-arm"]').click()
    wait_disk_clip(writer, INTRO_FILE, lambda d: [i["id"] for i in d["instances"]] == ["arm"])
    page.wait_for_function("() => window.CLIPLAB.state().selectedId === 'arm'")

    auto_key = page.locator('[data-testid="clip-auto-key"]')
    assert not auto_key.is_checked()
    auto_key.check()
    page.wait_for_function("() => window.CLIPLAB.state().autoKey === true")

    page.locator("details.ci-bones > summary").click()
    upper_input = page.locator("span.ci-bone", has_text="upper").locator("input")
    upper_input.fill("35")
    upper_input.press("Enter")
    ui_disk = wait_disk_clip(
        writer,
        INTRO_FILE,
        lambda d: _inst(d, "arm").get("motion", {}).get("bones", {}).get("upper", [])
        == [{"t": 0, "v": 35}],
    )

    open_clip(page, INTRO2_FILE)
    assert add_instance(page, ARM_KIND, 0.0) == "arm"
    key_pose(page, "arm", 0.0, {"bones": {"upper": 35}})
    tool_disk = wait_disk_clip(
        writer,
        INTRO2_FILE,
        lambda d: _inst(d, "arm").get("motion", {}).get("bones", {}).get("upper", [])
        == [{"t": 0, "v": 35}],
    )

    assert _inst(ui_disk, "arm")["motion"] == _inst(tool_disk, "arm")["motion"]
    assert _inst(ui_disk, "arm")["existence"] == _inst(tool_disk, "arm")["existence"]
    st = state(page)
    assert st["selectedId"] == "arm" and st["selectedKey"] == 0
    assert errors == []


def test_autokey_checkbox_space_controls_playback(clip_app, writer):
    """勾选自动落帧后按空格：焦点即使还在复选框上，也走播放/暂停，不切换复选框。"""
    page, errors = clip_app
    page.locator('[data-testid="material-arm"]').click()
    wait_disk_clip(writer, INTRO_FILE, lambda d: [i["id"] for i in d["instances"]] == ["arm"])
    auto_key = page.locator('[data-testid="clip-auto-key"]')
    auto_key.check()
    page.wait_for_function("() => window.CLIPLAB.state().autoKey === true")
    # 鼠标点完已主动失焦；再强制聚焦一次，锁死「焦点在复选框上按空格」这条路径。
    auto_key.focus()
    page.keyboard.press("Space")
    page.wait_for_function("() => window.CLIPLAB.state().playing === true")
    assert auto_key.is_checked()
    assert state(page)["autoKey"] is True
    page.keyboard.press("Space")
    page.wait_for_function("() => window.CLIPLAB.state().playing === false")
    assert auto_key.is_checked()
    assert state(page)["autoKey"] is True
    assert errors == []


def test_focus_camera_matches_ui(clip_app, writer):
    """UI 点「镜头聚焦此块」与 CLIPLAB.focusCamera 写出的镜头帧一致。"""
    page, errors = clip_app

    page.locator('[data-testid="material-arm"]').click()
    wait_disk_clip(writer, INTRO_FILE, lambda d: [i["id"] for i in d["instances"]] == ["arm"])
    page.wait_for_function("() => window.CLIPLAB.state().selectedId === 'arm'")
    page.locator('[data-testid="ci-focus-camera"]').click()
    ui_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: len(d.get("camera", {}).get("keys", [])) == 1)

    open_clip(page, INTRO2_FILE)
    assert add_instance(page, ARM_KIND, 0.0) == "arm"
    focus_camera(page, "arm", 0.0)
    tool_disk = wait_disk_clip(writer, INTRO2_FILE, lambda d: len(d.get("camera", {}).get("keys", [])) == 1)

    assert ui_disk["camera"] == tool_disk["camera"]
    st = state(page)
    assert st["cameraSelected"] is True and st["selectedCameraKey"] == 0
    assert errors == []


# ── 2. 关键帧 / 姿态 / IK ─────────────────────────────────────────────────


def test_key_and_pose_tools_roundtrip(clip_app, writer):
    page, errors = clip_app
    assert add_instance(page, ARM_KIND, 0.0, dur=2.0) == "arm"

    r0 = key_pose(page, "arm", 0.0, {"base": {"x": 400, "y": 300, "rot": 0}, "bones": {"upper": 0, "fore": 0}}, "inOut")
    assert r0["keyT"] == 0
    r1 = key_pose(page, "arm", 1.0, {"base": {"x": 800, "y": 600, "rot": 90}, "bones": {"upper": 30, "fore": -45}})
    assert r1["keyT"] == 1
    wait_disk_clip(writer, INTRO_FILE, lambda d: len(_inst(d, "arm").get("motion", {}).get("bones", {}).get("upper", [])) == 2)

    mid = _frame_inst(call(page, "frame", 0.5), "arm")
    assert mid["base"]["x"] == pytest.approx(600, abs=1e-3)
    assert mid["base"]["y"] == pytest.approx(450, abs=1e-3)
    assert mid["base"]["rot"] == pytest.approx(45, abs=1e-3)
    assert _pose(mid, "upper") == pytest.approx(15, abs=1e-3)
    assert _pose(mid, "fore") == pytest.approx(-22.5, abs=1e-3)
    assert mid["worldBox"] is not None

    # 选中帧 / 挪帧
    assert call(page, "selectKey", "arm", 1.0)["ok"] is True
    assert state(page)["selectedKey"] == 1
    assert call(page, "moveKey", "arm", 1.0, 1.5)["keyT"] == 1.5
    assert state(page)["selectedKey"] == 1.5
    moved_disk = wait_disk_clip(
        writer, INTRO_FILE, lambda d: _inst(d, "arm")["motion"]["base"]["x"][-1]["t"] == 1.5
    )
    assert [k["t"] for k in _inst(moved_disk, "arm")["motion"]["base"]["x"]] == [0, 1.5]

    # ease=hold 首帧定格
    assert call(page, "setKeyEase", "arm", 0.0, "hold")["ok"] is True
    hold_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, "arm")["motion"]["base"]["x"][0].get("ease") == "hold")
    assert _inst(hold_disk, "arm")["motion"]["base"]["rot"][0]["ease"] == "hold"
    held = _frame_inst(call(page, "frame", 0.75), "arm")
    assert held["base"]["x"] == pytest.approx(400, abs=1e-3)
    assert _pose(held, "upper") == pytest.approx(0, abs=1e-3)

    # 删帧：删 1.5 后只剩 0；再删 0 后 motion 整个清掉
    assert call(page, "removeKey", "arm", 1.5)["ok"] is True
    assert state(page)["selectedKey"] is None
    wait_disk_clip(writer, INTRO_FILE, lambda d: "motion" in _inst(d, "arm") and _inst(d, "arm")["motion"]["base"]["x"][-1]["t"] == 0)
    assert call(page, "removeKey", "arm", 0.0)["ok"] is True
    no_motion = wait_disk_clip(writer, INTRO_FILE, lambda d: "motion" not in _inst(d, "arm"))
    assert "motion" not in _inst(no_motion, "arm")

    # 无关键帧时改静态姿态 / placement
    assert call(page, "setPose", "arm", {"upper": 12, "fore": -8})["ok"] is True
    assert call(page, "setPlacement", "arm", {"x": 700, "y": 400, "rot": 15})["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, "arm")["placement"]["x"] == 700)
    static_frame = _frame_inst(call(page, "frame", 0.5), "arm")
    assert static_frame["base"]["x"] == pytest.approx(700)
    assert static_frame["base"]["rot"] == pytest.approx(15)
    assert _pose(static_frame, "upper") == pytest.approx(12)
    assert _pose(static_frame, "fore") == pytest.approx(-8)

    # pinPose：把当前静态姿态 / placement 写成关键帧
    pin = call(page, "pinPose", "arm", 0.5)
    assert pin["ok"] is True and pin["keyT"] == 0.5
    pinned_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, "arm").get("motion", {}).get("base", {}).get("x", [{}])[0].get("t") == 0.5)
    assert _inst(pinned_disk, "arm")["motion"]["bones"]["upper"][0]["v"] == pytest.approx(12)
    assert state(page)["selectedKey"] == 0.5

    # resetPose（有关键帧 -> 在当前时刻写全骨 0 帧）
    reset = call(page, "resetPose", "arm", 0.5)
    assert reset["ok"] is True and reset["mode"] == "key" and reset["keyT"] == 0.5
    reset_frame = _frame_inst(call(page, "frame", 0.5), "arm")
    for bone in ("root", "upper", "fore"):
        assert _pose(reset_frame, bone) == pytest.approx(0, abs=1e-3)

    # solveIk：链尾 fore 解到原型局部目标点，当前时刻求值 = 返回姿态
    ik = call(page, "solveIk", "arm", "fore", {"x": 150, "y": 50}, 1.0)
    assert ik["ok"] is True and ik["keyT"] == 1.0
    ik_frame = _frame_inst(call(page, "frame", 1.0), "arm")
    for bone, value in ik["pose"].items():
        assert _pose(ik_frame, bone) == pytest.approx(value, abs=1e-3)
    assert abs(_pose(ik_frame, "upper")) + abs(_pose(ik_frame, "fore")) > 1

    # 错误反例：半截数据不能写盘
    before = disk_clip(writer, INTRO_FILE)
    assert call(page, "keyPose", "arm", 2.5, {"bones": {"upper": 10}})["ok"] is False
    assert call(page, "keyPose", "arm", 0.5, {"bones": {"nope": 10}})["ok"] is False
    assert call(page, "keyPose", "arm", 1.0, {})["ok"] is False
    assert call(page, "keyPose", "arm", 1.0, {"bones": {"upper": 5}}, {"ease": "bogus"})["ok"] is False
    assert call(page, "setPose", "arm", {"upper": 5})["ok"] is False
    assert call(page, "setPlacement", "arm", {"x": 100})["ok"] is False
    assert call(page, "selectKey", "arm", 0.3)["ok"] is False
    assert call(page, "selectBone", "upper")["ok"] is True
    assert state(page)["selectedBoneId"] == "upper"
    assert call(page, "selectBone", "nope")["ok"] is False
    assert call(page, "selectInstance", None)["ok"] is True
    assert state(page)["selectedId"] is None
    assert disk_clip(writer, INTRO_FILE) == before
    assert errors == []


# ── 3. 存在块 / 轨道 / 属性 / 删除 ────────────────────────────────────────


def test_block_track_and_material_tools(clip_app, writer):
    page, errors = clip_app
    assert add_instance(page, ARM_KIND, 0.0, dur=2.0) == "arm"
    assert add_instance(page, ARM_KIND, 1.0, dur=2.0) == "arm-2"

    tl = call(page, "timeline")
    assert len(tl["lanes"]) == 2
    rows = {b["id"]: b for lane in tl["lanes"] for b in lane["blocks"]}
    arm_row = rows["arm"]["row"]
    arm2_row = rows["arm-2"]["row"]

    # 同一时段同轨冲突 -> 拒绝
    bad = call(page, "moveBlock", "arm-2", {"row": arm_row})
    assert bad["ok"] is False and "轨" in bad["error"]

    # 错开时间后换到同一轨（首尾相接允许）
    assert call(page, "moveBlock", "arm", {"at": 3.0})["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, "arm")["existence"]["at"] == 3.0)
    moved = call(page, "moveBlock", "arm", {"row": arm2_row})
    assert moved["ok"] is True, moved
    tl2 = call(page, "timeline")
    assert len(tl2["lanes"]) == 1
    assert sorted(b["id"] for b in tl2["lanes"][0]["blocks"]) == ["arm", "arm-2"]

    # 超出片尾自动延后片段时长
    widen = call(page, "moveBlock", "arm", {"at": 4.5, "dur": 1.0})
    assert widen["ok"] is True, widen
    disk = wait_disk_clip(writer, INTRO_FILE, lambda d: d["duration"] == 5.5)
    assert _inst(disk, "arm")["existence"]["at"] == 4.5
    assert _inst(disk, "arm")["existence"]["dur"] == 1.0
    assert state(page)["duration"] == 5.5

    # 同轨时间重叠仍被拒绝
    before = disk_clip(writer, INTRO_FILE)
    assert call(page, "moveBlock", "arm", {"at": 2.5})["ok"] is False
    assert call(page, "moveBlock", "arm", {"dur": 0.05})["ok"] is False
    assert call(page, "moveBlock", "arm", {"row": 9})["ok"] is False
    assert disk_clip(writer, INTRO_FILE) == before

    # 存在区间 / 渐入渐出 / 设置拒绝
    assert call(page, "setExistence", "arm", {"dur": 0.5})["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, "arm")["existence"]["dur"] == 0.5)
    assert call(page, "setExistence", "arm", {"at": 5.3})["ok"] is False  # 超片尾应显式失败
    assert call(page, "setFade", "arm", "enter", 0.2)["ok"] is True
    assert call(page, "setFade", "arm", "exit", 0.3)["ok"] is True
    fade_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, "arm")["existence"].get("exit", {}).get("dur") == 0.3)
    assert _inst(fade_disk, "arm")["existence"]["enter"]["dur"] == pytest.approx(0.2)
    assert call(page, "setFade", "arm", "exit", 0.4)["ok"] is False  # enter+exit > dur
    assert call(page, "setFade", "arm", "exit", None)["ok"] is True
    assert call(page, "setFade", "arm", "side", 0.1)["ok"] is False

    # 文字 / 卡片属性
    tid = add_text(page, 0.0, text={"content": "原标题"})
    assert call(page, "setText", tid, {"content": "改后的标题"})["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, tid)["text"]["content"] == "改后的标题")
    cid = add_card(page, 0.0)
    assert call(page, "setCard", cid, {"width": 420, "height": 180, "radius": 24, "fill": "#ff5500"})["ok"] is True
    card_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, cid)["card"].get("width") == 420)
    assert _inst(card_disk, cid)["card"]["radius"] == 24
    # 连续透明度 + 虚线边线（重点标识框）：工具提交、写盘与非法值拒绝
    assert call(page, "setCard", cid, {"fillOpacity": 0.35, "borderStyle": "dashed", "borderWidth": 4})["ok"] is True
    half_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, cid)["card"].get("fillOpacity") == 0.35)
    assert _inst(half_disk, cid)["card"]["borderStyle"] == "dashed"
    assert _inst(half_disk, cid)["card"]["borderWidth"] == 4
    assert _inst(half_disk, cid)["card"]["fill"] == "#ff5500"
    assert "fillTransparent" not in _inst(half_disk, cid)["card"]
    # 旧 fillTransparent 调用仍兼容，但规范化写入 fillOpacity=0
    assert call(page, "setCard", cid, {"fillTransparent": True})["ok"] is True
    hollow_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: _inst(d, cid)["card"].get("fillOpacity") == 0)
    assert "fillTransparent" not in _inst(hollow_disk, cid)["card"]
    assert call(page, "setCard", cid, {"fillOpacity": 1.2})["ok"] is False
    assert call(page, "setCard", cid, {"borderStyle": "dotted"})["ok"] is False
    assert call(page, "setText", cid, {"content": "不行"})["ok"] is False
    assert call(page, "setCard", tid, {"width": 10})["ok"] is False

    # 删实例 + 选中清理 + 找不到实例反例
    assert call(page, "selectInstance", "arm-2")["ok"] is True
    assert call(page, "removeInstance", "arm-2")["ok"] is True
    assert state(page)["selectedId"] is None
    removed = wait_disk_clip(writer, INTRO_FILE, lambda d: all(i["id"] != "arm-2" for i in d["instances"]))
    assert removed["instances"]
    assert call(page, "removeInstance", "missing")["ok"] is False

    # 空素材列表可见（工具可见），但 addInstance 不应把空素材混进场景
    mats = page.evaluate("() => window.CLIPLAB.materials()")
    empty = next(m for m in mats if m["kind"] == EMPTY_KIND)
    assert empty["empty"] is True and empty["emptyReason"]
    empty_add = call(page, "addInstance", {"proto": EMPTY_KIND, "at": 0})
    assert empty_add["ok"] is False and "空素材" in empty_add["error"]
    assert call(page, "addInstance", {"proto": "nope", "at": 0})["ok"] is False
    assert errors == []


# ── 4. 镜头 / 片段 / 工程 / 撤销 / 新建 ───────────────────────────────────


def test_camera_clip_and_project_tools(clip_app, writer):
    page, errors = clip_app
    assert add_instance(page, ARM_KIND, 1.0, dur=2.0) == "arm"

    # 静态机位 + 关键帧
    assert call(page, "setCameraStatic", {"cx": 500, "cy": 400, "zoom": 2})["ok"] is True
    base_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: d.get("camera", {}).get("zoom") == 2)
    assert base_disk["camera"]["cx"] == 500 and base_disk["camera"]["cy"] == 400
    view = call(page, "frame", 0)["camera"]
    assert view["x"] == pytest.approx(20) and view["w"] == pytest.approx(960)

    assert call(page, "keyCamera", 0.0, {"cx": 600, "cy": 300, "zoom": 1}, "inOut")["ok"] is True
    k1 = call(page, "keyCamera", 2.0, {"zoom": 3})
    assert k1["ok"] is True and k1["keyT"] == 2.0
    cam_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: len(d.get("camera", {}).get("keys", [])) == 2)
    keys = cam_disk["camera"]["keys"]
    assert keys[0] == {"t": 0, "cx": 600, "cy": 300, "zoom": 1, "ease": "inOut"}
    assert keys[1]["t"] == 2 and keys[1]["cx"] == 600 and keys[1]["zoom"] == 3

    mid_cam = call(page, "frame", 1.0)["camera"]
    assert mid_cam["cx"] == pytest.approx(600)
    assert mid_cam["zoom"] == pytest.approx(2)

    # 挪镜头帧 / 选中跟随
    assert state(page)["cameraSelected"] is True and state(page)["selectedCameraKey"] == 2.0
    assert call(page, "moveCameraKey", 2.0, 2.5)["keyT"] == 2.5
    assert state(page)["selectedCameraKey"] == 2.5
    wait_disk_clip(writer, INTRO_FILE, lambda d: d["camera"]["keys"][-1]["t"] == 2.5)

    # ease hold：1s 处保持首帧机位
    assert call(page, "setCameraKeyEase", 0.0, "hold")["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: d["camera"]["keys"][0].get("ease") == "hold")
    held_cam = call(page, "frame", 1.0)["camera"]
    assert held_cam["zoom"] == pytest.approx(1)
    assert held_cam["cx"] == pytest.approx(600)

    assert call(page, "removeCameraKey", 2.5)["ok"] is True
    assert state(page)["selectedCameraKey"] is None
    one_key = wait_disk_clip(writer, INTRO_FILE, lambda d: len(d["camera"]["keys"]) == 1)
    assert one_key["camera"]["keys"][0]["t"] == 0

    # 聚焦到实例（实例在 1.0–3.0，1.2 在区间内）
    focus = focus_camera(page, "arm", 1.2)
    assert focus["keyT"] == 1.2
    assert state(page)["cameraSelected"] is True and state(page)["selectedCameraKey"] == 1.2
    two_key = wait_disk_clip(writer, INTRO_FILE, lambda d: len(d["camera"]["keys"]) == 2)
    assert [k["t"] for k in two_key["camera"]["keys"]] == [0, 1.2]

    # 静态机位 patch 只合静态基值，不偷读关键帧姿态
    before_static = wait_disk_clip(writer, INTRO_FILE, lambda d: len(d["camera"]["keys"]) == 2)["camera"]
    assert call(page, "setCameraStatic", {"zoom": 1.5})["ok"] is True
    patched = wait_disk_clip(writer, INTRO_FILE, lambda d: d["camera"]["zoom"] == 1.5)
    assert patched["camera"]["cx"] == 500 and patched["camera"]["cy"] == 400
    assert patched["camera"]["keys"] == before_static["keys"]
    assert call(page, "setCameraStatic", {"cx": 10, "bogus": 1})["ok"] is False
    assert call(page, "setCameraStatic", {"zoom": None})["ok"] is False

    # 镜头帧越界 / 未知帧 / 非法 ease
    assert call(page, "keyCamera", 9.0, {"zoom": 2})["ok"] is False
    assert call(page, "removeCameraKey", 3.3)["ok"] is False  # 没有这帧应显式报错
    assert call(page, "selectCameraKey", 3.3)["ok"] is False
    assert call(page, "keyCamera", 1.0, {"zoom": 2}, "bogus")["ok"] is False

    # 片段级属性 + 撤销（一次工具写 = 一步撤销）
    assert call(page, "setClipDuration", 6.0)["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: d["duration"] == 6)
    assert call(page, "undo")["ok"] is True
    undone = wait_disk_clip(writer, INTRO_FILE, lambda d: d["duration"] == 5)
    assert undone["duration"] == 5
    assert call(page, "setClipDuration", 6.0)["ok"] is True
    assert call(page, "setClipDuration", 0.5)["ok"] is False  # 实例会越界

    assert call(page, "setClipExit", {"kind": "fade", "dur": 1.0})["ok"] is True
    exit_disk = wait_disk_clip(writer, INTRO_FILE, lambda d: d["exit"].get("kind") == "fade")
    assert exit_disk["exit"]["dur"] == 1.0
    assert call(page, "setClipExit", {"kind": "cut"})["ok"] is True
    assert call(page, "setClipExit", {"kind": "fade", "dur": 99})["ok"] is False
    assert call(page, "setClipTransition", {"kind": "crossfade", "dur": 0.5})["ok"] is True
    trans = wait_disk_clip(writer, INTRO_FILE, lambda d: d.get("transitionIn", {}).get("kind") == "crossfade")
    assert trans["transitionIn"]["dur"] == 0.5
    assert call(page, "setClipTransition", None)["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: "transitionIn" not in d)

    # 工程级输出 / fps（直接写 project.json）
    assert call(page, "setProjectOutput", 1280, 720)["ok"] is True
    proj = wait_disk_project(writer, lambda p: p["output"] == {"w": 1280, "h": 720})
    assert proj["framing"]["aspect"] == pytest.approx(16 / 9)
    assert call(page, "setProjectFps", 24)["ok"] is True
    proj2 = wait_disk_project(writer, lambda p: p.get("fps") == 24)
    assert proj2["output"] == {"w": 1280, "h": 720}
    assert call(page, "setProjectOutput", 0, 720)["ok"] is False
    assert call(page, "setProjectFps", 0)["ok"] is False
    assert call(page, "setProjectFps", 241)["ok"] is False
    assert call(page, "setProjectFps", 31.5)["ok"] is True  # 与 UI 同口径：四舍五入到整数帧率
    proj3fps = wait_disk_project(writer, lambda p: p.get("fps") == 32)
    assert proj3fps["output"] == {"w": 1280, "h": 720}
    assert disk_project(writer)["output"] == {"w": 1280, "h": 720}

    # 新建片段 / 打开不存在片段
    assert call(page, "openClip", "clips/nope.json")["ok"] is False
    created = call(page, "newClip")
    assert created["ok"] is True and created["file"].endswith(".json")
    assert created["file"] not in (INTRO_FILE, INTRO2_FILE)
    created_disk = wait_disk_clip(writer, created["file"], lambda d: d["instances"] == [])
    assert created_disk["duration"] == 5
    st = state(page)
    assert st["file"] == created["file"] and st["clipId"] == created_disk["id"]
    proj3 = wait_disk_project(writer, lambda p: any(c["file"] == created["file"] for c in p["clips"]))
    assert len(proj3["clips"]) == 3
    assert open_clip(page, INTRO_FILE)["id"] == "intro"
    assert errors == []


def test_beat_map_cliplab_writes_project_json(clip_app, writer):
    """项目级节拍（卡点）CLIPLAB：BPM/生成/增删移/setBeatMap 规范化落盘 project.json。"""
    page, errors = clip_app
    assert call(page, "beatMap") is None
    assert call(page, "setBpm", 0)["ok"] is False
    assert call(page, "setBpm", 120)["ok"] is True
    proj = wait_disk_project(writer, lambda p: p.get("beats", {}).get("bpm") == 120)
    assert proj["beats"]["beats"] == []

    assert call(page, "generateBeats")["ok"] is True
    proj = wait_disk_project(writer, lambda p: len(p.get("beats", {}).get("beats", [])) == 20)
    ats = [b["at"] for b in proj["beats"]["beats"]]
    assert ats[0] == 0 and ats[-1] == 9.5  # 两段各 5s 共 10s；120 BPM 片尾整点 10s 不生成

    assert call(page, "addBeat", 9.5)["ok"] is False  # 重复拍点
    assert call(page, "addBeat", 11)["ok"] is False  # 超出片长
    assert call(page, "moveBeat", 0, 0.5)["ok"] is False  # 撞到别的拍点
    assert call(page, "removeBeat", 9.5)["ok"] is True
    proj = wait_disk_project(writer, lambda p: len(p["beats"]["beats"]) == 19)
    assert all(abs(b["at"] - 9.5) > 1e-6 for b in proj["beats"]["beats"])
    assert call(page, "addBeat", 9.6)["ok"] is True
    wait_disk_project(writer, lambda p: any(abs(b["at"] - 9.6) < 1e-6 for b in p["beats"]["beats"]))

    assert call(page, "setBeatMap", {"bpm": 90.12345, "beats": [{"at": 2, "note": "b"}, {"at": 1, "intent": "gap"}]})["ok"] is True
    proj = wait_disk_project(writer, lambda p: p.get("beats", {}).get("bpm") == 90.1235)
    assert proj["beats"]["beats"] == [{"at": 1, "intent": "gap"}, {"at": 2, "note": "b"}]
    assert call(page, "beatMap") == proj["beats"]

    # 循环拍点：setBeatLoop 只收布尔、开启写 loop:true 且保留原元信息、关闭删字段；setBeatMap 校验 loop 类型
    assert call(page, "setBeatLoop", 1, "yes")["ok"] is False
    assert call(page, "setBeatLoop", 7, True)["ok"] is False  # 没有该拍点
    assert call(page, "setBeatLoop", 1, True)["ok"] is True
    proj = wait_disk_project(writer, lambda p: p["beats"]["beats"][0].get("loop") is True)
    assert proj["beats"]["beats"][0] == {"at": 1, "intent": "gap", "loop": True}
    assert call(page, "beatMap")["beats"][0].get("loop") is True
    assert call(page, "setBeatMap", {"bpm": 90.1235, "beats": [{"at": 1, "loop": "yes"}]})["ok"] is False
    assert call(page, "beatMap")["beats"][0].get("loop") is True  # 校验失败不改盘
    assert call(page, "setBeatLoop", 1, False)["ok"] is True
    proj = wait_disk_project(writer, lambda p: "loop" not in p["beats"]["beats"][0])
    assert proj["beats"]["beats"] == [{"at": 1, "intent": "gap"}, {"at": 2, "note": "b"}]

    assert call(page, "clearBeats")["ok"] is True
    proj = wait_disk_project(writer, lambda p: p.get("beats", {}).get("beats") == [])
    assert proj["beats"]["bpm"] == 90.1235

    # 片段与工程（拍点）共用同一条撤销时间线：最后一步是 clip 编辑就先回退 clip，beats 不动
    before = disk_project(writer)["beats"]
    assert call(page, "setClipTransition", {"kind": "crossfade", "dur": 0.5})["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: d.get("transitionIn", {}).get("kind") == "crossfade")
    assert call(page, "undo")["ok"] is True
    wait_disk_clip(writer, INTRO_FILE, lambda d: "transitionIn" not in d)
    assert disk_project(writer).get("beats") == before

    # 再撤一步回到上一条工程步：clearBeats 前的拍点表（setBeatMap 的 [1, 2]，bpm 保留）
    assert call(page, "undo")["ok"] is True
    proj = wait_disk_project(
        writer,
        lambda p: p.get("beats", {}).get("beats") == [{"at": 1, "intent": "gap"}, {"at": 2, "note": "b"}],
    )
    assert proj["beats"]["bpm"] == 90.1235
    assert errors == []


def test_clip_search_shared_between_ui_and_cliplab(clip_app, writer):
    """片段搜索：左栏搜索框与 CLIPLAB.searchClips 共用核心，按字符命中片段名/实例/文本并可定位打开。"""
    page, errors = clip_app
    page.wait_for_function(
        "() => { const s = window.CLIPLAB.state(); return s.clipIndex && s.clipIndex.loaded === 2 && s.clipIndex.total === 2; }",
        timeout=10000,
    )
    assert state(page)["clipIndex"] == {"loaded": 2, "total": 2}

    # 夹具里现场写文字：intro 写 Falcon，intro-2 写 Beta
    add_text(page, 0.0, text={"content": "检索关键词 Falcon"})
    open_clip(page, INTRO2_FILE)
    add_text(page, 0.0, text={"content": "另一段 Beta 文案"})

    # agent 搜索：大小写不敏感、trim、文本命中带回 instanceId 与片段定位信息
    hits = call(page, "searchClips", "  fAlCoN  ")
    assert len(hits) == 1 and hits[0]["file"] == INTRO_FILE and hits[0]["clipId"] == "intro", hits
    assert hits[0]["matches"] == [{"kind": "text", "value": "检索关键词 Falcon", "instanceId": "text"}], hits
    beta_hits = call(page, "searchClips", "beta")
    assert [h["file"] for h in beta_hits] == [INTRO2_FILE], beta_hits
    assert call(page, "searchClips", "zzz-not-found") == []
    assert len(call(page, "searchClips", "")) == 2

    # 从命中结果直接 openClip 锁定片段
    assert open_clip(page, hits[0]["file"])["id"] == "intro"
    assert state(page)["file"] == INTRO_FILE

    # UI 搜索框走同一核心：命中行高亮文本摘要，点击结果打开对应片段并清空搜索
    search = page.locator('[data-testid="clip-search"]')
    search.fill("Falcon")
    page.wait_for_function(
        "() => document.querySelectorAll('[data-testid=\"clip-clip-list\"] button').length === 1"
    )
    row = page.locator('[data-testid="clip-clip-list"] button').first
    assert await_attr(row, "data-clip-file") == INTRO_FILE
    row_text = row.inner_text()
    assert "文本" in row_text and "Falcon" in row_text, row_text
    assert row.locator("mark").count() >= 1
    assert "匹配 1 / 2 段" in page.locator('[data-testid="clip-search-stat"]').inner_text()
    row.click()
    page.wait_for_function("() => window.CLIPLAB.state().clipId === 'intro' && !window.CLIPLAB.state().loading")
    page.locator('[data-testid="clip-search-clear"]').click()
    assert search.input_value() == ""
    assert page.locator('[data-testid="clip-list-toggle"]').count() == 0  # 只有 2 段，不需要折叠
    assert errors == []


def await_attr(locator, name: str) -> str:
    return locator.get_attribute(name) or ""