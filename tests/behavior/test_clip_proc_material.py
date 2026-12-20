"""剪辑区 · 程序化素材（engine:'code'）MVP 行为验收。

用户口径：
  - 平台不知道 3D 方块，只按统一 Material 契约（code.js 的 spec / measure / draw / inspect）渲染；
  - 实例属性面板由 inspect 字段自动生控件，调“旋转轴 / 旋转方向 / 旋转速度”后画布立刻变化，
    停手 100ms 才落盘（输入中先预览、不写盘）；
  - 素材能通过 CLIPLAB.registerMaterial 快速校验并注册进工程，坏源码 / 坏导出 / 重名都不落盘。
"""
from __future__ import annotations

import hashlib
import io
import json

from PIL import Image

from clip_scene import (
    CUBE_KIND,
    CUBE_SOURCE,
    INTRO_FILE,
    call,
    wait_disk_clip,
)


def _blue_pixels(png: bytes) -> int:
    img = Image.open(io.BytesIO(png)).convert("RGB")
    return sum(1 for r, g, b in img.getdata() if b > 130 and b > r + 25 and g > r + 10)


def _canvas_png(page) -> bytes:
    return page.locator("[data-testid=clip-stage] canvas").first.screenshot()


def _canvas_hash(page) -> str:
    return hashlib.sha256(_canvas_png(page)).hexdigest()


def _wait_cube_visible(page) -> None:
    page.wait_for_function(
        """() => {
            const c = document.querySelector('[data-testid=clip-stage] canvas');
            if (!c) return false;
            const ctx = c.getContext('2d');
            const data = ctx.getImageData(0, 0, c.width, c.height).data;
            let blue = 0;
            for (let i = 0; i < data.length; i += 16) {
                const r = data[i], g = data[i + 1], b = data[i + 2];
                if (b > 130 && b > r + 25 && g > r + 10) blue += 1;
            }
            return blue > 120;
        }""",
        timeout=15000,
    )


def test_proc_material_renders_and_panel_params_live_preview_debounced_save(clip_app, writer):
    page, errors = clip_app

    # 1) 素材出现在「其他素材」里，且引擎是 code（平台不把它当 fig 几何）。
    page.wait_for_selector(f"[data-testid=material-{CUBE_KIND}]", timeout=15000)
    mats = page.evaluate("() => window.CLIPLAB.materials()")
    cube = next((m for m in mats if m["kind"] == CUBE_KIND), None)
    assert cube is not None and cube["engine"] == "code" and cube["empty"] is False

    # 2) 点素材加入剪辑：自动选中、挂程序化实例（默认没有 spec → 回落 code.js 的 spec 默认值）。
    page.click(f"[data-testid=material-{CUBE_KIND}]")
    page.wait_for_function("() => window.CLIPLAB.instances().some((i) => i.id === 'cube3d')", timeout=10000)
    call(page, "seek", 0.5)
    _wait_cube_visible(page)
    shot0 = _canvas_png(page)
    assert _blue_pixels(shot0) > 800, "画布上应能按契约画出 3D 方块"
    page.wait_for_selector("[data-testid=ci-proc]", timeout=10000)

    # 3) 右栏由 inspect 自动生成控件，默认值来自 code.js 的 spec。
    page.wait_for_selector("[data-testid=ci-proc-speed]", timeout=10000)
    assert page.locator("[data-testid=ci-proc-axis]").input_value() == "Y 轴"
    assert page.locator("[data-testid=ci-proc-direction]").input_value() == "顺时针"
    assert page.locator("[data-testid=ci-proc-speed]").input_value() == "90"
    assert page.locator("[data-testid=ci-proc-size]").input_value() == "220"
    assert page.locator("[data-testid=ci-proc-color]").input_value() == "#4da3ff"
    hash0 = _canvas_hash(page)

    # 4) 改旋转方向：画布立刻变，落盘只写这一个键。
    page.select_option("[data-testid=ci-proc-direction]", "逆时针")
    disk = wait_disk_clip(writer, INTRO_FILE, lambda d: d["instances"][0].get("spec", {}).get("direction") == "逆时针")
    assert disk["instances"][0]["spec"] == {"direction": "逆时针"}
    page.wait_for_timeout(120)
    hash1 = _canvas_hash(page)
    assert hash1 != hash0, "改旋转方向后画布应立刻变化"
    assert _blue_pixels(_canvas_png(page)) > 800

    # 5) 改旋转速度：输入瞬间画布已经变，但此刻还没写盘；停手 100ms 后落盘。
    before = _canvas_hash(page)
    preview = page.evaluate(
        """() => {
            const el = document.querySelector('[data-testid=ci-proc-speed]');
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            const beforeShot = document.querySelector('[data-testid=clip-stage] canvas').toDataURL();
            el.focus();
            setter.call(el, '180');
            el.dispatchEvent(new Event('input', { bubbles: true }));
            return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
                const afterShot = document.querySelector('[data-testid=clip-stage] canvas').toDataURL();
                resolve({
                    changed: beforeShot !== afterShot,
                    sessionSpec: JSON.parse(JSON.stringify(window.CLIPLAB.clip().instances[0].spec || {})),
                    shownValue: el.value,
                });
            })));
        }"""
    )
    assert preview["changed"] is True, "输入数字应立即预览到画布，而不是等防抖落盘"
    assert preview["sessionSpec"].get("speed") != 180, "预览阶段不应已经把 180 写进会话/磁盘"
    disk = wait_disk_clip(writer, INTRO_FILE, lambda d: d["instances"][0].get("spec", {}).get("speed") == 180)
    assert disk["instances"][0]["spec"]["speed"] == 180
    page.wait_for_timeout(80)
    hash2 = _canvas_hash(page)
    assert hash2 != before, "旋转速度改变后同一时刻的方块姿态应不同"

    # 6) 旋转轴也能改，落盘并改变画面。
    page.select_option("[data-testid=ci-proc-axis]", "X 轴")
    disk = wait_disk_clip(writer, INTRO_FILE, lambda d: d["instances"][0].get("spec", {}).get("axis") == "X 轴")
    assert disk["instances"][0]["spec"]["axis"] == "X 轴"
    page.wait_for_timeout(120)
    assert _canvas_hash(page) != hash2

    # 7) 刷新后从磁盘恢复：实例仍在、参数控件显示持久化的值、画面仍按契约渲染。
    page.reload(wait_until="load")
    page.wait_for_function("() => !!window.CLIPLAB", timeout=30000)
    page.wait_for_function(
        "() => { const s = window.CLIPLAB.state(); return s.clipId === 'intro' && !s.loading; }", timeout=30000
    )
    page.wait_for_function("() => window.CLIPLAB.instances().some((i) => i.id === 'cube3d')", timeout=10000)
    call(page, "selectInstance", "cube3d")
    call(page, "seek", 0.5)
    _wait_cube_visible(page)
    page.wait_for_selector("[data-testid=ci-proc-speed]", timeout=15000)
    assert page.locator("[data-testid=ci-proc-axis]").input_value() == "X 轴"
    assert page.locator("[data-testid=ci-proc-direction]").input_value() == "逆时针"
    assert page.locator("[data-testid=ci-proc-speed]").input_value() == "180"
    assert errors == []


def test_proc_material_register_validates_then_persists(clip_app, writer):
    page, errors = clip_app
    root = writer["root"]
    project_before = json.loads((root / "project.json").read_text(encoding="utf-8"))

    # 1) 坏导出（多出未声明键）被浏览器端校验拦下，不写文件、不登记工程。
    bad_export = call(page, "registerMaterial", {"kind": "bad", "source": "export default { draw() {}, tick() {} };"})
    assert bad_export["ok"] is False and "tick" in bad_export["error"]
    # 2) 门禁源码（Math.random）被拒。
    bad_source = call(page, "registerMaterial", {"kind": "bad", "source": "export default { draw() { Math.random(); } };"})
    assert bad_source["ok"] is False and "Math.random" in bad_source["error"]
    # 3) 重名素材被拒。
    dup = call(page, "registerMaterial", {"kind": CUBE_KIND, "source": CUBE_SOURCE})
    assert dup["ok"] is False and ("已经有了" in dup["error"] or "重复" in dup["error"])
    assert not (root / "prototypes" / "bad").exists()
    assert json.loads((root / "project.json").read_text(encoding="utf-8"))["prototypes"] == project_before["prototypes"]

    # 4) 合法素材注册：写完 code.js + proto.json + 登记 project.json，scene 重读后左栏立刻出现。
    res = call(page, "registerMaterial", {"kind": "cube2", "source": CUBE_SOURCE})
    assert res["ok"] is True, res
    assert res["kind"] == "cube2"
    page.wait_for_selector("[data-testid=material-cube2]", timeout=15000)
    assert res["file"] == "prototypes/cube2/code.js"
    assert (root / "prototypes" / "cube2" / "code.js").read_text(encoding="utf-8").strip() == CUBE_SOURCE.strip()
    proto_disk = json.loads((root / "prototypes" / "cube2" / "proto.json").read_text(encoding="utf-8"))
    assert proto_disk == {"kind": "cube2", "engine": "code", "file": "prototypes/cube2/code.js", "spec": {}}
    assert "prototypes/cube2/proto.json" in json.loads((root / "project.json").read_text(encoding="utf-8"))["prototypes"]

    # 5) 注册出来的素材可直接加入并操作，参数走 CLIPLAB.setSpec 落进 clip.json。
    res = call(page, "addInstance", {"proto": "cube2", "at": 0})
    assert res["ok"] is True, res
    call(page, "seek", 0.5)
    _wait_cube_visible(page)
    patch = call(page, "setSpec", "cube2", {"speed": 270, "direction": "顺时针", "axis": "Z 轴"})
    assert patch["ok"] is True, patch
    disk = wait_disk_clip(
        writer,
        INTRO_FILE,
        lambda d: any(i["id"] == "cube2" and i.get("spec", {}).get("speed") == 270 for i in d["instances"]),
    )
    inst = next(i for i in disk["instances"] if i["id"] == "cube2")
    assert inst["spec"] == {"speed": 270, "direction": "顺时针", "axis": "Z 轴"}
    call(page, "selectInstance", "cube2")
    page.wait_for_selector("[data-testid=ci-proc-speed]", timeout=10000)
    assert page.locator("[data-testid=ci-proc-speed]").input_value() == "270"
    assert page.locator("[data-testid=ci-proc-direction]").input_value() == "顺时针"
    assert page.locator("[data-testid=ci-proc-axis]").input_value() == "Z 轴"
    assert errors == []