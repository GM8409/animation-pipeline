"""剪辑页手测 10：姿态坞的逐帧（帧步进 / 此刻覆盖谁 / 空档带回角度 / 沿用上一块）。

盯的是"逐帧调动作"这条路真的能走通，而不是只有个角度输入框：
  1. 此刻没有块时按钮说"写入会新建"，写完磁盘上真多一条 `pose:<骨>`；
  2. 再次写入是**覆盖**同一块（块数不变），不是又新建一条；
  3. 帧步进一次 ≈ 1/30s，仍在块内时输入框带出当前角度；
  4. 走出块后"此刻无块"，但框里仍是最后一块的角度（不回落 0）——否则会写出一个 0° 的块；
  5. "沿用上一块"把角度填回来（不改播放头）。

前提：5199 vite、5180 writer 活着；`projects/_m5check` 已从 demo 复位。
这套只写一条 pose 块，结束前用"复位本段姿态"删掉，可与其他套互不干扰。
"""
import json
import pathlib
from urllib.parse import quote

REPO = pathlib.Path(__file__).resolve().parents[2]
PROJ = REPO / "projects" / "_m5check"
URL = "http://localhost:5199/host/app/index.html?root=%s&writer=http://127.0.0.1:5180" % quote(str(PROJ), safe="")

from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  {detail}" if detail else ""))


def pose_blocks(clip_id, instance, bone):
    with open(PROJ / "clips" / f"{clip_id}.json", encoding="utf-8") as f:
        clip = json.load(f)
    return [b for b in clip["behaviors"] if b["id"] == instance and b["action"] == f"pose:{bone}"]


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('[data-testid="segment-list"]', timeout=20000)
    page.wait_for_timeout(500)

    # 侧栏切「图层（本段）」，选中例子里的卡片 A，再点它的 root 骨
    page.locator('[data-testid="rail-layers"]').click()
    page.wait_for_timeout(400)
    page.locator('[data-testid="instance-A"]').first.click()
    page.wait_for_timeout(400)
    page.wait_for_selector('[data-testid="pose-channels"]', timeout=5000)
    page.locator('[data-testid="pose-channel-root"]').click()
    page.wait_for_timeout(200)

    here = page.locator('[data-testid="pose-here"]')
    deg = page.locator('[data-testid="pose-deg"]')
    check("一开始此刻没有块", "此刻无块" in here.inner_text(), here.inner_text())
    check("没块时「沿用上一块」禁用", page.locator('[data-testid="pose-reuse"]').is_disabled())

    page.locator('[data-testid="pose-write"]').click()
    page.wait_for_timeout(1500)
    blocks = pose_blocks("intro", "A", "root")
    check("写盘：intro 多了一条 pose:root", len(blocks) == 1, json.dumps(blocks, ensure_ascii=False))
    check("按钮变成「改写 <bid>」", "改写" in page.locator('[data-testid="pose-write"]').inner_text())

    deg.click()
    page.keyboard.press("Control+A")
    page.keyboard.type("30")
    page.locator('[data-testid="pose-write"]').click()
    page.wait_for_timeout(1500)
    blocks = pose_blocks("intro", "A", "root")
    check("再写一次是覆盖，不是新增", len(blocks) == 1, str(len(blocks)))
    check("角度落盘是 30", blocks[0]["params"]["deg"] == 30, json.dumps(blocks[0]["params"], ensure_ascii=False))

    for _ in range(3):
        page.locator('[data-testid="pose-next-frame"]').click()
        page.wait_for_timeout(150)
    check("按 3 帧走到 100ms", "100ms" in here.inner_text(), here.inner_text())
    check("仍在块内", "此刻覆盖" in here.inner_text(), here.inner_text())
    check("框里带出当前角度 30", deg.input_value() == "30", deg.input_value())

    for _ in range(10):
        page.locator('[data-testid="pose-next-frame"]').click()
        page.wait_for_timeout(120)
    check("走出块后此刻无块", "此刻无块" in here.inner_text(), here.inner_text())
    check("空档里框里仍是 30（不回落 0）", deg.input_value() == "30", deg.input_value())

    deg.click()
    page.keyboard.press("Control+A")
    page.keyboard.type("45")
    page.wait_for_timeout(150)
    reuse = page.locator('[data-testid="pose-reuse"]')
    check("改了角度后「沿用」可用", not reuse.is_disabled())
    reuse.click()
    page.wait_for_timeout(150)
    check("沿用把角度带回 30", deg.input_value() == "30", deg.input_value())

    page.locator('[data-testid="pose-clear"]').click()
    page.wait_for_timeout(1500)
    check("复位后本段没有 pose 块", pose_blocks("intro", "A", "root") == [])
    check("无页面报错", not errors, str(errors[:3]))
    browser.close()

bad = [r for r in results if not r[0]]
print("\n结果：", "全绿" if not bad else f"{len(bad)} 条红")
raise SystemExit(1 if bad else 0)