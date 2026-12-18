# 绘画台骨骼 / 作用域 / 权重叠层渲染规则（对照 draw 核实）

日期：2026-12-16
范围：`host/paint/canvas/` 下骨架绘制、编辑 · 骨作用域、实例可见范围与压暗、归点笔刷叠层。
只读参考：`E:\github\anim\apps\paint\src\`（`view/render.js`、`modePolicy.js`、`modes.js`），未改动。

## 1. 问题结论

上一版编辑 · 骨链路在 `weight !== null` 时直接走权重叠层，把**非选中骨**压到 `globalAlpha 0.12` 橙色，
而且没有编辑 · 骨作用域：其它骨树只被压淡、没有隐藏，未绑定部件也照常画出。

对照 draw 核实后拆成三件事，分别落在不同开关上：

- **骨架透明度**：只有归点笔刷真激活（`weightBrush`）才压暗非选中骨；普通编辑 · 骨骨架保持不透明。
- **作用域**：编辑 · 骨只画选中骨所在整棵树（上溯根 + 全部后代），其它骨树骨架与部件不画、也点不到。
- **权重叠层**：归点圆点 / 缓冲 / 前置轮廓独立于笔刷激活；激活后才叠预览圈、hover 圈、刷圈并压暗骨架。

## 2. draw 源码依据

| 规则 | draw 位置 |
| --- | --- |
| 骨架覆盖层只在对象态 / 骨架态 / 编辑 · 骨绘制，编辑点/线/面整支跳过 | `render.js:716-719`（`drawSkeletonOverlay`） |
| 编辑 · 骨作用域：`editBoneScopeIds()` 锁定整棵树，骨架按树过滤 | `render.js:723-726`；`modePolicy.js:56-88` |
| 笔刷压暗口径：`brushView = edit+bone+weightBrush`，非选中骨 `alpha 0.12` | `render.js:729-730, 802-803` |
| 对象态无选中骨时骨架 `alpha 0.72`，选中后恢复实色 | `render.js:732-733` |
| 骨段配色：选中 `#ffce6e`，非选中 `#f08a5d`；深色描边 `rgba(12,15,20,.55)`；关节填充 `#efe6d2` / 选中 `#ffce6e` | `render.js:816-829, 869-883` |
| 父→子挂接虚线、绑定虚线（非 brushView 才画） | `render.js:738-759, 761-792` |
| 实例作用域：`spaceScope` → 编辑·骨 `tree`、编辑点线面 `active`、骨架 `bound`、对象 `all` | `modePolicy.js:98-115` |
| 树作用域内部件：`boundToBones(shape, scopeIds)`；作用域空则退回 `boundShape`（绑定件可见） | `modePolicy.js:90-96, 109-112` |
| 实例压暗：实色预览 `1`；骨架态 / 编辑·骨 `0.34`；编辑点线面当前件 `0.6` 其余 `0.18`；对象选中 `1` 其余 `0.5` | `modePolicy.js:130-151` |
| 命中候选只取 `shapeInSpace` 通过的部件（作用域外点不到） | `modePolicy.js:153-169` |
| 归点叠层在编辑·骨 / 骨架姿态都执行；点状态只列作用域内可写部件 | `render.js:1215-1338` |

## 3. 各模式渲染规则对照表

| 模式 | 骨画否 | 选中骨 | 非选中骨 | 骨架透明度 | 骨架可见范围 | 实例可见范围 | 实例压暗 | 权重叠层 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 对象态（实例态） | 画 | 琥珀 `#ffd166`（pipeline 绿板同色） | 绿 `#39d98a` | 无选中骨 `0.72`；选中实色 | 全骨架 | 全部部件 | 选中 `1`，其余 `0.5` | 不画 |
| 编辑 · 点 / 线 / 面 | 不画（骨架覆盖层早退） | — | — | — | — | 当前层当前件 | 当前件 `0.6`，其余 `0.18` | 不画 |
| 编辑 · 骨 | 画 | 琥珀 `#ffd166` | 绿 `#39d98a`，**不透明** | 常态实色；笔刷激活后非选中 `0.12` | **选中骨所在整棵树**，其它树隐藏 | 仅绑到作用域骨树的部件；未绑定 / 其它树隐藏 | 常态 `0.34`；实色预览 `1` | 缓冲 / 前置轮廓 / 归点圆点常态即画；笔刷激活才叠预览 / hover / 刷圈并压暗骨架 |
| 骨架态（结构） | 画 | 琥珀 | 绿 | 实色 | 全骨架 | 仅绑定件 | `0.34` | 缓冲 / 前置轮廓（不叠点状态） |
| 骨架态（姿态） | 画 | 琥珀 | 绿 | 实色 | 全骨架 | 仅绑定件 | `0.34` | 缓冲 / 前置轮廓（不叠点状态） |
| 骨架隐藏（眼睛关） | 不画 | — | — | — | — | — | — | 不画 |

### 作用域口径（编辑 · 骨）

- 选中骨集合：多选优先，否则当前选中骨。
- 树展开：沿 `parent` 上溯到根，再把该根全部后代纳入（复用 `runtime/interpreters/fig-rig.ts` 的 `boneScopeOf`）。
- 作用域为空（没选中骨）时按 draw 口径不限制：骨架全画、绑定件可见。
- 命中：骨段与部件盒都从本帧已过滤的集合进 `sticksRef` / `partsRef`，作用域外天然点不到。
- 权重点状态 / 前置轮廓同样只列作用域内部件。

## 4. pipeline 实现落点

| 文件 | 改动 |
| --- | --- |
| `host/paint/canvas/paint-scope.ts` | 新增：`editBoneScopeIds`（树展开）、`partBoundBones`、`partInScope`（树作用域部件过滤） |
| `host/paint/canvas/paint-canvas-scene.ts` | 算作用域集合；骨架段、部件盒、绘制部件按作用域过滤；编辑·骨实例压暗 `0.34`；把作用域部件 id 传给叠层 |
| `host/paint/canvas/paint-canvas-draw.ts` | 拆分支：编辑·骨常态画不透明骨架 + 缓冲 / 轮廓 / 点状态；只有 `weight.active` 才压暗非选中骨；姿态态只画缓冲 / 轮廓 |
| `host/paint/canvas/paint-overlay.ts` | `drawSticks` 加 `dimOthers` 开关；补深色描边打底与两端关节；常态不走 `0.12` |
| `host/paint/canvas/paint-weight-overlay.ts` | 叠层部件按 `visiblePartIds` 作用域过滤（点状态 / 前置轮廓） |
| `host/paint/paint-lab.ts` + `PaintShell.tsx` | 实测钩子补 `weightActive` 状态与 `weightToggle()`（测试区分激活 / 未激活） |

## 5. 与 draw 的保留差异（不降级语义）

- **骨色板**：draw 非选中骨是橙 `#f08a5d`；pipeline 沿用既有绿骨板 `#39d98a`（选中仍琥珀 `#ffd166`）。
  透明度、作用域、选中高亮均按 draw；色板差异只影响色相，不影响可辨识性。
- **父子 / 绑定虚线、骨段箭头、绑定光晕**：pipeline 本版未搬（draw `render.js:738-792, 806-815, 831-851`）；
  骨架已补深色描边打底与两端关节，保证压在任何图形上可辨。后续如需逐条补齐另起任务。
- **作用域快照**：draw 在进入编辑·骨时用 `state.editBoneIds` 锁定；pipeline 按当前选中骨动态推导树展开，
  展开口径一致（上溯根 + 后代），不持久化进入快照。
- **姿态幽灵线**：draw 在姿态阶段叠静息骨架虚线；pipeline 未搬。
- **骨架态部件范围**：draw `modePolicy.spaceScope` 骨架态为 `bound`，只显绑定件；pipeline 实例层在作用域集为空时全显（沿用既有行为，本次改动只作用于编辑·骨）。骨架态部件范围对齐留作后续，不在本次渲染修复内。

## 6. 测试覆盖

新增 `tests/behavior/test_paint_bone_render.py`，跑在专用 `scope` 原型（`projects/_m5check/prototypes/scope/proto.json`）：
两棵骨树 A（`a0→a1`）/ B（`b0→b1`），`partBound` 绑 `a0`、`partLoose` 未绑骨。

1. `test_edit_bone_scope_only_tree_and_opaque`：作用域骨架集合 = 选中树；其它树骨段不暴露；
   选中骨琥珀、同树非选中骨绿骨实色；作用域内绑定部件可见、未绑定部件隐藏。
2. `test_weight_inactive_keeps_skeleton_opaque`：未激活不走 `0.12` 压暗；激活后非选中骨压暗；退出恢复。
3. `test_object_and_skeleton_regression`：实例态 / 骨架态骨可见回归。

`PAINTLAB` 补了 `selectBone(id)` 实测入口（与 `select(part)` 同一条选择链，不点画布），供用例直接选中骨进编辑 · 骨。

## 7. 遗留风险（不属于本次渲染改动）

- 夹具 `projects/_m5check/prototypes/card/proto.json` 几何与可选字段被写脏：`bone2` 局部偏移落到约 `-1224,-356`、`part1` 丢 `rot`/`tension`/`alpha`/`stroke`、部件盒与点集写到世界远端；`proto.json.bak` 同样脏。
  定向跑（`test_paint_bone_render.py` + `test_paint_bone_select.py` + `test_paint_edit.py`）共 14 条：本次新增 3 条全绿；存量 4 条卡在夹具数据 / 序列化链路，不在本次渲染链路：
  - `test_paint_bone_select.py::test_object_delete_child_bone_deletes_whole_tree`：`_bring_into_view` 送不回视野（骨 / 部件盒分处远端）。
  - `test_paint_bone_select.py::test_bone_pick_enters_bone_edit`：进编辑后骨架回 fit、骨出屏，探针 `on=0`（同上几何问题）。
  - `test_paint_bone_select.py::test_edit_disabled_when_skeleton_hidden`：`_bring_into_view` 失败。
  - `test_paint_edit.py::test_edit_shows_points_after_select`：`part1` 缺 `rot`，世界坐标相对原始点集位移 `moved=0`。
- 序列化 / 绑定逻辑（`runtime/interpreters/fig-struct.ts` 等）按约束未动；夹具几何恢复需在下一批随序列化问题一起处理。
