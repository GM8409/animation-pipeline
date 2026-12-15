"""P2 ⑪ · 基线重刷前的视觉确认：把 `body` 段那 3 个红帧各截一张。

跑法：node tools/shots.mjs docs/shots/p2/baseline-frames.py --reset（runner 起 vite SHOTS_VITE / writer SHOTS_WRITER）。

判据不是"和旧图一样"（旧表自 B5c 起就没再刷，demo 的 proto 已随 schema 换代），
而是"这三帧是完整构图"：有卡/有文字/有手绘笔迹，没有空白帧、没有只剩半只臂、没有 NaN 尺寸。
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import vite, writer

OUT = pathlib.Path(__file__).parent
FRAMES = [1.854, 2.562, 3.0]
BASE = "{}/host/play/index.html?writer={}&t={{t}}".format(vite(), writer())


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
