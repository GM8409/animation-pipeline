"""绘画台图层面板 · 骨架合成行（对齐 draw `apps/paint/src/view/layers.js:18-74` 的 `.lyr.lyr-skel`）。

draw 口径：
  · 图层管理里骨架是一张合成行：「骨架」+ 尾数=骨数 + 眼睛控显隐；数据不在 layers 数组里，
    不污染「图层 N」计数；
  · 永远排在图层列表第一位（最高，方便选中），不参与图层排序拖拽；
  · 点行 = 选中骨架根骨（第一根无父的骨）；没有锁按钮（draw 的 legacy lock 没有 UI）；
  · 筛选时只有查询串是「骨架」的子串才显示骨架行。
"""
import time

from conftest import disk, state, view

# 不写死夹具细节：骨数 / 根骨 / 图层数都从当前夹具读（projects/_m5check 会被手测写盘改动）。
SKEL = '[data-testid="paint-layer-skeleton"]'


def _fixture_bones(writer):
    return disk(writer, "card").get("bones", [])


def _root_of(bones):
    root = next((b for b in bones if b.get("parent") in (None, "")), None) or bones[0]
    return root["id"]


# 骨像素探针（同 test_paint_bone_select）：沿线三分点 + 两端关节邻域采骨色；对照点要求 0。
_PROBE = """(boneId) => {
  const c = document.querySelector('canvas');
  if (!c) return { on: -1, off: -1 };
  const ctx = c.getContext('2d');
  const cam = window.__paintView;
  const stick = window.__paintBone(boneId);
  if (!cam || !stick) return { on: -1, off: -1 };
  const dpr = window.devicePixelRatio || 1;
  const w = c.width, h = c.height;
  const mx = (stick.x1 + stick.x2) / 2, my = (stick.y1 + stick.y2) / 2;
  const pts = [
    [stick.x1, stick.y1], [stick.x2, stick.y2], [mx, my],
    [stick.x1 * 0.75 + stick.x2 * 0.25, stick.y1 * 0.75 + stick.y2 * 0.25],
    [stick.x1 * 0.25 + stick.x2 * 0.75, stick.y1 * 0.25 + stick.y2 * 0.75],
  ];
  const boneColor = (d) => {
    const r = d[0], g = d[1], b = d[2];
    const green = g > r + 20 && g > b + 12 && g > 70;
    const yellow = r > 170 && g > 140 && b < 170 && r - b > 40;
    return green || yellow;
  };
  let on = 0;
  for (const [wx, wy] of pts) {
    const cx = Math.round((wx * cam.scale + cam.ox) * dpr);
    const cy = Math.round((wy * cam.scale + cam.oy) * dpr);
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      if (boneColor(ctx.getImageData(x, y, 1, 1).data)) on++;
    }
  }
  let off = 0;
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
    const x = Math.round(15 * dpr) + dx, y = Math.round(15 * dpr) + dy;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    if (boneColor(ctx.getImageData(x, y, 1, 1).data)) off++;
  }
  return { on, off };
}"""

def _open_layers(page):
    page.locator('[data-testid="paint-layers"]').click()
    page.wait_for_selector(SKEL)
    page.wait_for_timeout(200)


def _bring_into_view(page, bone_id, max_steps=80):
    """滚轮缩小 + 中键平移，把骨段中点搬进画布中央安全区（同 test_paint_bone_select）。"""
    box = page.locator('[data-testid="paint-canvas"]').bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    deadline = time.time() + 12
    for _ in range(max_steps):
        if time.time() > deadline:
            return False
        stick = page.evaluate("(id) => window.__paintBone(id)", bone_id)
        cam = view(page)
        if stick is None or cam is None:
            page.wait_for_timeout(120)
            continue
        mx = (stick["x1"] + stick["x2"]) / 2 * cam["scale"] + cam["ox"]
        my = (stick["y1"] + stick["y2"]) / 2 * cam["scale"] + cam["oy"]
        inside = 0 <= mx <= box["width"] and 0 <= my <= box["height"]
        safe = 80 <= mx <= box["width"] - 300 and 80 <= my <= box["height"] - 80
        if safe:
            return True
        if not inside and cam["scale"] > 0.12:
            page.mouse.move(cx, cy)
            page.mouse.wheel(0, 400)
            page.wait_for_timeout(120)
            continue
        dx = box["width"] / 2 - mx
        dy = box["height"] / 2 - my
        page.mouse.move(cx, cy)
        page.mouse.down(button="middle")
        page.mouse.move(cx + dx, cy + dy, steps=12)
        page.mouse.up(button="middle")
        page.wait_for_timeout(150)
    return False


def test_layers_skeleton_row_top_and_selects_root(app, writer):
    page, errors = app
    bones = _fixture_bones(writer)
    root_id = _root_of(bones)
    layer_count = len(disk(writer, "card").get("layers", []))
    _open_layers(page)

    skel = page.locator(SKEL)
    assert skel.count() == 1, "图层列表里应有一张「骨架」合成行"
    assert page.locator(".lyr-skel").count() == 1
    assert page.inner_text(".lyr-skel .nm") == "骨架"
    assert page.inner_text(".lyr-skel .cnt") == str(len(bones)), "尾数应显示骨的数量"
    assert page.locator(".lyr-skel .lye").count() == 1, "眼睛按钮控骨架显隐"
    assert page.locator(".lyr-skel .lyl").count() == 0, "draw 骨架行没有锁按钮"

    # 永远置顶：列表第一个孩子就是骨架行；图层行在它下面、可拖拽，骨架行不可拖拽
    first = page.evaluate(
        "() => document.querySelector('[data-testid=\"paint-parts\"]').firstElementChild?.dataset.testid"
    )
    assert first == "paint-layer-skeleton", f"骨架行应永远排在列表第一位，实际 {first}"
    assert skel.get_attribute("draggable") is None, "骨架行不参与图层拖拽排序"
    layer_rows = page.locator('[data-testid="paint-parts"] .lyr:not(.lyr-skel)')
    assert layer_rows.count() == layer_count, "骨架不混进图层行"
    assert page.inner_text(".layer-head .count").strip() == str(layer_count), "「图层 N」只数 layers，不含骨架"

    # 名称列对齐（draw test_sidebar：骨架与图层左对齐）
    align = page.evaluate(
        """() => {
          const skel = document.querySelector('.lyr-skel');
          const layer = document.querySelector('.layer-list .lyr:not(.lyr-skel)');
          return {
            skelName: skel.querySelector('.nm').getBoundingClientRect().left,
            layerName: layer.querySelector('.nm').getBoundingClientRect().left,
            skelEyeRight: skel.lastElementChild.classList.contains('lye'),
          };
        }"""
    )
    assert abs(align["skelName"] - align["layerName"]) < 1.5, align
    assert align["skelEyeRight"]

    # 点行 = 选中骨架根骨（第一根无父骨），行高亮，并顶掉部件选择
    page.locator(SKEL).locator(".lyr-skel").click()
    page.wait_for_function("(id) => window.PAINTLAB.state().bone === id", arg=root_id)
    st = state(page)
    assert st["bone"] == root_id and st["part"] is None, st
    assert skel.get_attribute("data-on") == "1" and "on" in skel.locator(".lyr-skel").get_attribute("class")

    # 加一层再上下移：骨架行仍钉在第一位，不跟图层顺序混排
    page.locator('[data-testid="paint-layer-add"]').click()
    page.wait_for_function(
        "(n) => document.querySelectorAll('[data-testid=\"paint-parts\"] .lyr:not(.lyr-skel)').length === n",
        arg=layer_count + 1,
    )
    page.locator('[data-testid="paint-layer-down"]').click()
    page.wait_for_timeout(250)
    first_after = page.evaluate(
        "() => document.querySelector('[data-testid=\"paint-parts\"]').firstElementChild?.dataset.testid"
    )
    assert first_after == "paint-layer-skeleton", "图层上下移后骨架行仍应最高"
    assert page.locator(SKEL).count() == 1
    assert not errors, errors[:3]


def test_layers_skeleton_eye_hides_and_shows_bones(app):
    page, errors = app
    assert state(page)["bonesVisible"] is True, "默认骨可见"
    _open_layers(page)
    assert _bring_into_view(page, "bone3"), "目标骨没能带进画布"
    page.wait_for_timeout(150)

    probe = page.evaluate(_PROBE, "bone3")
    assert probe["on"] > 0 and probe["off"] == 0, f"显示态骨应画在画布上：{probe}"

    eye = page.locator('[data-testid="paint-layer-skeleton-eye"]')
    eye.click()
    page.wait_for_function("() => window.PAINTLAB.state().bonesVisible === false")
    page.wait_for_timeout(180)
    assert page.locator(SKEL).get_attribute("data-visible") == "0"
    assert "off" in eye.get_attribute("class")
    assert state(page)["bone"] is None, "点眼睛只切显隐，不顺手选骨"
    hidden = page.evaluate(_PROBE, "bone3")
    assert hidden["on"] == 0, f"隐藏后画布不该再画骨架像素：{hidden}"

    eye.click()
    page.wait_for_function("() => window.PAINTLAB.state().bonesVisible === true")
    page.wait_for_timeout(180)
    assert page.locator(SKEL).get_attribute("data-visible") == "1"
    assert "off" not in eye.get_attribute("class")
    shown = page.evaluate(_PROBE, "bone3")
    assert shown["on"] > 0, f"再点眼睛骨架应回来：{shown}"
    assert not errors, errors[:3]


def test_layers_skeleton_row_filter(app):
    page, errors = app
    _open_layers(page)
    flt = page.locator('[data-testid="paint-layer-filter"]')
    layer_rows = page.locator('[data-testid="paint-parts"] .lyr:not(.lyr-skel)')

    flt.fill("骨")
    page.wait_for_timeout(180)
    assert page.locator(SKEL).count() == 1, "筛选「骨」是骨架的子串，骨架行应留下"
    assert layer_rows.count() == 0
    assert page.locator(".layer-empty").count() == 0, "骨架行还在就不该报「没有匹配」"

    flt.fill("图层")
    page.wait_for_timeout(180)
    assert page.locator(SKEL).count() == 0, "筛选图层名匹配不到骨架"
    assert layer_rows.count() == 1

    flt.fill("不存在")
    page.wait_for_timeout(180)
    assert page.locator(SKEL).count() == 0
    assert page.locator(".layer-empty").is_visible()

    flt.fill("")
    page.wait_for_timeout(180)
    assert page.locator(SKEL).count() == 1
    assert not errors, errors[:3]