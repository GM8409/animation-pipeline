"""创建态画布显示真实几何顶点（2026-12-16 口径）。

创建期圆角 / 插值点是**改几何结构**的切角（不是实例态渲染期平滑），所以：
落待定件后、调圆角 / 形状 / 插值点选项触发几何重建时，画布要把真实顶点画出来
（观感照编辑态的白底深描小圆）；完成落盘后顶点圈收起，对象态选中已有实例不误画顶点。

状态靠 `window.PAINTLAB` 造，不点 UI；画没画出来读渲染侧只读钩子
`window.__paintCreatePoints`（paint-test-hook.ts：本帧真画出去的待定件顶点，没画 = null），
不猜像素、不在 Python 复算几何。
"""
from conftest import disk_part, parts, state
from paint_scene import create_instance


def _part(page, pid):
    return next((x for x in parts(page) if x["id"] == pid), None)


def test_rect_pending_vertices_and_option_rebuild(app, writer):
    """落待定件 → 画布画出真实顶点（点数 = 重建后点集）→ 调圆角 / 插值点顶点跟着变
    → 完成落盘 → 顶点圈收起（钩子 null），服务端读得到。"""
    page, errors = app
    pid = page.evaluate("() => window.PAINTLAB.create('rect', [[-60, -40], [60, 40]])")
    assert pid is not None
    page.wait_for_function("(s) => window.PAINTLAB.state().pending === s", arg=pid)

    # 待定件一落，本帧就画出顶点；点数与页面里的真实点集一致（不是随便画几个点）
    page.wait_for_function("() => Array.isArray(window.__paintCreatePoints) && window.__paintCreatePoints.length > 0")
    drawn = page.evaluate("() => window.__paintCreatePoints.length")
    assert drawn == _part(page, pid)["points"], f"画出的顶点数要等于待定件真实点集：{drawn}"

    # 调圆角 + 插值点：几何重建，顶点数跟着变（顶点在动，不是旧点圈不动）
    page.evaluate("() => window.PAINTLAB.options('rect', { fillet: 30, segs: 2 })")
    page.wait_for_function("(n) => window.__paintCreatePoints && window.__paintCreatePoints.length !== n", arg=drawn)
    rebuilt = page.evaluate("() => window.__paintCreatePoints.length")
    assert rebuilt > drawn, f"圆角切角后顶点应增多：{drawn} → {rebuilt}"
    assert rebuilt == _part(page, pid)["points"], "重建后画出的顶点仍等于新点集"

    # 完成落盘：服务端收下，待定件退掉，顶点圈收起
    assert page.evaluate("() => window.PAINTLAB.commit()") is True, "完成应被服务端收下"
    page.wait_for_function("() => window.PAINTLAB.state().pending === null")
    page.wait_for_function("() => (window.__paintCreatePoints ?? null) === null")
    assert state(page)["part"] == pid, "落盘后新件仍选中"

    on_disk = disk_part(writer, pid)
    assert on_disk is not None, "服务端应读得到刚创建的那块"
    assert not errors, errors[:3]


def test_circle_pending_vertices_follow_verts(app):
    """圆形待定件：顶点数跟着「顶点数」选项走；取消后顶点圈收起。"""
    page, errors = app
    pid = page.evaluate("() => window.PAINTLAB.create('circle', [[-50, -50], [50, 50]])")
    assert pid is not None
    page.wait_for_function("(s) => window.PAINTLAB.state().pending === s", arg=pid)

    page.wait_for_function("() => window.__paintCreatePoints && window.__paintCreatePoints.length === 24")
    assert _part(page, pid)["points"] == 24, "默认 24 个顶点"

    page.evaluate("() => window.PAINTLAB.options('circle', { verts: 12 })")
    page.wait_for_function("() => window.__paintCreatePoints && window.__paintCreatePoints.length === 12")
    assert _part(page, pid)["points"] == 12, "选项重建后点集也是 12"

    page.evaluate("() => window.PAINTLAB.cancel()")
    page.wait_for_function("() => window.PAINTLAB.state().pending === null")
    page.wait_for_function("() => (window.__paintCreatePoints ?? null) === null")
    assert not errors, errors[:3]


def test_object_selection_does_not_draw_vertices(app):
    """回归门禁：对象态选中已有实例只给框 / 角柄，不画顶点圈（顶点圈只属于创建待定件）。"""
    page, errors = app
    pid = create_instance(page, "rect")
    page.evaluate("(id) => window.PAINTLAB.select(id)", pid)
    page.wait_for_function("(s) => window.PAINTLAB.state().part === s", arg=pid)
    page.wait_for_timeout(200)
    page.wait_for_function("() => (window.__paintCreatePoints ?? null) === null")
    assert not errors, errors[:3]
