"""M3-09 参考图实测：上传 → 三线定标（三点）→ 底图跟着视图缩放 → 显示/透明度 → 移除。

判据（不是"看一眼像"）：
  1. 上传后 `project.json.ref` 出现且 `calibrated=false`，资产落 `media/ref/<hash>.png`；
  2. 三点定标后 `calibrated=true` 且 `scale>0`，还没有任何文档写入撤销栈（`/undo` 不参与）；
  3. 定标后"只有图、没有部件"的那块画布像素从底色变成图的颜色（证明底图在画布上）；
  4. 取消"显示" / 透明度 0 时那块像素回到底色；恢复后回来；
  5. 移除后 `project.json` 没有 `ref`，`media/ref` 里那张文件也没了。

跑法：node tools/shots.mjs docs/shots/m3/m3-ref.py --reset（runner 起 vite SHOTS_VITE / writer SHOTS_WRITER）。
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from PIL import Image
from playwright.sync_api import sync_playwright
from _stage import canvas_box, paint_url

ROOT = pathlib.Path(r"E:\github\animation-pipeline")
OUT = ROOT / "docs" / "shots" / "m3"
PROJECT = ROOT / "projects" / "_m0check"
PROJECT_JSON = PROJECT / "project.json"
REF_DIR = PROJECT / "media" / "ref"
BASE = paint_url(str(PROJECT))

def green_scan(page):
    """整张画布数绿像素、取绿行中位（截图法，避开跨源污染 getImageData；不写死候选点）。"""
    path = OUT / "_green-scan.png"
    page.locator('[data-testid="paint-shell"] canvas').screenshot(path=str(path))
    img = Image.open(path).convert("RGB")
    w, h = img.size
    count = 0
    rows = []
    for y in range(h):
        r = 0
        for x in range(w):
            px = img.getpixel((x, y))
            if px[1] > px[0] + 40 and px[1] > px[2] + 20:
                r += 1
        if r:
            rows.append(y)
        count += r
    return {"count": count, "median": rows[len(rows) // 2] if rows else None}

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

        green_before = green_scan(page)["count"]
        page.set_input_files('[data-testid="paint-ref-file"]', str(ref_png))
        page.wait_for_timeout(900)
        first = read_project().get("ref")
        note("uploaded", ref=first, note=page.inner_text('[data-testid="paint-ref-note"]'),
             files=[f.name for f in REF_DIR.iterdir()] if REF_DIR.exists() else [])
        page.screenshot(path=str(OUT / "26-ref-uploaded.png"))

        # 未定标预览按 refFitRect（86% 居中）：屏幕点 = 预览矩形原点 + 图像像素 × s，
        # s 由画布盒实时算，不写死 400,178 这类屏幕像素（布局一变就点空）。
        box = canvas_box(page)

        def ref_click(ix, iy):
            w, h = box["width"], box["height"]
            s = min(0.86 * w / 400, 0.86 * h / 600)
            rx = (w - 400 * s) / 2
            ry = (h - 600 * s) / 2
            page.mouse.click(box["x"] + rx + ix * s, box["y"] + ry + iy * s)

        ref_click(200, 100)  # 头顶（图像 y≈100）
        page.wait_for_timeout(150)
        ref_click(200, 560)  # 脚底（图像 y≈560）
        page.wait_for_timeout(150)
        note("during-cal", note=page.inner_text('[data-testid="paint-ref-note"]'))
        page.screenshot(path=str(OUT / "27-ref-cal-lines.png"))
        ref_click(200, 300)  # 中线（图像 x≈200，鞋底上方）
        page.wait_for_timeout(900)

        calibrated = read_project().get("ref")
        note("calibrated", ref=calibrated, note=page.inner_text('[data-testid="paint-ref-note"]'))
        page.screenshot(path=str(OUT / "28-ref-calibrated.png"))
        green_after = green_scan(page)
        note("pixels", before=green_before, after=green_after["count"], median=green_after["median"])

        page.uncheck('[data-testid="paint-ref-show"]')
        page.wait_for_timeout(300)
        hidden = green_scan(page)["count"]
        page.check('[data-testid="paint-ref-show"]')
        page.wait_for_timeout(300)
        back = green_scan(page)["count"]

        page.evaluate("""() => {
          const el = document.querySelector('[data-testid="paint-ref-alpha"]');
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          setter.call(el, '0');
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        page.wait_for_timeout(300)
        zero = green_scan(page)["count"]
        page.evaluate("""() => {
          const el = document.querySelector('[data-testid="paint-ref-alpha"]');
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          setter.call(el, '100');
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        page.wait_for_timeout(300)
        full = green_scan(page)["count"]
        note("show-alpha", hidden=hidden, back=back, zero=zero, full=full,
             label=page.inner_text('[data-testid="paint-ref-alpha-value"]'))

        # 底图跟随视图：在画布中心滚轮放大，绿行中位线应平移（同一世界点 → 屏幕位置变）。
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.wheel(0, -240)
        page.wait_for_timeout(400)
        zoom_med = green_scan(page)["median"]
        note("zoom-follows-view", median=green_after["median"], zoom_median=zoom_med)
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
        "behind_changed": green_after["count"] > green_before,
        "behind_green": green_after["count"] > 0,
        "hidden_back_to_bg": hidden == 0,
        "zero_back_to_bg": zero == 0,
        "full_green": full > 0,
        "clear_removes_ref": "ref" not in after,
        "zoom_follows_view": green_after["median"] is not None and zoom_med is not None and abs(zoom_med - green_after["median"]) >= 5,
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
