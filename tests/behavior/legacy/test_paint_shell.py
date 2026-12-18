"""绘画台行为测试（三）：壳 —— 竖条分组、坞贴顶。

竖条照 draw 的分组（用户 2026-12-17 口径）：
    新建 / 打开 —— 分隔 —— 素材 / 图层 / 剪辑
工程只以文件夹形式出现（没有工程清单 / 工程分区）；竖条不挂角标数字（draw 的 rail 没有）。
坞列贴着工具条下沿（top = 工具条底 + 8px），中间不留空档。
"""
from conftest import state


def test_rail_structure(app):
    page, errors = app
    rail = page.locator('[data-testid="paint-rail"]')
    labels = rail.locator(".rail-label").all_inner_texts()
    assert labels == ["新建", "打开", "素材", "图层", "剪辑"], labels

    ids = rail.locator("[data-testid]").evaluate_all("els => els.map((e) => e.dataset.testid)")
    assert ids[:5] == ["paint-new-project", "paint-open-project", "paint-assets", "paint-layers", "paint-clip"], ids
    assert rail.locator(".rail-sep").count() == 1, "「打开」与「素材」之间只有一条分隔"

    assert "新建工程" in rail.locator('[data-testid="paint-new-project"]').get_attribute("title")
    assert "打开工程" in rail.locator('[data-testid="paint-open-project"]').get_attribute("title")

    # draw 的 rail 没有角标数字：素材件数不该挂在竖条上
    assert rail.locator(".tag, .badge").count() == 0, "竖条不该挂数字角标"

    # 台面不说剪辑的话（工具条上只有画布的动作）
    toolbar = page.locator('[data-testid="paint-toolbar"]').inner_text()
    for word in ("时间轴", "播放", "导出"):
        assert word not in toolbar, f"绘画台工具条不该出现「{word}」"
    assert not errors, errors[:3]


def _gap(page):
    tools = page.locator('[data-testid="paint-toolbar"]').bounding_box()
    dock = page.locator('[data-testid="paint-dock"]').bounding_box()
    return tools, dock["y"] - (tools["y"] + tools["height"])


def test_docks_pin_under_toolbar(app):
    page, errors = app
    _, gap = _gap(page)
    assert 0 <= gap <= 12, f"坞列应贴在工具条下方（留 8px 缝），实际 {gap:.1f}px"
    assert "view" in state(page)["docks"]
    assert not errors, errors[:3]


def test_docks_pin_when_window_narrow(app):
    """用户真实窗口 1391 物理 / 125% 缩放 ≈ 1113 CSS 宽，工具条还是单行。

    旧代码按视口宽度猜（`@media (max-width:1200px)` 回退 top:86px），1113 宽落进媒体查询，
    坞顶凭空空出 46px。坞顶得按工具条真实下沿算，不按宽度猜。
    """
    page, errors = app
    page.set_viewport_size({"width": 1113, "height": 806})
    page.wait_for_timeout(150)
    tools, gap = _gap(page)
    assert tools["height"] < 40, f"1113 宽时工具条应仍是单行，实际高 {tools['height']:.0f}px"
    assert 0 <= gap <= 12, f"窄窗下坞列应照样贴工具条，实际 {gap:.1f}px"
    assert not errors, errors[:3]


def test_docks_follow_wrapped_toolbar(app):
    """工具条真折行时（981 宽 + 编辑态按钮更多），坞顶跟着工具条下沿走：不重叠，也不空一大节。"""
    page, errors = app
    page.set_viewport_size({"width": 981, "height": 581})
    page.evaluate("() => { window.PAINTLAB.select('part1'); window.PAINTLAB.mode('edit'); }")
    page.wait_for_timeout(200)
    tools, gap = _gap(page)
    assert tools["height"] > 40, f"981 宽编辑态工具条应折行，实际高 {tools['height']:.0f}px"
    assert 0 <= gap <= 12, f"工具条折行后坞列应贴其下沿，实际 {gap:.1f}px"

    # 退回对象态 / 收起左栏（工具条从两行回到单行）：坞顶跟着收回去，不能停在两行的高度
    page.evaluate("() => window.PAINTLAB.mode('object')")
    page.wait_for_timeout(200)
    _, gap = _gap(page)
    assert 0 <= gap <= 12, f"退回对象态后坞列照样贴工具条，实际 {gap:.1f}px"
    page.keyboard.press("Control+b")
    page.wait_for_timeout(250)
    tools, gap = _gap(page)
    assert tools["height"] < 40, f"收起左栏后工具条应单行，实际高 {tools['height']:.0f}px"
    assert 0 <= gap <= 12, f"工具条回到单行后坞列应跟着收回去，实际 {gap:.1f}px"
    assert not errors, errors[:3]


def test_dock_head_close_and_view_menu(app):
    """坞头除了折叠 − 还有关闭 ×；× 关掉后，右上角「视图」菜单里这张卡的勾跟着掉，勾回来又开。"""
    page, errors = app
    view_btn = page.locator('[data-testid="paint-dock-menu"]')
    assert view_btn.inner_text().strip().startswith("视图"), "右上角那颗按钮叫「视图」"

    head = page.locator('.dock[data-dock="view"] .dock-head')
    assert head.locator('[data-testid="dock-view-toggle"]').inner_text().strip() == "−"
    assert head.locator('[data-testid="dock-view-close"]').inner_text().strip() == "×"

    page.locator('[data-testid="dock-view-close"]').click()
    page.wait_for_function("() => !window.PAINTLAB.state().docks.includes('view')")
    assert not page.locator('.dock[data-dock="view"]').is_visible(), "× 应该把这张坞关掉"

    view_btn.click()
    box = page.locator('[data-testid="dock-menu-view"]')
    assert not box.is_checked(), "「视图」菜单里这张卡的勾应跟着 × 一起掉"
    box.check()
    page.wait_for_function("() => window.PAINTLAB.state().docks.includes('view')")
    assert page.locator('.dock[data-dock="view"]').is_visible(), "从「视图」勾回来应该重新看见"

    # 视图面板三段式：标题钉顶、中段列表可滚、底栏「全部收起 · 关闭」钉底（不在滚动区里）
    menu = page.locator('[data-testid="paint-dock-menu-list"]')
    items = page.locator('[data-testid="paint-dock-menu-items"]')
    assert menu.locator(".viewmenu-t").inner_text().strip() == "属性面板"
    assert items.count() == 1
    assert items.locator('[data-testid="dock-menu-close-all"]').count() == 0, "「全部收起」不该再排在滚动列表里"
    assert items.locator('[data-testid="dock-menu-dismiss"]').count() == 0
    overflow = items.evaluate("el => getComputedStyle(el).overflowY")
    assert overflow == "auto", f"中段列表自己滚，实际 overflow-y={overflow}"
    assert menu.locator('[data-testid="dock-menu-close-all"]').is_visible()
    dismiss = page.locator('[data-testid="dock-menu-dismiss"]')
    assert dismiss.is_visible(), "底栏应有「关闭」"
    dismiss.click()
    page.wait_for_function("() => !document.querySelector('[data-testid=\"paint-dock-menu-list\"]')")
    assert not errors, errors[:3]


def test_view_menu_dims_unavailable_docks(app):
    """「视图」菜单里当前状态打不开的面板置灰、不可勾选；底栏两枚按钮右对齐、紧凑（不再各占一半）。"""
    page, errors = app
    view_btn = page.locator('[data-testid="paint-dock-menu"]')

    def enabled_and_disabled():
        items = page.locator('[data-testid="paint-dock-menu-items"] input[type="checkbox"]')
        ids = items.evaluate_all("els => els.map((e) => e.dataset.testid.replace('dock-menu-', ''))")
        on = [i for i in ids if page.locator(f'[data-testid="dock-menu-{i}"]').is_enabled()]
        off = [i for i in ids if page.locator(f'[data-testid="dock-menu-{i}"]').is_disabled()]
        return on, off

    # 对象态 · 未选部件：实例属性 / 创建 / 手绘 / 参考图 / 显示 / 日志可勾，其余置灰
    view_btn.click()
    on, off = enabled_and_disabled()
    assert on == ["shape", "create", "brush", "ref", "view", "log"], on
    assert off == ["edit-point", "edit-edge", "edit-face", "field", "rigtree", "rig", "pose", "weight", "selection"], off

    # 底栏右对齐、紧凑：按钮组贴着面板右缘（≤10px 内边距），宽度是文字宽度（不是各占一半撑满）
    menu = page.locator('[data-testid="paint-dock-menu-list"]').bounding_box()
    close_all = page.locator('[data-testid="dock-menu-close-all"]').bounding_box()
    dismiss = page.locator('[data-testid="dock-menu-dismiss"]').bounding_box()
    assert menu["x"] + menu["width"] - (dismiss["x"] + dismiss["width"]) <= 10, "「关闭」应贴着面板右缘（右对齐）"
    assert dismiss["x"] > close_all["x"] + close_all["width"] - 1, "「关闭」应排在「全部收起」右边"
    assert close_all["width"] < menu["width"] * 0.5 and dismiss["width"] < menu["width"] * 0.5, "底栏按钮不该各占一半"
    page.locator('[data-testid="dock-menu-dismiss"]').click()

    # 选中部件进编辑态 · 点：点属性 / 引力场 / 手绘可勾；实例属性 / 创建 / 线面属性 / 骨架相关置灰
    page.evaluate("() => { window.PAINTLAB.select('part1'); window.PAINTLAB.mode('edit'); }")
    page.wait_for_timeout(150)
    view_btn.click()
    on, off = enabled_and_disabled()
    assert on == ["edit-point", "field", "brush", "ref", "view", "log"], on
    assert off == ["shape", "edit-edge", "edit-face", "create", "rigtree", "rig", "pose", "weight", "selection"], off
    page.keyboard.press("Escape")

    # 编辑 · 骨架子页：骨架树 / 骨架结构 / 归点可勾，点属性置灰
    page.evaluate("() => window.PAINTLAB.sub('bone')")
    page.wait_for_timeout(150)
    view_btn.click()
    on, _ = enabled_and_disabled()
    assert "rigtree" in on and "rig" in on and "weight" in on, on
    assert page.locator('[data-testid="dock-menu-edit-point"]').is_disabled()
    page.keyboard.press("Escape")

    # 骨架态 · 姿态页：只有姿态坞可勾，骨架树随页签置灰
    page.evaluate("() => window.PAINTLAB.mode('skeleton')")
    page.wait_for_timeout(150)
    view_btn.click()
    on, off = enabled_and_disabled()
    assert "pose" in on and "rigtree" in off, (on, off)
    page.keyboard.press("Escape")
    assert not errors, errors[:3]