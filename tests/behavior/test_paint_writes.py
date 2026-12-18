"""绘画台行为测试：滑杆写盘次数（拖动只预览、松手写一条）。

用 `write_watch.WriteWatch` 数 writer 收到的写盘请求：
- 拖动期间 0 次（不能每帧 POST）；
- 松手 1 次（一次编辑 = 一步撤销），磁盘真的变成新值；
- 松手后失焦 / 没改值的聚焦失焦不再补写。
"""
import re
import time

from conftest import disk_part, parts, state
from paint_scene import create_instance
from write_watch import WriteCountError, WriteWatch, watch_writes


def _select_first(page):
    """选第一块部件（空白工程现场造一块），等实例属性坞稳定。"""
    if not parts(page):
        create_instance(page, "rect")
    pid = parts(page)[0]["id"]
    assert page.evaluate("(id) => window.PAINTLAB.select(id)", pid) is True
    page.wait_for_function("() => window.PAINTLAB.state().docks.includes('shape')")
    page.wait_for_function("(id) => window.PAINTLAB.state().part === id", arg=pid)
    page.wait_for_timeout(120)
    return pid


def _drag_range(page, testid, start_frac, end_frac, steps=7, step_wait=45):
    """按住滑杆从 start_frac 拖到 end_frac（不松手）；返回拖完时滑杆显示值。"""
    loc = page.locator(f'[data-testid="{testid}"]')
    box = loc.bounding_box()
    assert box is not None, f"{testid} 没布局"
    y = box["y"] + box["height"] / 2
    x0 = box["x"] + box["width"] * start_frac
    x1 = box["x"] + box["width"] * end_frac
    page.mouse.move(x0, y)
    page.mouse.down()
    for i in range(1, steps + 1):
        page.mouse.move(x0 + (x1 - x0) * i / steps, y)
        page.wait_for_timeout(step_wait)
    return loc.input_value()


def _wait_disk(writer, pid, pred, label, timeout=4.0):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = disk_part(writer, pid)
        if last is not None and pred(last):
            return last
        time.sleep(0.05)
    raise AssertionError(f"{label}：磁盘没等到预期更新，最后读到 {last}")


def _alpha_of(rgba: str) -> float:
    m = re.search(r"rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)", rgba)
    assert m is not None, f"不是带透明度的 rgba 串：{rgba!r}"
    return float(m.group(1))


def test_fill_alpha_drag_writes_once(app, writer):
    """填色（填充透明度）滑杆：拖动中只预览不写盘，松手写恰好 1 次，之后失焦不再补写。"""
    page, errors = app
    pid = _select_first(page)
    slider = page.locator('[data-testid="part-fill-alpha"]')
    assert slider.is_visible(), "实例属性里应有填充透明度滑杆"
    before_fill = disk_part(writer, pid)["paint"]["fill"]
    before_pct = int(slider.input_value())
    assert 0 <= before_pct <= 100
    # 从滑杆中间偏右开始拖，避免起点落在当前值上导致第一步没变化
    start_frac = 0.85 if before_pct < 70 else 0.35
    end_frac = 0.25 if start_frac == 0.85 else 0.8

    watch = WriteWatch(page, writer["url"])
    try:
        with watch.during(0, "拖动填色透明度期间（每帧只改预览，不写盘）"):
            during_pct = _drag_range(page, "part-fill-alpha", start_frac, end_frac)
            assert int(during_pct) != before_pct, "拖动中滑杆值应跟着指针走（本地预览）"
            assert disk_part(writer, pid)["paint"]["fill"] == before_fill, "拖动期间磁盘不该被改写"

        with watch.during(1, "松手提交填色透明度"):
            page.mouse.up()
            final_pct = int(slider.input_value())
            assert abs(final_pct - int(during_pct)) <= 1, "松手后显示值应停在拖到的位置（不弹回旧值）"
            after = _wait_disk(
                writer, pid,
                lambda p: p["paint"]["fill"] != before_fill,
                "松手后磁盘填色透明度",
            )
        assert abs(_alpha_of(after["paint"]["fill"]) - final_pct / 100) < 0.011, (
            f"磁盘透明度应是松手时的值 {final_pct}%：{after['paint']['fill']}"
        )

        # 松手之后失焦 / 无改动的聚焦再失焦，都不能再补写一次
        page.evaluate("() => { const el = document.querySelector('[data-testid=\"part-fill-alpha\"]'); el.blur(); el.focus(); el.blur(); }")
        page.wait_for_timeout(250)
        watch.expect(1, "整个填色透明度拖动 + 失焦（不能补写）")
    finally:
        watch.detach()
    assert not errors, errors[:3]


def test_part_alpha_drag_writes_once(app, writer):
    """素材自带「透明度」滑杆（M3-07）：拖动中不写盘、松手写 1 次、失焦不重复写、方向键一次写 1 次。"""
    page, errors = app
    pid = _select_first(page)
    slider = page.locator('[data-testid="part-alpha"]')
    assert slider.is_visible(), "实例属性里应有素材透明度滑杆"
    before_alpha = disk_part(writer, pid).get("alpha")
    before_pct = int(slider.input_value())
    start_frac = 0.85 if before_pct < 70 else 0.35
    end_frac = 0.3 if start_frac == 0.85 else 0.85

    watch = WriteWatch(page, writer["url"])
    try:
        with watch.during(0, "拖动素材透明度期间（每帧只改预览，不写盘）"):
            during_pct = _drag_range(page, "part-alpha", start_frac, end_frac)
            assert int(during_pct) != before_pct, "拖动中滑杆值应跟着指针走"
            assert disk_part(writer, pid).get("alpha") == before_alpha, "拖动期间磁盘不该被改写"
            label = page.locator('[data-testid="part-alpha-value"]').inner_text()
            assert label == f"{int(during_pct)}%", f"数值标签应跟着预览走：{label} vs {during_pct}"

        with watch.during(1, "松手提交素材透明度"):
            page.mouse.up()
            final_pct = int(slider.input_value())
            after = _wait_disk(
                writer, pid,
                lambda p: p.get("alpha") != before_alpha,
                "松手后磁盘素材透明度",
            )
        assert abs(after["alpha"] - final_pct / 100) < 0.011, (
            f"磁盘透明度应是松手时的值 {final_pct}%：{after.get('alpha')}"
        )

        # 失焦 / 只聚焦再失焦不补写
        page.evaluate("() => { const el = document.querySelector('[data-testid=\"part-alpha\"]'); el.blur(); el.focus(); el.blur(); }")
        page.wait_for_timeout(250)
        watch.expect(1, "素材透明度拖动 + 失焦（不能补写）")

        # 键盘：方向键改一下值，松键只写 1 次
        slider.focus()
        with watch.during(1, "方向键改素材透明度（松键写 1 次）"):
            page.keyboard.press("ArrowLeft")
            kb_pct = int(slider.input_value())
            _wait_disk(
                writer, pid,
                lambda p: p.get("alpha") is not None and abs(p["alpha"] - kb_pct / 100) < 0.011,
                "方向键后磁盘素材透明度",
            )
        watch.expect(2, "素材透明度拖动 + 方向键各 1 次")
    finally:
        watch.detach()
    assert not errors, errors[:3]


def test_tension_drag_writes_once(app, writer):
    """平滑滑杆同一条预览通道：拖动中不写盘、松手写 1 次、松手后失焦不补写。"""
    page, errors = app
    pid = _select_first(page)
    slider = page.locator('[data-testid="part-tension"]')
    assert slider.is_visible(), "有显式点集的图形应有平滑滑杆"
    before_tension = disk_part(writer, pid)["paint"].get("tension")
    before_pct = int(slider.input_value())
    start_frac = 0.85 if before_pct < 40 else 0.3
    end_frac = 0.2 if start_frac == 0.85 else 0.85

    watch = WriteWatch(page, writer["url"])
    try:
        with watch.during(0, "拖动平滑期间（每帧只改预览，不写盘）"):
            during = int(_drag_range(page, "part-tension", start_frac, end_frac))
            assert during != before_pct, "拖动中滑杆值应跟着指针走"
            assert disk_part(writer, pid)["paint"].get("tension") == before_tension, "拖动期间磁盘不该被改写"
        with watch.during(1, "松手提交平滑"):
            page.mouse.up()
            expected = round((int(slider.input_value()) / 50) * 1.6, 2)
            after = _wait_disk(
                writer, pid,
                lambda p: p["paint"].get("tension") != before_tension,
                "松手后磁盘平滑",
            )
        assert abs(after["paint"]["tension"] - expected) < 0.03, (
            f"磁盘平滑应是松手时的值 {expected}：{after['paint'].get('tension')}"
        )
        page.evaluate("() => { const el = document.querySelector('[data-testid=\"part-tension\"]'); el.blur(); el.focus(); el.blur(); }")
        page.wait_for_timeout(250)
        watch.expect(1, "平滑拖动 + 失焦（不能补写）")
    finally:
        watch.detach()
    assert not errors, errors[:3]


def test_write_watch_catches_unexpected_writes(app, writer):
    """辅助工具自检：真的多写了一次时 `expect` 必须抛 `WriteCountError`（不是静默放过）。"""
    page, errors = app
    pid = _select_first(page)
    watch = WriteWatch(page, writer["url"])
    try:
        # 盒改动是即时写盘（不是滑杆通道）：一次 setBox 恰好 1 次写盘
        with watch.during(1, "改一次盒（即时写盘）"):
            ok = page.evaluate(
                "async (id) => { const p = window.PAINTLAB.parts().find((x) => x.id === id); return window.PAINTLAB.setBox(id, { ...p.box, w: p.box.w + 10 }); }",
                pid,
            )
        assert ok is True
        # 不给它机会：刚才已经写了 1 次，再按 0 次预期校验必须报错
        raised = False
        try:
            watch.expect(0, "改盒之后按 0 次预期校验")
        except WriteCountError as error:
            raised = True
            assert "预期写盘 0 次" in str(error) and "POST /op" in str(error), str(error)
        assert raised, "写盘次数不符时 WriteCountError 必须抛出"
    finally:
        watch.detach()
    assert not errors, errors[:3]