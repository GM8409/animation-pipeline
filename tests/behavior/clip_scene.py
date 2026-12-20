"""剪辑区行为测试的场景生成辅助函数（agent 工具级，不读磁盘正式夹具）。

- `write_clip_project(proj)`：在 pytest 临时工程目录现场生成一份剪辑区夹具：
  - 原型 `arm`：root → upper(120) → fore(100) 的带骨素材（两块矩形）；
  - 原型 `empty`：0 部件空素材（用于空素材拦截 / 警告）；
  - 两段空片段 `clips/intro.json`（id intro）与 `clips/intro-2.json`（id intro-2），
    方便同一用例里「原 UI 操作」和「CLIPLAB 工具操作」分别落在两段上对比落盘结果。
- 其余 helper 只调 `window.CLIPLAB`（真实前端控制面，与 UI 共用同一条动作 / 写盘链），
  不模拟鼠标、不猜坐标。
"""
from __future__ import annotations

import json
import time
from pathlib import Path

ARM_KIND = "arm"
EMPTY_KIND = "empty"
TEX_KIND = "tex"
RIGID_TEX_KIND = "rigidtex"
CUBE_KIND = "cube3d"
TEX_FILE = "media/tex/clip_tex.png"
INTRO_FILE = "clips/intro.json"
INTRO2_FILE = "clips/intro-2.json"

# 程序化素材夹具：一份自述 spec 默认值 + inspect 字段 + draw 的 3D 旋转方块（现场写进临时工程）。
# 平台不认识 3D / 旋转，只按 inspect 字段生成右栏控件、把实例 spec 合并后交给 draw。
CUBE_SOURCE = r'''const AXES = ["Y 轴", "X 轴", "Z 轴"];
const DIRECTIONS = ["顺时针", "逆时针"];
const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const parseHex = (v, fallback) => {
  const m = /^#([0-9a-fA-F]{6})$/.exec(typeof v === "string" ? v.trim() : "");
  if (m === null) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const shade = (rgb, factor) => {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgb(${c(rgb[0])}, ${c(rgb[1])}, ${c(rgb[2])})`;
};
const spin = (v, axis, angle, tilt) => {
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  let x = v.x, y = v.y * ct - v.z * st, z = v.y * st + v.z * ct;
  const c = Math.cos(angle), s = Math.sin(angle);
  if (axis === "X 轴") return { x, y: y * c - z * s, z: y * s + z * c };
  if (axis === "Z 轴") return { x: x * c - y * s, y: x * s + y * c, z };
  return { x: x * c + z * s, y, z: -x * s + z * c };
};
const CORNERS = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
const FACES = [
  { idx: [4,5,6,7], n: [0,0,1] }, { idx: [1,0,3,2], n: [0,0,-1] },
  { idx: [5,1,2,6], n: [1,0,0] }, { idx: [0,4,7,3], n: [-1,0,0] },
  { idx: [7,4,5,6], n: [0,-1,0] }, { idx: [0,1,2,3], n: [0,1,0] },
];
export default {
  spec: { axis: "Y 轴", direction: "顺时针", speed: 90, size: 220, color: "#4da3ff" },
  inspect: [{
    id: "cube3d",
    label: "3D 方块",
    fields: [
      { key: "axis", label: "旋转轴", control: "select", valuePath: "spec", options: AXES },
      { key: "direction", label: "旋转方向", control: "select", valuePath: "spec", options: DIRECTIONS },
      { key: "speed", label: "旋转速度（°/s）", control: "number", valuePath: "spec", min: 0, max: 720, step: 15 },
      { key: "size", label: "边长", control: "number", valuePath: "spec", min: 60, max: 400, step: 10, unit: "px" },
      { key: "color", label: "颜色", control: "color", valuePath: "spec" },
    ],
  }],
  measure(_box, spec) {
    const side = Math.max(40, num(spec.size, 220));
    return { x: -side / 2, y: -side / 2, w: side, h: side };
  },
  draw(raster, _box, spec, ctx) {
    const axis = AXES.includes(spec.axis) ? spec.axis : "Y 轴";
    const sign = spec.direction === "逆时针" ? -1 : 1;
    const side = Math.max(40, num(spec.size, 220));
    const time = ctx !== undefined && Number.isFinite(ctx.time) ? ctx.time : 0;
    const angle = (sign * num(spec.speed, 90) * time * Math.PI) / 180;
    const tilt = 0.46, half = side / 2, dist = side * 4;
    const points = CORNERS.map(([cx, cy, cz]) => {
      const p = spin({ x: cx * half, y: cy * half, z: cz * half }, axis, angle, tilt);
      const f = dist / Math.max(dist * 0.25, dist - p.z);
      return { x: p.x * f, y: p.y * f, z: p.z };
    });
    const faces = FACES.map((face) => {
      const rn = spin({ x: face.n[0], y: face.n[1], z: face.n[2] }, axis, angle, tilt);
      const depth = face.idx.reduce((sum, i) => sum + points[i].z, 0) / face.idx.length;
      return { pts: face.idx.map((i) => points[i]), depth, lit: Math.max(0, rn.x * 0.35 + rn.y * 0.55 + rn.z * 0.76) };
    }).sort((a, b) => a.depth - b.depth);
    const base = parseHex(spec.color, [77, 163, 255]);
    for (const face of faces) {
      const d = face.pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
      raster.path(`${d} Z`, {
        fill: shade(base, 0.42 + face.lit * 0.64),
        stroke: "rgba(232,244,255,0.88)",
        lineWidth: Math.max(1.2, side * 0.008),
      });
    }
  },
};
'''


def _rect(x: float, y: float, w: float, h: float):
    return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]


def arm_proto(kind: str = ARM_KIND) -> dict:
    """与 tests/support/fixtures.ts::armBoneProto 同几何：root → upper 120 → fore 100。"""
    return {
        "kind": kind,
        "engine": "fig",
        "unit": 1,
        "layers": [{"id": "layer1", "name": "图层 1"}],
        "bones": [
            {"id": "root", "parent": None, "x": 0, "y": 0, "ang": 0, "len": 0},
            {"id": "upper", "parent": "root", "x": 0, "y": 0, "ang": 0, "len": 120},
            {"id": "fore", "parent": "upper", "x": 120, "y": 0, "ang": 0, "len": 100},
        ],
        "parts": [
            {
                "id": "upperArm",
                "layer": "layer1",
                "bone": "upper",
                "box": {"x": 0, "y": -14, "w": 120, "h": 28},
                "paint": {
                    "type": "shape",
                    "points": _rect(0, -14, 120, 28),
                    "faces": [{"loop": [0, 1, 2, 3]}],
                    "fill": "#3d5a80",
                },
            },
            {
                "id": "foreArm",
                "layer": "layer1",
                "bone": "fore",
                "box": {"x": 120, "y": -11, "w": 100, "h": 22},
                "paint": {
                    "type": "shape",
                    "points": _rect(120, -11, 100, 22),
                    "faces": [{"loop": [0, 1, 2, 3]}],
                    "fill": "#5b8def",
                },
            },
        ],
    }


def empty_proto(kind: str = EMPTY_KIND) -> dict:
    return {
        "kind": kind,
        "engine": "fig",
        "unit": 1,
        "layers": [{"id": "layer1", "name": "图层 1"}],
        "bones": [],
        "parts": [],
    }


def tex_proto(kind: str = TEX_KIND) -> dict:
    """带静息位图纹理 + 手绘笔迹 + 双骨逐点权重的蒙皮素材（走 drawFig 的蒙皮 texturedMesh 分支）。"""
    return {
        "kind": kind,
        "engine": "fig",
        "unit": 1,
        "layers": [{"id": "layer1", "name": "图层 1"}],
        "bones": [
            {"id": "root", "name": "root", "parent": None, "x": 0, "y": 0, "ang": 0, "len": 120},
            {"id": "tip", "name": "tip", "parent": "root", "x": 120, "y": 0, "ang": 0, "len": 80},
        ],
        "parts": [
            {
                "id": "texPart",
                "layer": "layer1",
                "bone": "root",
                "binds": ["root", "tip"],
                "wts": [
                    [{"bone": "root", "w": 1}],
                    [{"bone": "root", "w": 0.5}, {"bone": "tip", "w": 0.5}],
                    [{"bone": "root", "w": 0.5}, {"bone": "tip", "w": 0.5}],
                    [{"bone": "root", "w": 1}],
                ],
                "box": {"x": 0, "y": -40, "w": 200, "h": 80},
                "paint": {
                    "type": "shape",
                    "points": _rect(0, -40, 200, 80),
                    "faces": [{"loop": [0, 1, 2, 3]}],
                    "fill": "#ffffff",
                    "texture": {"src": TEX_FILE, "rect": {"x": 0, "y": -40, "w": 200, "h": 80}},
                    "strokes": [{"color": "#00d084", "width": 10, "points": [[20, 0], [180, 0]]}],
                },
            }
        ],
    }


def rigid_tex_proto(kind: str = RIGID_TEX_KIND) -> dict:
    """非蒙皮静息纹理素材（无骨无权重，drawFig 走非蒙皮 texturedMesh 分支）。"""
    return {
        "kind": kind,
        "engine": "fig",
        "unit": 1,
        "layers": [{"id": "layer1", "name": "图层 1"}],
        "bones": [],
        "parts": [
            {
                "id": "rigidPart",
                "layer": "layer1",
                "box": {"x": 0, "y": -40, "w": 200, "h": 80},
                "paint": {
                    "type": "shape",
                    "points": _rect(0, -40, 200, 80),
                    "faces": [{"loop": [0, 1, 2, 3]}],
                    "fill": "#ffffff",
                    "texture": {"src": TEX_FILE, "rect": {"x": 0, "y": -40, "w": 200, "h": 80}},
                    "strokes": [{"color": "#00d084", "width": 10, "points": [[20, 0], [180, 0]]}],
                },
            }
        ],
    }


def cube_proto(kind: str = CUBE_KIND) -> dict:
    """程序化素材原型（engine:'code'）：参数默认值在其 code.js 的 spec，这里只登记文件。"""
    return {
        "kind": kind,
        "engine": "code",
        "file": f"prototypes/{kind}/code.js",
        "spec": {},
    }


def _write_tex_png(path: Path) -> None:
    from PIL import Image, ImageDraw

    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", (200, 80), "#d94b3d")
    draw = ImageDraw.Draw(img)
    draw.rectangle([100, 0, 199, 79], fill="#3567d6")
    img.save(path)


def write_clip_project(proj: Path) -> None:
    """把临时工程恢复成剪辑区行为测试夹具（现场代码生成，不读任何磁盘 JSON 夹具）。"""
    if proj.exists():
        for child in list(proj.iterdir()):
            if child.is_dir():
                import shutil

                shutil.rmtree(child)
            else:
                child.unlink()
    else:
        proj.mkdir(parents=True, exist_ok=True)
    (proj / "prototypes" / ARM_KIND).mkdir(parents=True, exist_ok=True)
    (proj / "prototypes" / EMPTY_KIND).mkdir(parents=True, exist_ok=True)
    (proj / "prototypes" / TEX_KIND).mkdir(parents=True, exist_ok=True)
    (proj / "prototypes" / RIGID_TEX_KIND).mkdir(parents=True, exist_ok=True)
    (proj / "prototypes" / CUBE_KIND).mkdir(parents=True, exist_ok=True)
    (proj / "clips").mkdir(parents=True, exist_ok=True)
    project = {
        "version": 1,
        "id": "demo",
        "title": "demo · 剪辑区行为测试",
        "clips": [
            {"clip": "intro", "file": INTRO_FILE},
            {"clip": "intro-2", "file": INTRO2_FILE},
        ],
        "output": {"w": 1920, "h": 1080},
        "framing": {"aspect": 1920 / 1080, "lock": True},
        "prototypes": [
            f"prototypes/{ARM_KIND}/proto.json",
            f"prototypes/{EMPTY_KIND}/proto.json",
            f"prototypes/{TEX_KIND}/proto.json",
            f"prototypes/{RIGID_TEX_KIND}/proto.json",
            f"prototypes/{CUBE_KIND}/proto.json",
        ],
    }
    (proj / "project.json").write_text(json.dumps(project, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (proj / "prototypes" / ARM_KIND / "proto.json").write_text(
        json.dumps(arm_proto(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (proj / "prototypes" / EMPTY_KIND / "proto.json").write_text(
        json.dumps(empty_proto(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (proj / "prototypes" / TEX_KIND / "proto.json").write_text(
        json.dumps(tex_proto(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (proj / "prototypes" / RIGID_TEX_KIND / "proto.json").write_text(
        json.dumps(rigid_tex_proto(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (proj / "prototypes" / CUBE_KIND / "proto.json").write_text(
        json.dumps(cube_proto(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (proj / "prototypes" / CUBE_KIND / "code.js").write_text(CUBE_SOURCE, encoding="utf-8")
    _write_tex_png(proj / TEX_FILE)
    for cid, rel in (("intro", INTRO_FILE), ("intro-2", INTRO2_FILE)):
        clip = {"id": cid, "duration": 5, "exit": {"kind": "cut"}, "instances": []}
        (proj / rel).write_text(json.dumps(clip, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def disk_clip(writer, file: str = INTRO_FILE) -> dict:
    return read_json(writer["root"] / file)


def disk_project(writer) -> dict:
    return read_json(writer["root"] / "project.json")


def wait_disk_clip(writer, file: str, pred, timeout: float = 5.0) -> dict:
    deadline = time.perf_counter() + timeout
    last = None
    while time.perf_counter() < deadline:
        try:
            last = disk_clip(writer, file)
            if pred(last):
                return last
        except (json.JSONDecodeError, OSError):
            pass
        time.sleep(0.04)
    raise AssertionError(f"等待 {file} 落盘超时：{last}")


def wait_disk_project(writer, pred, timeout: float = 5.0) -> dict:
    deadline = time.perf_counter() + timeout
    last = None
    while time.perf_counter() < deadline:
        try:
            last = disk_project(writer)
            if pred(last):
                return last
        except (json.JSONDecodeError, OSError):
            pass
        time.sleep(0.04)
    raise AssertionError(f"等待 project.json 落盘超时：{last}")


# ── CLIPLAB 快捷调用 ──────────────────────────────────────────────────────


def state(page) -> dict:
    return page.evaluate("() => window.CLIPLAB.state()")


def clip(page) -> dict:
    return page.evaluate("() => window.CLIPLAB.clip()")


def call(page, method: str, *args):
    return page.evaluate("([m, a]) => window.CLIPLAB[m](...a)", [method, list(args)])


def open_clip(page, file: str) -> dict:
    res = call(page, "openClip", file)
    assert res["ok"] is True, res
    page.wait_for_function("(f) => { const s = window.CLIPLAB.state(); return s.file === f && !s.loading; }", arg=file)
    return res


def add_instance(page, proto: str = ARM_KIND, at: float = 0.0, **extra) -> str:
    res = call(page, "addInstance", {"proto": proto, "at": at, **extra})
    assert res["ok"] is True, res
    page.wait_for_function("(id) => window.CLIPLAB.instances().some((i) => i.id === id)", arg=res["id"])
    return res["id"]


def add_text(page, at: float = 0.0, **extra) -> str:
    res = call(page, "addText", {"at": at, **extra})
    assert res["ok"] is True, res
    page.wait_for_function("(id) => window.CLIPLAB.instances().some((i) => i.id === id)", arg=res["id"])
    return res["id"]


def add_card(page, at: float = 0.0, **extra) -> str:
    res = call(page, "addCard", {"at": at, **extra})
    assert res["ok"] is True, res
    page.wait_for_function("(id) => window.CLIPLAB.instances().some((i) => i.id === id)", arg=res["id"])
    return res["id"]


def key_pose(page, instance_id: str, at: float, pose: dict, ease: str | None = None) -> dict:
    opts = {} if ease is None else {"ease": ease}
    res = call(page, "keyPose", instance_id, at, pose, opts)
    assert res["ok"] is True, res
    return res


def focus_camera(page, instance_id: str, at: float | None = None) -> dict:
    args = [instance_id] if at is None else [instance_id, at]
    res = call(page, "focusCamera", *args)
    assert res["ok"] is True, res
    return res