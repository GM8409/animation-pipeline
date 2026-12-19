"""剪辑区 · 静息纹理 / 蒙皮手绘接入验收（CanvasHost → contextRaster 纹理解析器）。

现场生成的临时工程里有两个素材：
- `tex`：双骨逐点权重 + `paint.texture` + `paint.strokes`（蒙皮 texturedMesh 分支）；
- `rigidtex`：无骨无权重 + `paint.texture` + `paint.strokes`（非蒙皮 texturedMesh 分支）。

断言真实浏览器画布像素：两张图加载完成后红/蓝位图与绿色手绘都画出来；骨姿态变化后蒙皮网格重画、
纹理跟着弯；读取像素不抛 SecurityError（writer /asset 带 CORS，图片 crossOrigin=anonymous 生效）；
全程无 console error / pageerror。
"""
from __future__ import annotations

import time

from clip_scene import RIGID_TEX_KIND, TEX_KIND, add_instance, call, key_pose

_STATS_JS = r"""
() => {
  const c = document.querySelector('[data-testid="clip-stage"] canvas');
  if (!c) return null;
  const ctx = c.getContext('2d');
  const w = c.width, h = c.height;
  const data = ctx.getImageData(0, 0, w, h).data;
  const mk = () => ({ red: 0, blue: 0, green: 0, rx: 0, ry: 0, bx: 0, by: 0 });
  const all = mk(), lt = mk(), rb = mk();
  const scan = (s, x, y, r, g, b) => {
    if (r > 160 && g < 120 && b < 110 && r > g + 70 && r > b + 70) { s.red++; s.rx += x; s.ry += y; }
    if (b > 150 && r < 120 && g < 150 && b > r + 70 && b > g + 60) { s.blue++; s.bx += x; s.by += y; }
    if (g > 140 && r < 100 && b > 60 && b < 190 && g > r + 70) s.green++;
  };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      scan(all, x, y, r, g, b);
      if (x < w / 2 && y < h / 2) scan(lt, x, y, r, g, b);
      else if (x >= w / 2 && y >= h / 2) scan(rb, x, y, r, g, b);
    }
  }
  const centroid = (s) => s.blue > 0 ? { x: s.bx / s.blue, y: s.by / s.blue } : null;
  return {
    all: { red: all.red, blue: all.blue, green: all.green },
    lt: { red: lt.red, blue: lt.blue, green: lt.green, blueC: centroid(lt) },
    rb: { red: rb.red, blue: rb.blue, green: rb.green, blueC: centroid(rb) },
  };
}
"""


def _wait_tex(page, pred, timeout: float = 10.0):
    deadline = time.perf_counter() + timeout
    last = None
    while time.perf_counter() < deadline:
        last = page.evaluate(_STATS_JS)
        if last is not None and pred(last):
            return last
        page.wait_for_timeout(50)
    raise AssertionError(f"等待纹理/姿态画布重画超时：{last}")


def test_clip_textured_mesh_renders_and_deforms(clip_app, writer):
    page, errors = clip_app
    # 蒙皮纹理实例落在左上象限、非蒙皮纹理实例落在右下象限（画布中心 = 画幅中心）。
    tex_id = add_instance(page, TEX_KIND, 0.0, placement={"x": 700, "y": 400})
    assert tex_id == "tex"
    rigid_id = add_instance(page, RIGID_TEX_KIND, 0.0, placement={"x": 1220, "y": 700})
    assert rigid_id == "rigidtex"
    page.evaluate("() => window.CLIPLAB.selectInstance(null)")

    # 未加载纹理时先是白填充 + 绿色手绘；异步图片加载完成后红/蓝位图出现并触发重画。
    initial = _wait_tex(
        page,
        lambda s: s["lt"]["red"] > 80 and s["lt"]["blue"] > 80 and s["lt"]["green"] > 30
        and s["rb"]["red"] > 80 and s["rb"]["blue"] > 80 and s["rb"]["green"] > 30,
    )
    assert initial["lt"]["red"] > 0 and initial["lt"]["blue"] > 0, "蒙皮实例应画出静息位图纹理"
    assert initial["rb"]["red"] > 0 and initial["rb"]["blue"] > 0, "非蒙皮实例应画出静息位图纹理"
    assert not errors, f"纹理渲染不应有控制台错误：{errors[:3]}"

    # 给蒙皮实例打两帧：t=0 静息，t=1 旋转 tip 骨 45°；seek 过去后位图应随网格弯曲（蓝区质心移动）。
    assert key_pose(page, tex_id, 0.0, {"bones": {"root": 0, "tip": 0}})["ok"] is True
    assert key_pose(page, tex_id, 1.0, {"bones": {"tip": 45}})["ok"] is True
    assert call(page, "seek", 1.0)["ok"] is True
    page.wait_for_function("() => Math.abs(window.CLIPLAB.state().t - 1) < 1e-6")
    before_c = initial["lt"]["blueC"]
    assert before_c is not None

    def moved(s):
        after_c = s["lt"]["blueC"]
        if after_c is None:
            return False
        dx = after_c["x"] - before_c["x"]
        dy = after_c["y"] - before_c["y"]
        return s["lt"]["red"] > 40 and s["lt"]["blue"] > 40 and (dx * dx + dy * dy) ** 0.5 > 2.0

    bent = _wait_tex(page, moved)
    assert bent["lt"]["green"] > 20, "弯曲后蒙皮手绘仍应画出"
    assert bent["rb"]["red"] > 0 and bent["rb"]["blue"] > 0, "非蒙皮实例不受骨姿态影响"
    assert not errors, f"姿态变化 / 重画不应有控制台错误：{errors[:3]}"