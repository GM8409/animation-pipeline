"""编辑·骨的骨骼 / 形状作用域与透明度渲染规则（对照 draw `render.js` / `modePolicy.js`）。

夹具用 `scope` 原型（`projects/_m5check/prototypes/scope/proto.json`）：
- 骨树 A：`a0`（根）→ `a1`；骨树 B：`b0`（根）→ `b1`。
- `partBound` 绑到 `a0`；`partLoose` 未绑骨。

覆盖的规则（详见 `docs/reviews/2026-12-16-bone-render-rules.md`）：
1. 编辑·骨只画进入时选中骨所在整棵树；其它骨树不画（命中 / 叠层同作用域）。
2. 编辑·骨常态骨架不透明：选中琥珀、同树其余绿，都清晰可辨；不再走 0.12 压暗。
3. 形状只显示绑定到作用域骨树的部件并压暗；未绑定 / 其它树部件隐藏。
4. 归点笔刷**未激活**时不压暗非选中骨；**激活**才压暗非选中骨，退出恢复。
5. 对象态 / 骨架态回归：骨架照常画出，不报错。

画布是 canvas，不给像素哈希门禁：按 `__paintView` 把世界坐标映射到 CSS px，邻域采样分类。
"""
import urllib.parse

from conftest import state, view


# ── 打开 scope 原型 ─────────────────────────────────────────────────────────


def _open_scope(page):
    parts = urllib.parse.urlparse(page.url)
    query = dict(urllib.parse.parse_qsl(parts.query))
    query["proto"] = "scope"
    page.goto(
        urllib.parse.urlunparse(parts._replace(query=urllib.parse.urlencode(query))),
        wait_until="load",
    )
    page.wait_for_function("() => !!window.PAINTLAB", timeout=30000)
    page.wait_for_timeout(400)
    page.wait_for_function("() => window.PAINTLAB.state().proto === 'scope'")


def _screen(v, wx, wy):
    return wx * v["scale"] + v["ox"], wy * v["scale"] + v["oy"]


# ── 像素采样：5×5 邻域里最亮的一格，返回 [r, g, b] ─────────────────────────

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
        if (x < 0 || y < 0 || x >= c.width || y < 0 || y >= c.height) continue;
        const d = ctx.getImageData(x, y, 1, 1).data;
        if (best === null || d[0] + d[1] + d[2] > best[0] + best[1] + best[2]) best = [d[0], d[1], d[2]];
      }
    }
    out.push(best);
  }
  return out;
}"""


def _probe(page, wx, wy):
    v = view(page)
    sx, sy = _screen(v, wx, wy)
    return page.evaluate(_SAMPLE, [[sx, sy]])[0]


def _is_green(px):
    return px is not None and px[1] > px[0] + 20 and px[1] > px[2] + 12 and px[1] > 70


def _is_yellow(px):
    return px is not None and px[0] > 150 and px[1] > 120 and px[2] < 120


def _is_bg(px):
    # 隐藏部件：采样留在网格 / 底色暗区（网格线会略提亮，但到不了填充的亮灰 #e8e8ef）。
    return px is not None and px[0] < 90 and px[1] < 90 and px[2] < 100


def _is_blueish(px):
    return px is not None and px[2] > px[0] + 15 and px[2] > 60


def _sticks(page):
    return page.evaluate("() => (window.__paintBones || []).map(x => x.id)")


def _enter_bone_edit(page, bone_id):
    page.evaluate("(id) => window.PAINTLAB.selectBone(id)", bone_id)
    page.wait_for_function("(id) => window.PAINTLAB.state().bone === id", arg=bone_id)
    page.evaluate("() => window.PAINTLAB.mode('edit')")
    page.evaluate("() => window.PAINTLAB.sub('bone')")
    page.wait_for_function(
        "() => window.PAINTLAB.state().mode === 'edit' && window.PAINTLAB.state().editSub === 'bone'"
    )
    # 等作用域过滤后的骨架段落稳（避免上一帧未过滤的 sticks 残留被钩子读到）。
    page.wait_for_function(
        "() => { const b = (window.__paintBones || []).map(x => x.id);"
        " return b.length > 0 && !b.includes('b0') && !b.includes('b1'); }",
        timeout=5000,
    )
    page.wait_for_timeout(150)


# ── 用例 ──────────────────────────────────────────────────────────────────


def test_edit_bone_scope_only_tree_and_opaque(app):
    page, errors = app
    _open_scope(page)

    # 对象态：两棵树的骨都在。
    assert set(_sticks(page)) == {"a0", "a1", "b0", "b1"}

    _enter_bone_edit(page, "a0")

    # 作用域：只留 A 树，B 树的骨段不画（钩子读不到 = 画布上没有）。
    assert set(_sticks(page)) == {"a0", "a1"}
    assert page.evaluate("() => window.__paintBone('b0')") is None
    assert page.evaluate("() => window.__paintBone('b1')") is None

    # 选中骨琥珀；同树非选中骨仍是亮绿（不透明、不被压成 0.12 淡线）。
    a0 = _probe(page, 65, 80)
    a1 = _probe(page, 109, 80)
    assert _is_yellow(a0), f"选中骨不是琥珀色: {a0}"
    assert _is_green(a1), f"同树非选中骨不是亮绿/被压透明: {a1}"

    # 形状作用域：绑到 A 树的 partBound 可见（压暗后仍偏蓝、非背景）；未绑的 partLoose 隐藏。
    # 采样取部件内部、避开顶点圆点与骨段压着的那条中线。
    bound = _probe(page, 30, 86)
    loose = _probe(page, 190, 90)
    assert _is_blueish(bound), f"作用域内绑定部件不可见: {bound}"
    # 编辑·骨 fit 只按当前骨树作用域取景（draw 口径），未绑定件既不该画，也可能已在视口外（采样 None）。
    assert loose is None or _is_bg(loose), f"未绑定部件不该出现在编辑·骨画布: {loose}"

    assert not errors, errors


def test_weight_inactive_keeps_skeleton_opaque(app):
    page, errors = app
    _open_scope(page)
    _enter_bone_edit(page, "a0")

    # 归点笔刷未激活：非选中骨 a1 亮绿，不走 0.12 压暗。
    assert state(page)["weightActive"] is False
    assert _is_green(_probe(page, 109, 80)), "未激活时非选中骨应保持亮绿"

    # 激活笔刷：非选中骨压暗（不再是亮绿）。
    page.evaluate("() => window.PAINTLAB.weightToggle()")
    page.wait_for_function("() => window.PAINTLAB.state().weightActive === true")
    page.wait_for_timeout(200)
    assert not _is_green(_probe(page, 109, 80)), "激活后非选中骨应被压暗"

    # 退出笔刷：恢复亮绿。
    page.evaluate("() => window.PAINTLAB.weightToggle()")
    page.wait_for_function("() => window.PAINTLAB.state().weightActive === false")
    page.wait_for_timeout(200)
    assert _is_green(_probe(page, 109, 80)), "退出笔刷后非选中骨应恢复亮绿"

    assert not errors, errors


def test_object_and_skeleton_regression(app):
    page, errors = app
    _open_scope(page)

    # 对象态：四骨都画，非选中骨绿骨实色。
    assert set(_sticks(page)) == {"a0", "a1", "b0", "b1"}
    assert _is_green(_probe(page, 109, 80))

    # 骨架态：骨架树照常画出（结构 / 姿态视图都不丢骨）。
    page.evaluate("() => window.PAINTLAB.mode('skeleton')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'skeleton'")
    page.wait_for_timeout(250)
    assert len(_sticks(page)) > 0, "骨架态不应把骨全部隐藏"

    # 回到对象态不报错。
    page.evaluate("() => window.PAINTLAB.mode('object')")
    page.wait_for_function("() => window.PAINTLAB.state().mode === 'object'")
    page.wait_for_timeout(200)
    assert set(_sticks(page)) == {"a0", "a1", "b0", "b1"}

    assert not errors, errors
