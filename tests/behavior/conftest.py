"""绘画台行为测试的夹具：口径照 draw `tests/conftest.py`。

- `writer`：**在 pytest 临时目录里现场生成一份干净工程**（不再拷 `projects/_m5check`——
  那份正式夹具会被手测写脏，依赖它的测试结果不稳定）。空工程只有 `prototypes/blank/proto.json`
  （空 fig 原型，0 骨 0 部件）；测试要完整场景时用 `paint_scene.py` 的辅助函数现场造。
- `vite`：5199 上有一份就用它；没有就自己起一份（必须 `--host`，否则只监听 `::1`）。
- `browser` / `app`：session 共用一个 chromium；每条用例开新 context（1440×900，
  用户窗口约 1454 CSS 宽），收集 console error 与 pageerror；每条用例前把工程恢复成空白原样。

跑法（在 `animation-pipeline` 根目录）：`E:/miniconda3/python.exe -m pytest tests/behavior -q`
"""
from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
VITE_PORT = 5199
VITE_URL = f"http://localhost:{VITE_PORT}"
BLANK_KIND = "blank"
BLANK_PROTO = {
    "kind": BLANK_KIND,
    "engine": "fig",
    "unit": 1,
    "bones": [],
    "parts": [],
    "layers": [{"id": "layer1", "name": "图层 1"}],
}


def _up(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=1) as res:
            return res.status < 500
    except Exception:
        return False


def _node() -> str:
    return shutil.which("node") or "node"


def _write_project(proj: Path) -> None:
    """把临时工程写成一份干净的空白工程（不读任何磁盘夹具文件）。"""
    proj.mkdir(parents=True, exist_ok=True)
    for child in list(proj.iterdir()):
        if child.is_dir():
            shutil.rmtree(child)
        else:
            child.unlink()
    proto_dir = proj / "prototypes" / BLANK_KIND
    proto_dir.mkdir(parents=True, exist_ok=True)
    project = {
        "version": 1,
        "id": "demo",
        "title": "demo · 行为测试现场生成",
        "clips": [],
        "output": {"w": 1920, "h": 1080},
        "framing": {"aspect": 16 / 9, "lock": True},
        "prototypes": [f"prototypes/{BLANK_KIND}/proto.json"],
    }
    (proj / "project.json").write_text(json.dumps(project, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (proto_dir / "proto.json").write_text(json.dumps(BLANK_PROTO, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _restore(proj: Path) -> None:
    """把临时工程目录恢复成现场生成的空白工程（writer 每次请求都重读盘）。"""
    _write_project(proj)


@pytest.fixture(scope="session")
def writer(tmp_path_factory):
    proj = tmp_path_factory.mktemp("behavior") / "_generated"
    _write_project(proj)
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    env = dict(os.environ, PORT=str(port))
    proc = subprocess.Popen(
        [_node(), str(ROOT / "writer" / "server.mjs"), "--project", str(proj)],
        cwd=str(ROOT), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    url = f"http://127.0.0.1:{port}"
    deadline = time.time() + 20
    while time.time() < deadline:
        if _up(url + "/scene"):
            break
        time.sleep(0.1)
    else:
        proc.kill()
        raise RuntimeError("writer 起不来")
    yield {"url": url, "root": proj}
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()


@pytest.fixture(scope="session")
def vite():
    page_url = VITE_URL + "/host/paint/index.html"
    if _up(page_url):
        yield VITE_URL
        return
    proc = subprocess.Popen(
        [_node(), str(ROOT / "node_modules" / "vite" / "bin" / "vite.js"), "--port", str(VITE_PORT), "--strictPort", "--host"],
        cwd=str(ROOT), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    deadline = time.time() + 30
    while time.time() < deadline:
        if _up(page_url):
            break
        time.sleep(0.2)
    else:
        proc.kill()
        raise RuntimeError("vite 起不来（5199 被占？）")
    yield VITE_URL
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        yield b
        b.close()


@pytest.fixture
def app(writer, vite, browser):
    """一条用例一张新 page：1440×900，工程是现场生成的空白拷贝。"""
    _restore(writer["root"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    errors: list[str] = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    query = urllib.parse.urlencode({"root": writer["root"].as_posix(), "writer": writer["url"], "proto": BLANK_KIND})
    # 外壳默认落在剪辑区；行为测试测绘画台，先用 localStorage 固定区域（与手点顶栏「绘画台」等效）。
    page.add_init_script("try { localStorage.setItem('anim.area', 'paint'); } catch (_) {}")
    page.goto(f"{vite}/host/paint/index.html?{query}", wait_until="load")
    page.wait_for_function("() => !!window.PAINTLAB", timeout=30000)
    page.wait_for_timeout(400)
    yield page, errors
    ctx.close()


@pytest.fixture
def clip_app(writer, vite, browser):
    """剪辑区行为测试：现场生成剪辑夹具（带骨素材 arm + 空素材 empty + 两段空片段），page 落在剪辑区并等 CLIPLAB。"""
    from clip_scene import write_clip_project

    write_clip_project(writer["root"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    errors: list[str] = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    query = urllib.parse.urlencode({"root": writer["root"].as_posix(), "writer": writer["url"]})
    page.add_init_script("try { localStorage.setItem('anim.area', 'clip'); } catch (_) {}")
    page.goto(f"{vite}/host/paint/index.html?{query}", wait_until="load")
    page.wait_for_function("() => !!window.CLIPLAB", timeout=30000)
    page.wait_for_function(
        "() => { const s = window.CLIPLAB.state(); return s.clipId === 'intro' && !s.loading; }", timeout=30000
    )
    page.wait_for_timeout(300)
    yield page, errors
    ctx.close()


# ── 用例用的小工具：只读状态 / 读服务端，不点 UI ──────────────────────


def state(page):
    return page.evaluate("() => window.PAINTLAB.state()")


def parts(page):
    return page.evaluate("() => window.PAINTLAB.parts()")


def view(page):
    return page.evaluate("() => window.__paintView")


def edit_view(page):
    """当前帧编辑态画布构成快照（`window.__paintEdit`）；非编辑态 / 没画出 = null。"""
    return page.evaluate("() => (window.__paintEdit ? window.__paintEdit() : null)")


def disk(writer, kind=BLANK_KIND):
    """服务端那份 proto：读临时工程目录里的 proto.json 原文（不只信页面状态）。"""
    path = writer["root"] / "prototypes" / kind / "proto.json"
    return json.loads(path.read_text(encoding="utf-8"))


def disk_part(writer, part_id, kind=BLANK_KIND):
    return next((p for p in disk(writer, kind).get("parts", []) if p.get("id") == part_id), None)


def wait_for(page, js: str, timeout: int = 5000):
    page.wait_for_function(js, timeout=timeout)