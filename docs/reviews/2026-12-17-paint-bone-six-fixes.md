# 绘画台骨 / 绑定六项问题：逐项根因与修复（2026-12-17）

对照 draw 源码 `E:\github\anim\apps\paint\src`（`rig/pose.js`、`rig/bone.js`、`interact/*`、`view.js`、`view/render.js`）核对后逐项修复。

## 1. 实例态绑定实例，会不会跟着骨动？

**对象态（实例态）拖骨：只动骨架，不带动已绑定实例。** draw `interact/objectDrag.js:139` 明确“对象态只变换选中骨树：拖动只改骨架，已绑定实例不动”；绑定只在姿态态（`rig/pose.js` 的 `poseActive`）才产生位移。

原实现改静息骨帧时部件存的是骨局部坐标且没有世界保持补偿，实例会视觉跟着飞。现新增 `runtime/interpreters/fig-rebase.ts`：`rebaseGeometryOf` 走换系仿射 `T(q) = R(from.ang − to.ang)·q + R(−to.ang)·(from.pos − to.pos)/unit`，`preserveBoundParts` 在静息骨变化前后对 `part.bone` 非空的部件做换系补偿，保持 `box/points/pivot/paint` 世界几何，`bone/binds/wts` 关系字段不动。`rigTransformOf`、`dragTipOf`、`dragOriginOf`、`ang/len` 改静息骨都套这层补偿；姿态态仍按原 `pose` 正常带动部件。

## 2. 编辑·骨下骨的行为：只能旋转吗？

不是只能旋转。draw `interact/skeletonDrag.js` + `rig/bone.js`：
- **拖末端**：改本骨 `len/ang`（`len` 最小 0.02），同步刚好接在旧末端的直接子骨 `x = 新 len, y = 0`。
- **拖起点**：根骨直接改根骨静息 `x/y`；有父骨的子骨是把**父骨末端**拖到指针处（改父骨 `len/ang`），本骨贴回父骨新末端（`x = parent.len, y = 0`）。

原实现编辑·骨拖任意关节都只改自身 `ang`。现 `fig-struct.ts` 新增 `dragOriginOf`、抽出 `tipBonesOf`，`BoneEdit` 新增 `origin` 形态；`canvas-pointer-handlers.ts` 按 `drag.which` 分别调用 `dragOriginOf` / `dragTipOf`，并在预览与提交都走 `preserveBoundParts` 保持绑定件世界位置。清空骨后可解绑回无骨不残留旧 `rot`。

## 3. 画布最小缩放层级

draw 滚轮缩放不加 clamp（仅命令式 `view.set` 夹 20–4000）；我们 `host/viewport.ts` 的 `zoomAt` 被统一夹在 `[0.1, 8]`。现 `zoomAt` 增加可空 `limit`，绘画台滚轮传 `null` 不设限；剪辑页等其他调用保持默认 clamp。`fitTo` 仍夹 [0.1, 8] 避免空素材算爆。

## 4. 绑定虚线怎么画，只连一节骨吗？

不是只连一节。draw `view/render.js`：
- 每根与实例有绑定关系的骨各画一条：基准骨 `part.bone` + `binds` + 正权重 `wts` 骨；从**骨段世界中点**连到**实例盒中心**，虚线 `[2,4]`、`rgba(242,160,123,.34)`、线宽 1。
- 对象态选中实例时骨中点画深底琥珀描边钉（r=3.6，填充 `#12151b`、描边 `#f2a07b`、线宽 1.6）；多选组合不画单件锚点。
- 骨架覆盖层（编辑·骨 / 骨架态，对象态仅选中骨）画作用域内全部绑定虚线；骨中点画琥珀实心点 r=2.4（`rgba(242,160,123,.85)`）；未选中的绑定骨段垫光晕 `rgba(242,160,123,.18)` 线宽 7。

原实现只取 `part.bone` 单骨、从盒中心连到骨起点、蓝紫虚线。现 `paint-overlay-bind.ts` 重写为 `boundBonesOf` + 新 `drawBindLinks`（钉/点/光晕），`paint-canvas-scene.ts` 对象态锚点与骨架覆盖层两套调用按 draw 顺序（虚线在骨下面）绘制。

## 5. 新建 proto 后无法创建图形

复现：空 proto 的 fit 把 0×0 盒按 1×1 适配，scale≈625；拖 180px 只有约 0.288 世界单位。`paint-create-draft.ts` 的 `rectMoveOf` 却用 `hypot(dx,dy) > 2` 当阈值，永远达不到 `moved:true`，`rectPartOf` 因 `!moved` 返回 null，松手不落件。draw `beginRectCreate` 无 moved 世界阈值，只在 `finishRect` 判宽高 `< 0.004`。

修复：`rectMoveOf` 收到移动即 `moved:true`，退化尺寸交给 `dragBoxOf` 的 0.004 判定。新增行为测试 `tests/behavior/test_paint_create_new_proto.py`：从界面点「新建」建空 proto → 选矩形工具 → 真实拖 180×120px → 点「完成」→ 读磁盘断言 1 个部件、宽高比≈1.5、尺寸≈像素/scale；**1 passed in 11.62s**。

## 6. fit 不一致 / 不居中

draw `view.js` 的 `fit` 按模式作用域取范围：对象态 `all`；编辑点/线/面 `active`（选中实例）；编辑·骨 `tree`（选中骨树 + 绑定件）；骨架态 `bound`（骨架 + 绑定件）；`pad 0.22`。原实现按素材 key 缓存编辑视角、离开编辑无条件保存，fit 恒按全素材计算，所以无编辑痕迹实例进编辑不居中、与右上角「适配」不一致。

修复：
- 新增 `host/paint/canvas/paint-fit-scope.ts`：`fitBoxOf` 按上述模式作用域算盒。
- `usePaintScene.ts` 改用 `fitBoxOf` 供 `fitOf`；顶层「适配」清 `fitRef` 重算。
- `paint-canvas-fit-switch.ts` 重写：编辑视角按 `shape:<part>` / `(bone)` 分键；仅当前素材存在**未提交脏草稿**（`draftHeld`，`usePaintDraft.ts` 新增 `heldDirty`）时才恢复缓存，无脏草稿或提交/取消后丢弃旧视角并回到对象态视角；编辑内切子态不 refit。

实测（bind 夹具 part2 进编辑）：scale 21.895 与按选中件盒 + 1.44 边距公式一致；世界中心映射像素 (488,450) 与画布中心 (488,450) 重合；右上角适配结果完全相同；编辑中缩放后不做修改退出再进，回到基准 fit 而非残留视角。

## 验证汇总

- 单测：`tests/unit/bind-rest-edit.test.ts`（新增 6 条）、`bind.test.ts`、`fig-rig.test.ts`、`fig-skeleton.test.ts` → **46 passed**。
- 行为：`test_paint_create_new_proto.py` 1 passed；`test_paint_bind_position.py` 2 passed；`test_paint_bone_render.py` 3 passed（更新一处采样：编辑·骨 fit 只按作用域取景后，未绑定件落到视口外采样为 None 属预期）。
- 浏览器实测（真实 mouse / wheel）：对象态拖骨根 `rig move` 后绑定件 `worldCenter` 不变；编辑·骨拖末端改 `root ang/len` 且 `bone2.x = root.len`、绑定件世界不变；拖根起点位移与像素/scale 精确一致并落盘；中键平移后拖共享关节父末端跟随、子骨贴回、绑定件世界不变；滚轮 60 格缩到 scale 0.0258、放大到 2394（无 clamp）；Q5 真实拖框落盘；无 console error。
- 类型：`tsc -p tsconfig.json --noEmit` 通过；`tsc -p tsconfig.host.json --noEmit` 本次触及文件无报错（仓库仍有既有 host/app 类型报错）。
- 截图：`docs/shots/2026-12-17-create-new-proto-rect.png`；其它手测截图在临时目录仅自检。

## 遗留

- `paint.path`（SVG 字符串）仍不随 `rebind` / `rebaseGeometryOf` 换算。
- 结构测试存量夹具 `projects/_m5check/prototypes/card/proto.json` 仍是手工会话写脏状态，依赖它的旧行为用例可能失败；本轮未覆盖或伪造通过。