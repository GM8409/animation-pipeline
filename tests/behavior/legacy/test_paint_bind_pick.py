"""绑定拾取（需求5 指示 / 需求6 取消）：

- 进入拾取后画布出现「来源 → 光标」的指示虚线（未命中橙粉、命中合法目标变黄），
  未命中时光标有十字丝；点中骨完成绑定并写盘，按钮回到「绑定」、线消失。
- 取消：工具条「取消绑定」按钮与 Esc 都要能退出拾取（原来 toggle 只看选择集，
  再点只会重走 beginBind，退不出拾取态）。

画布是 canvas，不给像素哈希门禁：只在连线上 / 光标处采样分类拾取线色。
用 `text` 原型：body 盒 {0,0,480,64}，root 骨在 (0,0)（盒角重合，
bindPick 的命中只看 sticks，悬停原点仍可命中骨）。
"""
import time
import urllib.parse

from conftest import disk_part, view

# 按画布本地 CSS px 采样（dpr 折算），每个点取 5×5 邻域里最亮的一格，返回 [r, g, b]。
_SAMPLE = """(pts) => {
  const c = document.querySelector('canvas');
  const ctx = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const out = [];
  for (const [sx, sy] of pts) {
    let best = null;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = Math.round(sx * dpr + dx);
        const y = Math.round(sy * dpr + dy);
        if (x < 0 || y < 0 || x >= c.width || y >= c.height) continue;
        const d = ctx.getImageData(x, y, 1, 1).data;
        if (best === null || d[0] + d[1] + d[2] > best[0] + best[1] + best[2]) best = [d[0], d[1], d[2]];
      }
    }
    out.push(best);
  }
  return out;
}"""


def _open_proto(page, kind):
    parts = urllib.parse.urlparse(page.url)
    query = dict(urllib.parse.parse_qsl(parts.query))
    query["proto"] = kind
    page.goto(urllib.parse.urlunparse(parts._replace(query=urllib.parse.urlencode(query))), wait_until="load")
    page.wait_for_function("() => !!window.PAINTLAB", timeout=30000)
    page.wait_for_timeout(400)


def _screen(v, wx, wy):
    return wx * v["scale"] + v["ox"], wy * v["scale"] + v["oy"]


def _line_points(a, b, n=24):
    return [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]


def _is_orange(px):
    """未命中线 rgba(242,160,123,.55) 压在深色底上的橙粉色系。"""
    if px is None:
        return False
    r, g, b = px
    return r > 105 and r - g > 18 and g - b > 4 and r - b > 30


def _is_yellow(px):
    """命中线 / 十字丝 rgba(255,206,110,.9) 的黄色系。"""
    if px is None:
        return False
    r, g, b = px
    return r > 195 and g > 150 and r - b > 80 and g - b > 55


def _is_cyan(px):
    """命中骨的青色高亮 #7ec8e3。"""
    if px is None:
        return False
    r, g, b = px
    return b > 140 and b - r > 35 and g - r > 20


def _hover(page, xy):
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    page.mouse.move(box["x"] + xy[0], box["y"] + xy[1])
    page.wait_for_timeout(200)


def _wait_disk_bone(writer, part_id, bone, kind="text", timeout=4.0):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = disk_part(writer, part_id, kind)
        if last is not None and (last.get("bone") == bone or bone in (last.get("binds") or [])):
            return last
        time.sleep(0.05)
    raise AssertionError(f"磁盘没等到 {part_id} 绑到 {bone}，最后读到 {last}")


def test_bind_pick_hover_line_then_click_binds(app, writer):
    """选中实例 → 进拾取：空白处橙粉虚线 + 十字丝；悬停骨变黄 + 青高亮；点骨写盘。"""
    page, errors = app
    _open_proto(page, "text")
    assert page.evaluate("() => window.PAINTLAB.state()")["mode"] == "object", "默认落在实例态"
    assert page.evaluate("(id) => window.PAINTLAB.select(id)", "body") is True
    page.wait_for_function("() => window.PAINTLAB.state().part === 'body'")

    v = view(page)
    src = page.evaluate("() => window.__paintPart('body')")
    src_s = _screen(v, src["x"], src["y"])
    # 空白悬停点：body 盒外（y>64）、远离骨架原点 (0,0)。
    cur_s = _screen(v, 300, 220)
    line_pts = _line_points(src_s, cur_s, 24)

    # 对照：进入拾取前连线上不应有拾取线色。
    before = page.evaluate(_SAMPLE, line_pts)
    assert not any(_is_orange(p) or _is_yellow(p) for p in before), "进入拾取前不该有拾取线色"

    page.locator('[data-testid="paint-bind"]').click()
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-bind\"]').textContent === '取消绑定'"
    )

    # 空白悬停：橙粉虚线 + 光标十字丝。
    _hover(page, cur_s)
    mid = page.evaluate(_SAMPLE, line_pts)
    assert any(_is_orange(p) for p in mid), "未命中时连线应是橙粉色"
    cross = [(cur_s[0] - 8, cur_s[1]), (cur_s[0] + 8, cur_s[1]),
             (cur_s[0], cur_s[1] - 8), (cur_s[0], cur_s[1] + 8)]
    assert any(_is_yellow(p) for p in page.evaluate(_SAMPLE, cross)), "未命中时光标应有十字丝"

    # 悬停 root 骨中点 (0,0)：吸附变黄、骨青色高亮。
    bone = page.evaluate("() => window.__paintBone('root')")
    bone_s = _screen(v, (bone["x1"] + bone["x2"]) / 2, (bone["y1"] + bone["y2"]) / 2)
    _hover(page, bone_s)
    hit_pts = _line_points(src_s, bone_s, 24)
    hit = page.evaluate(_SAMPLE, hit_pts)
    assert any(_is_yellow(p) for p in hit), "命中合法目标后连线应变黄"
    around = [(bone_s[0] + dx, bone_s[1] + dy)
              for dx in (-6, -3, 0, 3, 6) for dy in (-6, -3, 0, 3, 6)]
    assert any(_is_cyan(p) for p in page.evaluate(_SAMPLE, around)), "命中骨应有青色高亮"

    # 点骨完成绑定：写盘 body.bone = root，按钮回「绑定」、线消失。
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    page.mouse.click(box["x"] + bone_s[0], box["y"] + bone_s[1])
    _wait_disk_bone(writer, "body", "root")
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-bind\"]').textContent === '绑定'"
    )
    after = page.evaluate(_SAMPLE, hit_pts)
    assert not any(_is_orange(p) or _is_yellow(p) for p in after), "绑定完成后指示线应消失"
    assert not errors, errors[:3]


def test_bind_pick_cancel_button_and_esc(app):
    """取消两条路：工具条「取消绑定」按钮、Esc，都要退出拾取且悬停不再有线。"""
    page, errors = app
    _open_proto(page, "text")
    page.evaluate("(id) => window.PAINTLAB.select(id)", "body")
    page.wait_for_function("() => window.PAINTLAB.state().part === 'body'")
    btn = page.locator('[data-testid="paint-bind"]')

    # 工具条「取消绑定」：原来 toggle 只看选择集，再点只会重走 beginBind，退不出。
    btn.click()
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-bind\"]').textContent === '取消绑定'"
    )
    btn.click()
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-bind\"]').textContent === '绑定'"
    )
    v = view(page)
    src = page.evaluate("() => window.__paintPart('body')")
    src_s = _screen(v, src["x"], src["y"])
    cur_s = _screen(v, 300, 220)
    _hover(page, cur_s)
    gone = page.evaluate(_SAMPLE, _line_points(src_s, cur_s, 24))
    assert not any(_is_orange(p) or _is_yellow(p) for p in gone), "取消后悬停不应再有指示线"

    # Esc 退出。
    btn.click()
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-bind\"]').textContent === '取消绑定'"
    )
    page.keyboard.press("Escape")
    page.wait_for_function(
        "() => document.querySelector('[data-testid=\"paint-bind\"]').textContent === '绑定'"
    )
    assert not errors, errors[:3]
