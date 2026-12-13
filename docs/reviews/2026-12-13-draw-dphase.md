# draw 多选 D 阶段实机调查：组合 / 合并 / 布尔 / 层级重排 / 复制镜像

> 2026-12-13。目的：在动 schema 和几何内核前，把 draw 的入口、判定、落盘语义与失败原因摸清；本文只给调查与实施顺序，不改代码。
> 基准：`E:\github\anim\apps\paint`（下称 draw），服务 `http://127.0.0.1:8778`；实测工程 `chair-1`（椅子，1 层，9 个实例）。
> 注意：draw 默认自动保存。本轮实测产生的组合与两份副本曾写进 `data/projects/chair-1.json`，已按实测前状态还原为 9 个实例、无 groups；后续实机仍要先备份工程文件。

## 1. 实机结论（对象态，选中 2 个实例）

入口：对象态选中两个实例后，右侧自动出现「选中」dock，`活动操作` 常驻区给：

`绑定 / 解绑 / 组合 / 解组 / 合并实例 / 外裁剪 / 内裁剪 / 求并 / 删除选中对象 / 清空选择`

实测按钮状态（`crest` + `back-l`）：

| 按钮 | 状态 | 说明 |
|---|---|---|
| 组合 | 可点 | 两个实例即可 |
| 解组 | 灰 | 选中实例还不在组合里 |
| 合并实例 | 可点 | 两个几何实例即可 |
| 外裁剪 | 收起 | 当前两件结果多块，提示行写「不可裁剪：结果是多块，当前只支持单一外轮廓」 |
| 内裁剪 | 可点 | 只看选中数与几何类型，真正求交在点击后判 |
| 求并 | 可点 | 同上 |
| 删除选中对象 | 可点 | 部件直接删、骨删整棵子树 |

截图：`docs/shots/draw/2026-12-13-draw-dphase-selection.png`。

### 1.1 组合 / 解组

- 点「组合」：日志「已组合 2 个实例为「组合 1」」；`layer.groups` 新增 `{ id, name:'组合 1', shapeIds:[back-l,crest] }`，成员顺序按层内绘制顺序；选中仍是 2 项。
- 组合后状态行提示：「属于「组合 1」：选中任一成员即整组选中；用「解组」拆开。」
- 点任一成员：选中数扩成 2（整组成员一起选中），因此后续拖动 / 旋转 / 缩放直接走已有的多选整组变换。
- 点「解组」：删掉该 group，选中收敛到**第一个成员**（实机 2 项 → 1 项）；成员实例本身不删。
- 只允许同一图层内组合；跨层直接拒「组合只支持同一图层内的实例」；图层锁定拒绝。
- 旧组合里被再次组合的成员会先摘出；旧组合剩余不足 2 人自动解散。

截图：`docs/shots/draw/2026-12-13-draw-dphase-grouped.png`、`...-group-select.png`。

### 1.2 复制 / 镜像 / 置顶置底

入口不在选中 dock，而在画布右键菜单：`超级选择 / 显示·视图 / 置于顶层 / 置于底层 / 复制实例 / 镜像复制 / 删除实例`。

- 复制：新实例插在原实例后一位，id/名字新生成（实机「靠背左柱2」），选择切到副本；`allShapes` 9 → 10。
- 镜像复制：复制一份并就地水平镜像，副本仍是新实例（实机「靠背左柱3」），10 → 11。
- 镜像只翻几何点与笔迹，按**自己的包围盒中线**翻：`2*axis - x`；不翻骨、不重排权重。
- 置底：选中实例移到该层 `shapes` 数组最前，其他实例相对顺序不变；置顶则移到最后。多选按层分组处理，一次撤销。
- 骨也被选中时，复制会把选中骨及后代整棵克隆（新 id、父子重映射、树根仍挂原父）；镜像复制遇到骨直接拒「骨镜像暂不支持」。

截图：`docs/shots/draw/2026-12-13-draw-dphase-popup.png`、`...-bottom.png`。

### 1.3 合并

源码：`src/edit.js:570-620`。

- 取选中里所有几何实例（至少 2 个），把每个实例**烘到世界坐标**，点、面、线框、笔迹全部拼到第一个实例上。
- 第一个实例保留自己的样式与 id；其余实例从图层删掉；合并结果删 `rot / pivot`。
- 关键：**没有清 `binds / bone / wts`**。draw 的几何实例多数没有绑定，所以平时看不出来；换到我们的 fig（每个 part 都可能绑骨）会变成「世界坐标点还继续吃骨变换」的双重变换。
- 合并后不能再解组拆回。

### 1.4 布尔（外裁剪 / 内裁剪 / 求并）

源码：`src/booleanOps.js`、`src/objects.js:288-384`。

- 对象态、恰好两个几何实例、同一图层且未锁定、各只有 1 个面、无 wire、闭合轮廓 ≥3 点；两件必须真有面积相交。
- 外裁剪：层序更高的当刀，从下层 `diff` 掉重叠；刀完全落在下层内部时下层挖洞。
- 内裁剪：只保留下层被上层盖住的部分（`intersect`，剪贴蒙版）。
- 求并：两件 `union` 成一个外轮廓，保留**下层**实例的样式与层内位置，删掉上层实例；结果多块时整批拒绝。
- 结果统一写成「外环 + 若干洞环」的 `faces`；清 `wires / tension / rot / pivot / fillet* / wts`，但同样**不清 `binds / bone`**。
- 布尔内核在 `src/lib/geom/bool.js`（250 行，全局命名空间，线段分割 + 中点内外分类 + 串环；重合边不保证稳定）。我们仓库目前没有任何多边形布尔依赖。

## 2. 映射到我们的模型

| 能力 | draw 的落点 | 我们的现状 | 缺口 |
|---|---|---|---|
| 组合 | `layer.groups: {id,name,shapeIds}[]` | `Layer` 只有 id/name/visible/locked；`Part.layer` 已有 | schema 加 `groups`；选择点成员时扩成整组；删部件 / 删层时 prune；解组收敛到第一个成员 |
| 组变换 | 选中整组后走 group frame | 已有 OBB 组框 + move/rotate/scale | 不用重做，组合只是让选择集自动变成整组 |
| 复制 / 镜像 | `objects.js:117-171` | 无副本编辑 | 新 id 生成、插在原实例后、`parts` 内顺序；镜像按自身盒中线翻点；骨树复制另议 |
| 层级重排 | `objects.js:174-210` | `parts` 数组 = 层内前后，已有渲染顺序 | 新 `reorder` 编辑：选中件按层分别移到层内首/尾，其他件相对顺序不动 |
| 合并 | 世界烘焙 + 首件继承 + 删其余 | 无 | 需要世界点的取法（`partBoxesOf`/`framesOf` 同一套）；目标件 box 重算；绑定策略待拍板 |
| 布尔 | 250 行几何内核 + 面环结果 | 无多边形布尔库、无洞环编辑 | 需移植纯 TS 布尔内核与环归一；`points/faces/box` 一次编辑；绑定策略待拍板 |

我们的 `Part` 不是 draw 的 world-shape：点集写在骨局部坐标，`box` 是必填的。合并 / 布尔写回时要同步重算 `box`，不能只换 `points`。

## 3. 已拍板的口径（2026-12-13）

1. **合并 / 布尔碰到已绑骨部件：整批拒绝**，提示先解绑再合并 / 布尔；不做静默解绑。
2. **镜像复制碰到绑定件：拒绝**，单骨 / 多骨一视同仁，避免翻点后 `binds / wts` 错配。
3. **复制只复制几何实例**，镜像复制同理；复制骨树是额外能力，本轮不做。
4. 组合同层、组名自动「组合 N」、布尔内核移植三点按 draw 原样执行。

## 4. 第一段实现：层级重排 + 复制 / 镜像（2026-12-13）

- `runtime/interpreters/fig-order.ts`（新）：`reorder` 按图层分组，把选中件移到层内头（底）/ 尾（顶），层内与跨层其他件的相对顺序不动；`duplicate` 原位插到源件后一位，id 为 `partN`、名称按 draw 的 `freshName` 递增；`mirror` 只翻几何点并按新点重算 `box`，绑定件 / 非几何实例 / path 画法直接拒绝。
- `figEdit` 返回值增加可选 `select`，复制成功后把副本 id 交给宿主换选中；`useBoneEdit.editResult` 透传。
- 对象态右键菜单 `host/paint/docks/PaintOpsMenu.tsx`（新）：置于顶层 / 置于底层 / 复制实例 / 镜像复制 / 删除实例；`PaintStage` 只在对象态、有选中件时打开，右键不再触发画布清空选择。按钮样式补在 `host/paint/index.html`。
- 测试：`tests/unit/fig-order.test.ts` 8 条（层内重排、锁定层拒绝、副本落点 / 深拷贝 / 绑定保留、镜像翻点、绑定件拒镜像、文字实例拒镜像）。
- 实机（`projects/_dphase-test`）：选中无绑定「散件」→ 右键复制，选中变「散件2」且新件插在原件后；镜像复制得「散件3」，落盘点序 `[40,-80],[0,-80],[0,-60],[40,-60]`；置顶 / 置底后层内顺序变化；选中已绑定 `upperArm` 镜像，落盘不动，状态行报「部件 "upperArm" 已绑定骨，镜像复制暂不支持：先解绑再镜像」。截图 `docs/shots/2026-12-13-paint-dphase-menu.png`、`...-paint-dphase-dup.png`、`...-paint-dphase-mirror.png`、`...-paint-dphase-bound-reject.png`。

## 5. 后续实施顺序

1. ~~**组合 / 解组**~~：已落，见第 6 节。
2. ~~**合并 / 布尔**~~：已落，见第 7 节。
3. 每步验收：runtime 单测 + `npm run check` + `_dphase-test` 临时工程实机截图；不直接在 `chair-1` 上改，实机前备份工程文件。

## 6. 第二段实现：组合 / 解组（2026-12-13）

- schema：`contract/schema/fig-layer.ts` 加 `LayerGroupShape`（`id / name / shapeIds`，成员至少 2 个）与 `Layer.groups?`；`assertLayers` 补四项守卫：组 id 全层唯一、成员必须存在、成员必须在本层、一个部件只能属于一个组。`fig.ts` 只导出类型。
- runtime：`runtime/interpreters/layer-groups.ts`（新）只做纯查询与清理：`groupsOf / groupOfPart / expandGroupIdsOf / pruneGroupsOf`；`runtime/interpreters/fig-group.ts`（新）实现 `group / ungroup`：
  - `group`：选中至少 2 件、同层、层未锁定；先把自己从所有旧组摘掉，旧组不足 2 人自动解散；新组 id `groupN`、名「组合 N」、成员按层内 `parts` 顺序；返回选中件本身。
  - `ungroup`：只删包含选中件的组，不删成员；返回每组第一个成员，供选择集收敛。
- 写盘清理：`fig-part.ts` 的 `deletePartOf` 走 `pruneGroupsOf`；`layers.ts` 的 `partLayer` 拒绝组合件（先解组）、`layerDup` 把组 id / 成员 id 一起重映射到副本。`assertFig` 仍是最后一道：组合脏数据在写盘时被拒，不在加载期宽容。
- 选择：`usePaintSelection` 点组内任一成员扩成整组，Shift 点已全选组整组摘掉，框选也扩组；解组后用 `pickPartsRaw` 直接落服务端返回的第一成员，避免旧场景还带组时被重新扩回整组。
- UI：`PaintSelectionDock` 加「组合 / 解组」与“属于「组合 N」”提示；组合在少于 2 件、跨层、已在组里、层锁定时禁用并给原因；`PaintShell` 接 `onGroup / onUngroup`。
- 测试：`tests/unit/fig-group.test.ts` 10 条（同层成组与成员顺序、跨层 / 锁定拒绝、旧组摘出、删件解散、解组选择收敛、未成组解组拒绝、选择展开、schema 四项守卫、组合件拒换层）。
- 实机 `_dphase-test`：选「散件 + upperArm」→ 组合，`arm` 层落 `groups:[{id:"group1",name:"组合 1",shapeIds:[...]}]`；点任一成员自动选中 2 件；解组后选择收敛到 1 件、`groups` 键被清掉。截图 `docs/shots/2026-12-13-paint-grouped.png`、`...-group-expand.png`、`...-ungrouped.png`。
- 门禁：`npm run check` 88 文件 / 838 tests 全绿；`check-layers / check-size / check-migrate` 全绿。
- 未做：组内成员的批量绑定 / 解绑目前仍按普通多选件处理，draw 的组合成员按钮状态还未逐项对齐；合并 / 布尔见第 7 节。

## 7. 第三段实现：合并 / 布尔（2026-12-13）

- 内核：`runtime/interpreters/fig-bool-kernel.ts`（新）逐字移植 draw `lib/geom/bool.js` 的 `normalize / orient / splitRing / chain / segInt / boolRings`；只复用 `fig-poly.ts` 的 `pointInPoly`，不抽 `lib/`。4 条单测覆盖相交 / 不相交 / 包含差集 / 反向环。
- 编辑层：`runtime/interpreters/fig-area.ts`（新）：
  - `merge`：只取几何实例、至少 2 件；逐个用 `restPointsOf(part, framesOf(proto, undefined), unit)` 烘到世界，点 / 面 / wire 拼到第一件，索引按累计点数重映射；目标保留样式与 id，删 `rot / pivot`，重算 `box`；源件删除并 `pruneGroupsOf`。
  - `trim / trimIn / union`：恰好 2 件、同层、未锁定、各 1 面、无 wire、闭合 ≥3 点、真有面积相交；层序靠后的当下层。外裁剪做 `A−B`，刀自带洞时按 draw 的 `A−B外环` + `B洞∩A` 分解；内裁剪 `A∩B`；求并 `A∪B`，删上层、选择收敛到下层。结果外环 >1 时拒绝“结果是多块，当前只支持单一外轮廓”。
  - 绑定件（`bone / binds / wts`）整批拒绝，提示先解绑；不做静默解绑。
- 出口：`figEdit` 分派 `merge / trim / trimIn / union`；`runtime/bones.ts` 导出 `areaReasonOf`，按钮原因与执行共用同一份 `areaAvailability`，UI 不另写守卫。
- UI：`PaintSelectionDock` 在组合行下加「合并 / 外裁剪 / 内裁剪 / 求并」四按钮，`title` 直接显示原因，`PaintShell` 成功后用返回的选择集换选；`useBoneEdit` 补四种落盘提示。
- 测试：`tests/unit/fig-bool-kernel.test.ts` 4 条、`tests/unit/fig-area.test.ts` 12 条（世界烘焙 / 跨层合并 / 绑定拒绝 / 外裁剪 / 内裁剪 / 求并 / 刀洞 / 多块拒绝 / 跨层拒绝 / 空相交 / 锁定层）。
- 实机（`projects/_area-test`，两个 100×100 未绑定矩形，重叠 40×40）：四按钮全可用；合并后 1 件、`8 点 / 2 面`；外裁剪后 A 变 L 形、两层仍选中；内裁剪后 A 只剩 40×40 交集；求并后 1 件、`8 点 / 1 面`。截图 `docs/shots/2026-12-13-paint-area-merge.png`、`...-trim.png`、`...-trimIn.png`、`...-union.png`。
- 门禁：`npm run check` 90 文件 / 854 tests 全绿；`check-layers / check-size / check-migrate` 全绿。
- 已知风险：布尔内核与 draw 一样不保证重合边稳定；合并 / 布尔只支持几何实例，程序化实例与 path 画法走拒绝；合并后的多面实例暂时不能直接再做布尔（布尔仍要求单面）。

## 8. 组合 / 解组按钮状态对齐（2026-12-13）

- draw 实机 `zzgroupstate` 把四种选择集跑了一遍：两散件（组合 on / 解组 off）、已成组与只点一个成员（组合 off「已是一个组合」/ 解组 on）、组内成员 + 未成组实例（组合 on / 解组 off「不都在组合里」）、点组合后新组吃下 3 件并复用「组合 1」。
- 修正 `PaintSelectionDock`：`sameGroup` 必须“全部成员都在同一组”，不是“任一组 id 出现”；解组用 `allGrouped / anyGrouped` 三态，混合时禁用并给 draw 同款原因。
- 修正 `fig-group.ts`：`ungroup` 遇到“部分在组里、部分不在”整批拒；解组不看图层锁；新组 id / 名称从清理后的组里取，旧组解散后名字可复用。
- 未做 `超级选择`：draw 的入口价值是悬停预览 + 十字丝拾取；我们对象态已有点击 / Shift / 骨优先，没补悬停就不放同名按钮，避免假入口。

## 9. 对象态超级选择（2026-12-13）

- draw 实机（`zzsuperpick` 三块重叠矩形）：右键菜单在没有选择时也出「超级选择」；进入后所有实例压暗 `dim=0.2`，悬停件回到 1；十字丝、绿色虚线框、Shift 加选、Esc / 右键退出。**但 draw 源码 `shapeAt` 是按 `hitCandidates` 倒序取最上层**，实机点重叠中心选中的也是最后画的 C，不是底层 A。
- 本轮按用户定义：超级选择要“透明 + 穿透”，重叠时**优先最底层**。这是有意偏离 draw 的一处语义，不把 draw 的顶层优先照搬。
- 状态：`superPick` 放在 `PaintShell` 的会话态；右键菜单在对象态常驻，无选择时只「超级选择」可用；进入时若绑定拾取开着先关掉。Esc 用 capture 阶段先收超级选择，不让全局 Esc 顺手清骨；右键同样退出。
- 命中：`paint-super-pick.ts` 骨优先，部件按 `figPartBoxes` 的底层→顶层顺序 `find` 第一个命中；锁定 / 隐藏件不参与。命中组合任一成员时整组预览、整组选中。
- 渲染：`drawFig` 增加可选 `alphaOf`，只有透明度 ≠ 1 才发 `raster.alpha`，产物默认零改动。`paint-canvas-scene.ts` 把画布一帧（底色 / 实例 / 骨 / 编辑叠加 / 选择 / 超级选择预览）从 `PaintCanvas` 抽出，画布仍守 400 行。
- 实机 `_superpick-test`（A 底 / B 中 / C 顶三块重叠）：普通点中心选 C；超级选择点中心选 A；Shift 在已有 C 时加选 A，选中 2 项并保持拾取；Esc / 右键退出。`_groupstate-test` 悬停组合成员整组恢复原色并整组选中 3 项。截图 `docs/shots/2026-12-13-paint-super-*.png`。

## 10. 旧 proto 收口 / 解绑 / 超级选择标签（2026-12-13）

- `layers` 从 optional 改必填（至少一层）：`layersOf` 不再把缺字段折成默认层；`assertLayers` 只在**多图层**时要求 `part.layer`，单层仍允许旧部件缺归属，读侧归第一层，新写入必带。tracked 的 `demo` 原型补 `layers` 与每个部件的 `layer`，测试内联原型同步补；`layers.test.ts` 的“缺 layers 折默认层”改成“旧部件归第一层”。
- 解绑对齐 draw `binding.js:184` 的 `unbindSelection`：新增 `unbindBonesOf`，`BoneEdit` 加 `unbind`；有选中骨只摘这些骨的 `binds / wts`，某点摘空写 `null`，整件摘空删字段，不动基准 `part.bone` 与几何；没选骨才走 `bindPartOf(part, null)` 整件解绑。UI 的「解绑选中」不再无条件整件解绑。
- 超级选择补 draw `render.js:1007-1089` 的两处反馈：悬停时按鼠标位置画名称标签（骨 `骨 · <id>`、实例 `name || id`、组合 `组合 · N 个`，深色底 + `#8fe3a2` 字），空白处画 8px 十字丝；`SuperHot` 携带指针世界坐标，`paint-canvas-scene.ts` 统一画。
- 实机 `_superpick-test`：超级选择悬停底层件显示「底层A」标签，移到空白显示绿色十字丝。截图 `docs/shots/2026-12-13-paint-super-label.png`、`...-super-cross.png`。
- 门禁：`npm run check` 91 文件 / 867 tests 全绿；`check-layers / check-size / check-migrate` 全绿。
