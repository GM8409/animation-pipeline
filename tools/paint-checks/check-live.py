"""⑥ 平滑 live 验收：12 步 input 只落 1 次盘，松手一条 style 提交，撤销只退一层。

口径：拖动滑块只进预览（preview.show），不写盘；松手 onStyleCommit 才 bones.edit 一次。
旧行为是每 input 一次 POST /op（36 步 = 36 条撤销）。

素材口径（m0check 夹具 · proto=arm）：upperArm 32 点单面，平滑滑块在对象态属性坞。
"""
import json
import os
import pathlib
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "docs" / "shots"))

# runner 经 --vite-port / --writer-port 传 SHOTS_VITE_PORT / SHOTS_WRITER_PORT；本地手跑给默认 5288 / 5180
os.environ.setdefault("SHOTS_VITE", "http://localhost:" + os.environ.get("SHOTS_VITE_PORT", "5288"))
os.environ.setdefault("SHOTS_WRITER", "http://127.0.0.1:" + os.environ.get("SHOTS_WRITER_PORT", "5180"))

from playwright.sync_api import sync_playwright
from _stage import click_part, paint_url

ROOT = os.environ.get("SHOTS_PROJECT", "E:/github/animation-pipeline/projects/_m0check")
if not pathlib.Path(ROOT).is_absolute():
    ROOT = str(REPO / ROOT)

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def proto_points():
    p = pathlib.Path(ROOT) / "prototypes" / "arm" / "proto.json"
    return json.loads(p.read_text(encoding="utf-8"))


def part_tension(proto):
    for part in proto["parts"]:
        if part["id"] == "upperArm":
            return part["paint"].get("tension")
    return None


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))

    page.goto(paint_url(ROOT, proto="arm"))
    page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=15000)
    page.wait_for_timeout(1500)

    writes = []
    page.on("request", lambda r: writes.append(r.url) if r.method == "POST" and "/op" in r.url else None)

    click_part(page, "upperArm")
    page.wait_for_timeout(300)

    slider = page.locator('[data-testid=part-tension]')
    check("平滑滑块存在", slider.count() == 1)

    writes.clear()
    # 12 步 input（真拖滑块，逐步）：只预览，不落盘
    # 滑块是 UI 控件（非画布），起手/落点都从滑块盒派生相对量，不写死像素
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

    t_after = part_tension(proto_points())
    check("落盘 tension 已写（拖到近满 → 1.4~1.6）", t_after is not None and 1.4 < t_after < 1.6, f"tension={t_after}")

    # 撤销只退一层：点一次撤销，tension 回到未改
    page.click('[data-testid=paint-undo]') if page.locator('[data-testid=paint-undo]').count() else None
    page.wait_for_timeout(600)
    t_undo = part_tension(proto_points())
    check("撤销一层即回原值（无 12 层堆叠）", t_undo is None or abs((t_undo or 0) - 0) < 0.02, f"tension={t_undo}")

    print("page errors:", errors[:5])
    browser.close()

failed = [i for i, ok in enumerate(results) if not ok]
print(f"\n=== {len(results) - len(failed)}/{len(results)} 条通过 ===")
raise SystemExit(1 if failed else 0)
