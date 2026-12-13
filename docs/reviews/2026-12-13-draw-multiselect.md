# draw 的对象多选：调查与落点

> 2026-12-13。用户问“多选状态有没有做”，结论：**没有**，我们只有单选（一个 `part` + 一根 `bone`）。本文记录 draw 的多选到底是什么、入口在哪、我们差多少、按什么顺序补。

## 0. 结论先说

- draw 的多选不是“多高亮几个”，而是**唯一选择集**：`{ shapes: ref[], bones: id[], active: ref }`，对象态、骨架态、绑定、批量操作全读它。
- 我们现在的 `part: string | null` / `bone: string | null` 是它的**退化版**；`paint-policy.ts` 里已经有 `input.selection.shapes + input.selection.bones` 的计数写法，但状态源头到不了 >1，等于“表建好了、没有数据”。
- 多选牵动的是：框选 / Shift 加减选 / 整组移动缩放旋转 / 选中坞（列表 + 移除 + 清空）/ 批量绑定 / 批量删 / 批量权重 / 组合与布尔。前五项是“选择状态”本身，后几项是建立在它上面的操作。

## 1. draw 的选择模型：`src/objsel.js`

唯一选择源，ref 只有两种：

```js
{ type: 'shape', layerId, shapeId }
{ type: 'bone', id }
```

- `state.objSel = { shapes: [], bones: [], active }`，`state.layerId / shapeId / boneId` 只是 `mirror()` 写出的派生投影，别的模块不得直接赋值。
- API：`replaceSelection`（点选，整组展开）、`toggleSelection`（Shift 切换）、`addSelection`（超级选择里 Shift 幂等追加）、`removeSelection`、`clearSelection`、`setBoneSelection`、`setActive`、`reconcileSelection`（删/撤销/载入后剔除失效引用）、`setLayerContext`（只切图层上下文，不动选择集）。
- 对象态选组合里任一成员会**展开整组**（`expandGroupRefs`，`objsel.js:105`）；编辑态仍按单实例进入。
- 每次变更 `mirror()` 发 `selectionVersion`，所有面板订阅它刷新，避免反向 import。

## 2. 多选是怎么进来的（对象态）

`src/interact/objectDrag.js` 的 `objectDown`（205-329）：

1. 群组手柄优先（`groupCornerAt`，选中 ≥2 才有外框）。
2. 点中骨段/关节：Shift → `toggleSelection(boneRef)`；多骨中按已选骨 → 保留整组 `beginRigMove`。
3. 点中实例：Shift → `toggleSelection(shapeRef)`；多选中按已选项 → `startGroupDrag(gmove)` 整组平移；否则单选进入单件 `move`。
4. 空白处：不按 Shift 先 `clearSelection()`；然后起 `objbox` 框选，Shift = 追加（`applyObjectBox`，186-204，命中条件是“实例任一角落在框内”）。

骨架 / 编辑骨架：`skeletonDrag.js:29-42` 支持 Shift 加减选骨，Shift 点击不触发拖骨。
姿态：拖拽仍只转命中的那根骨（`skeletonDrag.js:67-93`），多骨选择在姿态里只是选中集，不做批量 FK。

## 3. 多选解锁的拖拽能力

- 选中 ≥2：`groupBoxScreen` 给整组外框，8 个缩放手柄 + 1 个旋转手柄（`groupCornerAt`，`objectDrag.js:81`），走 `groupTransform` / `startGroupDrag`。
- 对象态只选骨：整张骨图的外框手柄（`rigHandleAt`，89-93），拖动整棵骨树。
- 多选中按已选项 → `gmove`，不是单选重选。

## 4. 选中坞（`web/index.html:603-680`）

多选时右侧切「选中」dock：

- 选中列表：`已选 N 项（N 实例 / N 骨）`，每行一个实例/骨，带「移除」。
- 骨架共同能力（有骨时）：影响半径（**多值**）、半径内计数、应用、显示缓冲区——一次给选中的每根骨按半径写权重。
- 活动操作：绑定 / 解绑 / 绑定子骨 / 绑定父骨 / 组合 / 解组 / 合并实例 / 布尔（trim、并、交等）/ 删除选中对象 / 清空选择。
- 说明：`多实例：可并合成一件、组合、解组、布尔或删除。`

## 5. 建立在这个选择集上的批量操作（`src/objects.js` / `src/edit.js`）

- 复制 / 镜像复制（`duplicateSelection` 117、`mirrorDuplicateSelection` 169）
- 层级重排（`reorderSelection` 174）
- 组合（`groupSelection` 213）/ 解组
- 布尔对（`planBooleanPair(selectedShapes(), op)`，trim / trimIn / union）
- 编辑态合并实例（`mergeSelectedShapes`，`edit.js:570`）
- 批量绑定（`binding.js:76` 只取 `mode==='object'` 时的 `selectedShapes()`）
- 删除（`deleteSelection` 同时处理实例与骨）、方向键微移（`nudge`）

## 6. 我们的现状与差距

| 能力 | draw | 我们 |
|---|---|---|
| 选择状态 | `shapes[] + bones[] + active` | `part` 单值 + `bone` 单值 |
| Shift 加减选（实例 / 骨） | 有 | 无（`paint-canvas-down.ts` 只在编辑点/边里有 `shiftKey`） |
| 空白框选 | 有（对象态） | 无 |
| 整组外框 / 缩放 / 旋转 / 平移 | 有 | 只有单件 `partHandlesOf` |
| 多骨整树手柄 | 有 | 无 |
| 选中坞（列表 / 移除 / 清空 / 计数） | 有 | 只有工具条 `已选 0/1 项` |
| 批量绑定 / 解绑 | 有 | 单件 |
| 批量删 | 有 | 单件 |
| 批量权重（多骨半径应用） | 有 | 只有当前一根骨 |
| 组合 / 合并 / 布尔 / 层级重排 / 复制镜像 | 有 | 无 |

## 7. 分阶段落点（建议）

**A. 选择集与交互（先把“状态”做对）**
- 新 `host/paint/hooks/usePaintSelection.ts`：`{ parts, bones, active }` + `replace / toggle / add / remove / clear / reconcile`；`part` / `bone` 改成派生投影，保证现有坞与画布不用大改。
- 画布：对象态 Shift 点选切换；空白拖框；多选中按已选项走整组平移；单件行为不变。
- 策略：`paintPolicy` 的 `selections` 计数从选择集算；单选时行为与现在逐项一致（回归靠现有 15 条 paint 测试 + 新加多选用例）。

**B. 选中坞**
- 多选时切「选中」：列表（实例 / 骨）、移除、清空、计数；单件仍回「实例属性」。
- 工具条 `已选 N 项` 改成读选择集。

**C. 批量操作（选择集上的第一批）**
- 删除、绑定 / 解绑、骨的多选平移、多骨半径应用。
- 每个操作先过 `paintPolicy` 置灰表，再落 handler。

**D. 暂缓（几何合成为主）**
- 组合 / 解组、合并实例、布尔、层级重排、复制 / 镜像。这些要动几何与组结构，等 A–C 稳定、且用户确认优先级后再做。

## 8. 风险

- `part` 单值散落在 `PaintShell` / `PaintSide` / `PaintChrome` / `usePaintWeight` / `usePaintBind` / `usePaintIk`；改选择集必须一次把读点换成派生投影，否则会出现“坞里选了两个、画布只认一个”。
- 框选与现有“空白拖平移”冲突：draw 是空白左键框选、中键/空格平移；我们现在的空白左键就是平移，这条要一起改，属于手感级改动，必须先实机对照。
- 单选语义不能退化：绑定拾取、归点笔刷都依赖“当前骨 / 当前实例”，选择集要能稳定给出 active。

## 9. 实机证据（2026-12-13，draw 椅子工程）

- 框选整把椅子：`已选 9 项`，右侧切「选中」dock，列表 9 行、`9 实例 / 0 骨`、活动操作与说明齐全。截图 `docs/shots/draw/2026-12-13-draw-multiselect-marquee.png`。
- Shift 加选：先点一块（靠背横条区域），Shift 点座面 → `已选 2 项`，列表出现 `椅腿` + `座面`。截图 `docs/shots/draw/2026-12-13-draw-multiselect-shift.png`。
- 代码依据：`src/objsel.js` 全文件；`src/interact/objectDrag.js:186-329`；`src/interact/skeletonDrag.js:21-104`；`web/index.html:603-680`；`src/objects.js:117-260`；`src/binding.js:76`。
