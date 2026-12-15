"""⑥ 平滑 live 验收：12 步 input 只落 1 次盘，松手一条 style 提交，撤销只退一层。

口径：拖动滑块只进预览（preview.show），不写盘；松手 onStyleCommit 才 bones.edit 一次。
旧行为是每 input 一次 POST /op（36 步 = 36 条撤销）。
"""
import json
import pathlib
import shutil

from playwright.sync_api import sync_playwright

REPO = pathlib.Path(r"E:\github\animation-pipeline")
DEMO = REPO / "projects" / "demo"
CHECK = REPO / "projects" / "_paintcheck"
BASE = "http://localhost:5299/host/paint/index.html"
WRITER = "&writer=http://127.0.0.1:5181&proto=badge"

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def proto_points():
    p = CHECK / "prototypes" / "badge" / "proto.json"
    return json.loads(p.read_text(encoding="utf-8"))


def body_tension(proto):
    for part in proto["parts"]:
        if part["id"] == "body":
            return part["paint"].get("tension")
    return None


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    if CHECK.exists():
        shutil.rmtree(CHECK)
    shutil.copytree(DEMO, CHECK)
    page.goto(f"{BASE}?root={CHECK}{WRITER}")
    page.wait_for_timeout(1500)

    writes = []
    page.on("request", lambda r: writes.append(r.url) if r.method == "POST" and "/op" in r.url else None)

    fit = page.evaluate("() => window.__paintFit")
    body = page.evaluate("() => window.__paintPart && window.__paintPart('body')")
    box = page.locator('[data-testid=paint-canvas]').bounding_box()
    bx = box["x"] + body["x"] * fit["scale"] + fit["ox"]
    by = box["y"] + body["y"] * fit["scale"] + fit["oy"]
    page.mouse.click(bx, by)
    page.wait_for_timeout(300)

    slider = page.locator('[data-testid=part-tension]')
    check("平滑滑块存在", slider.count() == 1)

    writes.clear()
    # 12 步 input（真拖滑块，逐步）：只预览，不落盘
    sbox = slider.bounding_box()
    page.mouse.move(sbox["x"] + sbox["width"] * 0.2, sbox["y"] + sbox["height"] / 2)
    page.mouse.down()
    page.wait_for_timeout(50)
    for i in range(1, 13):
        page.mouse.move(sbox["x"] + sbox["width"] * (0.2 + 0.06 * i), sbox["y"] + sbox["height"] / 2, steps=1)
        page.wait_for_timeout(40)
    page.wait_for_timeout(200)
    drag_writes = len(writes)
    check("12 步 input 不落盘（POST /op = 0）", drag_writes == 0, f"writes={drag_writes}")

    # 松手：一条 style 提交
    page.mouse.up()
    page.wait_for_timeout(600)
    commit_writes = len(writes) - drag_writes
    check("松手只落 1 次盘", commit_writes == 1, f"writes={commit_writes}")

    t_after = body_tension(proto_points())
    check("落盘 tension 已写（拖到近满 → 1.4~1.6）", t_after is not None and 1.4 < t_after < 1.6, f"tension={t_after}")

    # 撤销只退一层：点一次撤销，tension 回到未改
    page.click('[data-testid=paint-undo]') if page.locator('[data-testid=paint-undo]').count() else None
    page.wait_for_timeout(600)
    t_undo = body_tension(proto_points())
    check("撤销一层即回原值（无 12 层堆叠）", t_undo is None or abs((t_undo or 0) - 0) < 0.02, f"tension={t_undo}")

    print("page errors:", errors[:5])
    browser.close()

failed = [i for i, ok in enumerate(results) if not ok]
print(f"\n=== {len(results) - len(failed)}/{len(results)} 条通过 ===")
raise SystemExit(1 if failed else 0)
