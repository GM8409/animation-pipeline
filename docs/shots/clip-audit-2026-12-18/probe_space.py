"""小探针：空格播放是否被焦点（最近点过的按钮）吃掉。"""
import sys
from urllib.parse import quote
from playwright.sync_api import sync_playwright

root = sys.argv[1]
url = "http://localhost:5199/host/paint/index.html?root={}&writer={}".format(quote(root, safe=""), "http://127.0.0.1:5181")

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    page = b.new_context(viewport={"width": 1280, "height": 720}).new_page()
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_timeout(1000)
    page.locator("nav.anim-tabs button", has_text="剪辑").click()
    page.wait_for_timeout(400)

    def state(tag):
        t = page.locator(".clip-toolbar-time").inner_text()
        btn = page.locator(".clip-toolbar .clip-btn").first.inner_text()
        tagnow = page.evaluate("() => { const e = document.activeElement; return e ? (e.tagName + ':' + (e.innerText || '').trim().slice(0, 12)) : 'none'; }")
        print(tag, "| time:", t.strip(), "| btn:", btn.strip(), "| active:", tagnow)

    page.locator("nav.anim-tabs button", has_text="剪辑").click()
    state("after clicking 剪辑 tab btn")
    page.keyboard.press("Space")
    page.wait_for_timeout(350)
    state("after Space (focus on tab btn)")

    st = page.locator('[data-testid="clip-stage"]').bounding_box()
    page.mouse.click(st["x"] + 40, st["y"] + 40)
    state("after clicking stage blank")
    page.keyboard.press("Space")
    page.wait_for_timeout(350)
    state("after Space (focus body)")
    page.keyboard.press("Space")
    page.wait_for_timeout(200)
    b.close()