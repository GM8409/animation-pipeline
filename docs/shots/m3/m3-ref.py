"""M3-09 参考图实测：上传 → 三线定标（三点）→ 底图跟着视图缩放 → 显示/透明度 → 移除。

判据（不是"看一眼像"）：
  1. 上传后 `project.json.ref` 出现且 `calibrated=false`，资产落 `media/ref/<hash>.png`；
  2. 三点定标后 `calibrated=true` 且 `scale>0`，还没有任何文档写入撤销栈（`/undo` 不参与）；
  3. 定标后"只有图、没有部件"的那块画布像素从底色变成图的颜色（证明底图在画布上）；
  4. 取消"显示" / 透明度 0 时那块像素回到底色；恢复后回来；
  5. 移除后 `project.json` 没有 `ref`，`media/ref` 里那张文件也没了。

跑法：`E:\\github\\anim\\tools\\py.cmd docs\\shots\\m3\\m3-ref.py`（writer 5180 / vite 5199 都要在）。
"""
import json
import pathlib
import sys

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\github\animation-pipeline")
OUT = ROOT / "docs" / "shots" / "m3"
PROJECT = ROOT / "projects" / "_m0check"
PROJECT_JSON = PROJECT / "project.json"
REF_DIR = PROJECT / "media" / "ref"
CANDIDATES = [(400, 268), (395, 272), (408, 270), (300, 330), (560, 520)]
BASE = (
    "http://localhost:5199/host/paint/index.html"
    "?root=E:%2Fgithub%2Fanimation-pipeline%2Fprojects%2F_m0check"
    "&writer=http://127.0.0.1:5180"
)

report = {"steps": [], "ok": True}


def note(name, **kw):
    entry = {"step": name, **kw}
    report["steps"].append(entry)
    print(name, json.dumps(kw, ensure_ascii=False))


def make_ref_image(path):
    """400×600 的参考图：绿头 + 绿身 + 深绿脚，够分辨缩放与透明度。"""
    img = Image.new("RGBA", (400, 600), (0, 0, 0, 0))
    px = img.load()
    for y in range(600):
        for x in range(400):
            if 120 <= y <= 150 and 170 <= x <= 230:  # 脖子
                px[x, y] = (40, 200, 120, 255)
            elif 60 <= y <= 150 and (x - 200) ** 2 + (y - 100) ** 2 <= 45 ** 2:  # 头
                px[x, y] = (40, 200, 120, 255)
            elif 150 <= y <= 520 and abs(x - 200) <= 60:  # 身体
                px[x, y] = (40, 200, 120, 255)
            elif 520 <= y <= 560 and 140 <= x <= 260:  # 脚
                px[x, y] = (20, 120, 70, 255)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)
    return path


def read_project():
    return json.loads(PROJECT_JSON.read_text(encoding="utf-8"))


def canvas_px(page, x, y, tag):
    """画布截图里取一点（跨源图片会把 getImageData 判死，截图不受影响）。"""
    path = OUT / f"_pixel-{tag}.png"
    page.locator('[data-testid="paint-shell"] canvas').screenshot(path=str(path))
    img = Image.open(path).convert("RGB")
    return list(img.getpixel((int(x), int(y))))


def main():
    ref_png = make_ref_image(OUT / "ref-fixture.png")
    if REF_DIR.exists():
        for item in REF_DIR.iterdir():
            item.unlink()
    # 夹具复位：把上一次留下的 `ref` 摘掉（本脚本自己收尾也会摘，崩溃时靠这里兜）。
    doc = read_project()
    doc.pop("ref", None)
    PROJECT_JSON.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    page_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=20000)
        page.click('[data-testid="asset-twoquad"]')
        page.wait_for_timeout(400)

        page.wait_for_selector('[data-testid="paint-ref-note"]')
        note("dock", fileName=page.inner_text('[data-testid="paint-ref-name"]'),
             note=page.inner_text('[data-testid="paint-ref-note"]'),
             alpha=page.inner_text('[data-testid="paint-ref-alpha-value"]'))
        page.screenshot(path=str(OUT / "25-ref-empty.png"))

        before = {key: canvas_px(page, *key, "before") for key in CANDIDATES}
        page.set_input_files('[data-testid="paint-ref-file"]', str(ref_png))
        page.wait_for_timeout(900)
        first = read_project().get("ref")
        note("uploaded", ref=first, note=page.inner_text('[data-testid="paint-ref-note"]'),
             files=[f.name for f in REF_DIR.iterdir()] if REF_DIR.exists() else [])
        page.screenshot(path=str(OUT / "26-ref-uploaded.png"))

        # 未定标：86% 居中，400×600 在 800×836 的画布里 → s≈1.198，x≈160.5，y≈58.5
        box = page.locator('[data-testid="paint-shell"] canvas').bounding_box()
        canvas_origin = (box["x"], box["y"])
        def click_canvas(cx, cy):
            page.mouse.click(canvas_origin[0] + cx, canvas_origin[1] + cy)

        click_canvas(400, 178)  # 头顶（图像 y≈100）
        page.wait_for_timeout(150)
        click_canvas(400, 729)  # 脚底（图像 y≈560）
        page.wait_for_timeout(150)
        note("during-cal", note=page.inner_text('[data-testid="paint-ref-note"]'))
        page.screenshot(path=str(OUT / "27-ref-cal-lines.png"))
        click_canvas(400, 418)  # 中线（图像 x≈200，鞋底上方）
        page.wait_for_timeout(900)

        calibrated = read_project().get("ref")
        note("calibrated", ref=calibrated, note=page.inner_text('[data-testid="paint-ref-note"]'))
        page.screenshot(path=str(OUT / "28-ref-calibrated.png"))
        after = {key: canvas_px(page, *key, "behind") for key in CANDIDATES}
        green = [key for key in CANDIDATES if after[key][1] > after[key][0] + 12 and after[key][1] > after[key][2] + 12]
        spot = green[0] if green else CANDIDATES[0]
        note("pixels", before={str(k): v for k, v in before.items()}, after={str(k): v for k, v in after.items()}, green=green, spot=spot)
        behind = after[spot]
        before = before[spot]

        page.uncheck('[data-testid="paint-ref-show"]')
        page.wait_for_timeout(300)
        hidden = canvas_px(page, *spot, "hidden")
        page.check('[data-testid="paint-ref-show"]')
        page.wait_for_timeout(300)
        back = canvas_px(page, *spot, "back")

        page.evaluate("""() => {
          const el = document.querySelector('[data-testid="paint-ref-alpha"]');
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          setter.call(el, '0');
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        page.wait_for_timeout(300)
        zero = canvas_px(page, *spot, "zero")
        page.evaluate("""() => {
          const el = document.querySelector('[data-testid="paint-ref-alpha"]');
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          setter.call(el, '100');
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        page.wait_for_timeout(300)
        full = canvas_px(page, *spot, "full")
        note("show-alpha", hidden=hidden, back=back, zero=zero, full=full,
             label=page.inner_text('[data-testid="paint-ref-alpha-value"]'))

        # 底图跟随视图：在画布中心滚轮放大，绿点应沿中线往上走（同一世界点 → 屏幕位置变）。
        page.mouse.move(canvas_origin[0] + 400, canvas_origin[1] + 418)
        page.mouse.wheel(0, -240)
        page.wait_for_timeout(400)
        zoom_shot = OUT / "_pixel-zoom.png"
        page.locator('[data-testid="paint-shell"] canvas').screenshot(path=str(zoom_shot))
        zoom_img = Image.open(zoom_shot).convert("RGB")
        green_rows = [y for y in range(100, 400) if (lambda c: c[1] > c[0] + 12 and c[1] > c[2] + 12)(zoom_img.getpixel((400, y)))]
        note("zoom-follows-view", green_rows=(green_rows[0], green_rows[-1]) if green_rows else None)
        page.screenshot(path=str(OUT / "28b-ref-zoomed.png"))

        page.click('[data-testid="paint-ref-clear"]')
        page.wait_for_timeout(900)
        after = read_project()
        note("cleared", has_ref="ref" in after,
             files=[f.name for f in REF_DIR.iterdir()] if REF_DIR.exists() else [],
             note=page.inner_text('[data-testid="paint-ref-note"]'))
        page.screenshot(path=str(OUT / "29-ref-cleared.png"))
        note("page-errors", errors=page_errors)
        browser.close()

    checks = {
        "uploaded_calibrated_false": first is not None and first.get("calibrated") is False,
        "uploaded_in_media": first is not None and str(first.get("url", "")).startswith("media/ref/"),
        "calibrated_true": calibrated is not None and calibrated.get("calibrated") is True and calibrated.get("scale", 0) > 0,
        "behind_changed": before[:3] != behind[:3],
        "behind_green": behind[1] > behind[0] and behind[1] > behind[2],
        "hidden_back_to_bg": abs(hidden[0] - before[0]) <= 3 and abs(hidden[1] - before[1]) <= 3,
        "zero_back_to_bg": abs(zero[0] - before[0]) <= 3 and abs(zero[1] - before[1]) <= 3,
        "full_green": full[1] > full[0],
        "clear_removes_ref": "ref" not in after,
        "zoom_follows_view": bool(green_rows) and abs((green_rows[0] + green_rows[-1]) / 2 - 268) >= 6,
        "clear_removes_file": after is not None and not any(REF_DIR.iterdir()) if REF_DIR.exists() else True,
        "no_page_errors": not page_errors,
    }
    report["checks"] = checks
    report["ok"] = all(checks.values())
    (OUT / "report-ref.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(checks, ensure_ascii=False, indent=2))
    sys.exit(0 if report["ok"] else 1)


if __name__ == "__main__":
    main()
