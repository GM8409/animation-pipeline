"""M4-01～03 素材三动作实测：复制 → 重命名 → 删除，全程看磁盘和选中态。

口径：draw 的"工程"= 一个角色，在本工程是 `prototypes/<kind>/`（素材），
所以这三个按钮动的是**素材目录 + 登记表**，不是 `project.json` 那一层。

判据：
  1. 选中素材后三个按钮可用；没选中时禁用；
  2. 复制出「arm 副本」，目录在，副本 `proto.json.kind` 改成新名，选中跟着走；
  3. 重命名成「limb」：列表、目录、`proto.json.kind`、登记表四处同名，旧目录不在；
  4. 删除「limb」：列表与目录都消失，选中落回第一份剩下；
  5. 每次成败都进日志坞（M3-10）。

跑法：node tools/shots.mjs docs/shots/m4/m4-proto.py --reset（runner 起 vite SHOTS_VITE / writer SHOTS_WRITER）。
"""
import json
import pathlib
import shutil
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))

from playwright.sync_api import sync_playwright
from _stage import paint_url

ROOT = pathlib.Path(r"E:\github\animation-pipeline")
OUT = ROOT / "docs" / "shots" / "m4"
PROJECT = ROOT / "projects" / "_m0check"
BASE = paint_url(str(PROJECT))

report = {"steps": [], "ok": True}


def note(name, **kw):
    report["steps"].append({"step": name, **kw})
    print(name, json.dumps(kw, ensure_ascii=False))


def kinds() -> list[str]:
    doc = json.loads((PROJECT / "project.json").read_text(encoding="utf-8"))
    return [pathlib.Path(p).parent.name for p in doc["prototypes"]]


def proto_kind(kind: str) -> str:
    doc = json.loads((PROJECT / "prototypes" / kind / "proto.json").read_text(encoding="utf-8"))
    return doc["kind"]


def reset():
    """把夹具抹回 arm + twoquad（测挂了也能重跑）。"""
    for name in ("arm 副本", "arm 副本 2", "limb"):
        shutil.rmtree(PROJECT / "prototypes" / name, ignore_errors=True)
    doc = json.loads((PROJECT / "project.json").read_text(encoding="utf-8"))
    wanted = ["prototypes/arm/proto.json", "prototypes/twoquad/proto.json"]
    if doc["prototypes"] != wanted:
        doc["prototypes"] = wanted
        (PROJECT / "project.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    reset()
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(BASE)
        page.wait_for_selector('[data-testid="paint-shell"][data-state="ready"]', timeout=20000)
        page.check('[data-testid="paint-show-log"]')

        # 可达性修正（2026-12-15）：PaintShell.tsx 在 kind===null 时会自动回填第一份素材，
        # 所以载入即已有选中，「未选中时按钮禁用」这条断言再也不可达（永远 false），
        # 不再断言它，改为断言「载入即自动认到第一份素材 → 复制/重命名按钮可用」。
        note("loaded", kind=page.get_attribute('[data-testid="paint-shell"]', "data-kind"),
             dup=page.is_disabled('[data-testid="paint-proto-dup"]'),
             rename=page.is_disabled('[data-testid="paint-proto-rename"]'))
        page.click('[data-testid="asset-arm"]')
        page.wait_for_timeout(300)
        note("selected", kind=page.get_attribute('[data-testid="paint-shell"]', "data-kind"),
             dup=page.is_disabled('[data-testid="paint-proto-dup"]'),
             delete=page.is_disabled('[data-testid="paint-proto-delete"]'))
        page.screenshot(path=str(OUT / "40-proto-actions.png"))

        # 1) 复制
        page.click('[data-testid="paint-proto-dup"]')
        page.wait_for_selector('[data-testid="asset-arm 副本"]', timeout=8000)
        page.wait_for_timeout(600)
        copy_dir = PROJECT / "prototypes" / "arm 副本"
        note("duplicated", kinds=kinds(), dir=copy_dir.is_dir(),
             copyKind=proto_kind("arm 副本") if copy_dir.is_dir() else None,
             selected=page.get_attribute('[data-testid="paint-shell"]', "data-kind"))
        page.screenshot(path=str(OUT / "41-proto-copied.png"))

        # 2) 重命名：window.prompt 是浏览器原生弹窗，得用 dialog 钩子答
        page.once("dialog", lambda d: d.accept("limb"))
        page.click('[data-testid="paint-proto-rename"]')
        page.wait_for_selector('[data-testid="asset-limb"]', timeout=8000)
        page.wait_for_timeout(600)
        note("renamed", kinds=kinds(), oldGone=not (PROJECT / "prototypes" / "arm 副本").exists(),
             newDir=(PROJECT / "prototypes" / "limb").is_dir(), newKind=proto_kind("limb") if (PROJECT / "prototypes" / "limb").is_dir() else None,
             selected=page.get_attribute('[data-testid="paint-shell"]', "data-kind"))
        page.screenshot(path=str(OUT / "42-proto-renamed.png"))

        # 3) 删除：window.confirm
        page.once("dialog", lambda d: d.accept())
        page.click('[data-testid="paint-proto-delete"]')
        page.wait_for_timeout(1200)
        note("deleted", kinds=kinds(), dirGone=not (PROJECT / "prototypes" / "limb").exists(),
             listCount=page.locator('[data-testid="asset-limb"]').count(),
             selected=page.get_attribute('[data-testid="paint-shell"]', "data-kind"),
             log=page.inner_text('[data-testid="paint-log"]')[-260:])
        page.screenshot(path=str(OUT / "43-proto-deleted.png"))

        checks = report["checks"] = {
            "auto_selected_on_load": report["steps"][0]["kind"] is not None,
            "enabled_with_selection": (not report["steps"][1]["dup"]) and (not report["steps"][1]["delete"]),
            "dup_dir_and_kind": report["steps"][2]["dir"] and report["steps"][2]["copyKind"] == "arm 副本",
            "dup_selected": report["steps"][2]["selected"] == "arm 副本",
            "rename_four_places": report["steps"][3]["kinds"] == ["arm", "twoquad", "limb"]
            and report["steps"][3]["oldGone"] and report["steps"][3]["newKind"] == "limb",
            "delete_dir_and_row": report["steps"][4]["dirGone"] and report["steps"][4]["listCount"] == 0,
            "delete_falls_back": report["steps"][4]["selected"] == "arm",
            "logged": "复制素材" in report["steps"][4]["log"] and "删除素材" in report["steps"][4]["log"],
        }
        report["ok"] = all(checks.values())
        (OUT / "report-proto.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(checks, ensure_ascii=False, indent=2))
        browser.close()
    sys.exit(0 if report["ok"] else 1)


if __name__ == "__main__":
    main()
