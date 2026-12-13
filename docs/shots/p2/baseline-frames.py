"""P2 ⑪ · 基线重刷前的视觉确认：把 `body` 段那 3 个红帧各截一张。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\p2\\baseline-frames.py
前提：vite dev（5199）+ writer（PORT=5180，root=projects/demo）。

判据不是"和旧图一样"（旧表自 B5c 起就没再刷，demo 的 proto 已随 schema 换代），
而是"这三帧是完整构图"：有卡/有文字/有手绘笔迹，没有空白帧、没有只剩半只臂、没有 NaN 尺寸。
"""
import pathlib

from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).parent
FRAMES = [1.854, 2.562, 3.0]
BASE = "http://localhost:5199/host/play/index.html?writer=http://127.0.0.1:5180&t={t}"


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        for t in FRAMES:
            page.goto(BASE.format(t=t))
            page.wait_for_selector("canvas", timeout=15000)
            page.wait_for_timeout(700)
            name = "baseline-t{}.png".format(str(t).replace(".", "_"))
            page.screenshot(path=str(OUT / name))
            size = page.evaluate("() => { const c = document.querySelector('canvas'); return [c.width, c.height]; }")
            print(name, {"canvas": size})
        browser.close()


if __name__ == "__main__":
    main()
