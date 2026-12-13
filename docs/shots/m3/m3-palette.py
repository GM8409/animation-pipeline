"""M3-06 手测：色板 token（选 token 写回色值；文件里写 token 也能读出来）。

夹具：twoquad 的 board（几何实例，fill 可改）。两段：
  1. UI 选「navy」→ board 填色变 #2f4d6e（画布像素跟着变）+ 一次撤销；
  2. 把 proto.json 的 board.fill 直接写成 token `"white"` → 重载后选中 board，
     色板下拉显示 white、画布是白色（证明读侧 token 解析，画布与产物同一份颜色）。
两段之间会改夹具，脚本结束前复位成标准形状（fill 回 #7aa2ff）。

跑法：E:\\github\\anim\\tools\\py.cmd E:\\github\\animation-pipeline\\docs\\shots\\m3\\m3-palette.py
"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = "E:/github/animation-pipeline/projects/_m0check"
BASE = "http://localhost:5199/host/paint/index.html?root={root}&writer=http://127.0.0.1:5180".format(root=ROOT.replace("/", "%2F"))
PROTO = pathlib.Path("E:/github/animation-pipeline/projects/_m0check/prototypes/twoquad/proto.json")
OUT = pathlib.Path(__file__).parent
report = []

# board 中心那块纯蓝面：数「蓝面像素」，再单独取中心一点的色值
COUNT = """() => {
  const c = document.querySelector('[data-testid="paint-shell"] canvas');
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let blue = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 150 && d[i + 2] > d[i] + 40) blue += 1;
  return blue;
}"""
PIXEL = """() => {
  const c = document.querySelector('[data-testid="paint-shell"] canvas');
  const ctx = c.getContext('2d');
  const px = ctx.getImageData(Math.round(c.width * 0.62), Math.round(c.height * 0.5), 1, 1).data;
  return [px[0], px[1], px[2]];
}"""
SET_SELECT = """(v) => {
  const el = document.querySelector('[data-testid="part-fill-token"]');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  setter.call(el, v);
  el.dispatchEvent(new Event('change', { bubbles: true }));
}"""


def note(name, detail):
    report.append({name: name, **detail})
    print(name, json.dumps(detail, ensure_ascii=False))


def board_fill():
    proto = json.loads(PROTO.read_text(encoding="utf-8"))
    board = next(part for part in proto["parts"] if part["id"] == "board")
    return board["paint"].get("fill")


def select_board(page):
    # 点 board 的右半面（左半有手绘 1 的锯齿、中间被 part2 压着，点哪都可能先命中手绘）
    canvas = page.query_selector('[data-testid="paint-shell"] canvas').bounding_box()
    page.mouse.click(canvas["x"] + 560, canvas["y"] + 430)
    page.wait_for_timeout(600)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(600)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        select_board(page)
        note("start", {"fill": board_fill(), "token": page.input_value('[data-testid="part-fill-token"]'), "px": page.evaluate(PIXEL), "blue_px": page.evaluate(COUNT)})
        page.screenshot(path=str(OUT / "17-palette-before.png"))

        # 1) 选色板 navy → 写回色值 #2f4d6e，画布跟着变暗
        page.evaluate(SET_SELECT, "navy")
        page.wait_for_timeout(1200)
        note("pick-navy", {"fill": board_fill(), "token": page.input_value('[data-testid="part-fill-token"]'), "px": page.evaluate(PIXEL), "blue_px": page.evaluate(COUNT), "status": page.inner_text('[data-testid="paint-status"]')})
        page.screenshot(path=str(OUT / "17-palette-navy.png"))

        page.click('[data-testid="paint-undo"]')
        page.wait_for_timeout(1000)
        note("undo", {"fill": board_fill(), "px": page.evaluate(PIXEL)})

        # 2) 读侧：文件里 fill 写成 token `"white"`
        proto = json.loads(PROTO.read_text(encoding="utf-8"))
        next(part for part in proto["parts"] if part["id"] == "board")["paint"]["fill"] = "white"
        PROTO.write_text(json.dumps(proto, ensure_ascii=False, indent=2), encoding="utf-8")
        page.reload()
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
        page.wait_for_timeout(800)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(500)
        select_board(page)
        note("read-token", {"fill": board_fill(), "token": page.input_value('[data-testid="part-fill-token"]'), "px": page.evaluate(PIXEL)})
        page.screenshot(path=str(OUT / "18-palette-token-file.png"))

        # 复位：fill 回 #7aa2ff（夹具标准形状）
        proto = json.loads(PROTO.read_text(encoding="utf-8"))
        next(part for part in proto["parts"] if part["id"] == "board")["paint"]["fill"] = "#7aa2ff"
        PROTO.write_text(json.dumps(proto, ensure_ascii=False, indent=2), encoding="utf-8")

        (OUT / "report-palette.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
