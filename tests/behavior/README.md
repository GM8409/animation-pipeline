# 行为测试（绘画台）

不是单测，是**一组行为一条用例**；照 draw `tests/`（pytest + playwright + `window.DRAWLAB` 控制面）那一套搬过来的。

## 三条硬规则

1. **不点 UI 造状态。** 创建 / 加骨 / 绑定用 `tests/behavior/paint_scene.py` 的辅助函数（内部只调 `window.PAINTLAB`，dev-only，仿 draw 的 `DRAWLAB`）；纯 UI 可达性由 `test_paint_ui_bone_bind.py` 与 `test_paint_create_new_proto.py` 单独用真实点击 / 拖框确认。点 UI 的脚本一改布局就全要重调，而且"点不到"会被误判成"功能坏了"。
2. **一组行为一条用例。** 比如「创建矩形」这一组要一次断言：待定实例建出来 → 创建坞自己开着 → 新件自动选中 → 完成落盘（**读服务端 `proto.json`**，不只读页面状态）→ 盒等于拖出来的那块 → 视角没被重排。七条不能拆成七个步骤。
3. **行为不对就改行为，不是改测试。** 例：断言"创建后创建坞必须开着"失败 → 改的是 `dock-events` 的 `createPending` 分支，**不是**在测试里补一步"打开创建坞"。

## 怎么跑

```
E:/miniconda3/python.exe -m pytest tests/behavior -q
```

夹具（`conftest.py`）：

- **现场生成**：`writer` 在 pytest 临时目录写出最小空白工程（`project.json` + `prototypes/blank/proto.json`，0 骨 0 部件），起一份独立 writer（随机端口）。**不再拷贝 `projects/_m5check`**（那份正式工程会被手测改脏，不能当夹具）。每条用例开始前恢复为干净空白工程。
- `vite`：5199 上有一份就用它；没有就自己起（必须 `--host`，否则只监听 `::1`）。
- `app`：每条用例一张新 page（1440×900，用户窗口约 1454 CSS 宽），收 console error / pageerror；URL 带 `?root=<临时工程>&writer=<临时 writer>&proto=blank`。

只读工具（`conftest.py`）：`state(page)`、`parts(page)`、`view(page)`、`edit_view(page)`、`disk(writer, kind="blank")`、`disk_part(writer, part_id, kind="blank")`。

## 场景生成辅助（`paint_scene.py`，agent 工具级 create）

只描述"要什么状态"，不播放鼠标事件、不猜坐标；与 UI 共用 `PAINTLAB` / `bones.editResult` 同一条写盘链：

| 函数 | 作用 |
|---|---|
| `new_proto(page)` | 新建空白原型并选中（同素材栏「＋」），返回新 kind |
| `open_proto(page, kind)` | 切到指定素材 |
| `create_instance(page, kind="rect", pts=None, proto=None)` | 按规格创建（rect/circle/line/poly，默认 120×80 矩形）→ 等待定件 → 提交落盘，返回 part id |
| `add_bone_chain(page, count=2, root_len=None)` | 对象态加一条骨链（根 + 子骨），返回骨 id 列表（已落盘） |
| `relations_of(page, part_id)` | 读实例骨关系：`{bone: 基准骨, binds: [全部绑定骨]}` |
| `bind(page, part_id, bone_id)` | 追加绑定（同链多骨累积，跨链拒绝；几何保持），等关系生效 |
| `build_fixture(page, instances=..., bones=..., binds=...)` | 组合：新建原型 + N 个实例 + M 节骨链 + 若干绑定 |

`window.PAINTLAB`（`host/paint/paint-lab.ts`，仅 dev）本轮补齐：`newProto()`、`open(kind)`、`bones()`（骨结构 + 静息世界骨段）、`editBone(change)`、`addRoot()`、`addChild(parentId, len?)`、`parts()` 每项带 `bone`（基准骨）与 `binds`（全部关系）；`bind` / `unbind` 返回 `Promise<boolean>`（等写盘结果）。`create` 仍是「待定件返回 id → 等 pending 上屏 → `commit()`」两步，辅助函数封装好。

## 用例清单

| 文件 | 用例 | 行为（一组） |
|---|---|---|
| `test_paint_ui_bone_bind.py` | `test_ui_only_new_proto_bones_and_multi_bind` | **纯 UI 点击**可达性：新建 proto → 创建坞点矩形拖框 → 完成 → 骨架编辑添加根骨 + 子骨 → 完成 → 画布点选实例 → 点「绑定」点根骨 → **不解绑直接点第二根骨节**，检查关系变成两条（`bone` 仍为第一根、`binds=[bone1,bone2]`），世界中心不动 |
| `test_paint_create_new_proto.py` | `test_create_rect_after_new_proto` | 真实 UI 新建 proto → 拖 180×120 矩形 → 完成落盘，盒比例 / 尺寸对 |
| `test_paint_bone_relations.py` | `test_helper_creates_instance_and_bone_chain` | 辅助函数造实例 + 两节骨链，页面快照与服务端 `proto.json` 一致 |
| | `test_bind_first_then_second_accumulates_two_relations` | 先绑根骨再绑第二根骨节：两条关系都在，盘上 `bone` 仍为根骨、`binds=[root,second]`，世界中心 / 四角一格不动 |
| | `test_bind_second_then_root_also_keeps_both_relations` | 反向顺序同样保留两条关系与基准骨 |
| | `test_cross_branch_sibling_bind_is_rejected` | 兄弟分支骨混绑被拒，已有关系与服务端数据不动 |
| | `test_object_fit_includes_whole_bone_chain` | 对象态 fit 纳入骨架：两节骨链两端都在画布视口内 |
| `test_paint_flow.py` | `test_create_rect` / `test_create_dock_flow` / `test_edit_fit_only_on_fresh_entry` / `test_solid_preview` | 创建矩形、创建坞三步、首进编辑 fit / 带草稿恢复视角、实色预览 |
| `test_paint_create_points.py` | 3 条 | 待定矩形 / 圆形顶点随选项重建；对象态不画编辑点 |
| `test_paint_writes.py` | 4 条 | 滑块预览不写盘 / 松手恰好写 1 次 / 失焦不补写；`WriteWatch` 自检（空白工程现场造件再选） |

## 废弃的旧测试 → `legacy/`（2026-12-17）

依赖 `_m5check` 预置夹具（`card/bind/scope/text/...`）或旧 UI 结构的整套行为测试已移到 `tests/behavior/legacy/`，由根目录 `pytest.ini` 的 `norecursedirs = legacy ...` 排除，不随正式套件运行；清单与原因见 `legacy/README.md`。需要其中某条行为时，用 `paint_scene.py` 辅助函数重写到 `tests/behavior/` 顶层。

之前删掉的 5 个 happy-dom 前端行为单测（`paint.test.tsx` / `paint-history.test.tsx` / `paint-subdivide.test.tsx` / `paint-bind.test.tsx` / `rail.test.tsx`）仍按旧记录不恢复；逻辑纯函数单测保留在 `tests/host/paint-*.test.ts`。

## 失败时的排查口径

- 断言「面板开着」失败 → 看 `docks/dock-events.ts` 的状态机，不要怀疑测试。
- 断言「服务端读得到」失败 → 看 writer 日志与临时工程目录里的 `proto.json`，不要加 `sleep`。
- 断言「盒等于拖出来的那块」失败 → 看 `usePaintScene` 的 fit 重算时机（fit 只在没 fit 或画布尺寸变时算）。