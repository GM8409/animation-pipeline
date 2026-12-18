"""实例属性面板（对象态「实例属性」坞）：一组行为一条用例。

选中一块实例后，面板每个能力一次断言到：
名称（重命名）→ 透明度（预览不落盘 / 松手落盘）→ 盒（x/y/w/h）→ 填充（色值 / 填充透明度 / 色板）
→ 描边（开关 / 描边色）→ 线宽 → 平滑（预览不落盘 / 松手落盘）→ 绑定 / 解绑
→ 点状态 / 权重只读行 → 删除实例。

状态一律走 `window.PAINTLAB`（dev-only 透传，与坞里回调同一条链），不点 UI 造状态；
落盘读服务端 `proto.json`，不只信页面状态。

夹具 card 的 part1：shape、4 点 1 面、tension 1.22、fill rgba(232,232,239,0.37)、
stroke #1c2431、lineWidth 1、alpha 0.28、未绑骨。
"""
import time

from conftest import disk_part, parts, state


def _wait_disk(writer, pid, check, timeout=5000):
    """轮询服务端 proto.json：check(disk_part) 成立才返回；超时返回最后一次读到的那份。"""
    end = time.time() + timeout / 1000
    last = None
    while time.time() < end:
        last = disk_part(writer, pid)
        if last is not None and check(last):
            return last
        time.sleep(0.05)
    return last


def _wait_gone(writer, pid, timeout=5000):
    end = time.time() + timeout / 1000
    while time.time() < end:
        if disk_part(writer, pid) is None:
            return True
        time.sleep(0.05)
    return False


def test_part_props_panel(app, writer):
    """选中一块 → 实例属性坞弹回来；面板每个字段改完都落盘、面板读数跟着变；最后删除实例。"""
    page, errors = app
    pid = [x["id"] for x in parts(page)][0]

    # ── 选中 → 坞自己弹回来（先前手动关掉了也得开；原 test_select_part_opens_shape_dock 并入这里） ──
    page.evaluate("() => window.PAINTLAB.select(null)")
    page.evaluate("() => window.PAINTLAB.dock('shape', false)")
    page.wait_for_function("() => !window.PAINTLAB.state().docks.includes('shape')")
    assert page.evaluate("(id) => window.PAINTLAB.select(id)", pid) is True
    page.wait_for_function("() => window.PAINTLAB.state().docks.includes('shape')")
    assert state(page)["part"] == pid, "选中的就是那块"
    panel = page.locator('[data-testid="part-box"]')
    assert panel.is_visible(), "选中后实例属性面板应出现"
    assert panel.get_attribute("data-part") == pid

    # 部件清单行：名称 + 类型
    row = page.locator(f'[data-testid="dock-part-{pid}"]')
    assert row.locator(".nm").inner_text().strip() == "矩形 1"
    assert row.locator(".sty").inner_text().strip() == "shape"

    # 只读基线：点状态 / 权重 / 面板初始读数
    assert page.locator('[data-testid="part-point-status"]').inner_text().strip() == "4 点 · 1 面 · 0 线"
    assert page.locator('[data-testid="part-weight-status"]').inner_text().strip() == "无权重（不跟姿态）"
    assert page.locator('[data-testid="part-alpha-value"]').inner_text().strip() == "28%"
    assert page.locator('[data-testid="part-stroke-on"]').is_checked()
    assert page.locator('[data-testid="part-line-width"]').input_value() == "1"
    assert page.locator('[data-testid="part-tension"]').input_value() == "38"
    # 圆角字段：part1 是显式点集，没有 paint.radius，坞里不该摆这一行
    assert page.locator('[data-testid="part-radius"]').count() == 0
    # 拆出面：只有 1 个面，按钮不摆
    assert page.locator('[data-testid="part-face-split"]').count() == 0

    # ── 名称（重命名）：落盘 + 面板输入 + 清单行三处一起变 ──
    page.evaluate("([id, n]) => window.PAINTLAB.rename(id, n)", [pid, "卡片甲"])
    disk = _wait_disk(writer, pid, lambda p: p.get("name") == "卡片甲")
    assert disk["name"] == "卡片甲", "改名应写盘"
    assert page.locator('[data-testid="part-name"]').input_value() == "卡片甲"
    assert row.locator(".nm").inner_text().strip() == "卡片甲"

    # ── 透明度：拖动中只进预览不落盘，松手才写一次盘 ──
    page.evaluate("([id, v]) => window.PAINTLAB.alphaPreview(id, v)", [pid, 0.5])
    page.wait_for_function("() => document.querySelector('[data-testid=\"part-alpha-value\"]').textContent === '50%'")
    assert disk_part(writer, pid)["alpha"] == 0.28, "预览阶段盘上不该动"
    page.evaluate("([id, v]) => window.PAINTLAB.alphaCommit(id, v)", [pid, 0.5])
    disk = _wait_disk(writer, pid, lambda p: abs(p.get("alpha", 1) - 0.5) < 0.01)
    assert abs(disk["alpha"] - 0.5) < 0.01, "松手后透明度应落盘"
    assert page.locator('[data-testid="part-alpha-value"]').inner_text().strip() == "50%"

    # ── 盒：改 w/h 落盘，面板四个框读数跟着变 ──
    orig_box = disk_part(writer, pid)["box"]
    new_box = {**orig_box, "w": 150, "h": 100}
    page.evaluate("([id, b]) => window.PAINTLAB.setBox(id, b)", [pid, new_box])
    disk = _wait_disk(writer, pid, lambda p: abs(p["box"]["w"] - 150) < 0.01)
    assert abs(disk["box"]["w"] - 150) < 0.01 and abs(disk["box"]["h"] - 100) < 0.01, "盒应写盘"
    # 面板四个框（x / y / w / h）都跟盘上盒对得上
    for key in ("x", "y", "w", "h"):
        shown = float(page.locator(f'[data-testid="part-{key}"]').input_value())
        assert abs(shown - disk["box"][key]) < 0.02, f"盒字段 {key}：面板 {shown} vs 盘 {disk['box'][key]}"

    # ── 填充：色值落盘 + 色块读数；再调填充透明度（保留色相） ──
    page.evaluate("(id) => window.PAINTLAB.style(id, { fill: '#7fb6e0' })", pid)
    disk = _wait_disk(writer, pid, lambda p: p["paint"].get("fill") == "#7fb6e0")
    assert disk["paint"]["fill"] == "#7fb6e0", "填色应写盘"
    assert page.locator('[data-testid="part-fill-color"]').input_value() == "#7fb6e0"
    assert page.locator('[data-testid="part-fill-token"]').input_value() == "", "字面色值 = 自定义"

    page.evaluate("(id) => window.PAINTLAB.style(id, { fill: 'rgba(127,182,224,0.6)' })", pid)
    disk = _wait_disk(writer, pid, lambda p: "0.6" in str(p["paint"].get("fill")))
    assert "0.6" in disk["paint"]["fill"], "填充透明度应写盘"
    assert page.locator('[data-testid="part-fill-alpha"]').input_value() == "60"
    assert page.locator('[data-testid="part-fill-color"]').input_value() == "#7fb6e0"

    # ── 描边：关掉 → 删 stroke、复选框取消、色块置灰；再开 → 写回 ──
    page.evaluate("(id) => window.PAINTLAB.style(id, { stroke: null })", pid)
    disk = _wait_disk(writer, pid, lambda p: "stroke" not in p["paint"])
    assert "stroke" not in disk["paint"], "关描边应删掉 stroke 键"
    assert not page.locator('[data-testid="part-stroke-on"]').is_checked()
    assert page.locator('[data-testid="part-stroke-color"]').is_disabled()

    page.evaluate("(id) => window.PAINTLAB.style(id, { stroke: '#2f4d6e' })", pid)
    disk = _wait_disk(writer, pid, lambda p: p["paint"].get("stroke") == "#2f4d6e")
    assert disk["paint"]["stroke"] == "#2f4d6e", "描边色应写盘"
    assert page.locator('[data-testid="part-stroke-on"]').is_checked()
    assert page.locator('[data-testid="part-stroke-color"]').input_value() == "#2f4d6e"

    # ── 线宽 ──
    page.evaluate("(id) => window.PAINTLAB.style(id, { lineWidth: 2.5 })", pid)
    disk = _wait_disk(writer, pid, lambda p: p["paint"].get("lineWidth") == 2.5)
    assert disk["paint"]["lineWidth"] == 2.5, "线宽应写盘"
    assert page.locator('[data-testid="part-line-width"]').input_value() == "2.5"

    # ── 平滑：拖动中只进预览不落盘，松手一条 style 落盘 ──
    page.evaluate("([id, v]) => window.PAINTLAB.tensionPreview(id, v)", [pid, 0.8])
    page.wait_for_function("() => document.querySelector('[data-testid=\"part-tension\"]').value === '25'")
    assert abs(disk_part(writer, pid)["paint"]["tension"] - 1.22) < 0.01, "平滑预览阶段盘上不该动"
    page.evaluate("([id, v]) => window.PAINTLAB.tensionCommit(id, v)", [pid, 0.8])
    disk = _wait_disk(writer, pid, lambda p: abs(p["paint"].get("tension", 0) - 0.8) < 0.01)
    assert abs(disk["paint"]["tension"] - 0.8) < 0.01, "松手后平滑应落盘"

    # ── 绑定：绑到 bone2 → 状态行 / 解绑按钮 / 权重单骨；解绑 → 全清 ──
    page.evaluate("([id, b]) => window.PAINTLAB.bind(id, b)", [pid, "bone2"])
    disk = _wait_disk(writer, pid, lambda p: p.get("bone") == "bone2")
    assert disk.get("bone") == "bone2", "绑定应写盘（基准骨）"
    assert "bone2" in (disk.get("binds") or []), "binds 应记 bone2"
    assert page.locator('[data-testid="part-bind-status"]').inner_text().strip() == "bone2"
    assert page.locator('[data-testid="part-unbind"]').is_visible(), "绑上后应出现「解除绑定」"
    assert page.locator('[data-testid="part-weight-status"]').inner_text().strip() == "单骨"

    page.evaluate("(id) => window.PAINTLAB.unbind(id)", pid)
    disk = _wait_disk(writer, pid, lambda p: p.get("bone") is None and not p.get("binds"))
    assert disk.get("bone") is None and not disk.get("binds") and not disk.get("wts"), "解绑应清掉 bone / binds / wts"
    assert page.locator('[data-testid="part-bind-status"]').inner_text().strip() == "未绑骨（不跟姿态）"
    assert page.locator('[data-testid="part-unbind"]').count() == 0, "解绑后按钮消失"
    assert page.locator('[data-testid="part-weight-status"]').inner_text().strip() == "无权重（不跟姿态）"

    # ── 删除实例：按钮可用 → 删除落盘 → 面板收起、选择清空 ──
    assert page.locator('[data-testid="part-delete"]').is_enabled()
    page.evaluate("(id) => window.PAINTLAB.remove(id)", pid)
    page.wait_for_function("(s) => !window.PAINTLAB.parts().some((x) => x.id === s)", arg=pid)
    assert _wait_gone(writer, pid), "删除应写盘（盘上读不到这块）"
    assert state(page)["part"] is None, "删完选择应清空"
    assert not errors, errors[:3]
