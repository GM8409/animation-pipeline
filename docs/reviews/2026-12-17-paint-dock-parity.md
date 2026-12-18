# 绘画台 dock × draw 对照审计（全 16 张）



* 真源（draw）：`E:\github\anim\apps\paint\web\index.html`（16 张 `#dock-*` 的 DOM）＋ `E:\github\anim\apps\paint\src\`（`modes.js`、`dockRegistry.js`、`ui\*`、`interact\*`、`edit.js`、`create.js`、`paint.js`、`rig\*`、`view\*`、`project.js` 等）。

* 被审（pipeline）：`E:\github\animation-pipeline\host\paint\`（`PaintShell.tsx`、`PaintChrome.tsx`、`docks\*`、`hooks\*`、`canvas\*`、`ops\*`、`runtime\interpreters\*`）。

* 方法：3 个并行 worker 分三组（1–5 / 6–11 / 12–16）只读代码核对，Organizer 合并；主流程抽查关键结论并复核修正（见文末「主流程核验记录」）。未运行实测的条目已在原处注明「待实测」。本次**未改任何源码**。

* 口径：不只比控件数量，按 draw 的「状态 → 出现哪些面板 → 面板上有什么 → 操作后怎么变 → 落盘与撤销」核对。

* 分级：**P0** 核心功能缺失或行为错误；**P1** 交互不一致 / 次要功能缺失；**P2** 细节 / 文案 / 样式。每条注明「缺失 / 不一致 / 多余」。



***

## 0. 全局机制对照（状态 × dock 自动开合 / 互斥 / 关坞联动 / 菜单）

> 这一节把 16 张 dock 共用的注册表机制单独拉出来，逐 dock 小节里不再重复（只引用）。

### draw 真源



* 互斥组与定义表：`src\dockRegistry.js:22-39` `DOCK_DEF`——`tool` 组 = `layer shape edit-point edit-edge edit-face field create brush rigtree rig pose weight`；不互斥 = `ref selection view log`。

* `openDock`：`dockRegistry.js:86-162`


  * `shape` ↔ `selection` 手工互斥（95–96）；

  * 顶掉同组时：`brush` → `finishPaint()` 并退回 `select`；`field` → `state.field=false`；`weight` → 关权重笔刷（101–115）；

  * 骨架态开 `rigtree` / `pose` 自动切 `skTab`（129–139）；非骨架态开 `rig` / `weight` 自动切 `edit·bone`（140–157）。

* `closeDock`：`dockRegistry.js:164-211`


  * 关 `weight` / `rig` 退出归点笔刷，`weight` 关闭后按骨数回 `selection`（多骨）或 `rig`（单骨）（166–173）；

  * 关 `field` 即退出引力场（175–179）；

  * 关 `brush`：`finishPaint()`、退笔刷；手绘实例退回对象态并 `openDock('shape')`（180–193）；几何编辑态恢复对应 `edit-*`（205–208）；

  * 关 `create`：退出创建工具并 `cancelPending()`（194–199）。

* 骨架编辑多骨让位：`boneHomeDock`（69–84）。

* 模式切换：`modes.js` `setMode`（74–238）、`setTool`（249–288）、`setSub`（309–363）、`setSkeletonTab`（366–380）、`setWeightBrush`（383–409，开笔刷才开 `weight` 坞，关笔刷回 `rig`）。

* 菜单同步：`dockRegistry.js:58-65` `syncViewMenu` 每次开合把 `viewMenu` 各 checkbox 勾选同步为 `dockIsOpen`；菜单 16 项在 `index.html:62-79`。

### pipeline 现状



* 显隐注册表：`docks\dock-layout.ts`——`TOOL_GROUP`（36–48，11 个，无 `layer`）；`DOCK_MENU`（51–67，15 项，无 `layer`）；`INITIAL = ['shape', 'view']`（85）；`useDockLayout`（101–123）。

* 闸门：`docks\dock-gate.ts` + `PaintChrome.tsx:45-74`（`DockFrame` 的 `hidden` 由 `gate.isOpen(id)` 决定；坞头 × 走 `gate.close` → `layout.close + onCloseDock`）；`components\dock\DockFrame.tsx:37-77`。

* 事件开合：`docks\dock-events.ts:42-100` `applyDocks`（由状态签名变化驱动，不是动作点直接调 `openDock`）；壳内接线 `PaintShell.tsx:477-496`（注意 `weightOn: false` 硬编码）。

* 关坞联动：`docks\dock-close.ts:9-11` `offToolsOnClose`—— 仅 `field → setFieldOn(false)`、`create → exitCreate()`；由 `PaintChrome.tsx:54` 与 `DockMenu.tsx:29-33` 调用，`PaintShell.tsx:794-797, 1052` 传入。

* 菜单可用性：`docks\dock-availability.ts:27-64` `dockAvailable` + `DockMenu.tsx:94-103`（不可用的置灰且不可勾选）。

### 全局差异



* \[P1]\[缺失] **关坞联动不全**：draw `closeDock` 对 `brush` / `weight` / `rig` 都有收工具联动（`dockRegistry.js:164-211`）；pipeline `offToolsOnClose`（`dock-close.ts:9-11`）只处理 `field` 和 `create`。后果：


  * 点「手绘」坞的 ×（`EditDocks.tsx:47` / `ObjectDocks.tsx:95` 的 `DockFrame id="brush"`）只把卡藏掉，`brush.on` 仍是 true、画布仍在作画；手绘实例编辑态不会退回对象态并开 `shape`；几何编辑态也不会恢复 `edit-*`。且 `dock-events` 的 key 只在 `brushOn` 变化时重算，之后任意一次状态变化会把 `brush` 坞又弹回来。

  * 关 `weight` / `rig` 坞不会退出归点笔刷，也不会按骨数回 `selection` / `rig`。

  * 建议：把 draw `closeDock` 的联动补进 `offToolsOnClose`（`brush` → `brush.dock` 关笔刷 + 按是否 paint 实例分流转对象态 / 恢复 `edit-*`；`weight`/`rig` → 关权重笔刷 + 回 `rig`/`selection`）。需要给 `offToolsOnClose` 扩 `PaintState` 的可用字段（`brush`、`weight`、`setMode`、`setEditSub`）。

* \[P1]\[不一致] **归点坞不由笔刷开关驱动**：draw `setWeightBrush(true)` 才 `openDock('weight')`、关笔刷回 `openDock('rig')`（`modes.js:383-409`）；pipeline `weightOn` 恒 `false`（`PaintShell.tsx:495`），`dock-events.ts:95-96` 不会自动开 / 关，`SkeletonPanels.tsx:64` 在 `editSub==='bone'` 即挂 `weightDock`（显隐靠 layout，默认可从菜单勾出）。详见第 11 节。

* \[P1]\[不一致] **手动开坞不触发 draw 的自动切态**：draw `openDock('rig'/'weight')` 非编辑骨时自动进 `edit·bone`（`dockRegistry.js:140-157`），`openDock('rigtree'/'pose')` 在骨架态自动切页签（129–139）；pipeline 的 `dockAvailable`（`dock-availability.ts:43-54`）在这些态直接禁用菜单项、无法通过菜单进入。`dock-availability.ts` 注释写明这是 2026-12-17 口径 —— 需确认是「有意增强」还是背离 draw；若要对齐，菜单项在可自动切态时不应置灰。

* \[P1]\[不一致] `shape`**&#x20;↔&#x20;**`selection`**&#x20;互斥只在事件路径保证**：draw `openDock` 里硬性互藏（`dockRegistry.js:95-96`）；pipeline `useDockLayout.open` 只处理 `TOOL_GROUP`（`dock-layout.ts:103-109`），`selection` 不在组内。`dock-events.ts` 在对象态切换时会关另一张，但用户从「视图」菜单手动勾 `shape`（此时 `selection` 开着）或勾 `selection`（此时 `shape` 开着）会把两张同时留下。建议在 `useDockLayout` 的 `open`/`toggle` 里补 `shape`↔`selection` 互斥。

* \[P2]\[不一致] **启动默认开&#x20;**`view`：draw `index.html` 所有 dock 带 `hidden`，启动由模式逻辑只开 `shape`（`modes.js:230`）；pipeline `INITIAL = ['shape','view']`（`dock-layout.ts:85`），一进来「显示 / 视图」就是开的。若为有意增强请在对照文档标注，否则改回 `['shape']`。

* \[P2]\[多余] **菜单不可用项置灰**：draw `viewMenu` 的 16 个 checkbox 无 disabled（`index.html:62-79`），pipeline 用 `dockAvailable` 置灰（`dock-availability.ts`、`DockMenu.tsx:94-103`）。作为防误开是增强，但需与上一条「自动切态」一起定口径。

* \[P2]\[不一致] **菜单缺&#x20;**`layer`：draw 菜单含 `layer` 且 `layer` 在右坞 `tool` 组内；pipeline `DOCK_MENU` / `TOOL_GROUP` 都无 `layer`（图层管理器在左栏），详见第 16 节。

* 对齐项：开合互斥（`tool` 组）在 `useDockLayout` 与 `applyDocks` 双层实现；菜单勾选与坞显隐共用同一 `layout`（等价于 draw `syncViewMenu`）；`field` / `create` 关闭联动已对齐；坞头折叠（`+`/`−`）是 pipeline 额外能力（draw 无折叠，记录为增强）。



***

## 1. shape（实例属性）

### draw 证据



* DOM：`web\index.html` `#dock-shape`，252–307 行。


  * 名称 `#shapeName`：258 行。

  * 骨字段 `#boneFields`（骨名 `#boneNameInp`、诊断 `#boneIdOut` / `#boneStatOut`、note「骨 id 永不变，改名不影响权重 / 绑定 / IK 链」）：259–269 行。

  * 样式 `#shapeStyleSect`：填色 `#fillColor` + 色板 `#fillToken`（274）、填充 α `#fillAlpha` min0 max100 step1 默认 100（275）、描边 `#lineOn` + `#lineColor`（276）、线宽 `#lineWidth` min0 max0.02 step0.001 默认 `.005`（277）、平滑 `#tension` min0 max50 step1 默认 0（278）、整体透明度 `#shapeAlpha` min0 max100 step1 默认 100（280）。

  * 绑定行 `#bindInfo`（`#bindBoneName` + `#unbindBtn` 解除）：283–286；点状态 `#bindSummaryRow`（`#bindSummary`）：287。

  * 删除按钮 `#shapeDel`：288；拆分 `#shapeSplitSect`（锚点 `shapeSplitBtn`）：289–296；手绘专属提示 `#paintOnly`：297–299；说明 `#shapeNote`：300–305。

* 绑定 / 写盘：`src\ui\dockBindings.js` `bindShapeDock` 53–140 行 —— 改名先 `pushUndo`（57）；填色 / 填充 α/ 描边 / 线宽走 `commit`；整体透明度 `sh.alpha` 直接落盘 + `markDirty`+`draw`（117–124）；平滑 `sh.tension = pct/50*1.6`（125–133）；删除接 `deleteSelection`（134）；解除接 `unbindRelation`（135–139）。

* 面板可见性 / 默认值：`src\inspector.js` `syncInspector` 75–145 行 ——`#geoFields` 隐藏条件 `!hasGeo`（89）；`#paintOnly` 隐藏条件 `!paint`（95）；`#bindInfo` / `#bindSummaryRow` 按绑定与点绑定显隐（104–122）；线宽默认 `0.005`、平滑默认 0、填充 α 默认 100（127–136）；`#shapeDel` 非对象态禁用，文案随选择集变化（92–94）。骨字段切换见 `syncBoneFields` 37–73（标题切「骨属性」、样式 / 名称行隐藏）。

* 自动开合 / 互斥：`src\dockRegistry.js` `shape` 属 `tool` 组（25）；`shape` 与 `selection` 手工互斥（95–96）；`src\modes.js` 切回 object 时 `openDock('shape')`（230）。

### pipeline 现状



* `docks\ObjectDocks.tsx` 10–101：部件清单 40–50；单选骨 `singleBone` 条件 19–23，命中时挂 `ObjectBoneDock`（27–35）；否则 `DockFrame id="shape"` 37–79，选中部件后渲染 `PartBox`（61–77）。

* `docks\ObjectBoneDock.tsx` 19–55：骨名 `TextInput` 26–34；骨 id / 父 35–38；体检 `boneDiagOf(...).text` 23/39；删除选中骨树 40–49；说明 note 50–52。

* `canvas\PartBox.tsx` 23–93：名称 34–42；整体透明度 `PartAlphaField` 43；盒 x/y/w/h 46–61；绑定行 63–74；圆角 75–79；`PartFillFields` 80；`PartStrokeFields` 81；`PartPointFields` 82–90。

* `canvas\PartFillFields.tsx`：色板 token 44–62；填色块 65–71；填充 α 滑杆 72–84（拖动预览、松手一条 style 提交，28–41）。

* `canvas\PartStrokeFields.tsx`：描边勾选 + 色块 38–54；线宽 `NumberField` 55–64（`step 0.5`、`min 0`、默认 `shape.lineWidth ?? 1`）；平滑滑杆 65–85（0–50，预览 + 松手提交）。

* `canvas\PartPointFields.tsx`：拓扑行（点 / 面 / 线）39–43；权重行（单骨 / 混合 / 无权重标签）44–48；拆出面按钮 52–62；删除实例 63–72。

* 接线：`docks\paint-right-props.tsx` `docksEditProps` 115–139（`onRename`/`onStyle`/`onStylePreview`/`onStyleCommit`/`onAlpha`/`onAlphaEnd`/`onUnbind`/`onDeletePart`）；`ops\paint-mutations.ts` 187–201（style/rename/deletePart/deleteSelection）；`ops\paint-live-edit.ts` 68–115（预览替身与松手落盘）。

### 差异



* \[P1]\[不一致] 线宽控件量纲 / 范围 / 步进不一致：draw 为 range `0–0.02`、step `0.001`、默认 `0.005`、读数 `toFixed(3)`（`index.html:277`、`inspector.js:132–133`），单位是头高归一；pipeline 为 `NumberField` step `0.5`、min `0`、默认 `lineWidth ?? 1`（`PartStrokeFields.tsx:55–64`），运行时按 `lineWidth * unit` 当世界像素用（`runtime\interpreters\fig.ts:287`，新建夹具 unit=1）。两边量纲不同（pipeline 像素 /draw 归一），不能直接按数值判断「偏大」，但控件范围 / 步进 / 默认交互确实没对齐，需先定口径。

* \[P1]\[不一致] 绑定点状态汇总缺计数：draw `#bindSummaryRow` 显示「单骨 n・混合 n・无权重 n」（`inspector.js:113–119`，`pointSummary`）；pipeline 权重行只给单骨 / 混合 / 无权重标签，无各档点数（`PartPointFields.tsx:44–48`）。

* \[P2]\[缺失] 手绘实例 `#paintOnly` 提示缺失：draw 在选中 paint 实例时显示「手绘实例是一组笔迹，不可编辑点线面；对象模式可整体移动、拖角缩放。要加笔迹就点手绘继续画」（`index.html:297–299`、`inspector.js:95`）；pipeline 对象态选 paint 部件时 shape 坞只渲染透明度，无此说明（`PartBox.tsx` 对 `shape === null` 的子字段均返回 null）。

* \[P2]\[缺失] 骨诊断明细与「id 不变」说明弱化：draw 骨字段是独立「诊断」details，含骨 id、零件 / 点两行 + note（`index.html:261–268`、`inspector.js:51–72`）；pipeline 合并成一行 diag 文本（`ObjectBoneDock.tsx:23/39`），无零件数 / 点数拆分行。

* \[P2]\[多余] 盒 x/y/w/h 四格：draw shape 坞无盒数值编辑（对象态靠拖拽 / 拖角缩放）；pipeline `PartBox.tsx:46–61` 多出盒四格字段。

* \[P2]\[不一致] 拆出面入口重复：draw 拆面只在 shape 坞（对象态 `faces>=2`，`edit.js:1126–1137`）；pipeline 同时在 `PartPointFields.tsx:52–62` 与面坞 `FaceActions`（见第 4 节）各给一份拆面按钮。

* \[P0] 无：改名、填色、填充 α、描边、线宽、平滑、整体透明度、绑定解除、删除、拆面在 pipeline 均有接线与落盘通道。

### 修复建议



* `PartStrokeFields.tsx` 线宽：先确认量纲口径（pipeline 世界为像素、运行时 `lineWidth * unit`；draw 为头高归一 `0–0.02`）。若沿用像素，默认 `1` 可保留，但把 step / 范围调成便于连续调的交互相应值（如 0.5–1px 步进、明确上限）；若要在 UI 上对齐 draw 的 `0–0.02`，显示层做单位换算，别直接把 0.005 写进像素字段。

* `PartPointFields.tsx` 权重行：接入权重计数（单骨 / 混合 / 无权重各 n），补成「单骨 n・混合 n・无权重 n」，口径对齐 draw `pointSummary`。

* `ObjectDocks.tsx` / `PartBox.tsx`：选中 paint 部件时补 `paintOnly` 提示文案；`ObjectBoneDock.tsx` 补诊断明细（零件数、点数）与「骨 id 永不变，改名不影响权重 / 绑定 / IK 链」说明。

* 盒四格：若严格对齐 draw 则从 `PartBox` 移除；若作为 pipeline 增强保留，在对照文档中标注为有意差异。

* 拆出面入口收敛到对象态 shape 坞，面坞不再重复挂按钮（见第 4 节修复建议）。



***

## 2. edit-point（点属性）

### draw 证据



* DOM：`web\index.html` `#dock-edit-point`，309–343 行。


  * 已选计数 `#editPointCount`（`0 / 0`）：315。

  * 创建 `details`：面内加点 `#pointAddInside`（320）、锚点 `connectVertsBtn`（321）、锚点 `bridgeBtn`（324）。

  * 删除 `details`：`#editPointDel`「删除选中点」（332）。

  * 说明 note：339（拖点移动 / Shift 多选 / 空处框选 / 面内加点 / 连接两点 / 切分面 / 剩余点数不足拒绝删除）。

* 绑定：`src\ui\dockBindings.js` `editPointDock` 344–368——`pointAddInside` 切换 `tool='add'` + `edgeAddMode='inside'`，再点关闭（348–361）；`editPointDel` 调 `deleteSelection`（363–366）。

* 操作与撤销：`src\edit.js`


  * `connectSelectedPoints` 785–808：选中两点连 wire，两端都在同一面边界时沿弦切面。

  * `bridgeSelected` 227–242：沿选中两点切开所在面（`meshSplitFaceByChord`），两点数不为 2 拒绝并日志。

  * `deleteSelection` 286–325：点态删除选中点；剩余点数 `<2` 拒绝并日志（314–317）；`runMeshOp` 每次操作一个撤销步（`meshOp.js:47–62`）。

* 注册表可用性：`src\edit.js` 1024–1036——`connectVertsBtn` enable `selCount===2`；`bridgeBtn` enable `selCount===2`。

* 自动开合：`src\modes.js` 进入 edit 后 `openDock('edit-'+sub)`（203）；`setSub` 357。

### pipeline 现状



* `docks\EditPointDock.tsx` 19–90：已选 `picked/total` 41–43；摘要 `editSummaryOf` 44–46；`PointActions` 53。

* `docks\EditPointActions.tsx` `PointActions` 35–52：面内加点 44–46（`data-state` 活动态）；连接两点 47–49（`point===null || point2===null` 禁用）。

* `docks\edit-point-dock-model.ts`：props 26–64；提示文案 `editHintOf` 92–101（点态 96）。

* 接线：`paint-right-props.tsx` `onConnect` 115–118；`ops\paint-mutations.ts` `onConnect` 208–210、`onDeletePoint` 267–269；`hooks\usePaintEditDelete.ts` 26（仅键盘 Delete 分派到 `onDeletePoint`）。

* 运行时：`runtime\interpreters\fig-part.ts:350–351` `pointConnect` → `connectAndSplit`（`fig-cut.ts:255–258`，先连 wire 再 `splitFaceByChord`）；`pointDelete` 走 `fig-topo.ts`。

### 差异



* \[P0]\[缺失] 坞内「删除选中点」按钮缺失：draw `#editPointDel`（`index.html:332`、`dockBindings.js:363–366`）；pipeline 只有键盘 Delete（`usePaintEditDelete.ts:26`），点属性坞内没有删除按钮。

* \[P1]\[缺失] 「切分面」独立入口缺失：draw `bridgeBtn`（`index.html:324`、`edit.js:227–242`、注册表 1031–1036）；pipeline 无 `onBridge`/bridge 按钮（全仓 grep `bridge|切分面` 无命中）。运行时 `splitFaceByChord` 仅随 `connectAndSplit` 调用，没有「只切面、不要求连弦」的独立入口。

* \[P1]\[不一致] 删除点拒绝口径未在坞侧兜底：draw 剩余点数 `<2` 拒绝并给日志（`edit.js:314–317`）；pipeline `pointDelete` 直接落编辑，坞侧无禁用 / 理由提示（`EditPointActions.tsx` 无删除按钮）。

* \[P2]\[不一致] 说明文案简化：draw `index.html:339` 完整操作约定；pipeline `editHintOf` 96 为简化版。

* \[P2]\[不一致] 面内加点二次点击关闭与日志：draw 再点关闭并日志（`dockBindings.js:350–353`）；pipeline `add(mode)` toggle 到 `null`（`EditPointDock.tsx:25`），行为接近但无日志提示。

### 修复建议



* `EditPointActions.tsx` `PointActions` 补「删除选中点」按钮：`point===null && point2===null` 时禁用；点击对当前选中点（单点或两点）调 `onDeletePoint`；`paint-docks-model.ts` 暴露 `onDeletePoint`，`paint-right-props.tsx` 接到 `actions.onDeletePoint`。

* 补「切分面」按钮：新增 `onBridge(a,b)`，运行时调 `splitFaceByChord`（纯切面不连 wire），或复用 `connectAndSplit`；enable 口径对齐 draw（选中两点可用）。

* 删除点兜底：剩余点 `<2` 时禁用按钮并给理由（对齐 draw 日志「剩余点数不足 2 个」）。

* 提示文案对齐 draw `index.html:339`。



***

## 3. edit-edge（线属性）

### draw 证据



* DOM：`web\index.html` `#dock-edit-edge`，345–393 行。


  * 创建：加点分段 `#edgeAddMid` / `#edgeAddFree`（356–357）；臂入按钮 `#edgeAddBtn`「在边上加点」（360）；细分数 `#edgeSubN` min2 max32 step1 默认 4（361）；锚点 `edgeSubBtn`「快速细分」（362）；锚点 `edgeFillBtn`「从选中边建面」（363）。

  * 圆角：`#edgeFilletR` min0 max50 step1 默认 0（369）；`#edgeFilletSegs` min0 max32 step1 默认 4，标题「0 = 只保留两个内收点」（370）。

  * 删除：锚点 `edgeDissolveBtn`「融并边」（377）、`edgeDelBtn`「删除边」（378）、`edgeDelVertBtn`「删除边 + 点」（381）、`edgeHoleBtn`「删除内面」（382）。

  * 说明 note：389（加点 / 多选 / 细分 / 圆角范围 / 三种删边 / 洞环边 / 删除内面口径）。

* 绑定：`src\ui\dockBindings.js` `bindEditDocks` 143–211——mid/free 144–153；`edgeAddBtn` 切换 add 工具（154–166）；`edgeSubN` input/change，记忆新鲜时自动重刷细分（169–181，`edgeSubLive` 判定 174/180）；`edgeFilletR` 199–204；`edgeFilletSegs` 205–211。

* 操作与撤销：`src\edit.js`


  * `subdivideSelectedEdges` 901–940：基准快照重刷，记忆新鲜先还原基准再均分；`edgeSubLive` 880–887（同实例且点 / 面 / 线未被其它编辑动过）。

  * `fillSelectedEdges` 759–782；`dissolveSelectedEdges` 345–370；`deleteSelectedEdges` 328–342（边消失、点保留、引用面退化边）；`deleteSelectedEdgesWithPoints` 373–；`deleteInnerFace` 812–839；`filletSelectedWires` 531–533；`applyLiveFillet` 456–525（会话基准快照，可来回调、退回 0 还原；同一会话只占一步撤销）。

* 注册表：`edit.js` 1038–1078——`edgeSubBtn` 1039（enable 选中边 > 0 或细分记忆新鲜 1041）；`edgeFillBtn` 1046；`edgeDissolveBtn` 1053；`edgeDelBtn` 1060；`edgeDelVertBtn` 1067；`edgeHoleBtn` 1074（选中边≥3）。

### pipeline 现状



* `EditPointDock.tsx` `EdgeActions` 55–67。

* `docks\EditPointActions.tsx` `EdgeActions` 54–103：mid/free 70–75；删除内面 76–78（`edges.length<3` 禁用）；`EdgeSubdivide` 80；`FilletControls` 82–89；融并边 91–93；删边端点 94–96；选中边建面 97–99。

* `docks\EdgeSubdivide.tsx` 8–52：段数 `n` 默认 4、min2 max32 step1（13/35–43）；基准快照记忆 `last` 14–23；「细分边」按钮 46–48（`!live && edges.length===0` 禁用）；改 `n` 只 `setN`，不自动重跑。

* `docks\FilletControls.tsx` 19–76：`pct` 默认 20、min1 max50 step1（27/98–101）；`segs` 默认 4、min1 max32（28/116–119）；「应用」`onFilletEnd` 58–61；段数会话内联动 54–57。

* 接线：`docks\paint-edge-actions.ts` 39–57、60–65（`onHoleCut`/`onSubdivide`/`onFillEdges`/`onDissolveEdges`/`onEdgePointsDelete`/`onFilletEdges`）；`ops\paint-mutations.ts` `onSubdivide` 214–216、`onFillEdges` 217–219、`onDissolveEdges` 220–222、`onEdgePointsDelete` 223–225、`onDeleteEdge` 270–272（仅键盘）、`onFilletEdges` 301–304。

* 运行时：`fig-part.ts` 356–366 各边操作；`fig-cut.ts` `fillFaceByEdges` 272–292、`cutByEdges` 261–266；`fig-fillet.ts` `filletEdges` 95–136（`pct<=0` 抛「圆角幅度为 0」102）。

### 差异



* \[P1]\[缺失] 坞内「删除边」按钮缺失：draw `edgeDelBtn`（`index.html:378`、`edit.js:328–342`、注册表 1060）；pipeline `onDeleteEdge` 只接键盘（`usePaintEditDelete.ts:27`），线坞内无删除边按钮。

* \[P1]\[缺失] 「在边上加点」臂入按钮缺失：draw `edgeAddBtn`（`index.html:360`、`dockBindings.js:154–166`）负责切换 add 工具的开 / 关，mid/free 仅选加点方式；pipeline mid/free 直接 toggle `addMode`（`EditPointDock.tsx:25`、`EditPointActions.tsx:70–75`），无独立臂入 / 退出入口与当前加点态。

* \[P1]\[不一致] 细分改段数不自动重刷：draw `edgeSubN` input/change 时若记忆新鲜自动 `subdivideSelectedEdges`（`dockBindings.js:169–181`）；pipeline 改 `n` 只更新本地 state，必须再点「细分边」按钮（`EdgeSubdivide.tsx:39–48`）。

* \[P1]\[不一致] 圆角参数范围 / 默认 / 0 还原不一致：draw 圆角 `0–50` 默认 0、插值点 `0–32` 默认 4（0 = 只保留两个内收点），退回 0 还原基准（`index.html:369–370`、`edit.js:456–525`）；pipeline `pct` min1 默认 20、`segs` min1 默认 4（`FilletControls.tsx:27–28/98–119`），运行时 `pct<=0` 抛错（`fig-fillet.ts:102`），无法退回 0 还原，0 段采样也不可达。

* \[P2]\[多余] 圆角「应用」按钮：draw 无显式应用钮（会话随拖动 / 下次编辑收敛）；pipeline 多出 `onFilletEnd` 应用钮（`FilletControls.tsx:58–61`、`paint-edge-actions.ts:72`）。

* \[P2]\[不一致] 按钮文案 /title：draw「删除边 + 点」「删除内面」「从选中边建面」；pipeline「删边端点」「选中边建面」等（`EditPointActions.tsx:94–99`），文案与 draw 不对齐。

* \[P2]\[不一致] 细分按钮 enable 口径偏窄：draw `edgeSubBtn` 选中边 > 0 或细分记忆新鲜即可用（`edit.js:1041`）；pipeline `!live && edges.length===0` 禁用（`EdgeSubdivide.tsx:46`），记忆新鲜但无选中边时的可用性口径不同。

### 修复建议



* `EditPointActions.tsx` `EdgeActions` 补「删除边」按钮：`edges.length===0` 禁用，点击调 `onDeleteEdge`；`paint-docks-model.ts` 暴露 `onDeleteEdge`，`paint-right-props.tsx` 接线到 `actions.onDeleteEdge`（mutations 已具备）。

* 补「在边上加点」臂入钮：对齐 draw `edgeAddBtn`，点击切换 add 工具 arm/disarm，mid/free 仅选模式；至少在 mid/free 旁给出当前加点态与退出入口。

* `EdgeSubdivide.tsx`：`n` 变化且记忆新鲜时自动重刷（对齐 `edgeSubLive`），保留基准快照记忆；按钮 enable 口径对齐注册表 1041。

* `FilletControls.tsx` + `fig-fillet.ts`：`pct` 量程 `0–50` 默认 0，`segs` `0–32` 默认 4；运行时放行 `pct=0`（还原基准，不抛错）；`segs=0` 语义 = 只保留两个内收点。

* 按钮文案 /title 对齐 draw `index.html:356–382`。



***

## 4. edit-face（面属性）

### draw 证据



* DOM：`web\index.html` `#dock-edit-face`，395–427 行。


  * 圆角：`#faceFilletR` min0 max50 step1 默认 0（404）；`#faceSegs` min0 max32 step1 默认 4，「0 = 只保留两个内收点」（405）。

  * 删除：锚点 `faceDelBtn`「删除整面」（412）、`faceDelCleanBtn`「删面清边」（413）、`faceMeltBtn`「消融面」（414）、`faceDissolveBtn`「融并面」（415）。

  * 说明 note：422–423（三档删面语义 + 圆角基准 / 凸凹角 / 共享角 / 平滑口径）。

* 绑定：`dockBindings.js` `faceFilletR` 184–189、`faceSegs` 190–196（段数变化时按当前基准重算圆角）。

* 操作：`edit.js`


  * `deleteSelectedFaces` 536–549（只删面，边保留 wire）；`deleteSelectedFacesClean` 552–565（面 + 专属边一起清）；`meltSelectedFaces` 1088–1102（清专属边并收走孤立点，公共边留相邻面）；`dissolveSelectedFaces` 742–（选中相邻面删公共边合成一面）；`filletSelectedFaces` 527–529；`applyLiveFillet` 456–525。

* 注册表：`edit.js` 1080–1123——`faceDelBtn` 1081（`selFaceCount>0` 且 `faces.length>0`）；`faceDelCleanBtn` 1105；`faceMeltBtn` 1112（enable `faces.length>1` 1114）；`faceDissolveBtn` 1119（enable `selFaceCount>=2` 1121）。

### pipeline 现状



* `EditPointDock.tsx` `FaceActions` 69–80。

* `docks\EditPointActions.tsx` `FaceActions` 105–149：删除整面 120–122；删面清边 123–125；消融面 126–128（`faces.length===0` 禁用）；融并面 131–133（`faces.length<2` 禁用）；拆出选中面 134–136（`faces.length===0 || faces.length>=faceTotal` 禁用）；`FilletControls` 138–146。

* 接线：`paint-edge-actions.ts` 73–97（`onDeleteFace`/`onDeleteFaceClean`/`onMeltFace`/`onDissolveFace`/`onSplitFace`）；`ops\paint-mutations.ts` `onDeleteFace` 273–275、`onDeleteFaceClean` 277–279、`onMeltFace` 280–282、`onDissolveFace` 283–285、`onSplitFace` 287–290、`onFilletFaces` 305–307。

* 运行时：`fig-part.ts` 198/292–293 各面操作；`wipeFacesOf`；`fig-fillet.ts` `filletFaces` 64–92（`pct<=0` 抛错 69）。

### 差异



* \[P1]\[不一致] 消融面 enable 口径偏宽：draw `faceMeltBtn` enable `faces.length>1`（`edit.js:1114`）；pipeline 仅 `faces.length===0` 禁用（`EditPointActions.tsx:126`），全部面选中时未在坞侧拦截，靠运行时拒绝。

* \[P1]\[不一致] 圆角参数范围 / 默认 / 0 还原：同第 3 节 ——draw `0–50` 默认 0、`0–32` 默认 4、退回 0 还原；pipeline `pct` min1 默认 20、`segs` min1 默认 4，`pct=0` 抛错、0 段不可达（`FilletControls.tsx`、`fig-fillet.ts:69`）。

* \[P2]\[多余] 「拆出选中面」按钮出现在面坞：draw 拆面只在 shape 坞（对象态 `facePick`，`edit.js:1126–1137`）；pipeline `FaceActions.tsx:134–136` 复制了一份拆面入口。

* \[P2]\[不一致] 说明文案简化：draw `index.html:422–423` 三档删面 + 圆角基准说明；pipeline `editHintOf` 100 为简化版。

* 备注：面坞在 draw 与 pipeline 都不放填充 / 样式控件（填充归 shape 坞），此项无差异。

### 修复建议



* `FaceActions` 消融面禁用口径对齐 draw：`faces.length===0 || faces.length>=faceTotal` 时禁用并给理由（「全部面都选中时拒绝；要整件删请删部件」）。

* `FilletControls.tsx` + `fig-fillet.ts` 对齐 0 基准 / 0 段语义（同第 3 节）。

* 移除面坞重复的拆出面按钮；拆面入口只保留对象态 shape 坞（`PartPointFields.tsx`）。

* 面坞说明文案对齐 draw `index.html:422–423`。



***

## 5. field（引力场）

### draw 证据



* DOM：`web\index.html` `#dock-field`，429–438 行。半径 `#fieldR` min2 max40 step1 默认 14（435）；note「开启后按住左键拖动，半径内的点跟着走；关掉面板即退出引力场」（436）。

* 绑定 / 落盘：`dockBindings.js` `fieldDock` 330–340——`state.fieldR = value/100`，属 view 组，**不进工程、不落盘**，只 `draw()` 重绘。

* 画布范围显示：`view\render.js` `drawField` 1622–1633—— 仅 `state.mode==='edit'`，光标处虚线半径圈 `rgba(120,225,185,.7)`、`setLineDash([5,4])`、线宽 1.2，半径 `max(4, fieldR*scale)`。

* 开关联动：`dockRegistry.js` `field` 属 `tool` 组（29）；`openDock` 顶掉 field 时 `state.field=false`（106–110）；`closeDock` 关 field 即退出引力场（175–179）。

* 可用态：`modes.js` 切模式 / 换工具一律 `state.field=false`（43/107/148/175/274/329/351）；`inspector.js:334–336` field 按钮仅 `boneEdit` 隐藏；`ui\toolbar.js:32–39` 非 edit 拒绝，开 field `openDock('field')`，关 `closeDock('field')`。

* 拖动算法：`edit.js` `applyField` 1000–1018—— 半径内点按 `t=1-dist/R`、`w=t²(3-2t)` 加权跟手，位移按实例自转逆旋回原始空间；只改当前几何实例的点，不碰权重 / 骨 / 绑定。

### pipeline 现状



* `docks\FieldDock.tsx` 8–33：半径 `2–40` step1（17–26）；note 29–31（开着 / 关闭两种文案）。

* `canvas\paint-field-props.ts`：`fieldStageProps` 13–23（`edit && editSub==='point' && part!==null && !paintPart` 才开 field，19）；`fieldDockProps` 26–30（toggle/setR）。

* 状态：`PaintShell.tsx:154` `fieldOn/fieldR` 默认 `false/14`；487 注入；807 选工具时关 field；810–814 工具栏 field 开关仅 `edit && editSub==='point'` 守卫。

* 开合联动：`docks\dock-events.ts:93–94` `fieldOn` 开 / 关 field 坞；`docks\dock-close.ts:10` 关 field 坞即 `setFieldOn(false)`。

* 拖动算法：`canvas\paint-canvas-field.ts` `fieldRadiusPx` 21–23（`max(4, percent/100*min(w,h))`）；`fieldStep` 34–47；`fieldStepInHandles` 53–71（自转 / 骨帧逆旋）；`usePaintFieldDrag` 77–121（begin/move/end，抬手 `onCommit` 一次落盘）。

* 画布圈：`canvas\paint-canvas-scene.ts` `drawFieldCircle` 329–345（`fieldOn && edit`，光标处虚线圈 `rgba(120,225,185,.7)`、`dash[5,4]`）。

* 指针会话：`canvas\useCanvasPointer.ts:59–90`（field 拖拽会话，`onFieldPoints` commit）。

### 差异



* \[P1]\[不一致] 可用子态范围偏窄：draw field 在 edit 的 point/edge/face 子态都可开（仅 edit/bone 隐藏；`toolbar.js:33` 只拒非 edit）；pipeline gate 限制为 `edit && editSub==='point'`（`dock-availability.ts:43–44`、`paint-field-props.ts:19`、`PaintShell.tsx:813`），edge/face 子态打不开引力场。

* \[P2]\[不一致] 半径计算口径：draw 半径 `fieldR*state.scale`（`edit.js:1003`、`render.js:1627`）；pipeline `percent/100*min(width,height)`（`paint-canvas-field.ts:21–23`）。口径接近（百分比 × 画布短边），但基准量不同，实测光标圈半径与带动范围可能有出入，需手测对齐。

* \[P2]\[一致] 多场：draw 也只有单场 `state.field`，pipeline 同为单场（无差异）。

* \[P2]\[一致] 落盘口径：draw `fieldR/fieldOn` 不落盘（view 组）；pipeline 为 React 会话态、不写 proto（无差异）。

* \[P2]\[不一致] note 文案：draw `index.html:436` 固定一句；pipeline `FieldDock.tsx:29–31` 按开 / 关给两种文案，语义接近。

* \[P0] 无：半径参数、范围圈显示、开关联动、拖动加权算法在 pipeline 均已实现。

### 修复建议



* 放开 field 守卫：`fieldStageProps` / `dock-availability.ts` / `PaintShell.tsx:813` 允许 edit 的 edge/face 子态（对齐 draw，仅 edit/bone 与非 edit 拒绝）；工具栏 field 开关同步放宽。

* 半径口径核对：对齐 draw 的 `fieldR*scale`，或确认 pipeline 短边口径为有意增强并在对照文档标注；手测光标圈半径与实际带动点范围一致。

* note 文案对齐 draw `index.html:436`。



***

## 6. create（创建几何）

### draw 证据



* DOM：`web\index.html` `#dock-create`，440–454 行 —— 类型分段 `#createKinds`（446）、级联选项 `#createOpts`（447）、完成 `#createFinish` / 取消 `#createCancel`（449–450）、说明 `#createNote`（452）。

* 工具清单：`src\shapekit.js` `KINDS` 51–72 行，运行时只有 `line / rect / circle / poly` + `bone`；`OPT` 20–49 行：line 圆角 + 插值点、rect 形状（自由 / 正方形）+ 圆角 + 插值点、circle 顶点数、poly 点吸附 + 圆角 + 插值点。

* 会话与提交：`src\create.js`


  * `applyCreateOpts` 204–232（选项改动作用于待定件 / 刚生成实例）；`syncCreateDock` 234–296（按钮禁用态、note 文案、待定件高亮）；`setCreateKind` 298–309（换工具先收尾当前待定件）。

  * `createClick` 335–363（含图层锁定拦截 337–338）；`finishRect` 365–391；`finishPoly` 393–427（首点吸附闭合门槛 3 点）；`finishBoneChain` 429–458（骨链门槛 2 点）。

  * `commitCreate` 469–478（定稿落盘，`lastCreate` 清空）；`discardCreate` 481–514（取消删除待定件 / 刚生成实例）；`undoCreateStep` 537–567（Ctrl+Z / Backspace 弹出逐点链最后一个待定点）。

* 收尾手势：`src\interact\contextMenu.js` 50–56——line/poly 右键收尾，骨链右键放弃预览；回车 / 双击收尾在 `create.js` 与键盘监听里。

* 自动开合：`src\dockRegistry.js` `create` 属 `tool` 组（30）；关闭 create 坞退出创建工具并 `cancelPending`（194–199）。

### pipeline 现状



* `docks\CreateDock.tsx`：`TOOLS` 11（`line/rect/circle/poly/bone`）；`NOTES` 13–19；`Options` 21–68（circle 顶点数 30–43、rect 形状 48–60、poly 吸附 61–63、圆角 64、插值点 65）；`CreateDock` 86–167（完成 / 取消 149–154，待定件 note 156–162）。

* `hooks\usePaintCreateSession.ts`：`setCreateOpt` 27–31；`beginPending` 33–42；`commitPending` 45–53（提交后 `pending = null`）；`cancelPending` 55–59。

* `canvas\paint-canvas-create.ts`：`finish` 44–58（形状落成待定件、骨链落盘后退出）；`cancel` 59–64；`down` 66–82（首点吸附闭合 73–77）；`up` 97–111（拖框抬手落件）。

* `canvas\paint-create-keys.ts`：`onKey` 24–32（回车 finish、Esc cancel）；`finishKey`/`cancelKey` 38–44；换工具直接 cancel 47–49。

* `ops\paint-create.ts`：`partFromDrag` 157–195（矩形 / 圆形）；`partFromPoints` 198–224（线 / 多边形 / 骨链）。

### 差异



* \[P1]\[缺失] 逐点待定点回退：draw `undoCreateStep` 537–567 支持 Ctrl+Z / Backspace 弹出线 / 多边形 / 骨链最后一个待定点；pipeline `paint-create-keys.ts` 只挂 Enter/Esc，`usePaintCreateSession` 也没有 points 回退接口，待定点一旦点下只能整链取消。

* \[P1]\[不一致] 落盘后「live 再生」缺失：draw `finishRect`/`finishPoly` 后 `state.lastCreate` 保留，坞里选项改动实时重建刚生成的实例，取消可把该实例删掉（`create.js` 382–388、419–425、481–514）；pipeline `commitPending` 后 `pending = null`（`usePaintCreateSession.ts` 45–53），已提交实例不再受选项调节，也没有「取消删除刚创建实例」的通道。

* \[P2]\[不一致] 骨链右键取消：draw 骨链右键放弃预览（`contextMenu.js` 53–56）；pipeline `PaintCanvas` contextmenu 只对 line/poly finish，bone 右键不主动 cancel（`paint-canvas-create.ts` / `PaintCanvas.tsx` 右键分支），可能落到对象右键菜单（待实测）。

* \[P2]\[缺失] 图层锁定理由提示：draw `createClick` 337–338 查锁定并写日志；pipeline `beginPending` 33–42 静默拒绝，坞侧没有锁定理由提示。

* \[P2]\[不一致] 换工具收尾口径：draw `setCreateKind` 298–309 先 `finishPending` 再换类型；pipeline `useCreateKeys` 47–49 换工具直接 cancel，未先收尾待定件（待实测）。

* \[P0] 无：五类工具、拖框 / 逐点、吸附闭合、完成 / 取消、选项级联、创建撤销步在 pipeline 均有接线。

### 修复建议



* `usePaintCreateSession.ts`：待定件 `points` 上加 `popLastPoint()`，在 `paint-create-keys.ts` 的 Backspace / Ctrl+Z 分支调用（对齐 `undoCreateStep`：空链只清预览，不写撤销步）。

* `usePaintCreateSession.ts` / `CreateDock.tsx`：补 `lastCreate` 语义 —— 定稿后保留刚生成实例作为选项再生对象，取消按钮在该阶段删实例；或明确在对照文档标注「pipeline 待定件阶段即 draw lastCreate 阶段，定稿后不再再生」为有意差异。

* `PaintCanvas.tsx` 右键分支：bone 链右键走 `cancel()`，对齐 draw `contextMenu.js` 53–56。

* `usePaintCreateSession.ts`：图层锁定时把 policy 的 `reason` 透传到 `CreateDock` note 行（对齐 draw `createClick` 337–338）。



***

## 7. brush（手绘笔刷）

### draw 证据



* DOM：`web\index.html` `#dock-brush`，456–485 行 —— 工具分段（笔刷 / 橡皮）462–466；橡皮级联（精细擦除 / 整笔擦除）470–474；颜色 `#brushColor` 默认 `#5b93c9`（476）；粗细 `#brushWidth` range `0.002–0.08` step `0.002` 默认 `.012`（477）；浓度 `#brushAlpha` range `10–100` step `5` 默认 `90%`（478）；完成 `#paintDone` / 清空 `#paintClear`（480–481）；note `#paintNote`（483）。

* 会话：`src\paint.js`


  * `syncPaintDock` 31–58（按 edit 目标 / 对象态显隐；橡皮擦除时颜色 / 浓度禁用 46–47）；`startStroke` 60–82（图层锁定拦截 67–68）；`endStroke` 84–102（不足 2 点丢弃）。

  * `finishPaint` 104–139：编辑 + 目标手绘 → 追加；编辑 + 目标几何 → 绑定笔迹；对象态 → 新建手绘实例；手绘实例 tool 留 brush，几何实例回 select（130）。

  * `clearPaint` 141–150（丢本批笔迹）；`eraseAt` 246–308：对象态扫当前层所有可见 paint/geo 笔迹（277–289），编辑态只扫当前实例；一次擦除拖动只压一次 undo（`eraseUndo` 标志 292）；`changeList` 311–327。

* 自动开合 / 互斥：`src\dockRegistry.js` `brush` 属 `tool` 组（31）；被别的 dock 顶掉时 `finishPaint()` 并退出笔刷工具（101–105）；关闭 brush 坞同样 `finishPaint()`，编辑手绘实例退回对象态（180–193）。

### pipeline 现状



* `docks\CreateDock.tsx` `BrushPanel` 176–305：工具分段 180–208；橡皮级联 210–238；颜色行 246–255；粗细行 256–268；浓度 / 橡皮半径行 271–285；完成 / 清空 288–295；笔数与目标 note 296–300。

* `hooks\usePaintBrush.ts`：`on / eraser / color / width / alpha / strokes` 36–41；默认 `color '#e4572e'`、`width 4`、`alpha 1`（38–40）；`toggle` 62；`setEraser` 63；`start / move / end` 67–73；`erase` 74–79（`eraseStrokes(strokes, point, max(2,width), eraser==='fine')`）；`clear` 80；`reset` 81。

* `hooks\paint-brush-session.ts`：`finish` 77–92（追加目标检测 74；完成后 `brush.reset()` 90）；`eraseAt` 95–112（`append === null` 只刷会话 strokes 97–100；`commitErase` 每次 drag done 落编辑 109）；`dock` 124–138；`brushDockProps` 154–159。

* 落盘：`ops\paint-mutations.ts` `brushActions` 237–262——`strokeCreate`（新建）/ `strokeAdd`（追加）/ `strokeErase`（整表替换笔迹）。

### 差异



* \[P1]\[缺失] 对象态橡皮擦不到已落盘笔迹：draw `eraseAt` 277–289 在对象态扫当前层所有可见 paint/geo 笔迹；pipeline `append === null` 时只擦内存会话 strokes（`paint-brush-session.ts` 97–100、`usePaintBrush.ts` 74–79），已提交实例的笔迹不受橡皮影响。

* \[P1]\[不一致] 擦除撤销粒度：draw 一次擦除拖动只压一次 undo（`eraseUndo` 标志，`paint.js` 292）；pipeline `commitErase` 每次 drag done 落一次编辑（`paint-brush-session.ts` 109），没有同一会话内聚合，一次拖动可能拆成多个撤销步（待实测）。

* \[P2]\[不一致] 默认值 / 量纲：draw `color #5b93c9`、`width 0.012`（range `0.002–0.08`）、`alpha 90%`（`index.html` 476–478）；pipeline `color #e4572e`、`width 4`（range `1–40`）、`alpha 1`（`usePaintBrush.ts` 38–40）。颜色、粗细量程、浓度默认都对不上。

* \[P2]\[不一致] 橡皮下颜色 / 浓度禁用态：draw 橡皮擦除时颜色、浓度控件 disabled（`paint.js` 46–47）；pipeline 颜色行在擦除时整行隐藏（`CreateDock.tsx` 244–269），无 disabled 形态。

* \[P2]\[缺失] 图层锁定手绘拦截：draw `startStroke` 67–68 查锁定并写日志；pipeline `usePaintBrush` / `paint-brush-session` 无锁定检查。

* \[P2]\[不一致] 完成后工具分流：draw `finishPaint` 130 几何实例回 select、手绘留 brush；pipeline `finish` 后 `brush.reset()`（`paint-brush-session.ts` 90），无此分流提示。

* 关联全局项：关闭「手绘」坞不会结束笔刷（见第 0 节 G1）。

### 修复建议



* `paint-brush-session.ts`：对象态 `append === null` 时橡皮目标改为当前层已落盘笔迹（对齐 draw `eraseAt` 277–289），走 `strokeErase` 整表替换；编辑态维持只擦当前实例。

* `paint-brush-session.ts`：一次擦除拖动聚合为一次 `strokeErase` 提交（对齐 draw `eraseUndo` 只压一次 undo），抬手才落盘。

* `usePaintBrush.ts`：默认值对齐 draw（`#5b93c9`、粗细量程 `0.002–0.08`、浓度默认 90%），量纲与运行时 fig 笔画默认值一并核对。

* `CreateDock.tsx` 橡皮态：颜色 / 浓度行改为 disabled 而非隐藏（对齐 draw `paint.js` 46–47）；补图层锁定拦截与完成后工具分流提示。



***

## 8. rigtree（骨架树）

### draw 证据



* DOM：`web\index.html` `#dock-rigtree`，487–501 行 —— 树 `#skTree`（493）；IK 链名 `#skIkName`（494）；`#skIkSet` 设为 IK 链（496）；`#skIkClear` 取消 IK（497）；note 说明缩进 / 连接线 / 虚线挂点（499）。

* 树渲染：`src\rig\ui.js` `renderBoneTree` 49–79—— 父子缩进 `paddingLeft 8+depth*14`（61）；dot 连接符（62–64）；节点名 `name · id` + role `[label]`（65–68）；点击 `selectBone`（71）；选中项 `scrollIntoView`（73–77）；`treeRows` 23–47（成环 / 断父兜底）。

* IK 按钮接线：`src\ui\skeletonPanel.js` `skIkSet` 182–197（仅骨架・树页 + 单选骨可用）；`skIkClear` 198–207；链名与禁用态由 `syncSkeletonUI` 刷新。

* 树点击多选：`src\interact\skeletonDrag.js` 34–37（Shift 点击加减选）。

* 自动开合：`src\dockRegistry.js` `rigtree` 属 `tool` 组（32）；骨架态开 rigtree 把 `skTab` 置 tree（129–139）；编辑・骨架多骨让位给「选中」面板（69–84）。

### pipeline 现状



* `docks\SkeletonDocks.tsx` `SkeletonTreeDock` 12–48：空骨架提示 23；列表 26–44；`paddingLeft 8+depth*12`（35）；dot（40）；节点名 `name（id）`（41）；长度 tag（42）；`onClick` 单选 `onPick`（37）；键盘 Enter/Space 选中 38。

* 挂载：`docks\SkeletonPanels.tsx` 26–27（骨架・树页、编辑・骨都挂树）。

* 树坞内无 IK 控件：设 / 取消 IK 全部在 `SkeletonPoseDock`（见第 10 节）。

### 差异



* \[P1]\[缺失] 树坞内 IK 链设置 / 取消 + 链名行：draw `#skIkName` / `#skIkSet` / `#skIkClear`（`index.html` 494–497、`skeletonPanel.js` 182–207）；pipeline `SkeletonTreeDock` 无任何 IK 控件，设 / 取消挪到姿态坞（`SkeletonDocks.tsx` 109–114），树坞也没有链名显示行。

* \[P2]\[不一致] Shift 加减选：draw 树点击 Shift 走 `toggleSelection`（`skeletonDrag.js` 34–37）；pipeline 树 `onClick` 直接 `onPick` 单选（`SkeletonDocks.tsx` 37），无 Shift 累积。

* \[P2]\[缺失] 父子连接线 / 偏移挂点虚线 / 角色标签：draw dot 连接符 + role `[label]`（`ui.js` 62–68）；pipeline 仅 `paddingLeft` + dot（`SkeletonDocks.tsx` 35、40），无连接线、无 role 显示。

* \[P2]\[缺失] 选中节点滚动入视图：draw `scrollIntoView`（`ui.js` 73–77）；pipeline 树坞无对应处理。

* \[P2]\[不一致] 节点副标题口径：draw 显示 `name · id`；pipeline 显示 `name（id）` + 长度 tag（`SkeletonDocks.tsx` 41–42）。

### 修复建议



* `SkeletonDocks.tsx` `SkeletonTreeDock`：补 IK 链名行 + 设为 IK 链 / 取消 IK 两颗按钮（对齐 draw `index.html` 494–497），禁用条件对齐 `skeletonPanel.js` 182–197（骨架・树页 + 单选骨 + 链长 ≥2）；姿态坞保留 toggle 即可，避免两处重复。

* 树项点击接 `onPick(id, event.shiftKey)`，Shift 走多选累积（对齐 `skeletonDrag.js` 34–37）。

* 树项补 role 标签与缩进连接线样式；选中项 `scrollIntoView({ block: 'nearest' })`。



***

## 9. rig（骨架结构）

### draw 证据



* DOM：`web\index.html` `#dock-rig`，503–556 行 —— 骨名 `#skBoneName`（509）；父骨下拉 `#skParent`（510）；长度 `#skLen`（511）；角度 `#skAng`（512）；添加根骨 `#skAddRoot` / 添加子骨 `#skAdd` / 删除骨 `#skDel`（514–516）；绑定实例 `#skBind`（519）；权重 details `#skWeightSect`（521–540：归点方法 524–529、影响半径 531、显示缓冲区 532、半径内 533、应用 / 重置锚点 535–536）；help details `#skWHelpSect`（541–548）；已绑定 details `#skBoundSect`（549–553）；空骨架 note `#skRigNote`（555）。

* 结构写操作：`src\rig\bone.js`


  * `addChildBone` 53；`reparentBone` 79–116（只改 parent 与局部偏移，世界位 / 世界角度不动；拒绝挂自己 / 后代 / 不存在骨）；`reparentChildren` 123–165（多选批量换父）。

  * `deleteBone` 167–208（删骨树、解绑部件 / 实例，选择回收）。

  * `dragBoneEnd` 211–228（拖末端改长度 / 静息角，子骨随父延长）；`syncConnectedChildren` 231–241（起点贴在父骨末端的子骨跟着延长）；`dragBoneOrigin` 244–259（拖起点 = 父骨末端 + 本骨起点节点一起拖）。

* 坞内接线：`src\ui\skeletonPanel.js`—— 添加根骨 99–112（画布中心 + 网格偏移）；添加子骨 113–123；删除骨 124–141（失败回滚 + 日志）；`skBind` 142（`toggleBindPick`）；父骨下拉 155–175（先取目标值再 `pushUndo`）；骨长 / 静息角字段 220–239；缓冲区开关 242–246。

* 绑定拾取：`src\binding.js` `beginBind` 70–103、`toggleBindPick`；选中骨时点画布实例完成绑定，反之亦然。

* 自动开合：`src\dockRegistry.js` `rig` 属 `tool` 组（33）；开 rig 坞进编辑・骨（140–147）；多骨让位「选中」面板（69–84）；关闭 rig /weight 坞退出笔刷（166–173）。

### pipeline 现状



* `docks\SkeletonDocks.tsx` `RigDock` 157–216：空骨架添加根骨 184–192；未选骨提示 193–194；选中后挂 `BonePanel` 196–212。

* `docks\BonePanel.tsx` 22–95：头行 `name ?? bone`（48）；多选 `BatchParent` 50；单选 `BonePoseBlock` 52；diag 行 54–58；复位姿态 59–70；`BoneIdentityBlock` 71；`BoneStructureBlock` 72–85。

* `docks\BoneIdentityBlock.tsx` 18–45：静息角 `NumberField` 22–30；骨名 `TextInput` 32–42。

* `docks\BoneStructureBlock.tsx` 25–58：`BoneLenField` 39–49；`BoneParentField` 50–52；`PartBinds` 53–55。

* `docks\PartBinds.tsx` 16–75：部件行 39–44；绑到当前骨 / 解绑按钮 45–67。

* `docks\BatchParent.tsx` 17–60；`PaintBoneBatch.tsx` 17–84（骨架共同能力：半径 / 应用 / 缓冲区）。

* 结构拖拽：`hooks\usePaintRig.ts` 40–83；`canvas\canvas-pointer-handlers.ts` 283–304（origin 拖起点 283–291；end 拖末端 293–304）；`canvas\paint-bone-down.ts` 24–71（命中骨段 / 起点 / 末端）。

### 差异



* \[P1]\[缺失] 骨架结构坞内「绑定实例」画布拾取入口：draw `#skBind` → `toggleBindPick`（`index.html` 519、`skeletonPanel.js` 142、`binding.js` 70–103）；pipeline `RigDock` 无 toggleBind 按钮，绑定拾取只在对象态工具条（`hooks\usePaintBind.ts` 39–56）。编辑・骨态坞内只有 `PartBinds` 逐行绑 / 解绑（`PartBinds.tsx` 45–67），不能在画布上点实例绑到当前骨，也没有「骨选实例 / 实例选骨」的双向拾取入口。

* \[P2]\[不一致] 骨头汇总行：draw `#skBoneName` 含 `name · id ← parent · role`（`ui.js` 126–129）；pipeline 头只显示 `name ?? bone`（`BonePanel.tsx` 48），父 /role 不汇总显示。

* \[P2]\[缺失] help 说明 details：draw `#skWHelpSect` 541–548 三段权重说明；pipeline rig 坞无帮助说明区。

* \[P2]\[不一致] 添加根骨落点：draw 放画布中心 + 网格偏移（`skeletonPanel.js` 103–105）；pipeline `addRoot` 走 `boneChain.addRoot`（`usePaintBoneChain.ts` 25–31），落点口径需实测核对。

* \[P2]\[待实测] 拖起点 / 末端子骨跟随：draw `syncConnectedChildren`（`bone.js` 231–241）保证起点贴在父骨末端的子骨跟着延长；pipeline `dragTipOf` / `dragOriginOf`（`canvas-pointer-handlers.ts` 283–304）口径需实测核对子骨是否随父延长。

* 对齐项：父骨下拉剪自己后代、换父保世界位、增删骨拒绝理由、多选批量换父、骨架共同能力（半径 / 应用 / 缓冲区）在 pipeline 均有接线。

### 修复建议



* `RigDock.tsx` / `usePaintBind.ts`：在编辑・骨坞补「绑定实例」按钮，接 `bind.toggle()`，点亮后画布点实例绑到当前骨（对齐 draw `#skBind` + `binding.js` 70–103）；双向拾取（选中骨 → 点实例 / 选中实例 → 点骨）按 draw `toggleBindPick` 口径补全。

* `BonePanel.tsx` 头行：补父骨 /role 汇总显示（对齐 `ui.js` 126–129）；补 help 说明 details（对齐 `index.html` 541–548）。

* `usePaintBoneChain.ts`：添加根骨落点对齐 draw 画布中心 + 网格偏移；实测核对 `dragTipOf` / `dragOriginOf` 子骨跟随，缺则在 `bone.js` 对应运行时函数里补 `syncConnectedChildren` 口径。



***

## 10. pose（姿态）

### draw 证据



* DOM：`web\index.html` `#dock-pose`，559–578 行 —— 空骨架块 `#skEmptyRig`（565–568，含「进入骨架编辑」`#skCreateRig`）；骨名 `#skBoneNamePose`（570）；复位姿态 `#skPoseReset`（571）；IK 开关 `#skIkToggle`（572）；已绑定 `#skBoundHeadPose` / `#skBoundPose`（573–574）；note `#skPoseNote`（575）。

* 姿态写操作：`src\rig\pose.js`


  * `poseDragDelta` 20–23（FK 拖骨段 / 末端，累计姿态增量）；`resetPose` 25–28（清姿态表回静息）。

  * `setIkChain` 149–177（从选中骨沿单链子骨延伸，写 `project.skeleton.ik`）；`clearIkChain` 179–185；`toggleIk` 188–194（IK 开 / 关，末端改回 FK）；`solveIkTo` 197–259（CCD 解算链末端）。

* 画布命中：`src\interact\skeletonDrag.js` 22–104—— 起点只选择；骨段 / 末端拖 FK；IK 链末端拖解算；起点拖转父骨。

* 撤销：姿态拖拽会话一次撤销（`pushUndo` 起拖，`markDirty` 收尾）；复位先 `pushUndo`（`skeletonPanel.js` 176–181）。

* 自动开合：`src\dockRegistry.js` `pose` 属 `tool` 组（34）；骨架态开 pose 坞把 `skTab` 置 pose（129–139）；关闭 pose 坞不影响骨架结构。

### pipeline 现状



* `docks\SkeletonDocks.tsx` `SkeletonPoseDock` 50–155：当前骨 note 96–98；姿态增量行 100–103；复位 / 设为 IK 链 / 取消 IK / IK 开关 105–118；链名行 119–123；缓冲区 / 前置轮廓开关 124–131；进入骨架编辑 134–138；已绑定部件 `PartBinds` 141–152。

* `hooks\usePaintPose.ts`：`beginPose` 19–25（姿态会话起拖）；`resetPose` 27–30；`undoStep / redoStep` 33–49；换素材清场 51。

* `hooks\usePaintIk.ts`：`setIkChain` 9–15（`ikChainFrom` 求链长 ≥2）；`clearIk` 16；`toggleIk` 17；换素材清空 18。

* `ops\paint-pose.ts`：`poseAfterDrag` 15–19（FK 增量）；`ikChainFrom` 22–43；`solvePoseTo` 50–76（IK 解算）。

* 画布接线：`canvas\canvas-pointer-handlers.ts` 230–240（姿态拖拽分派）；`canvas\paint-bone-down.ts` 24–71（命中骨段 / 起点 / 末端，IK 末端判定 57–59）。

### 差异



* \[P1]\[不一致] IK 链不持久化：draw `setIkChain` / `clearIkChain` / `toggleIk` 写 `project.skeleton`（`pose.js` 174–185、192，`touchSkeleton`）；pipeline `usePaintIk` 仅会话态，换素材清空、不写工程（`usePaintIk.ts` 1、18）。

* \[P2]\[不一致] 已绑定列表口径：draw `renderBoundList` 显示 `shape.name · layer.name`，行内解绑（`ui.js` 81–106）；pipeline `PartBinds` 显示 part id + binds tag（`PartBinds.tsx` 42–43），行内绑 / 解绑等价。

* \[P2]\[多余] 姿态增量数值行：draw 姿态坞无增量数字显示；pipeline 多一行「姿态增量 °」（`SkeletonDocks.tsx` 100–103）。

* \[P2]\[缺失] 空骨架 / 操作说明文案简化：draw `#skPoseNote` 完整约定（`index.html` 575）；pipeline note 为简化版（`SkeletonDocks.tsx` 97、147）。

* 对齐项：FK 拖骨段 / 末端、IK 拖链末端 CCD、起点拖转父骨、姿态会话撤销、复位一步、绑定实例跟随变形在 pipeline 均有接线。

### 修复建议



* `usePaintIk.ts`：IK 链写入素材骨架（对齐 draw `project.skeleton.ik`），区分「链结构持久化」与「IK 开关会话态」；若保持会话态为有意设计，在对照文档中标注并说明后续补盘计划。

* `PartBinds.tsx`：绑定行补 `layer.name` 副标题（对齐 `ui.js` 89）；姿态增量行确认是否保留，多余则从 `SkeletonPoseDock` 移除。

* `SkeletonPoseDock.tsx`：note 文案对齐 draw `#skPoseNote`（FK 拖段 / 末端、实例跟随、复位回静息、结构与归点在编辑・骨架）。



***

## 11. weight（归点）

### draw 证据



* DOM 分两处：


  * 骨架结构坞权重 details `#skWeightSect`，`index.html` 521–540：归点方法 范围 / 手动（524–529）；影响半径 `#skWRadius`（531）；显示缓冲区 `#skWBuf`（532）；半径内 `#skWRangeCount`（533）；应用范围权重 / 重置权重锚点（535–536）。

  * 独立笔刷属性坞 `#dock-weight`，580–601：笔刷 添加影响 / 移除影响 Alt（586–590）；权重 正常 / 0 权（592–596）；笔刷大小 `#skWBrush` range `0.02–0.4` step `0.01` 默认 `.09`（598）；常驻说明 `#skWNote`（599）。

* 权重写操作：`src\rig\weights.js`


  * `applyRangeWeights` 276–301（半径内按距离写当前骨，半径外摘掉当前骨，别的骨不动）；`rangeCountOf` 304–317（半径内点数）；`rangeCountOfMany` 320（多选批量统计）。

  * `addBoneWeight` 343–350（当前骨顶到 1，其余按原比例保留）；`removeBoneWeight` 352–359（摘当前骨，剩余归一，摘空无权重）；`brushIndicesAt` 451–468（笔刷半径内点索引）；`brushApply` 502–526（一笔没改不出撤销步）。

* 画布归点：`src\interact\skeletonDrag.js` `weightOp` 145–148（Alt / 移除 / 0 权 → remove）；`weightDown` 149–182（落点只看当前骨可改实例，起推临时表）；`resetWeightsRigid` 186–225（半径归零 + 逐点表回全刚体等权）；`hasResettableWeight` 227–236；`applyRangeToBone` 238–255（无绑定目标 / 半径 0 拒绝）。

* 状态开关：`src\modes.js` `setWeightBrush` 383–409（开笔刷才开 weight 坞，换骨 / 离面清场）；`setWeightMethod` 412–418；`setWeightMode` 421–429；`setWeightKind` 432–437。

* 自动开合 / 互斥：`src\dockRegistry.js` `weight` 属 `tool` 组（35）；被别的坞顶掉退出涂抹（112–115）；关闭 weight /rig 坞退出笔刷（166–173）。

### pipeline 现状



* `docks\PaintWeightDock.tsx` 10–59：方式 范围 / 手动 分段 16–40；统计行 41–43；不可用理由 44；动态 message 45–49；按方式切换 `WeightBrushFields` / `WeightRangeFields` 50–54；`WeightOverlays` 55；未选骨提示 56。

* `docks\WeightFields.tsx`：`WeightBrushFields` 7–42（添加 / 移除 11–16；正常 / 0 权 19–24；笔刷大小 0.02–0.4 26–39）；`WeightRangeFields` 44–83（影响半径 52–68；半径内点数 69–72；应用 / 重置 73–79）；`WeightOverlays` 86–99（缓冲区 / 前置轮廓）。

* `hooks\usePaintWeight.ts`：`canActivate` 315（编辑・骨 + action.enabled）；`effectiveOp` 97–100（Alt / 移除 / 0 权 → remove）；`brushRows` 102–114；`press` 165–194；`drag` 196–209；`release` 211–218（抬手提交 `weights`）；`applyRange` 220–230（`weightsAll` 按范围写）；`toggle` 273–286；`setMethod` 287–290；`resetWeights` 304–309（`weightsReset`）；`useWeightReset` 245–262（换骨 / 离面清场）；返回句柄 342–371。

* `hooks\usePaintWeightFor.ts` 9–19（参数打包透传）。

* 预览：`canvas\paint-weight-overlay.ts` 139–198（点状态 off/one/multi、hover、刷圈）；`canvas\paint-weight-marks.ts`（缓冲区 / 前置轮廓开关状态）。

* 挂载：`docks\SkeletonPanels.tsx` 64（`editSub === 'bone'` 即挂 `weightDock`）；`docks\paint-right-props.tsx` 79（`weightDock` 构造）。

### 差异



* \[P1]\[不一致] 归点坞自动开合：draw `#dock-weight` 只在 `weightBrush` 开时由 `setWeightBrush` 打开（`modes.js` 399–404），关闭坞退出笔刷（`dockRegistry.js` 166–173）；pipeline `weightOn` 恒 `false`（`PaintShell.tsx` 495），`dock-events.ts` 95–96 不会自动开 / 关；`weightDock` 在 `editSub === 'bone'` 即渲染（`SkeletonPanels.tsx` 64），与 draw「笔刷开关驱动坞」的口径不一致。

* \[P2]\[不一致] 范围 / 手动分区：draw 范围字段在 rig 坞权重 details（`index.html` 521–538），手动笔刷字段在独立 `#dock-weight`（580–600）；pipeline 合并进一张归点坞，方式切换（`PaintWeightDock.tsx` 16–54）。位置差异，功能等价。

* \[P2]\[缺失] 常驻说明文案：draw `#skWNote` 599 完整说明（添加顶到 1 其余按比例、Alt 临时移除、范围归点在结构坞）；pipeline `message` 为动态提示（`usePaintWeight.ts` 216、228、307），无常驻说明行。

* \[P2]\[不一致] 统计口径位置：draw 半径内点数 / 权重统计在 rig 权重区；pipeline 统计行在归点坞顶部（`PaintWeightDock.tsx` 41–43）。

* 对齐项：添加 / 移除 / 正常 / 0 权、Alt 临时移除、笔刷半径 `0.02–0.4`、范围应用（半径内写当前骨、半径外摘掉）、重置（半径归零 + 逐点表回全刚体）、缓冲区 / 前置轮廓开关、点状态 off/one/multi、hover / 刷圈预览、换骨 / 离面清场在 pipeline 均有接线。

### 修复建议



* `PaintShell.tsx` / `dock-events.ts`：`weightOn` 改为由 `weight.active`（笔刷开关）派生，对齐 draw `setWeightBrush` 开合口径；关闭归点坞退出笔刷（对齐 `dockRegistry.js` 166–173）；`SkeletonPanels.tsx` 64 按开合状态而非 `editSub` 决定是否挂坞。

* `PaintWeightDock.tsx`：补常驻说明 note（对齐 `#skWNote` 599）；统计行位置按 draw 口径归到范围区，或在文档中标注合并为有意设计。

* `usePaintWeight.ts`：核对一笔没改不出撤销步（对齐 `brushApply` 502–526）；`applyRange` 拒绝条件对齐 `applyRangeToBone` 238–255（无绑定目标 / 半径 0 禁用并给理由）。



***

## 12. selection（选中）

### draw 证据



* DOM：`web/index.html:603-695`。`#dock-selection` 分五段：


  * 选中列表 `#selListSect`：计数 `#selCount`（`N 项（X 实例 / Y 骨）`）、`#selList` 行（类型徽标「实例 / 骨」+ 名称・图层 + 移除按钮）。

  * 骨架共同能力 `#selBoneTools`（编辑・骨架多选骨时才显）：作用对象 `#selBoneCount`、影响半径 `#selBoneWtR`、半径内 `#selWRangeCount` + 应用 `#selWApply`、显示缓冲区 `#selBoneBuf`、说明 note。

  * 活动操作 `#selActionsSection`：绑定 `#selBindBtn`、解绑 `#selUnbindBtn`、绑定子骨 `#selChildBindBtn`、绑定父骨 `#selParentBindBtn`、组合 `#selGroupBtn`、解组 `#selUngroupBtn`、合并实例 `#selMergeBtn`、外裁剪 `#selTrimBtn`、内裁剪 `#selTrimInBtn`、求并 `#selUnionBtn`、删除选中对象 `#selDeleteBtn`、清空选择 `#selClearBtn`。

  * 所有操作 `#selAllOps`：`#selOpsTree` 按「关系 / 编组・合并 / 布尔运算 / 删除」四组折叠，被拦操作带理由（`ui/selectionPanel.js:58` 代理转发；`ui.js:80-125` 建树与同步禁用态）。

  * 说明 `#selNoteSect`：绑定对称 / 组合 / 合并 / 布尔的口径文案（`index.html:689-693`；`ui.js:172-188` 按混合选择 / 多实例 / 多骨 / 同组 / 双实例动态出提示）。

* 选择集真源：`src/objsel.js`（`replaceSelection` 128-138、`toggleSelection` 140-175、`addSelection` 179-194、`clearSelection` 217-226、`reconcileSelection` 249-261；组合展开 `expandGroupRefs` 105-126）。

* 联动规则：`src/selection.js:113-133` 单选实例 → `openDock('shape')`；`src/dockRegistry.js:95-96` 打开 `selection` 自动藏 `shape`，反之亦然；多选唤出选中坞并关 `shape`（`ui.js:138-139`）；编辑・骨多骨且无实例时 `rig` 让位 `selection`（`dockRegistry.js:69-84, 91-94`）。

* 动作可用性策略：`src/operationPolicies.js:221-261`（`selectionPanelView`），各按钮的 enabled / 禁用理由 /hint 由 `bindOperationView` 19-62、`unbindOperationView` 64-74、`groupSelectionView` 109-125、`ungroupSelectionView` 127-139、`booleanSelectionView` 143-165、`mergeSelectionView` 170-180、`relParentView` 185-219 给出。

* 按钮订阅：`src/ui/selectionPanel.js:21-72`；坞渲染：`src/ui.js:133-230`。

* 落盘 / 撤销：绑定走 `binding.js`，组合 / 解组 / 合并 / 布尔 / 删除走 `objects.js` / `edit.js`，均经 `pushUndo` + `markDirty`；动作失败把 reason 写日志（`selectionPanel.js:25-55`）。

### pipeline 现状



* 组件：`host/paint/docks/PaintSelectionDock.tsx:11-46`；列表 / 编组 / 布尔小段 `docks/SelectionParts.tsx:9-60`；纯计算 `docks/selection-model.ts:49-94`；选择集 hook `hooks/usePaintSelection.ts:153-209`；组装 `docks/paint-right-props.tsx:34-55`（`selectionDockOf`）；骨架共同能力 `docks/PaintBoneBatch.tsx:17-82`。

* 已有按钮：组合 / 解组、合并 / 外裁剪 / 内裁剪 / 求并（`AreaButtons`）、清空选择、删除选中、解绑选中。

* 选择集规则与 draw 对齐：Shift 加减选、单选换整组、删后剔除失效 id（`usePaintSelection.ts:31-33, 47-112, 141-148, 193-206`）；组合成员整组参与选择（`usePaintSelection.ts:162-176`）。

* 显隐闸门：`PaintSelectionDock` 只在选择数 >1 时由 `selectionDockOf` 挂出（`paint-right-props.tsx:37`）；编辑・骨多骨链路在 `docks/dock-events.ts:62-68`。

### 差异



* \[P1]\[不一致] 「绑定」入口不在选中坞：draw `#selBindBtn` 在选中坞内直接进绑定拾取（支持 N 骨 × M 实例建绑，标签随选择集变，拾取提示见 `operationPolicies.js:30-48`）；pipeline 选中坞无绑定按钮，对象态尚可由顶栏 `paint-bind`（`docks/ToolbarGroups.tsx:86-89` + `hooks/usePaintBind.ts:38-55`，支持多选 parts /selBones）发起拾取；但**编辑・骨多选态**顶栏只有 `EditTools`，无绑定按钮，选中坞也无入口，整条拾取流在该态无法触发。

* \[P0]\[缺失] 「绑定子骨 / 绑定父骨」（relParent 超级选择换父骨）整段缺失：draw `#selChildBindBtn` / `#selParentBindBtn`，策略 `operationPolicies.js:185-219`（单选骨才可进拾取；Shift 攒多根；Esc / 右键取消）；pipeline 无对应拾取流 —— 骨面板只有 `BoneParentField.tsx` / `BatchParent.tsx` 下拉式换父，交互形态与 draw 不同。

* \[P1]\[缺失] 「所有操作」折叠分组树缺失：draw `#selOpsTree` 四组折叠 + 被拦理由（`ui.js:80-125`）；pipeline 只有常驻按钮，禁用理由仅写在 `title`（`SelectionParts.tsx:42-47, 65-68`），不可见分组说明。

* \[P1]\[缺失] 「说明」动态提示段缺失：draw 按混合选择 / 多实例 / 多骨 / 同组 / 恰好两实例出提示（`ui.js:172-188`）；pipeline 仅一行同组归属提示（`PaintSelectionDock.tsx:20-24`）。

* \[P1]\[不一致] 列表行形态：draw 行 = 类型徽标 + 名称・图层 + 「移除」小按钮（`ui.js:192-230`）；pipeline 整行是一颗 `.btns` 按钮、无类型徽标，骨名走 `boneLabel`（`SelectionParts.tsx:17-31`）。

* \[P1]\[不一致] 骨架共同能力显隐口径：draw 仅在 `edit·bone` 且多选骨、无实例时显示（`ui.js:140-141`）；pipeline `boneBatchOf` 只要求 `selBones.length > 0`（`paint-right-props.tsx:19-32`），单选骨链路未被挡住。

* \[P2]\[缺失] 工具栏「已选 N 项・查看」摘要按钮缺失：draw `#selSummary`（`index.html:178`；`selectionPanel.js:59`）；pipeline 无对应。

* \[P2]\[不一致] 布尔 4 按钮分两排摆（`SelectionParts.tsx:57-60`），draw 常驻一排 + 「所有操作」分组；属排版差异。

### 修复建议



* `PaintSelectionDock.tsx` 补「绑定 / 绑定子骨 / 绑定父骨」三颗按钮，接线到 `actions.onBindPart` 与新增的 relParent 拾取（参考 `operationPolicies.js:185-219` 的单选骨 / 拾取态 / Shift 攒选 / 取消口径）；策略理由落到 `selection-model.ts`。

* `SelectionParts.tsx` 增加「所有操作」分组折叠（关系 / 编组・合并 / 布尔 / 删除）与说明段；列表行补类型徽标（实例 / 骨），名称后挂图层名。

* `paint-right-props.tsx` 的 `boneBatchOf` 显隐对齐 draw：`edit && editSub==='bone' && bones>1 && parts===0`。

* 工具栏摘要按钮若保留，按 draw `#selSummary` 文案「已选 N 项・查看」补回。

* 关联全局项：`shape` ↔ `selection` 手工互斥在 `useDockLayout` 补硬约束（见第 0 节）。



***

## 13. ref（参考图）

### draw 证据



* DOM：`web/index.html:232-250`。文件选择 `#refFile`（accept `image/png,image/jpeg,image/webp,image/gif`）、文件名 `#refName`、`#refCal` 三线定标、`#refClear` 移除、`#showImg` 显示（checked）、`#imgAlpha` 透明度（0–100，step 5，默认 45）、`#calNote` 说明。

* 加载 / 映射：`src/refimage.js:25-44`（`loadRefImage`，失败日志）、`46-53`（`refFitRect`，视口 86% 居中）、`55-77`（`canvasToImage` / `imageToCanvas`，定标前后同一屏位置换算到同一张图）。

* 绘制：`src/refimage.js:79-97`（`drawRef`，`globalAlpha=imgAlpha`；未定标按 fit，定标按 `bh/cx/hip` 映射世界）。

* 定标状态机：`99-108`（`startCal`，未选图先日志）、`110-133`（`calClick`：头顶→脚底→中线；脚底离头顶 <8px 拒绝）、`135-168`（`applyCal`：身高 <10 失败；写 `r.calibrated/bw/bh/cx/hip`；`markDirty` + `fit`）、`213-238`（`drawCalLines`：绿头顶 / 橙脚底 / 蓝中线虚线 + 左下「定标中」提示）。

* 上传 / 移除：`170-196`（`uploadRef`：先 `saveNow`，POST `/projects/:id/ref`，回写 `p.ref`，重载图后自动 `startCal`）、`198-211`（`clearRef`：DELETE API，清图 / 名 / 提示，`markDirty`）。

* 绑定：`src/ui/dockBindings.js:27-44`（选图 / 定标 / 移除 / 显示 / 透明度事件）；默认值 `src/doc/state.js:93-94`（`showImg:true, imgAlpha:0.45`）。

* 落盘：工程 `project.ref = { url, name, calibrated, x0, y0, bw, bh, cx, hip }`；显示 / 透明度是会话态，不进工程（`doc/state.js:195` 的 `STATE_GROUPS.view` 清单）。

### pipeline 现状



* 坞：`docks/RefDock.tsx:8-66`；会话态 `hooks/usePaintRef.ts:32-59`（`show=true, alpha=0.45`，图随 `project.ref.url` 重载，旧图回调不许写回）；动作 `hooks/usePaintRefActions.ts:35-102`（`pick` 上传后自动进定标 `53-54`；`startCal`；`calAt`；`clear`）；换算 `canvas/paint-ref.ts:24-109`（`refFitRect` 86%、`nextCalStep` 83-93、`calFromClicks` 101-109、图像像素↔屏幕双向换算）；绘制 `canvas/paint-canvas-ref.ts:23-82`（`drawRefImage` / `drawCalLines`）；类型 `canvas/paint-ref-types.ts:5-22`；落盘 `ops/paint-ref-apply.ts`（`uploadRef` / `writeProjectRef` / `deleteRef`）。

### 差异



* \[P1]\[不一致] 定标坐标系口径不同（有意适配，记录为风险）：draw 世界单位 = 头高，存 `bh/cx/hip`（`refimage.js:154-160`）；pipeline 世界 = 像素，存 `scale/x0/y0`（`paint-ref.ts:4-6` 注释）。跨工程复用旧 `.ref` 字段会不兼容，两边字段不可直接互读。

* \[P1]\[不一致] 定标按钮禁用态：draw 未选图时点 `#refCal` 只写日志提示、按钮不禁用（`refimage.js:100-102`；`dockBindings.js:33`）；pipeline `disabled={!refs.ready}`（`RefDock.tsx:37`）。

* \[P1]\[不一致] 文件名回退文案：draw `选择图片…`（`refimage.js:31, 207`）；pipeline `未选择` / `参考图`（`usePaintRef.ts:56`）。

* \[P2]\[不一致] 定标虚线 / 提示样式：draw 绿 `rgba(120,220,160,.9)`、橙 `rgba(230,150,110,.9)`、蓝 `rgba(120,170,230,.9)`，底部 11px 提示「定标中：点头顶 / 点脚底 / 点中线」（`refimage.js:217-237`）；pipeline 同色但提示用 monospace 12px、文案「定标 1/3：…」（`paint-canvas-ref.ts:65-80`）。

* \[P2]\[不一致] 文件入口形态：draw 是 `label.file` 直接显示文件名（`index.html:238-241`）；pipeline 隐藏 `<input>` + 「选择…」按钮唤起（`RefDock.tsx:19-36`）。

* \[P2]\[一致] 两边都没有参考图手动拖拽 / 自由变换，只有三线定标；显示 / 透明度均为会话态不落盘。

* \[P0] 无。

### 修复建议



* `RefDock.tsx`：定标按钮去掉 `disabled`，未选图时点出与 draw 一致的提示；文件名回退改「选择图片…」。

* `paint-canvas-ref.ts` 定标提示文案 / 字号对齐 draw；在 `paint-ref.ts` 注释里写明与 draw `bh/cx/hip` 的字段映射差异，避免后续误抄。

* 若要兼容老工程 `.ref`，在 `usePaintRefActions.ts` 读取时按 `calibrated` 字段形状做分支换算。



***

## 14. view（显示 / 视图）

### draw 证据



* DOM：`web/index.html:698-709` 四个开关：`#showOthers` 其他图层（checked）、`#showRef` 坐标轴（checked）、`#showGrid` 网格（checked）、`#solidView` 实色预览（unchecked）。

* 绑定：`src/ui/dockBindings.js:315-326`（`viewDock.mount`：change → `state[name]=checked; draw()`）；默认值 `src/doc/state.js:91-97`。

* 消费点：


  * 网格 `src/view/render.js:77`；坐标轴 `render.js:179`；其他图层 `render.js:229`（非当前层在 `!showOthers` 时跳过）。

  * 实色预览 `src/modePolicy.js:131, 142`（`solidView` 下层 / 实例维度都回到 1，不限态）。

  * 命中拾取 `src/interact/targetPick.js:31, 270`（`!showOthers` 时非当前层不可点）；`targetPick.js:308` 迁入实例时自动打开 `showOthers`。

* 菜单同步：`src/dockRegistry.js:58-65`（`syncViewMenu`：勾选 = `dockIsOpen`）；`src/ui/menus.js:49-62`（视图菜单 checkbox change → `openDock/closeDock`）；`viewMenu` 全 16 个 dock 勾选项 `index.html:62-79`。

* 不落盘：四个字段在 `STATE_GROUPS.view`（`doc/state.js:195`），会话态。

### pipeline 现状



* 坞：`docks/ViewDock.tsx:17-67`；会话态 `hooks/paint-display.ts:5-16`（`DEFAULT_SHOW = { grid:true, axes:true, others:true, solid:false, cameraMask:true }`）；菜单 `docks/DockMenu.tsx:93-107`（勾选 = `layout.isOpen`）；菜单清单 `docks/dock-layout.ts:51-67`（`DOCK_MENU` 15 项，无 `layer`）；挂载 `PaintChrome.tsx:71`。

* 已接线：坐标轴（`axes`）、网格（`grid`）、实色（`solid`，编辑态禁用）；`cameraMask` 仅剪辑区。

* 未接线：`others` 开关 `disabled`（`ViewDock.tsx:34`），`canvas/` 下 grep 不到 `others/showOthers` 消费者。

### 差异



* \[P0]\[缺失] 「其他图层」开关无消费者：draw `showOthers` 同时控制非当前层渲染与命中（`render.js:229`；`targetPick.js:31, 270`）；pipeline 开关禁用，画布不读该字段，无法隐藏 / 隔离其他图层，勾选行为不生效。

* \[P1]\[不一致] 实色预览在编辑态被禁用：draw `modePolicy.js:131/142` 不限态，编辑态也可切实色；pipeline 编辑态 `solid` 勾选 `disabled`（`ViewDock.tsx:61-62`）。

* \[P1]\[不一致] 视图菜单清单：draw `viewMenu` 含全部 16 dock；pipeline `DOCK_MENU` 15 项且无 `layer`（`dock-layout.ts:51-67`）。

* \[P2]\[多余] pipeline 额外 `cameraMask`（摄像机幕布，仅剪辑区 `ViewDock.tsx:45-55`），draw 无此项。

* \[P2]\[一致] 两边四个视图开关均为会话态不落盘；菜单勾选与坞显隐共用同一注册表，同步口径等价。

* 关联全局项：启动默认开 `view`（见第 0 节）。

### 修复建议



* `ViewDock.tsx` 放开 `others` 禁用；在渲染层（参考 `render.js:229`）与命中拾取（参考 `targetPick.js:31, 270`）按 `show.others` 过滤非当前层；迁入实例链路对齐 draw 自动打开其他图层（`targetPick.js:307-308`）。

* 去掉 `solid` 的 edit 禁用，或在代码注释 / 文档写明「编辑态有意强制半透明」的决策，避免与 draw 口径混淆。

* 图层坞若回归右坞，`dock-layout.ts` 的 `DOCK_MENU` / `TOOL_GROUP` 补 `layer`。



***

## 15. log（日志）

### draw 证据



* DOM：`web/index.html:711-719`，裸 `<div id="log">`，无类名、无清空按钮、无级别过滤、无时间戳。

* 写入：`src/core.js:98-109`（`logMsg(lines, ok)`）：lines 归一为数组；`ok===false` 的条目 `p.className='bad'`；追加后 `box.scrollTop = box.scrollHeight` 自动滚底。

* 触发点：全 src 共 218 处 `logMsg`，跨 28 文件（`edit.js 34`、`create.js 13`、`history.js 19`、`layers.js 10`、`binding.js 15`、`refimage.js 10`、`targetPick.js 28`、`menus.js/toolbar.js/titlebar.js` 等）；成功记 `true`，失败 / 拦截记 `false` 并标红。

* 生命周期：会话流水，不落工程、不进撤销；全 src 对 `#log` 的引用仅 `core.js:99` 一处（无清空 / 过滤逻辑）。

### pipeline 现状



* 坞：`docks/PaintLogDock.tsx:8-31`；条目模型 `hooks/usePaintLog.ts:19-29`（`PaintLogEntry { at, text }`；`MAX_ENTRIES=200`；去重只压最后一条 `last.current`；时间戳 `HH:MM:SS`）；落日志入口在 `PaintShell.tsx:499-506`（`statusText` / `detail` 变化即 `push`）；组装 `paint-right-props.tsx:82`。

* 失败与成功同色渲染：`PaintLogDock.tsx:23-27` 条目只画时间戳 + 文案，无 severity / `bad` 类。

* 动作结果日志：素材复制 / 重命名 / 删除走 `usePaintProject.ts:44-78` 的 `notify`；撤销 / 重做状态走 `usePaintHistory.ts:41-64`。

### 差异



* \[P1]\[缺失] 失败条目无样式区分：draw `ok===false` 标 `bad`（`core.js:105`）；pipeline `PaintLogEntry` 无级别字段，失败文案与成功同色（`PaintLogDock.tsx:23-27`）。

* \[P1]\[不一致] 去重口径：pipeline 只压最后一条重复（`usePaintLog.ts:24`）；draw 不去重，每次动作都记一条。

* \[P1]\[不一致] 条目上限：pipeline `MAX_ENTRIES=200` 截断（`usePaintLog.ts:12, 26`）；draw 无上限。

* \[P1]\[缺失] 触发点覆盖不全：draw 在绑定 / 解绑 / 迁入 / 定标 / 裁剪 / 并集 / 图层排序 / 骨架拖拽等具体动作各自记一条带成功失败的日志；pipeline 主要靠状态栏文案变化落日志（`PaintShell.tsx:505-506`），选中坞内组合 / 解组 / 布尔 / 解绑、图层坞增删排序、参考图上传移除等动作的结果日志未逐一核对落位。

* \[P2]\[不一致] 时间戳：pipeline 每条带 `HH:MM:SS`（`usePaintLog.ts:14-17`）；draw 无时间戳。

* \[P2]\[不一致] 自动滚动依赖：pipeline `useEffect` 依赖 `entries.length`（`PaintLogDock.tsx:10-13`）；被去重 / 截断导致长度不变时不滚底；draw 每次 append 都滚底。

* \[P2]\[多余] pipeline 空态提示「还没有记录：写盘、撤销、建 / 删都会记一条。」（`PaintLogDock.tsx:22`）；draw 空态为空白。

* \[P0] 无。

### 修复建议



* `usePaintLog.ts`：`PaintLogEntry` 增 `level: 'ok' | 'bad'`，`push` 接成功 / 失败；`PaintLogDock.tsx` 失败条目挂 `bad` 类并按 draw 红色呈现。

* 核对选中坞 / 图层坞 / 参考图坞各动作结果是否都经 `push`（对齐 draw 的 218 处触发点），把拦截理由落到日志而不仅是按钮 title。

* 自动滚动依赖条目内容而非 `length`；明确保留 200 上限与去重，或对齐 draw 去掉截断。

* 空态提示是否保留按手测定；与 draw 对齐则删。



***

## 16. layer（图层属性）

### draw 证据



* 右坞 `#dock-layer`：`web/index.html:212-230`。名称 `#layerName` 文本框；不透明度 `#layerOpacity`（0–100，step 1，默认 100）+ `#layerOpacityV`；操作 details 锚点 `data-op-anchor="layerPullBtn"`（迁入实例）；note：图层是容器，几何实例与手绘笔迹一起参与层级排序，迁入按整组搬、不解散。

* 左栏图层管理器 `#viewLayers`：`index.html:137-152`。`#layerCount` 计数、`#layerFilter` 搜索、`#layerList` 树、`#layerAdd` / `#layerDup` / `#layerDel`。

* 树渲染：`src/view/layers.js:18-191`。


  * 骨架合成行 `26-74`：数据留在 `project.skeleton`，不进图层数组；眼睛切 `sk.visible`；点行选根骨（无父根骨，退回第一根）；尾数 = 骨数。

  * 图层行 `77-172`：展开箭头 `lyc`（有实例才可展开）、眼睛 `lye`、锁 `lyl`、层图标 `lyico`、名称 `nm`（双击改名 `140-143`）、计数 `cnt`、锚定 `lyf`；点行 `selectLayer` 并 `openDock('layer')`（`166-169`）；拖拽排序 `170, 424-480`。

  * 实例行 `240-299`：眼睛 `sse`（显隐同步草稿副本 `mirrorField` `259`）、色块 `sw`（填充色 / 首笔色 `267-268`）、名称 `nm`、类型 `sty`（N 点 / N 笔 `277`）；点行 `selectShape`（`290-296`）；实例行拖拽同层换序 / 跨层迁入 `297, 566-607`。

* 改名：`209-238`（双击就地输入，Enter / 失焦提交，Esc 放弃；打字中坞内名称框不回写）。

* 增 / 复 / 删：`304-329`（`addLayer`，新层 `可见/未锁/opacity=1`，落 `openLayers` 展开）、`331-355`（`dupLayer`，克隆并换实例 / 笔迹 id，插到当前层下一位）、`357-376`（`delLayer`，confirm 后删层及其实例笔迹，草稿 `dropDraft`，选择落到下一层首件）。

* 层序 / 迁入：`397-422`（`moveLayerTo`）、`483-520`（`moveShapeToLayer`：同层换序 / 跨层迁入，组合记录处理）、`524-564`（`pullShapeToLayer`：组合整组搬、不解散；理由分「找不到图层 / 已在层里 / 源层锁 / 目标层锁 / 找不到实例」）。

* 批量显隐 / 锁定：`628-650`（`setAllLayersVisible` / `setAllLayersLocked`）。

* 坞绑定：`src/ui/dockBindings.js:240-249`（筛选 / 增 / 复 / 删）；`273-311`（`layerDock`：name change 走 `commit({undo:true})`；opacity input 走 `commit`；`update` 在打字中 / 拖滑块时不回写）。

* 落盘 / 撤销：`pushUndo` + `markDirty`；opacity 一次拖动一步撤销。

### pipeline 现状



* 管理器：`docks/PaintLayers.tsx:20-118`；图层行 + 实例行 `docks/LayerRow.tsx:80-265`；工具条 `docks/LayerTools.tsx:14-73`；不透明度 `docks/LayerOpacity.tsx:9-52`；拖拽接线 `docks/layer-drop.ts:15-55`；纯计算 `docks/layers-model.ts:65-102`；骨架合成行 `docks/SkeletonLayerRow.tsx:10-51`；侧栏分派 `docks/PaintSide.tsx:21-49`、`paint-side-model.ts:64-86`；后端编辑 `runtime/interpreters/layers.ts:49-65, 249-311`（`layerDup/layerMove/layerVisible/layerLock/layersVisible/layersLock/layerOpacity/layerRename/partMove/partVisible`）。

* 已有能力：筛选、计数、骨架行、展开 / 收起、双击改名、眼睛、锁、视角锚定、层 / 实例拖拽排序、增 / 复 / 删、上移 / 下移、迁入、全隐 / 全显 / 全锁 / 全解、整层不透明度。

* 坞位：图层管理器在左侧 `PaintSide` 的 `view='layers'`；右坞注册表 `dock-layout.ts:51-67` 的 `DOCK_MENU` 无 `layer`。

### 差异



* \[P1]\[不一致] 坞位与菜单入口：draw `#dock-layer` 是右坞 `tool` 互斥组成员，视图菜单有 `data-dock="layer"` 勾选（`index.html:64`）；pipeline 图层管理器在左侧 view，右坞无图层属性卡，`DOCK_MENU` 无 `layer` 项。

* \[P1]\[缺失] 坞内名称文本框：draw `#layerName` 与列表双击改名双通道（`dockBindings.js:277-283`；`layers.js:140-143`）；pipeline 只有行内双击改名（`LayerRow.tsx:125-140`），无独立名称字段。

* \[P1]\[不一致] 锁定层的实例显隐：draw 实例行眼睛不看层锁（`layers.js:246-263`）；pipeline `PartRowItem` 眼睛 `disabled={locked}`（`LayerRow.tsx:258`）。

* \[P1]\[缺失] 迁入实例失败理由覆盖不全：draw `pullShapeToLayer` 返回「找不到图层 / 已在层里 / 源层锁 / 目标层锁 / 找不到实例」（`layers.js:527-535`），`targetPick.js:267-277` 逐条日志；pipeline `pullReasonOf` 只算对象态 / 层数 / 当前层 / 目标锁四类（`layers-model.ts:96-102`），源层锁定等理由未覆盖。

* \[P2]\[不一致] 实例行视觉：draw 色块取填充色 / 首笔色，类型列显示 `N 点 / N 笔`（`layers.js:267-277`）；pipeline 色块固定 `#5b7fae`，类型列显示 `bone` 或 `shape`（`LayerRow.tsx:250-253`）。

* \[P2]\[不一致] 展开态：draw `openLayers` 落会话 state；pipeline `LayerRow` 本地 `useState(open=true)`（`LayerRow.tsx:82`），切素材 / 刷新不保持 —— 两边都不进工程，口径等价。

* \[P2]\[不一致] 不透明度拖动：draw opacity 直接写 state、一次拖动一步撤销；pipeline 拖动先落本地 draft、松手 commit（`LayerOpacity.tsx:18-24`），交互细节不同。

* \[P2]\[一致] 全显 / 全隐 / 全锁 / 全解：draw 图层管理器菜单；pipeline `LayerTools` 第三排按钮已含（`LayerTools.tsx:57-69`）。

* \[P0] 无。

### 修复建议



* 若图层坞回归右坞：`dock-layout.ts` 的 `DOCK_MENU` / `TOOL_GROUP` 补 `layer`；`PaintLayers.tsx` 拆出属性卡（名称字段 / 不透明度 / 迁入实例），与左栏树各司其职。

* `LayerRow.tsx` 的实例行眼睛放开层锁；`layers-model.ts` 的 `pullReasonOf` 补源层锁定 / 已在层里等理由，并把理由回写日志。

* 实例行色块与类型列对齐 draw：填充色（手绘首笔色）+ `N 点 / N 笔`；不透明度拖动的本地 draft 会话保留，确认与 draw 一步撤销口径一致。



***

## 补 · 绑定关系在实例面板与编辑面板里的排布

### draw 真源

- **实例面板 `#dock-shape`**：`#bindInfo` 是一条 `.row.bindinfo` 单行：`绑定 <b id="bindBoneName">binds.join('、')</b> <button id="unbindBtn" class="skbound-x">解除</button>`（`web/index.html:283-286`）；未绑定时整行 `hidden`（`inspector.js:104-112`）。不管绑几根骨都只占这一行，不会逐条往下排。
- **编辑·骨面板 `#dock-rig`**：
  - `#skBoundSect` 是可折叠 `<details class="dock-sect" open>`，summary 为 `已绑定 <b class="skbound-count">· n</b>`（`web/index.html:549-553`）。
  - 列表只放**当前选中骨**绑到的实例：`boundShapesOf(b.id)` 按 `shapeUsesBone` 过滤，不看未绑的其它实例（`src/rig/weights.js:143-152`、`src/rig/ui.js:226`）。
  - 每项是一行 `.skbound-row`：`name · layer` + 行内 `<button class="skbound-x">解绑</button>`（`src/rig/ui.js:81-106`），按钮带 `data-unbind-shape` / `data-unbind-bone`，只断「这一件 × 当前骨」。
  - 绑定新实例用上方 `#skBind`「绑定实例」按钮走画布拾取（`web/index.html:519`、`src/binding.js:70-103`），不是把所有部件逐行列在坞里。
- **姿态面板 `#dock-pose`**：`#skBoundHeadPose` 显示 `已绑定 · n`，`#skBoundPose` 复用同一套 `.skbound-row` 单行列表（`web/index.html:573-574`、`src/rig/ui.js:232-237`）。

### pipeline 现状

- **实例面板** `host/paint/canvas/PartBox.tsx:62-74`：`Field label="绑定"` 一行显示 `binds.join('、')`，但「解除绑定」放在**下一行独立 `.btns`**；未绑骨时仍显示 `未绑骨（不跟姿态）`。高度仍固定，不会随骨数变长，但比 draw 多一行且未绑时多一行提示。
- **编辑·骨面板** `host/paint/docks/SkeletonPanels.tsx:21,60` 把 `partBindsOf` 的**全部部件**传给 `RigDock` → `BonePanel` → `BoneStructureBlock` → `PartBinds`（`SkeletonDocks.tsx:210`、`BoneStructureBlock.tsx:53-55`）。`PartBinds`（`PartBinds.tsx:16-75`）对每个部件输出：
  1. 一行 `.item`（部件 id + 一个 tag：`bone1、bone2` 或 `未绑骨`）；
  2. 再输出一个独立的 `.btns` 行（`解绑 {id}` 或 `绑到 {bone}`）。
  因此 N 个部件最多占 2N 行、且没有 `<details>` 折叠——这正是「一条条往下排把 dock 拉得很长」的地方；与 draw 的「只列当前骨已绑定 + 折叠 + 行内解绑」不一致。
- **姿态面板** `SkeletonDocks.tsx:93,141-152` 虽已按当前骨过滤 `bound`，但仍走同一个 `PartBinds`，每个已绑定部件仍多出独立 `.btns` 行；且 `PartBinds.tsx:48` 只在 `part.bone === bone` 时给「解绑」按钮，**多骨绑定的非基准骨被选中时**（如 `bone=bone1`, `binds=[bone1,bone2]`, 选中 `bone2`）tag 显示两条关系但行内没有解绑按钮；即使有按钮也是 `onBindPart(..., null)` 整件解绑，不是只断当前骨。

### 差异

- [P1][不一致] **编辑·骨面板全量部件逐条摊开**：draw 是 `已绑定 · n` 折叠区、只列当前骨绑定的实例、单行 + 行内 `解绑`；pipeline 列出所有部件、每件两行、无折叠；部件多时 dock 高度线性膨胀。需要改为 `PartBinds` 只输出当前骨已绑定项（或按 draw 用 `绑定实例` 画布拾取来绑新实例），并包进 `<details class="dock-sect" open>`，行内 `.skbound-x` 解绑。
- [P1][不一致] **姿态面板行高与多骨解绑**：pose 坞的已绑定列表同用两行结构；多骨关系里当前骨不是 `part.bone` 时缺少解绑按钮；解除时应调用 `actions.onUnbind([part], [bone])`（只断当前骨关系），而不是整件 `onBindPart(..., null)`。
- [P2][不一致] **实例面板绑定行**：draw 未绑定时隐藏整行，绑定时 `<b>` 与 `解除` 按钮同一行；pipeline 显示未绑提示且按钮另起一行。可收敛为 `.row.bindinfo` 单行（按需隐藏未绑行）。

### 修复建议

1. `PartBinds.tsx` 改为 compact 已绑定列表：每项只渲染一个 `.skbound-row`（名称/关系 + 行内 `.skbound-x` 按钮），去掉每项独立 `.btns`（不再 `item + btns` 两行）；新增 `onUnbindBone(part, bone)` 走 `actions.onUnbind([part], [bone])`。
2. `BoneStructureBlock.tsx` / `RigDock`：`已绑定` 用 `<details class="dock-sect" open>` 包住，summary 带 `· n` 计数；只传入 `part.bone === bone || part.binds?.includes(bone)` 的部件。`绑定其它实例` 不再默认展开全量部件：优先补 draw 的 `绑定实例` 画布拾取按钮（`bindPick`）；若暂不补，只能放进默认收起的 `<details>`，不要默认摊开。
3. `SkeletonDocks.tsx` PoseDock：标题行对齐 `已绑定 · n`（`.skbound-head`），复用 compact `PartBinds`，修掉多骨非基准骨无解绑按钮与整件解绑问题。
4. `PartBox.tsx`：绑定行改 `.row.bindinfo`，`解除` 按钮紧跟在同一行；未绑定时整行不显示（或保留 pipeline 的“未绑骨”提示但只占一行，不另起按钮行）。

---

## 附 A：撤销粒度与落盘对照（16 张 dock 共用）



* draw：对象态改名 / 样式走 `commit` 或 `pushUndo`（`dockBindings.js:54–133`）；编辑态每个 mesh 操作经 `runMeshOp` 一个撤销步，撤销栈挂实例草稿（`history.js:111–121`、`meshOp.js:47–62`）；圆角实时会话在会话起点建一条 undo 并复用（`edit.js:472–489`）；绑定点 / 权重写盘经 `pushUndo` + `markDirty`。

* pipeline：编辑态每次 `bones.edit` 推草稿一步（`paint-draft-stack.ts:24–26`）；圆角 / 实时编辑走 `editLive`，同 session 替换栈顶（`usePaintDraft.ts:97–107`、`paint-mutations.ts:296–312`）；对象态滑块拖动进预览替身、松手一条编辑落盘（`paint-live-edit.ts:68–115`）；权重归点抬手提交一次（`usePaintWeight.ts:211–218`）。

* 结论：两边撤销粒度口径基本对齐（每操作一步、实时会话合并一步）。遗留不一致：


  * draw 圆角状态记在实例 `filletState` 上、重选同面沿用（`edit.js:463–488`）；pipeline 圆角会话基准在组件 ref /live session 中，离坞或会话结束即重置（第 3、4 节）。

  * 手绘一次擦除拖动 draw 只压一步（`paint.js:292`），pipeline 每次 drag done 落一次（第 7 节）。

  * 姿态 IK 链 draw 写 `project.skeleton.ik`，pipeline 仅会话态（第 10 节）。

## 附 B：汇总与优先级建议

### P0（3 条，优先修）



1. **2 edit-point**：点属性坞缺「删除选中点」按钮（只有键盘 Delete）。

2. **12 selection**：缺「绑定子骨 / 绑定父骨」（relParent 超级选择换父骨）整段拾取流。

3. **14 view**：「其他图层」`others` 开关无消费者（渲染与命中都不读，开关被禁用）。

### P1（按主题聚类）



* **全局机制**：关坞联动缺 `brush`/`weight`/`rig`；`weightOn` 恒 false 导致归点坞不由笔刷开关驱动；手动开坞不自动切态；`shape`↔`selection` 菜单互斥未硬约束。

* **编辑几何（2/3/4）**：删点按钮缺失后的拒绝兜底；「切分面」独立入口；线坞删边按钮 / 边上加点臂入钮；细分改段数不自动重刷；圆角范围 / 默认 / 0 还原（edge+face）；消融面 enable 口径。

* **引力场（5）**：可用子态偏窄（edge/face 打不开）。

* **创建 / 手绘（6/7）**：逐点待定点 Ctrl+Z/Backspace 回退；定稿后 live 再生 + 取消删刚建实例；对象态橡皮擦不到已落盘笔迹；擦除撤销聚合。

* **骨架（8/9/10/11）**：树坞缺 IK 设 / 取消与链名行；结构坞缺「绑定实例」画布拾取入口；IK 链不落素材骨架；归点坞自动开合口径。

* **轮廓 / 辅助（12/13/14/15/16）**：选中坞缺站内「绑定」入口（编辑・骨态无顶栏替代）、「所有操作」分组树 / 说明动态提示 / 列表行类型徽标 / 骨架共同能力显隐口径；参考图定标按钮禁用态 / 文案；实色预览编辑态被禁 / 菜单缺 `layer`；日志缺失败样式区分 / 去重 / 截断 / 触发点覆盖；图层坞位与名称文本框 / 锁层实例眼睛 / 迁入失败理由。

### P2（细节 / 文案 / 多余项）



* 线宽与笔刷默认值量纲、说明文案简化、拆面按钮重复、盒四格、姿态增量行、时间戳 / 空态提示、实例行色块 / 类型列、启动默认开 `view`、菜单置灰增强等，逐条见各节，建议随对应 P0/P1 顺手一并处理或在对照文档标注为有意差异。

### 建议修复顺序



1. 先补 3 条 P0（删除点按钮、relParent、view `others` 消费者）。

2. 再统一全局注册表语义（`offToolsOnClose` 补 `brush`/`weight`/`rig`；`weightOn` 由笔刷派生；`useDockLayout` 补 `shape↔selection` 互斥；决定手动开坞是否自动切态）。

3. 然后按 dock 分组清 P1：编辑几何 2–4 → 创建 / 手绘 6–7 → 骨架 8–11 → 轮廓 / 辅助 12–16。

4. P2 与手测同批收敛（尤其「待实测」条目：骨链右键、换工具收尾、拖骨子骨跟随、擦除撤销步、field 半径口径）。

## 主流程核验记录（2026-12-17）

已对合并稿做源码复核并修正 2 处口径：



* **线宽量纲**：确认 pipeline 运行时按 `lineWidth * unit` 以像素绘制、新建夹具 `unit=1`，draw 为头高归一单位；已把原文「量纲明显偏大」改为「量纲不同、控件范围 / 步进 / 默认交互未对齐」，修复建议不再直接照搬 `0.005`。

* **选中坞绑定入口**：确认对象态顶栏 `paint-bind` 支持多选 parts /selBones（`usePaintBind` + `onBindParts` 支持 `{k:'bones'}`），并非「多选完全无法绑定」；已把该条从 P0 降为 P1，并注明真正缺口是选中坞内无入口、编辑・骨多选态无顶栏替代；P0 汇总相应改为 3 条。

* 其余抽查的全局项与 P0 均源码核实：`offToolsOnClose` 只处理 `field/create`、`weightOn: false`、`DockMenu` 置灰且 `useDockLayout` 无 `shape↔selection` 互斥、`PaintSelectionDock` 无绑定 /relParent 按钮、`ViewDock` 的 `others` 禁用且无消费者、`usePaintIk` 不落盘、`SkeletonTreeDock` 无 IK 控件、`RigDock` 无绑定拾取按钮、对象态橡皮只擦会话内存、`PartStrokeFields` 线宽步进 0.5、`PaintBoneBatch` 显示条件过宽。逐 dock 小节中标「待实测」的条目为静态代码推断，仍建议手测确认。