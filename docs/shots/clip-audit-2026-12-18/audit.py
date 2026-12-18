"""剪辑区交互审查：1280×720 全屏视口，一步一截图 + 一步一份 DOM 快照。

用法：
    E:\\miniconda3\\python.exe audit.py <副本工程绝对路径>

前置：vite 5199、临时 writer 5181（fsRoot 指向 %TEMP%）；副本工程由调用方先拷好。
只操作副本工程，不碰用户真实工程。
"""
import json
import os
import sys
from urllib.parse import quote

from playwright.sync_api import sync_playwright

ROOT = sys.argv[1]
OUT = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(OUT, "png")
os.makedirs(SHOTS, exist_ok=True)
URL = "http://localhost:5199/host/paint/index.html?root={}&writer={}".format(
    quote(ROOT, safe=""), "http://127.0.0.1:5181"
)

SNAP_JS = r"""
() => {
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const txt = (s) => { const el = q(s); return el ? el.innerText.replace(/\s+/g, ' ').trim() : null; };
  const side = q('[data-testid="clip-inspector"]') || q('[data-testid="clip-panel"]');
  const sc = q('.clip-tl-scroll');
  const content = q('.clip-tl-content');
  const clipEl = q('.clip-clip-list button.on');
  const sel = side ? side.querySelector('.clip-side-head') : null;
  const num = (el) => { const r = el.getBoundingClientRect(); return Math.round(r.width); };
  return {
    activeClip: clipEl ? clipEl.innerText.trim() : null,
    instanceOn: qa('.clip-inst-list button.on').map(b => b.innerText.replace(/\s+/g, ' ').trim()),
    instances: qa('.clip-inst-list li').map(li => li.innerText.replace(/\s+/g, ' ').trim()),
    protos: qa('.clip-proto-list button').map(b => b.innerText.replace(/\s+/g, ' ').trim()),
    time: txt('.clip-toolbar-time'),
    status: txt('.clip-toolbar-status'),
    playBtn: (() => { const b = qa('.clip-toolbar .clip-btn')[0]; return b ? b.innerText.trim() : null; })(),
    badge: txt('.clip-stage-badge'),
    stageEmpty: txt('.clip-stage-empty'),
    hint: txt('.clip-tl-hint'),
    dur: txt('.clip-tl-dur'),
    blocks: qa('[data-testid="existence-block"]').map(b => {
      const r = b.getBoundingClientRect();
      const fi = b.querySelector('.clip-tl-fade-in');
      const fo = b.querySelector('.clip-tl-fade-out');
      return {
        id: b.dataset.id,
        sel: b.dataset.selected,
        drag: b.dataset.dragging,
        x: Math.round(r.x), w: Math.round(r.width),
        keys: b.querySelectorAll('.clip-tl-key').length,
        keySel: b.querySelectorAll('.clip-tl-key.on').length,
        fadeIn: fi ? num(fi) : 0,
        fadeOut: fo ? num(fo) : 0,
      };
    }),
    playheadX: (() => { const p = q('[data-testid="playhead"]'); return p ? Math.round(p.getBoundingClientRect().x) : null; })(),
    scroller: sc ? { left: Math.round(sc.scrollLeft), cw: sc.clientWidth, sw: sc.scrollWidth } : null,
    contentW: content ? Math.round(content.getBoundingClientRect().width) : null,
    side: side ? {
      which: side.getAttribute('data-testid'),
      head: sel ? sel.innerText.replace(/\s+/g, ' ').trim() : null,
      fields: qa('[data-testid="clip-inspector"] input, [data-testid="clip-panel"] input, [data-testid="clip-inspector"] select, [data-testid="clip-panel"] select')
        .map(el => ({ v: el.value, dis: el.disabled })),
      text: side.innerText.replace(/\s+/g, ' ').slice(0, 500),
    } : null,
    layout: {
      bar: box(q('.anim-bar')),
      left: box(q('.clip-left')),
      main: box(q('.clip-main')),
      toolbar: box(q('.clip-toolbar')),
      stage: box(q('[data-testid="clip-stage"]')),
      tl: box(q('[data-testid="clip-timeline"]')),
      side: box(q('.clip-side')),
    },
    banner: txt('.clip-banner'),
    tlEmpty: txt('.clip-tl-empty'),
  };
}
"""


def main():
    report = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = ctx.new_page()
        logs = []
        page.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        page.goto(URL, wait_until="domcontentloaded")
        page.wait_for_timeout(1200)

        def shot(name, note=""):
            page.wait_for_timeout(180)
            page.screenshot(path=os.path.join(SHOTS, name + ".png"))
            snap = page.evaluate(SNAP_JS)
            report.append({"step": name, "note": note, "snap": snap})
            print("==", name, note)
            print(json.dumps(snap, ensure_ascii=False))

        # 确保在剪辑页签
        page.locator("nav.anim-tabs button", has_text="剪辑").click()
        page.wait_for_timeout(600)
        shot("s00_open", "打开副本工程，进剪辑页签")

        # s01 点片段 intro
        page.locator(".clip-clip-list button", has_text="intro").first.click()
        page.wait_for_timeout(500)
        shot("s01_clip_intro", "点左栏片段 intro")

        # s02 点实例 card（列表第一列）
        card_row = page.locator(".clip-inst-list li", has_text="card").first
        card_row.locator("button").first.click()
        page.wait_for_timeout(350)
        shot("s02_click_instance", "点左栏实例 card（点名字，不点 →）")

        # s03 点 → 跳到出生时刻
        card_row.locator(".clip-inst-goto").click()
        page.wait_for_timeout(450)
        shot("s03_goto_arrow", "点 card 行的 → 把播放头放到起点")

        # s04 画框中心点一下（旧版：空白清除选中；同时看是否有 fit）
        st = page.locator('[data-testid="clip-stage"]').bounding_box()
        cx, cy = st["x"] + st["width"] / 2, st["y"] + st["height"] / 2
        page.mouse.click(cx, cy)
        page.wait_for_timeout(350)
        shot("s04_click_stage_center", "画布中央点一下（画框中心，不是物体）")

        # s05 双击画布中央（旧版：双击回适配）
        page.mouse.dblclick(cx, cy)
        page.wait_for_timeout(300)
        shot("s05_dblclick_stage", "画布中央双击（旧版双击=适配）")

        # s06 画布滚轮（旧版：滚轮以指针为锚缩放）
        page.mouse.move(cx, cy)
        page.mouse.wheel(0, -400)
        page.wait_for_timeout(300)
        shot("s06_wheel_stage", "画布滚轮上推 400")
        page.mouse.wheel(0, 400)
        page.wait_for_timeout(200)

        # s07 画布空白左键拖动 / 中键拖动（旧版：左键拖动平移，中键平移）
        page.mouse.move(cx, cy)
        page.mouse.down(button="left")
        page.mouse.move(cx + 80, cy + 40, steps=6)
        page.mouse.up(button="left")
        page.wait_for_timeout(250)
        shot("s07_drag_stage_left", "画布左键拖 80,40（旧版左键拖=平移）")

        # 重新选中 card，准备测试播放
        card_row.locator("button").first.click()
        page.wait_for_timeout(150)
        card_row.locator(".clip-inst-goto").click()
        page.wait_for_timeout(250)

        # s08 点播放 0.9s 后截图
        page.locator(".clip-toolbar .clip-btn", has_text="播放").click()
        page.wait_for_timeout(900)
        shot("s08_playing", "点播放，等 0.9s")
        page.locator(".clip-toolbar .clip-btn", has_text="暂停").click()
        page.wait_for_timeout(250)
        shot("s09_paused", "点暂停")

        # s10 拖存在块身 +60px（块中段、避开关键帧与两端）
        block = page.locator('[data-testid="existence-block"]').first
        bb = block.bounding_box()
        bx, by = bb["x"] + bb["width"] * 0.5, bb["y"] + bb["height"] * 0.45
        page.mouse.move(bx, by)
        page.mouse.down()
        page.mouse.move(bx + 60, by, steps=10)
        page.wait_for_timeout(120)
        shot("s10_drag_block_mid", "按住存在块中段向右拖 60px（拖动中）")
        page.mouse.up()
        page.wait_for_timeout(600)
        shot("s11_block_dropped", "松手落盘后")

        # s12 拖左缘 +30px
        bb = block.bounding_box()
        lx, ly = bb["x"] + 1, bb["y"] + bb["height"] / 2
        page.mouse.move(lx, ly)
        page.mouse.down()
        page.mouse.move(lx + 30, ly, steps=8)
        page.mouse.up()
        page.wait_for_timeout(500)
        shot("s12_drag_left_edge", "按住块左缘向右拖 30px")

        # s13 拖右缘 +30px
        bb = block.bounding_box()
        rx, ry = bb["x"] + bb["width"] - 1, bb["y"] + bb["height"] / 2
        page.mouse.move(rx, ry)
        page.mouse.down()
        page.mouse.move(rx + 30, ry, steps=8)
        page.mouse.up()
        page.wait_for_timeout(500)
        shot("s13_drag_right_edge", "按住块右缘向右拖 30px")

        # s14 点时间轴尺子 1.0s 处（校准 pps 后点）
        content = page.locator(".clip-tl-content").bounding_box()
        dur_text = page.locator(".clip-tl-dur").inner_text().strip().rstrip("s")
        duration = float(dur_text)
        pps = (content["width"] - 16) / max(duration, 0.001)
        page.mouse.click(content["x"] + 1.0 * pps, content["y"] + 12)
        page.wait_for_timeout(300)
        shot("s14_click_ruler_1s", "点时间轴尺子 1.0s 处")

        # s15 点素材 card 添加实例
        page.locator(".clip-proto-list button", has_text="card").first.click()
        page.wait_for_timeout(650)
        shot("s15_add_proto_card", "点左栏素材 card（按播放头 1.0s 加实例）")

        # s16 打关键帧
        pin = page.locator('[data-testid="clip-inspector"] button', has_text="在播放头打关键帧")
        if pin.count() > 0:
            pin.first.click()
            page.wait_for_timeout(450)
        shot("s16_pin_key", "点「在播放头打关键帧」")

        # s17 尺子点 2.0s
        page.mouse.click(content["x"] + 2.0 * pps, content["y"] + 12)
        page.wait_for_timeout(300)
        shot("s17_seek_2s", "点尺子 2.0s")

        # s18 改实例属性 x 值（在播放头 2.0s 打第二帧）
        side = page.locator('[data-testid="clip-inspector"]')
        first_input = side.locator("input[type=number]").nth(4)  # 0起点 1时长 2渐入 3渐出 4 x
        first_input.click()
        first_input.fill("1100")
        first_input.press("Enter")
        page.wait_for_timeout(550)
        shot("s18_edit_x_at_2s", "把姿态 x 改成 1100 回车（预期在 2.0s 打关键帧）")

        # s19 拖 ♦ 关键帧 +25px
        keys = page.locator(".clip-tl-key")
        if keys.count() > 0:
            kb = keys.last.bounding_box()
            page.mouse.move(kb["x"] + kb["width"] / 2, kb["y"] + kb["height"] / 2)
            page.mouse.down()
            page.mouse.move(kb["x"] + kb["width"] / 2 + 25, kb["y"] + kb["height"] / 2, steps=8)
            page.wait_for_timeout(120)
            shot("s19_drag_key_mid", "拖最后一颗 ♦ 向右 25px（拖动中）")
            page.mouse.up()
            page.wait_for_timeout(500)
        shot("s20_key_dropped", "♦ 松手落盘后")

        # s21 画布上点空白（取消选中）→ 右侧回片段属性
        page.mouse.click(st["x"] + 14, st["y"] + 50)
        page.wait_for_timeout(350)
        shot("s21_click_stage_blank", "画布空白（左上角）点一下，取消选中")

        # s22 画布上点画框中央的 card-2（新加的实例居中）
        page.mouse.click(cx, cy)
        page.wait_for_timeout(350)
        shot("s22_click_stage_card2", "画布画框中心点一下（新加的 card-2 应居中在此）")

        # s23 时间轴 ＋ 两下
        page.locator(".clip-tl-zoom button", has_text="＋").click()
        page.locator(".clip-tl-zoom button", has_text="＋").click()
        page.wait_for_timeout(300)
        shot("s23_tl_zoom_in", "时间轴 ＋ 点两下")

        # s24 时间轴上 Shift+滚轮
        tl = page.locator(".clip-tl-scroll").bounding_box()
        page.mouse.move(tl["x"] + tl["width"] / 2, tl["y"] + 60)
        page.keyboard.down("Shift")
        page.mouse.wheel(0, 200)
        page.keyboard.up("Shift")
        page.wait_for_timeout(300)
        shot("s24_tl_shift_wheel", "时间轴区域 Shift+滚轮 200")

        # s25 时间轴 Ctrl+滚轮
        page.mouse.move(tl["x"] + tl["width"] / 2, tl["y"] + 60)
        page.keyboard.down("Control")
        page.mouse.wheel(0, -200)
        page.keyboard.up("Control")
        page.wait_for_timeout(300)
        shot("s25_tl_ctrl_wheel", "时间轴区域 Ctrl+滚轮 -200")

        # s26 时间轴空白点一下（取消选中）
        rows = page.locator(".clip-tl-rows").bounding_box()
        page.mouse.click(rows["x"] + rows["width"] - 30, rows["y"] + rows["height"] - 20)
        page.wait_for_timeout(300)
        shot("s26_tl_blank_click", "时间轴轨道空白点一下")

        # s27 切到 intro-2
        page.locator(".clip-clip-list button", has_text="intro-2").first.click()
        page.wait_for_timeout(500)
        shot("s27_switch_intro2", "左栏切到 intro-2（空片段）")

        # s28 空格键（点空白后按空格，看是否播放）
        page.keyboard.press("Space")
        page.wait_for_timeout(400)
        shot("s28_space", "按空格（预期播放/暂停）")
        page.keyboard.press("Space")
        page.wait_for_timeout(150)

        # s29 新建片段
        page.locator(".clip-left-head button", has_text="新建").click()
        page.wait_for_timeout(700)
        shot("s29_new_clip", "点「＋ 新建」")

        print("== console errors/warnings:", json.dumps(logs, ensure_ascii=False))
        with open(os.path.join(OUT, "report.json"), "w", encoding="utf-8") as f:
            json.dump({"url": URL, "steps": report, "console": logs}, f, ensure_ascii=False, indent=1)
        browser.close()


if __name__ == "__main__":
    main()