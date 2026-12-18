# 绘画台 dock × draw 交互对照 todo

来源真源：`E:\github\anim\apps\paint\web\index.html`（16 张 dock 的 DOM）、`src\modes.js`（态切换与自动开合）、`src\dockRegistry.js`（显隐/互斥/模式联动）、`src\ui\*.js`、`src\interact\*.js`、各功能模块；pipeline 侧对照 `host\paint\`。
原则：不只比控件多少，按 draw 的「状态 → 出现哪些面板 → 面板上有什么 → 操作后怎么变 → 怎么落盘/撤销」逐项核对。

## 0. draw 状态 × dock 基线

### 状态

- `object`：对象态。
- `edit · point / edge / face`：几何实例的点 / 线 / 面编辑。
- `edit · bone`：骨架结构编辑（含归点笔刷）。
- `edit · paint`：手绘实例的编辑态（继续用笔刷作画）。
- `skeleton · tree`：骨架态「骨架树」页签。
- `skeleton · pose`：骨架态「姿态」页签。

### 自动开合矩阵（draw 真源）

| 进入状态 | 自动打开 | 自动关闭 | 备注 |
|---|---|---|---|
| 启动 / 对象态 | `shape` | 所有编辑/骨架/创建/手绘面板 | 点选实例后 `openDock('shape')`；`shape` 与 `selection` 互斥 |
| `edit · point` | `edit-point` | `create` `shape` `pose` `rigtree` `weight` `rig` | 切子态时关闭 `rig`/`weight` |
| `edit · edge` | `edit-edge` | 同上 | 边工具/双击边可主动 `openDock('edit-edge')` |
| `edit · face` | `edit-face` | 同上 | 面工具可主动 `openDock('edit-face')` |
| `edit · bone` | `rig` | `create` `shape` `brush` `edit-*` `pose` `rigtree` | 多选骨且无实例选中时 `rig` 让位给 `selection`；单骨回到 `rig` |
| `edit · paint` | `brush` | `create` `shape` `edit-*` | 手绘实例编辑态只认笔刷 |
| `skeleton · tree` | `rigtree` | `weight` | `openDock('rigtree')` 在骨架态切 `skTab=tree` |
| `skeleton · pose` | `pose` | `create` `shape` `brush` `field` `weight` `rig` `edit-*` | `openDock('pose')` 在骨架态切 `skTab=pose` |
| 切回 `object` | `shape` | `edit-*` `rigtree` `rig` `pose` `weight` | 清空姿态/绑定拾取/权重笔刷等瞬时态 |

### 全局规则（draw `dockRegistry.js` / `modes.js`）

- **互斥组 `tool`**：`layer` `shape` `edit-point` `edit-edge` `edit-face` `field` `create` `brush` `rigtree` `rig` `pose` `weight`；打开其中一个自动关闭同组其它面板。
- **不互斥**：`ref` `selection` `view` `log`（例外：`shape` 与 `selection` 手工互斥，打开一个隐藏另一个）。
- 被顶掉的 `brush` 自动结束手绘并退回 `select`；被顶掉的 `field` 关闭引力场；被顶掉的 `weight` 关闭归点笔刷。
- 关闭 `weight` / `rig` 会退出归点笔刷；`weight` 关闭后按选中骨数量回到 `selection`（多骨）或 `rig`（单骨）。
- 关闭 `field` 即关闭引力场；关闭 `create` 会取消待定件并退回 `select`；关闭 `brush` 时手绘实例退回对象态并打开 `shape`，几何编辑态恢复对应 `edit-*`。
- 打开 `rig` / `weight` 而尚未在 `edit · bone` 时，自动切入 `edit · bone`。
- 打开 `rigtree` / `pose` 而处于 `skeleton` 时，自动切到对应骨架页签。
- `setTool('create')` 打开 `create` 并同步创建面板；再点一次取消创建并关闭 `create`；`setTool('brush')` 打开 `brush`，再点一次退出并关闭。
- 从 `brush` 切回选择且处于几何编辑态时，重新打开对应 `edit-*`。
- 选中变化：对象态点实例打开 `shape`；编辑态点选实例/点/边/面切对应属性面板；多选实例打开 `selection` 并关 `shape`；编辑·骨多骨切 `selection`；右键菜单「视图」打开 `view` 菜单；工具栏引力场开关同步 `field` 面板；`layers`/`project` 流程会打开 `layer`。
- `view` 菜单的 checkbox 与 dock 显隐共用同一注册表（`syncViewMenu`），每次开合同步勾选。

### 16 张 dock 清单（逐张任务）

| # | draw dock | 中文 | 互斥组 | 任务 |
|---|---|---|---|---|
| 1 | `shape` | 实例属性 | tool | 对照字段/选择联动/写盘/绑定联动 |
| 2 | `edit-point` | 点属性 | tool | 对照单点多选/增删/坐标/拖动/撤销 |
| 3 | `edit-edge` | 线属性 | tool | 对照边选中/样式/细分/圆角/建面/融并 |
| 4 | `edit-face` | 面属性 | tool | 对照面选中/填充/两档删面/操作入口 |
| 5 | `field` | 引力场 | tool | 对照参数/多场/画布范围/开关联动 |
| 6 | `create` | 创建几何 | tool | 对照工具选项/拖框预览/提交/取消 |
| 7 | `brush` | 手绘笔刷 | tool | 对照笔刷/橡皮/参数/退出与恢复编辑 |
| 8 | `rigtree` | 骨架树 | tool | 对照 tree 页签/节点操作/选中高亮/改名 |
| 9 | `rig` | 骨架结构 | tool | 对照骨字段/父子/增删/绑定拾取/世界几何保持 |
| 10 | `pose` | 姿态 | tool | 对照页签/骨选中/角度/IK/重置/带动实例 |
| 11 | `weight` | 归点 | tool | 对照范围法/笔刷/增删权重/权重档/退出 |
| 12 | `selection` | 选中 | 无 | 对照多选汇总/操作/与 shape、rig 的互斥 |
| 13 | `ref` | 参考图 | 无 | 对照导入/变换/显隐/落盘 |
| 14 | `view` | 显示 / 视图 | 无 | 对照开关清单/态差异/菜单同步/默认值 |
| 15 | `log` | 日志 | 无 | 对照级别/格式/清空/自动滚动/触发点 |
| 16 | `layer` | 图层属性 | tool | 对照图层列表/属性/层与实例关系/增删 |

## 逐 dock 核对记录

已全部核对完成，最终报告见 `docs/reviews/2026-12-17-paint-dock-parity.md`（含每张 dock 的 draw 证据、pipeline 现状、P0/P1/P2 差异与修复建议）。

- [x] 1. shape（实例属性）
- [x] 2. edit-point（点属性）
- [x] 3. edit-edge（线属性）
- [x] 4. edit-face（面属性）
- [x] 5. field（引力场）
- [x] 6. create（创建几何）
- [x] 7. brush（手绘笔刷）
- [x] 8. rigtree（骨架树）
- [x] 9. rig（骨架结构）
- [x] 10. pose（姿态）
- [x] 11. weight（归点）
- [x] 12. selection（选中）
- [x] 13. ref（参考图）
- [x] 14. view（显示 / 视图）
- [x] 15. log（日志）
- [x] 16. layer（图层属性）

## 汇总与批次建议

P0（3 条）：edit-point 缺删除点按钮；selection 缺「绑定子骨 / 绑定父骨」relParent 拾取流；view「其他图层」开关无消费者。P1/P2 与修复批次见最终报告文末。