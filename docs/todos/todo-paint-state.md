# todo-paint-state · 绘画台状态判定清单

> 状态：**清单 + 策略 + 迁移表 + 骨架三态入口已接 UI**，2026-12-12。
> 目的：先把 draw 里散落在各处的状态判断收成一张表，再按这张表实现 `host/paint` 的策略层；不是把 draw 的 `if` 原样搬过来，更不是继续在 JSX 里加条件。
> 基准：`E:\github\anim\apps\paint\src`（下称 draw）。
> 目标：`E:\github\animation-pipeline\host\paint`。
> 扫描口径：`rg "state\.(mode|sub|skTab|subMode)"` 在 draw 里命中 **395 处**。本清单不逐行抄 395 个判断，而是把所有**会改变可用性 / 选择 / 可见性 / 写盘 / 面板显隐**的判断按 8 组收全；每一组给出 draw 的代表位置与我们的落点。

**落地进度**

- 第 1 步已落：`host/paint/ops/paint-policy.ts` + `tests/host/paint-policy.test.ts`（10 条），只算面 / 能力 / 动作，不接 UI；完整门禁 78 文件 / 732 tests。
- 第 2 步已落：`host/paint/ops/paint-transition.ts` + `tests/host/paint-transition.test.ts`（8 条），纯迁移表；进入骨架默认姿态、骨架内切 tab 不清姿态、编辑骨架 / 几何草稿的暂存与作用域清场都已写成 effects。完整门禁 79 文件 / 740 tests。
- 第 3 步已落：`host/paint/hooks/usePaintMode.ts` 把 `PaintShell` 的 `mode / editSub / skeletonTab` 交给迁移表；骨架态拆 `骨架树 / 姿态` tab，姿态面板给「进入骨架编辑」，`添加根骨` 只留在编辑·骨架且 `tree.length === 0`；骨架态不再挂「部件绑定」，画布只在编辑·骨架允许拖骨改静息角。空骨架实测：骨架姿态无添加根骨 → 进入骨架编辑 → 添加根骨 → 骨架树 / 结构面板出现。
- 第 4 步已落（姿态 FK / IK）：`paint-pose.ts` 纯函数 `poseAfterDrag` / `ikChainFrom` / `solvePoseTo`；姿态 `{骨id: 增量度}` 只活在会话，拖完不写 `proto.json`。画布在姿态下命中骨关节：拖末端转自己、拖起点转父骨；设了 IK 链且链尾被拖时走 CCD。姿态坞加「设为 IK 链 / 取消 IK / IK 开/关」与链显示。浏览器实测：FK 拖动 `-119.1°`、IK 拖动 `-13.6°`，`proto.json` 均未变；截图 `docs/shots/2026-12-12-paint-pose-fk.png`、`...-paint-pose-ik.png`。IK 链只存会话，不写素材——`arch-1.6/1.7` 没有 `ik` 字段，不擅自加。
- 第 5 步已落（对象态绑定入口）：顶栏对象态加「绑定」，点后画布只拾骨、状态行切「对象 · 拾取骨」，Esc 退出；点骨把当前部件写成 `part.bone`，再点一次「取消绑定」退出。侧栏图层行改成可点选部件，不再是死列表。浏览器实测：`part1` 点「绑定」再点 `bone1`，磁盘 `part1.bone === 'bone1'`，状态行报「已把部件 part1 绑到 bone1（几何没动）」；截图 `docs/shots/2026-12-12-paint-bind-pick.png`、`...-paint-bound.png`。
- 第 6 步已落（编辑·骨架增删骨）：顶栏编辑子态补「骨架」；结构坞的「＋ 子骨」与「删骨」都走编辑草稿，不再直写磁盘。删骨遵循 draw：有子骨直接拒绝并报出子骨名，无子骨才删；删完只解绑该骨上的部件、清掉包含它的 IK，没有重挂。草稿里加出的 `bone3` 能选中、能删，结构面板的 `node` 也随草稿树重算。浏览器实测：先在 `b2` 下加 `bone3`，删 `b2` 被拒且磁盘仍为 `bone1,b2`；删 `bone3` 后再删 `b2`，树只剩 `bone1`，磁盘在「完成」前仍不变；截图 `docs/shots/2026-12-12-paint-delete-parent-refused.png`、`...-paint-delete-bones-draft.png`。
- 第 7 步已落（图层落 proto + 层级树 + 层操作）：`contract/schema/fig-layer.ts` 定义 `Layer` 并校验层 id / part 归属；`FigProto.layers`（数组顺序 = 整层 z，底→顶）与 `Part.layer` 进 schema；`runtime/interpreters/layers.ts` 的 `layersOf / orderedPartsOf / partsOfLayer / normalizedLayersOf / layerEditOf` 供渲染、侧栏和写入共用；`drawFig` / `partBoxesOf` 按层序；新建工程与新建空白素材带默认层 `layer1`；侧栏 `图层管理器` 是 `layer → part` 树（顶层在上、层内倒序）。
- 层操作已接：新增 / 复制 / 删除（最后一层拒绝，删除带 confirm）/ 拖拽整层排序 / 显隐 / 锁定 / 把新部件落到当前层。锁定层在画布上不参与命中、侧栏部件行禁用、不能新建部件；点击层行只选层，展开 / 收起走独立 caret。旧 proto 在第一次层操作或 `partAdd` 时把老部件补到默认层，不丢部件。
- 层改名 / 过滤 / 部件眼已落（2026-12-13）：层名双击 inline rename（Enter / blur 保存、Esc / 空名取消）；侧栏 `筛选图层` 按层名过滤，过滤时只显示层行；每个部件行独立眼写 `part.visible`，隐藏 part 不渲染、不命中、不画把手，但仍在树里。浏览器实测磁盘 `body.visible === false`，截图 `docs/shots/2026-12-13-paint-part-hidden.png`。
- 职责分离补丁（2026-12-12）：素材页竖条删掉「剪辑 →」出口，剪辑页竖条删掉「← 素材」出口；两个入口只共享工程，不在页面上互链。测试改成反方向守：`tests/host/paint.test.tsx` / `tests/host/rail.test.tsx` 断言两边都没有去对方页面的链接。
- 层按钮已接策略（2026-12-13）：`paintLayerActions` 统一给 `layerAdd / layerDup / layerDelete / layerRename / layerVisible / layerLock` 的 `enabled / reason`，`PaintLayers` 只读结果，不再在内联 `disabled` 里算层数。
- 创建 / 删除已接策略（2026-12-13）：`paintPolicy` 区分 `partLocked` 与 `layerLocked`；`CreateDock` 读 `createShape / createBoneChain`，`PartBox` 读 `deleteSelection`。不选实例、只锁当前层时，创建键也会灰。
- 绑定已接策略（2026-12-13）：`paintPolicyFor` 是唯一取数点，工具条「绑定」读 `bind.enabled / reason`；没选中、锁层都灰，锁定层不能再改 `part.bone`。
- 骨架结构按钮已接策略（2026-12-13）：`BonePanel` 的「＋子骨 / 删骨」读 `addChild / deleteBone` 的 `enabled / reason`；实际“有子骨拒绝”仍在 runtime。
- 权重底座已落（2026-12-13）：`Part` 有 `binds / wts`，`fig-skin` 做逐点多骨混合，`drawFig` / 量盒 / 吸附吃同一份点；`weights` 编辑整表替换并归一。
- 归点笔刷已落（2026-12-13）：`runtime/interpreters/fig-weight.ts` + `runtime/weights.ts` 出可显示 / 可写点视图与范围补丁；`usePaintWeight` 管笔刷开关 / 添加 / 移除 / 0 权 / 半径 / 临时权重表；`PaintCanvas` 接按下 / 拖动 / 抬手，点状态、缓冲区、前置轮廓、刷圈画在 `paint-weight-overlay.ts`；编辑 · 骨架新增归点坞。`bindPartOf` 换骨时同步铺全刚体 `wts`；`bone.wtR` 进 schema / `BoneEdit` / 骨架树。实测：`upper` 骨 32 点，移除刷掉 10 点后 summary 变「单 22 / 空 10」，「取消」立刻可用；取消后磁盘 `proto.json` 未变。多骨另用临时工程 `_weight-multi` 验过：22 点长条前 11 点单 `upper`、后 11 点 `upper .4 + fore .6`，选 `upper` / `fore` 都显示「单 11 / 多 11」，multi 点带外圈与骨数 `2`；截图 `docs/shots/2026-12-13-paint-weight-multi-upper.png`、`...-multi-fore.png`。
- 未做：`unbind` 有策略但真实入口在 `PartBinds`（未读策略）；旧 proto 的一次性写回迁移。
- 骨架姿态叠层已落（2026-12-13）：`drawWeightMarks` 从归点叠加层拆出，姿态下只画骨缓冲与前置轮廓、不画点状态；`SkeletonPoseDock` 加「显示缓冲区 / 前置轮廓」，和编辑·骨架共用同一份会话开关。实测 `upper.wtR = 45` 时胶囊与两端虚线圆出现，取消勾选后消失、前置轮廓保留；截图 `docs/shots/2026-12-13-paint-pose-buffer.png`、`...-paint-pose-buffer-off.png`。
- 归点方式已对齐 draw（2026-12-13）：`method` 由 `active` 派生，退出笔刷回 `range`；坞改成「方式：范围 / 手动」，范围态只出影响半径 + 应用，手动态只出添加 / 移除 / 0 权 / 笔刷大小。~~姿态坞补同一套范围面板（手动置灰），影响半径写 `bone.wtR`、应用范围走 `weightsAll`。~~ **（口径更正：实机核对 draw 后确认 `skWeightSect` 整块归 `rig` 坞，只在 edit·bone 出现；姿态面板没有方法 / 半径 / 应用，已全部撤掉。）**
- 多选阶段 A 已落（2026-12-13）：`usePaintSelection.ts` 管 `part / bone` 与 `selParts / selBones`（Shift 加选、再 Shift 减选、空白清空、删部件 / 删骨 / 换素材后 reconcile）；`usePaintMarquee.ts` 管空白框选（任一角命中、Shift 追加），`useSpacePan.ts` 把平移挪到空格 / 中键；工具条「已选 N 项」读整组。实机 `projects/bones`：点 upperArm → 1，Shift 点 foreArm → 2，再 Shift 减回 1；空白清 0；框选两块 → 2；框 foreArm 覆盖 → 1；Shift 框 upperArm → 2；空格拖平移后仍为 2。截图 `docs/shots/2026-12-13-paint-multisel-shift.png`、`...-multisel-dragging.png`、`...-multisel-marquee.png`、`...-multisel-space-pan.png`。
- 多选阶段 B 已落（2026-12-13）：`PaintSelectionDock` 在右坞顶部给「选中」——`已选 N 项（N 实例 / N 骨）`、逐项 `实例 名称·层` / `骨 名称`、每行「移除」、「清空选择」；非空时单块「实例属性」不再显示。`usePaintSelection` 拆成 `useSelectionSet` + 外层接线，补 `removePart / removeBone / clearSelection` 与 `pruneParts / pruneBones`。实机两块选中 → 坞 2 项、单块属性消失；移除 foreArm → 1、坞消失、属性回来；Shift 加回 → 2；清空 → 0；骨多选 root/upper → `0 实例 / 2 骨`，移除 upper → 1。截图 `docs/shots/2026-12-13-paint-seldock.png`、`...-paint-seldock-cleared.png`、`...-paint-seldock-bones.png`。
- 多选阶段 C（一）已落（2026-12-13）：对象态拖动统一走 `MoveDrag`——单块 / 整组只改盒，移动预览 `movedProto`，抬手 `onBoxes` 逐块提交；已选块上按下拖整组，未选块先替换选择再拖。选中坞加「删除选中实例（N）」（`onDeleteParts` 逐块提交后清空选择）。首次 pointerdown 把适配视图冻结，拖动不再触发重新 fit。实机临时工程（bones 副本）：整组两块同步 +49.5/+24.75、单块只动 upperArm、批量删两块后 `proto.json` 无 parts。截图 `docs/shots/2026-12-13-paint-group-dragging.png`、`...-paint-group-drag.png`、`...-paint-single-drag.png`、`...-paint-seldeleted.png`。
- 多选阶段 C（二·旋转）已落（2026-12-13）：`Part` 补 `pivot`（缺省 = 盒中心），`rot` 的渲染 / 量盒 / 蒙皮改成绕支点；`rotate` / `rotateAll` 编辑一次做“原始几何平移 + 支点搬家 + rot 累加”，`rotateAll` 原子。画布多选用 OBB 组框 + 顶边旋转柄（24px 外伸），拖动会话 `usePaintRotate` 锁快照按增量预览、与落盘共用同一个 `rotateAll`。临时工程实测两块转 -44.45° 后支点绕组中心落位、画面连续；截图 `docs/shots/2026-12-13-grot-sel.png`、`...-grot-dragging.png`、`...-grot-done.png`。draw 侧对照截图 `...-draw-grot-sel.png` / `...-draw-grot-dragging.png` / `...-draw-grot-done.png`。
- 多选阶段 C（二·单块旋转 + 转后拖角）已落（2026-12-13）：`partHandlesOf` 对 `rot ≠ 0` 改给“绕支点转过的 OBB 四角”（点编辑仍拒），`boxFrom` 先把世界指针退回未转的局部系再算新盒，因此拖过角的块固定角仍在原位、支点不动；单选也画顶边旋转柄，拖柄绕自己的世界支点转。`box` 编辑在宽高不变（纯平移）时搬 `pivot`，改宽高时保留支点。实测单块转 -32.76° 后拖右下角：`w 120→137.3`、`h 28→51.3`，`rot/pivot` 未动，远端角不动；截图 `docs/shots/2026-12-13-grot-single-handle.png`、`...-grot-single-rotated.png`、`...-grot-resize-dragging.png`、`...-grot-resize-done.png`。
- 多选阶段 C（三·组缩放）已落（2026-12-13）：`scale` / `scaleAll` 编辑绕局部点等比缩（点 / 盒 / 支点一起缩、`rot` 保留、原子）；组框补 draw 的 8 个方柄，拖任一都绕整组中心按投影比等比缩（下限 0.02），旋转柄是第 9 个。实测两块 `k≈1.2023` 同步缩、盒中心绕组中心 `(110,0)` 搬走；截图 `docs/shots/2026-12-13-gscale-sel.png`、`...-gscale-dragging.png`、`...-gscale-done.png`。
- 多选阶段 C（四·单选 8 柄）已落（2026-12-13）：`rot === 0` 的单块在四角之外补 4 个边中柄，拖边中只改一个轴（宽高至少 1、可翻面）；`rot ≠ 0` 仍只给四角。实测拖右柄 `w 120→144.8`、`h` 不变；截图 `docs/shots/2026-12-13-gside-sel.png`、`...-gside-dragging.png`、`...-gside-done.png`。
- 多选阶段 C（五·批量绑定）已落（2026-12-13）：`boneAll` 一次原子绑 / 解绑选中集；顶栏「绑定」对整组生效，选中坞加「解绑选中（N）」。实测两块一起解绑（`foreArm.box` 换成实例局部、世界位置不变）→ 一起绑到 `upper`；截图 `docs/shots/2026-12-13-gbind-sel.png`、`...-gbind-unbound.png`、`...-gbind-picking.png`、`...-gbind-bound.png`。
- 多选阶段 C（六·多骨链绑定）已落（2026-12-13）：对象态实例与骨同屏（`showBones` 对象态为真，骨段 / 关节优先于部件命中）；`usePaintBind` 按 draw 的 `beginBind`——实例和骨都已选就直接绑、只有实例才进拾取；`figEdit({k:'bones'})` → `runtime/interpreters/fig-bind.ts` 的 `bindChainOf`，只允许同一条骨链，混入兄弟骨整批拒。权重照 draw 的 `bindShape`：首绑铺基线，已有 `wts` 只追加 `binds`、不重铺（旧素材缺 `wts` 时补 1/N 基线，否则 schema 不让多骨）。选择集改成 draw 的 `replaceSelection` 语义：换选实例清骨、换选骨清实例，Shift 才能把两者叠在一起。实测 `_gchain-test`：两块 + `upper,fore` → 「已把 2 块绑到 2 节骨链（upper → fore）」，落盘 `upperArm.binds=[upper,fore]`、`foreArm.binds=[fore,upper]`，`wts` 各只含自己的基准骨（1.0）；截图 `docs/shots/2026-12-13-gchain-sel.png`、`...-gchain-done.png`。
- 多骨仍缺：~~对象态拖骨树平移 / 骨树箱式缩放旋转~~ **已落（2026-12-13）**：只选骨（`parts` 为空）时 `downObjectBone` 先命中骨树旋转柄 / 8 方柄，再关节 / 骨段；`usePaintRig` 锁快照做 move / scale / rotate 预览，抬手 `figEdit({k:'rig'})` 一次落盘。实测 `_rig-test`：拖关节 upper `y 0→15.84`、旋转 `ang 0→129.72`（`fore` 相对字段不动）、缩放 `len 120→139.07` / `fore.len 100→115.89`；两骨同选平移 `-11.88` 一次到位；截图 `docs/shots/2026-12-13-rigbox-sel.png`、`...-rigrotate-done.png`、`...-rigscale-done.png`、`...-rigmulti-sel.png`。
- 骨架多选共同能力已落（2026-12-13）：对齐 draw 的 `selBoneTools`——编辑 · 骨架多选骨时选中坞给「影响半径」（`wtRAll` 一次写全部选中骨、值不同显示「多值」）、「半径内 N 点」（`rangeCountOfMany` 按 `part:index` 去重）、「应用」（`rangePatchesAllOf` 逐骨递推后一次 `weightsAll`）与「显示缓冲区」（按选中骨各画一圈）。实机 `_rig-test`（给 `upperArm` 造 `binds=[upper,fore]` 与 0.5/0.5 基线）：两骨半径 40 → 「半径内 64 点」→ 应用 → 完成，落盘 `wtR` 两根 40，`upperArm.wts[16]` = `upper .403 / fore .597`；截图 `docs/shots/2026-12-13-skbatch-sel.png`、`...-skbatch-applied.png`。draw 对照截图 `docs/shots/draw/2026-12-13-draw-sk-multibone.png`。
- 对象态删除选择集已落（2026-12-13）：`selectionDelete` 一次删部件 + 骨树（整棵子树、逆序走 `deleteBoneOf` 避开子骨），绑定 / 权重同步摘掉、几何保留；选中坞按钮与对象态 `Delete` / `Backspace` 同源；对象态单选骨也出现选中坞。实机 `_rig-test` 对象态点 `upper` → Delete → 磁盘只余 `root`、两块部件解绑；截图 `docs/shots/2026-12-13-selection-delete-bone.png`。
- 骨架多选仍缺：~~批量删骨~~ **已由 `selectionDelete` 覆盖（对象态）**；编辑 · 骨架里的单骨删除仍走 `deleteBoneOf`（有子骨拒，draw 同）。
- D 阶段（组合 / 合并 / 布尔 / 层级重排 / 复制镜像）**调查已落（2026-12-13）**：draw 实机 + 源码口径、我们的 schema 差距、实施顺序与已拍板口径见 `docs/reviews/2026-12-13-draw-dphase.md`。
- D 阶段第一段已落（2026-12-13）：`fig-order.ts` 的层内重排 / 复制 / 镜像复制，对象态右键菜单接 `PaintOpsMenu`；复制只复制几何实例、不复制骨树，镜像拒绝绑定件。8 条单测，实机 `_dphase-test` 验证副本落点、镜像点序、置顶置底与绑定拒绝；截图 `docs/shots/2026-12-13-paint-dphase-*.png`。
- D 阶段第二段已落（2026-12-13）：`Layer.groups` + `fig-group.ts` 的组合 / 解组；同层、至少 2 件、层未锁定，旧组自动摘出 / 解散，解组收敛到第一成员；删件 prune、组合件拒换层、`layerDup` 重映射组 id。10 条单测，实机 `_dphase-test` 验证组合提示 / 成员扩选 / 解组收敛；截图 `docs/shots/2026-12-13-paint-grouped.png`、`...-group-expand.png`、`...-ungrouped.png`。
- D 阶段第三段已落（2026-12-13）：`fig-bool-kernel.ts` + `fig-area.ts` 的合并 / 外裁剪 / 内裁剪 / 求并；绑定件整批拒绝，布尔恰好 2 件、同层、单面、无 wire、真有面积相交，结果多块拒绝。`PaintSelectionDock` 四按钮与 `areaReasonOf` 共用守卫；实机 `_area-test` 四操作通过；截图 `docs/shots/2026-12-13-paint-area-*.png`。合并后的多面实例暂不能再做布尔。
- 多选未做（2026-12-13 调查）：draw 的选择集是 `{shapes[], bones[], active}`（`objsel.js`），带 Shift 加减选、空白框选、整组外框、选中坞与批量操作；差距、入口与分阶段计划见 `docs/reviews/2026-12-13-draw-multiselect.md`。
- 绑定口径（2026-12-13 更新，替换“一个实例只绑一根骨”）：**基准骨 `part.bone` 只决定坐标系，不限制影响集合**；`part.binds` 是能受哪些骨影响，`part.wts` 是逐点结果。多骨组合**只允许同一条骨链**（互为祖先/后代）；分属两支的兄弟子骨混进整批拒绝（`chainOrderOf` 抛「不在同一条骨链上」）。已绑的骨在链里就沿用基准帧；链外则拒绝并提示先解绑。权重保留 draw 语义：首绑铺 1/N 基线，已有 `wts` 一个数不动；一次绑 N 节骨只给锚骨 1.0，其余等笔刷写入。旧口径（“已绑 A 再点 B 直接失败”）只对**跨分支**成立。
- 归点范围收口（2026-12-13）：范围态补「半径内 N 点」（`rangeCountOf`，与 draw 的 `rangeCountOf` 同口径：只数 `rangeWeightAt > 0` 的点）与「重置权重」（`weightsReset`：骨 `wtR` 归零、有 binds 的部件按 binds 铺 1/N、无 binds 删 `wts`，draw 的 `resetWeightsRigid`）；两个查询落 `fig-weight.ts`，整表写入 / 重置落新文件 `fig-weight-edit.ts`。姿态坞只剩「显示缓冲区 / 前置轮廓」两个开关。


---

## 0. 先给结论

draw 的“状态”不是三个按钮，而是 **5 个可见面 + 1 个瞬态拾取面**：

| 面 | draw 的叫法 | 谁在管 |
|---|---|---|
| 对象 | object | 创建几何、骨链、绑定、变换、组合、布尔 |
| 编辑 · 点 / 线 / 面 | edit + sub point / edge / face | 几何内部编辑 |
| 编辑 · 骨架 | edit + sub bone | 骨架结构、增删骨、影响范围、归点；**添加根骨只在这里、且只空骨架** |
| 骨架 · 骨架树 | skeleton + skTab tree | 浏览层级、单骨选择、IK 设置 |
| 骨架 · 姿态 | skeleton + skTab pose | FK / IK / 复位、看绑定效果；**不写结构** |
| 拾取瞬态 | bindPick / facePick / extraPick | 绑定、拆面、换父骨的画布拾取 |

四个关键结论：

1. **创建面板的“骨”是对象态画骨链**，不是骨架态结构编辑。
2. **`添加根骨` 只在编辑 · 骨架、且空骨架时出现**。draw 的 `#skAddRoot` 在 `rig` 面板里，handler 先守 `state.mode === 'edit' && state.sub === 'bone'`（`ui/skeletonPanel.js:99-100`），面板再守 `empty` / `inBone`（`rig/ui.js:188-193`）。
3. **骨架态默认是姿态，不是结构**。draw 进入骨架态时设 `skTab:'pose'` / `subMode:'pose'`，关掉 `rig`，打开 `pose`（`modes.js:94-95, 111-120`）；空骨架在姿态面板里给「进入骨架编辑」（`index.html:565-568`），点它才 `setSub('bone')`。
4. **绑定只归对象态**。`modeCapabilities.bind = object`（`modePolicy.js:32`），`bindOperationView` 第一句就是“绑定只在对象模式可用”（`operationPolicies.js:26`）；骨架态只读展示已绑定。

我们的当前实现把 2、3 都做反了：`添加根骨` 在骨架态，骨架态还挂了可写的「部件绑定」。这张清单就是为了不再靠记忆修。

---

## 1. 状态轴（draw 的唯一真源）

`doc/state.js:128-145` 把三态字段做成只读，写入只允许走 `setMode` / `setSub` / `setSkeletonTab` / `setModeFieldPatch`：

| 字段 | 值 | 写入入口 | 说明 |
|---|---|---|---|
| `mode` | `object` / `edit` / `skeleton` | `setMode` | 三态互斥 |
| `sub` | `point` / `edge` / `face` / `bone` | `setSub` | `doc/state.js:133` 注释只写了 point/edge/face，但 `setSub('bone')` 实际会把 `sub` 设成 `bone`；按实际行为记，不按注释 |
| `skTab` | `tree` / `pose` | `setSkeletonTab` | 骨架态顶部两个按钮 |
| `subMode` | `rig` / `pose` | `setSkeletonTab` / `openDock` | 与 `skTab` 高度重叠；实现时应只保留 `skTab`，由它派生 `subMode` |

其余会参与判定的状态（不都是“模式”，但都会决定能不能做）：

| 组 | 字段 | 作用 |
|---|---|---|
| 工具 | `tool`（select/create/brush/add）、`createKind`、`brushTool`、`eraserMode` | 同一面里换工具 |
| 骨架会话 | `boneId`、`editBoneIds`、`weightBrush`、`weightMethod/Mode/Kind`、`weightShape/Sel/Hover`、`showBoneBuffer` | 结构 / 归点 / 姿态 |
| 瞬态拾取 | `bindPick`、`bindHot`、`bindBoneHot`、`facePick`、`extraPick` | 画布点选的目标类型 |
| 选择 | `layerId`、`shapeId`、`objSel.shapes`、`objSel.bones`、`selEdges`、`selFaces` | 当前选中 |
| 草稿 / 待定 | `drafts`、`boneDraft`、`pendingRect`、`polyPts`、`bonePts`、`lastCreate`、`paintSession`、`stroke` | 未提交的编辑 |
| 视口 / 显示 | `scale/cx/cy`、`editViewport`、`editResumeViews`、`showRef/showOthers/showGrid/solidView`、`field` | 画布与可见性 |
| 工程能力 | 工程存在、骨架存在 / 为空、图层 locked/visible、实例类型 geo/paint/bone | 动作前置条件 |

**收敛目标**：状态轴只保留 `mode`、`sub`、`skTab`、`tool` 四个源；`subMode` 由 `skTab` 派生；其余字段归入“输入”，不再各自参与分支。

---

## 2. 五个面的能力矩阵

`Y` = 可用；`R` = 只读；`—` = 不可用；`空` = 仅空骨架可用。

| 能力 | 对象 | 编辑 · 点/线/面 | 编辑 · 骨架 | 骨架 · 树 | 骨架 · 姿态 |
|---|---|---|---|---|---|
| 创建几何（矩形/圆/线/多边形） | Y | — | — | — | — |
| 创建骨链（对象态创建面板） | Y | — | — | — | — |
| 绑定 / 解绑 | Y | — | — | — | — |
| 选择实例 | Y | Y（只当前实例） | — | — | — |
| 选择骨 | Y | — | Y | Y | Y |
| 改几何点 / 线 / 面 | — | Y | — | — | — |
| 改骨架结构（父骨/骨长/静息角/删骨） | — | — | Y | — | — |
| 添加根骨 | — | — | 空 | — | — |
| 添加子骨 | — | — | Y | — | — |
| 姿态 FK / IK / 复位 | — | — | — | — | Y |
| 归点笔刷 | — | — | Y（单选一根骨且该骨有绑定几何） | — | — |
| 已绑定列表 | — | — | R | R | R |
| 可见实例 | 全部 | 当前实例 | 当前骨树已绑定 | 已绑定 | 已绑定 |
| 撤销域 | 几何 / 工程 | 几何草稿 | 骨架草稿 | 骨架 | 姿态（单独） |

draw 的来源：`modePolicy.js:26-41`（能力）、`modePolicy.js:98-115`（可见性）、`operationPolicies.js`（动作视图）、`modes.js:36-71`（编辑·骨架）、`modes.js:94-127`（骨架态）、`rig/ui.js:108-247`（骨架面板）。

---

## 3. 判定清单（按 draw 的散落位置收）

### 3.1 状态迁移与清场（`modes.js`）

| # | 条件 / 动作 | draw 的行为 | 位置 |
|---|---|---|---|
| M1 | `setMode('skeleton')` | 结束手绘、取消待定；编辑草稿 / 骨架草稿暂存；设 `mode=skeleton`、`editBoneIds=null`、`skTab=pose`、`subMode=pose`；清 `pose`、`bindPick`、`facePick`、`weight*`、`field`、`drag`；`tool=select`；清实例选择；没选骨就选第一根；关 `create/shape/brush/field/weight/rig/edit-*`，开 `pose` | `modes.js:77-127` |
| M2 | `setMode('edit')` | 先过 `editView()`：没有可编辑目标直接拒绝；目标是骨 → `enterEditBone()`；目标是手绘实例 → 笔刷；几何实例 → 点/线/面 | `modes.js:130-176`、`interaction.js:15-60` |
| M3 | `setMode('object')` | 从编辑回对象：提交 / 暂存当前草稿，清编辑选择，恢复实例视图 | `modes.js:180-207` |
| M4 | `setSub('bone')` | 不在编辑态则进 `enterEditBone()`；在编辑态且原来不是骨架：暂存几何草稿、设 `sub=bone`、捕获 `editBoneIds`、开骨草稿、开 `rig`；`tool=select` | `modes.js:309-338` |
| M5 | `setSub('point'/'edge'/'face')` | 从骨架子态退出：暂存骨草稿、清 `editBoneIds`；设子态；清选择；开对应 `edit-*` 面板 | `modes.js:340-362` |
| M6 | `setSkeletonTab('tree'/'pose')` | 只在 `mode==='skeleton'` 生效；`tree → subMode=rig`、`pose → subMode=pose`；关 `weight`，开对应坞；清 `drag` / 笔刷 | `modes.js:366-380` |
| M7 | `setTool(t)` | 骨架态只认 `select`；编辑·骨架只认 `select`；`create` 会强制回对象态；手绘实例的编辑态换非 `brush` 工具会回对象态；再点一次当前工具 = 退出 | `modes.js:249-288` |
| M8 | Tab / Esc | Tab 只在对象↔编辑；Esc 优先级：换父骨拾取 → 绑定拾取 → 拆面 → extraPick → 骨架姿态回树 / 骨架回对象 → 清待定 | `interact/keys.js:59-107` |

### 3.2 能力表与动作可用性（`modePolicy.js` / `operationPolicies.js`）

| # | 判断 | 结果 | 位置 |
|---|---|---|---|
| C1 | `bind` | 仅 `object` | `modePolicy.js:32` |
| C2 | `create` | 仅 `object` | `modePolicy.js:33` |
| C3 | `editShapes` | `edit && !editBone` | `modePolicy.js:34` |
| C4 | `editBones` | `editBone` | `modePolicy.js:35` |
| C5 | `weightBrush` | `editBone` | `modePolicy.js:36` |
| C6 | `pose` | `skeleton && subMode==='pose'` | `modePolicy.js:37` |
| C7 | `selectShapes` | `object` 或 `edit && !editBone` | `modePolicy.js:38` |
| C8 | `selectBones` | `object`、`editBone`、`skeleton` | `modePolicy.js:39` |
| C9 | `visibleShapes` | `spaceScope()`：对象 all / 编辑 active 或 tree / 骨架 bound | `modePolicy.js:40, 98-115` |
| C10 | 绑定视图 | `!bind` → “绑定只在对象模式可用”；没有骨/实例/骨架各有原因；`direct` 只在骨和实例都选中 | `operationPolicies.js:19-62` |
| C11 | 解绑视图 | `!bind` 或没选实例 → 禁用 | `operationPolicies.js:64-74` |
| C12 | 创建视图 | 没工程 / 非对象 / 图层 locked → 禁用 | `operationPolicies.js:76-80` |
| C13 | 对象删除 / 组合 / 解组 / 布尔 / 合并 / 换父骨 | 全部先守 `mode === 'object'`；再守选择数量、同层、未锁定、骨架存在 | `operationPolicies.js:97-219` |
| C14 | 对象写操作 | `duplicateSelection`、`reorderSelection`、组合、布尔等在函数内部再守一次 `mode === 'object'` | `objects.js:117-126, 174-181, 215, 257, 318, 342, 365` |

### 3.3 选择与可见性（`modePolicy.js` / `objsel.js` / `selection.js`）

| # | 判断 | 结果 | 位置 |
|---|---|---|---|
| V1 | `selectionScope` | 骨架态 `shapes='none'`、`bones='all'`；编辑几何 `shapes='active'`；对象 `shapes='all'` | `modePolicy.js:117-124` |
| V2 | `spaceScope` | 编辑非骨架 `active`；编辑骨架 `tree`；骨架 `bound`；对象 `all` | `modePolicy.js:98-102` |
| V3 | `shapeInSpace` | 先看 layer/shape 的 `visible`；`active` 只当前实例；`tree` 只看当前骨树绑定；`bound` 只看有 `bind/binds/wts` 的实例 | `modePolicy.js:104-115` |
| V4 | 压暗 | 骨架 / 编辑骨架 `layerBaseDim=0.34`；编辑几何当前层 0.6、其它 0.18；对象非当前 0.34 / 当前实例 1 | `modePolicy.js:130-150` |
| V5 | 绑定命中 | `bindable` 时跳过 locked 图层、`showOthers=false` 的非当前层 | `modePolicy.js:153-169` |
| V6 | 对象态选择 | `objsel.js:106`：非 `object` 直接返回原选择，不做对象选择 | `objsel.js:106` |
| V7 | 编辑切换实例 | 编辑态换层 / 换实例先 `suspendDraft(currentShape())`；非几何实例不进入点线面；进编辑开草稿 | `selection.js:90-132` |
| V8 | 编辑骨架作用域 | 进入时锁 `editBoneIds`，按树实时展开；删空后退化为“不限制” | `modePolicy.js:56-88` |

### 3.4 指针 / 键盘 / 拾取（`interact/*`）

| # | 判断 | 结果 | 位置 |
|---|---|---|---|
| P1 | 按下前置守卫顺序 | 定标 → 中键/空格平移 → 右键早退 → `bindPick` → `facePick` → `extraPick` → 模式路由 | `interact/pointerDown.js:82-105` |
| P2 | 模式路由 | `skeleton`；`edit+bone` → skeleton；`tool==='brush'` → brush；`object+create` → create；`object` → object；其余 → edit | `interact/pointerDown.js:65-81` |
| P3 | 骨架按下 | 归点笔刷优先；只认骨关节 / 骨段；骨架树只选择；骨架姿态拖 FK/IK；编辑骨架拖装配；实例不可选 | `interact/skeletonDrag.js:21-104` |
| P4 | 编辑按下 | 按 `state.sub` 分点 / 线 / 面；`editDrag.js:157` 的 `EDIT_PICK[state.sub]` | `interact/editDrag.js` |
| P5 | 双击提交 | 只在 `object + create`；骨链双击不算（两次单击就是起点/终点） | `interact/pointerDown.js:108-112` |
| P6 | 键盘 | Ctrl+Z 先回退创建步；Tab 对象↔编辑；1/2/3 只在编辑；Esc 见 M8；Delete 走 `deleteSelection()` | `interact/keys.js:33-121` |
| P7 | 光标 | `space/pan` 抓取；`bindPick/extraPick/facePick/weightBrush/tool` 各自 cursor | `inspector.js:301-310` |
| P8 | 引力场 | 只在 `edit` 且 `state.field` 时渲染 / 生效 | `view/render.js:1623`；`ui/toolbar.js:33` |

### 3.5 骨架 / 姿态 / 绑定（`rig/ui.js` / `ui/skeletonPanel.js` / `binding.js`）

| # | 判断 | 结果 | 位置 |
|---|---|---|---|
| B1 | 骨架树 / 姿态 tab | 只在骨架态；`tree` 选骨，`pose` 做姿态；`subMode` 随 tab 变 | `modes.js:366-380` |
| B2 | 空骨架 | `skEmptyRig` 显示、`skPoseFields` 隐藏；空骨架在姿态面板给「进入骨架编辑」 | `rig/ui.js:120-121`；`index.html:565-568` |
| B3 | 添加根骨 | `hidden = !empty`、`disabled = !inBone`；handler 再守 `edit && sub==='bone'` | `rig/ui.js:188-193`；`ui/skeletonPanel.js:99-112` |
| B4 | 添加子骨 / 删骨 | `inBone && b` / `inBone && b`；handler 再守 `edit && sub==='bone'` | `rig/ui.js:192-193`；`ui/skeletonPanel.js:113-123` |
| B5 | 父骨下拉 | 排除自己与后代；空骨架/无候选禁用 | `rig/ui.js:132-162` |
| B6 | IK 设置 | 只在骨架树、单选骨；`skIkSet` 禁用于非树 / 无骨；`ikToggle/ikClear` 按链存在 | `rig/ui.js:198-215`；`ui/skeletonPanel.js:184` |
| B7 | 复位姿态 | 只在 `state.pose` 非空时可用 | `rig/ui.js:194-197` |
| B8 | 绑定 | 只有对象态；`beginBind` 先过 `bindView`；拾取目标按 `bindPick` 分骨/实例 | `binding.js:69-95`；`operationPolicies.js:26-31` |
| B9 | 骨架已绑定 | 骨架面板只读展示已绑定，不提供“绑到”写入口 | `rig/ui.js:226-237`；`operationPolicies.js:26` |

### 3.6 创建 / 草稿 / 写盘（`create.js` / `edit.js` / `history.js` / `command.js`）

| # | 判断 | 结果 | 位置 |
|---|---|---|---|
| D1 | 创建面板 | 只在对象态；创建工具会强制 `setMode('object')`；`createFinish/cancel` 由 `canAct` 决定 | `create.js:261-304` |
| D2 | 创建提交 | 骨链至少 2 点、每段不短；矩形/圆/线/多边形各有最少点数；失败不落半截 | `create.js:400-466` |
| D3 | 编辑会话 | 编辑骨架走 `boneDraft`，编辑几何走实例 `draft`；完成/取消分别提交/回滚；`editSession` 只在编辑态显示 | `edit.js:32-109`；`inspector.js:348-357` |
| D4 | 撤销域 | 骨架草稿 / 几何草稿 / 工程栈三层；`undoBtn` 按当前域禁用 | `history.js:38-86`；`inspector.js:359-363` |
| D5 | 命令策略 | 命令有 `policy` 先过策略；`project` 命令在 `edit` 态拒绝（先 commit/cancel）；按命令名分骨架/几何撤销面 | `command.js:1032-1065` |
| D6 | 对象创建残留 | `lastCreate` 只在 `object` 渲染 | `view/render.js:1340` |

### 3.7 坞 / 面板（`dockRegistry.js` / `inspector.js`）

| # | 判断 | 结果 | 位置 |
|---|---|---|---|
| U1 | 坞互斥 | 同组坞只开一个；`shape` 与 `selection` 互斥 | `dockRegistry.js:95-118` |
| U2 | 骨架坞联动 | 开 `rigtree` → `skTab=tree, subMode=rig`；开 `pose` → `pose` | `dockRegistry.js:129-139` |
| U3 | 结构坞 | 非骨架态开 `rig/weight`：若不在编辑骨架，先切 `edit+bone`；开 `weight` 时清笔刷 | `dockRegistry.js:140-157` |
| U4 | 多骨选择 | 编辑骨架多选骨 → 关 `rig`、开 `selection`；回单骨 → 开 `rig` | `dockRegistry.js:67-84` |
| U5 | 关闭坞 | 关 `weight/rig` 退笔刷；关 `field` 退引力场；关 `brush` 退手绘 | `dockRegistry.js:164-201` |
| U6 | 工具条 | 对象 / 编辑 / 骨架三组按 `mode` 显隐；编辑骨架隐藏引力场、显示归点笔刷；手绘按钮在骨架 / 编辑骨架禁用 | `inspector.js:312-345` |
| U7 | 编辑会话 | 骨架草稿 / 几何草稿决定完成/取消按钮 | `inspector.js:348-357` |
| U8 | 约束 / 拆面 / 桥接字段 | 点/线/面字段按 `mode+sub` 禁用；`shapeDel` 只在对象态；`pointAddInside` 只在编辑点 | `inspector.js:88-217` |

### 3.8 渲染 / 文案（`view/render.js`）

| # | 判断 | 结果 | 位置 |
|---|---|---|---|
| R1 | 渲染计划 | 低层渲染函数不许出现 `state.mode` 分支，由 `renderPlan()` 统一决定上场 | `view/render.js:24-29` |
| R2 | 编辑几何 | `editGeometry = mode==='edit'`；骨架 / 对象不画编辑点线面 | `view/render.js:57` |
| R3 | 骨架视图 | `skeletonView = mode==='skeleton' || edit+bone`；`objectView`、`brushView` 分开 | `view/render.js:717-730` |
| R4 | 姿态视图 | `poseView = mode==='skeleton' && skTab==='pose'` | `view/render.js:1237-1238` |
| R5 | 状态行 | 对象 / 编辑（子态）/ 骨架（树/姿态）/ 编辑骨架分别拼状态 | `view/render.js:1653-1672` |
| R6 | 选择高亮 | 编辑线 / 面高亮按 `state.sub`；非编辑不做 | `view/render.js:1387-1436` |

---

## 4. 扫描结果：draw 的散落点按文件归并

| 文件 | 主要判断 | 收敛时搬什么 |
|---|---|---|
| `modes.js` | 模式迁移、工具守卫、子态、骨架 tab | 整套迁移表 → `transition()` |
| `modePolicy.js` | 能力表、选择范围、可见性、压暗 | 直接变成 `capabilities` / `visibility` |
| `operationPolicies.js` | 每个动作的 `enabled/reason/hint` | 直接变成 `actions` |
| `interaction.js` | 编辑入口、绑定入口、归点笔刷可用性 | 并入 `actions` |
| `inspector.js` | 工具组显隐、字段禁用、会话按钮、撤销按钮 | 全部改为读策略，不再自己算 |
| `dockRegistry.js` | 坞互斥、骨架坞联动、多骨让位 | 坞注册表 + `openDock` 策略 |
| `rig/ui.js` | 骨架面板的 empty / inBone / 树 / 姿态 | 面板只读策略 |
| `ui/skeletonPanel.js` | 添加根骨 / 子骨 / 删骨 / IK 的 handler 双守 | 动作 handler 再守一次 |
| `interact/pointerDown.js` | 前置守卫顺序、按下路由 | `routePointer()` |
| `interact/skeletonDrag.js` | 骨架树 / 姿态 / 装配 / 笔刷分流 | `routeSkeletonDrag()` |
| `interact/editDrag.js` | 点 / 线 / 面分流 | `routeEditDrag()` |
| `interact/keys.js` | Tab / Esc / 1/2/3 / Delete | `routeKey()` |
| `objects.js` | 复制 / 置顶 / 组合 / 布尔的对象态守卫 | 统一 `require(object)` |
| `edit.js` | 编辑草稿域、点子态守卫 | 统一 `require(edit + sub)` |
| `binding.js` | 绑定入口、拾取分流 | 统一 `require(object)` |
| `paint.js` | 手绘只在编辑态、笔刷目标 | 统一 `require(edit + paint)` |
| `selection.js` | 编辑换实例先暂存草稿 | 迁移副作用，进 `transition()` |
| `history.js` | 骨架域 / 几何域 / 工程域 | `undoDomainOf()` |
| `view/render.js` | 渲染计划、状态行、编辑高亮 | 只读策略，不在低层分支 |
| `command.js` | 命令策略、编辑态拒绝工程命令 | 命令 dispatcher 统一守 |
| `view/layers.js` | 侧栏图层树的编辑态联动 | 侧栏单独拍板 |

---

## 5. 收敛设计（`host/paint` 内部，不抽 `lib/`）

### 5.1 一个纯函数策略

新增 `host/paint/ops/paint-policy.ts`（名字可改，位置必须在 `host/paint`）：

```ts
type PaintMode = 'object' | 'edit' | 'skeleton';
type PaintEditSub = 'point' | 'edge' | 'face' | 'bone';
type SkeletonTab = 'tree' | 'pose';
type PaintSurface = 'object' | 'edit-shape' | 'edit-bone' | 'skeleton-tree' | 'skeleton-pose';

interface PaintPolicyInput {
  mode: PaintMode;
  editSub: PaintEditSub;
  skeletonTab: SkeletonTab;
  tool: 'select' | 'create' | 'brush' | 'add';
  hasProject: boolean;
  hasSkeleton: boolean;
  boneCount: number;
  selectedBone: string | null;
  selectedPart: string | null;
  partLocked: boolean;
  pending: boolean;
}

interface PaintPolicy {
  surface: PaintSurface;
  capabilities: {
    create: boolean;
    bind: boolean;
    editGeometry: boolean;
    editRig: boolean;
    pose: boolean;
    weight: boolean;
    selectShapes: 'all' | 'active' | 'none';
    selectBones: boolean;
    visibleShapes: 'all' | 'active' | 'tree' | 'bound';
  };
  actions: Record<PaintActionId, { enabled: boolean; reason: string; hidden?: boolean }>;
}
```

原则：

1. **surface 只由 `mode + editSub + skeletonTab` 算**，不在组件里拼。
2. **actions 是唯一的按钮可用性来源**；UI 只读 `enabled/reason/hidden`。
3. **handler 也读同一张表**；UI 隐藏不等于 handler 不守。
4. `subMode` 不单独存在，`skeletonTab==='pose' ? 'pose' : 'rig'` 派生。
5. `editSub='bone'` 是一个正式子态，不再用 `skeleton` 布尔代替。
6. 任何直接写 `mode/sub/skeletonTab` 的地方都收进 `transition()`。

### 5.2 迁移表（不是 if 链）

`setMode` / `setSub` / `setSkeletonTab` 只查一张表：

| 从 | 到 | 副作用 |
|---|---|---|
| object | edit-shape | 校验可编辑实例；暂存旧草稿；开草稿；开对应 edit 坞 |
| object | edit-bone | 校验骨架存在；选第一根骨；捕获 `editBoneIds`；开骨草稿；开 `rig` |
| object | skeleton-pose | 清实例选择；选第一根骨；清 pose；开 `pose` |
| edit-shape | object | 暂存几何草稿；清编辑选择 |
| edit-shape | edit-bone | 暂存几何草稿；捕获骨树；开骨草稿；开 `rig` |
| edit-bone | edit-shape | 暂存骨草稿；清 `editBoneIds`；开 edit 坞 |
| edit-bone | skeleton-pose | 暂存骨草稿；清 `editBoneIds`；开 `pose` |
| skeleton-* | object | 复位姿态；清骨选择；回对象 |
| skeleton-pose | skeleton-tree | 只切 tab，不动草稿 |
| skeleton-tree | skeleton-pose | 只切 tab，不动草稿 |

### 5.3 测试矩阵

`tests/host/paint-policy.test.ts` 至少覆盖：

- 5 个 surface × 12 个 action 的 `enabled/reason`；
- `surfaceOf()` 的 5×子态组合；
- `addRoot` 只在 `edit-bone && boneCount===0`；
- `bind` 只在 `object`；
- `visibleShapes` 在 skeleton 为 `bound`，edit-bone 为 `tree`，edit-shape 为 `active`；
- 迁移表每个 from/to 的副作用（清选择、关坞、草稿域）；
- UI 与 handler 读同一张表：同一 action 在 UI 和 dispatcher 得到同一 `enabled`。

不写固定坐标、不依赖夹具几何；只测状态与策略。

---

## 6. 我们当前的差距（按这张表逐条对）

| # | 当前实现 | draw 的口径 | 处理 |
|---|---|---|---|
| G1 | `PaintEditSub` 只有 point/edge/face | 还有 bone | 加 `bone`，编辑骨架不再借 `skeleton` 布尔 |
| G2 | `skeleton` 一个布尔同时管树、结构、绑定、姿态 | 骨架态 = 树/姿态；结构在编辑骨架 | 拆 `skeletonTab` + `editSub='bone'` |
| G3 | `paint-add-root` 在骨架结构坞，`node===null` 就显示 | 只在编辑骨架、空骨架显示，handler 双守 | 移到编辑骨架；条件 `boneCount===0` |
| G4 | 骨架态「部件绑定」有「绑到 bone1」写按钮 | 绑定只在对象态；骨架只读展示 | 删写入口；只读列表 |
| G5 | 骨架态拖骨直接写 `ang`（静息角） | 骨架姿态是临时 pose，不改结构；改静息角在编辑骨架 | 骨架姿态只写 pose；结构编辑回编辑骨架 |
| G6 | 画布 `showBones` 就画骨，未分树/姿态/结构 | 三个面各自的可见性与可拖性不同 | 按 policy 传 `surface`，画布只执行 |
| G7 | 骨架态仍画全部部件 | 骨架只看 `bound`；编辑骨架看当前骨树 | 加可见性输入，不只 `showBones` |
| G8 | 工具条「选择」永远可用，无 disabledReason | 每个动作有可用性 / 原因 | 全部读 `actions` |
| G9 | `changeMode` 只清 create/pending，不清 part/绑定 | 迁移表统一清场 | 收进 `transition()` |
| G10 | 侧栏是平铺部件列表 | draw 是图层树 + 每行锚定/锁定/隐藏 | **已落 2026-12-12**：`layers` 进 `proto.json`，侧栏 `layer → part` 树，层增删复制 / 拖拽排序 / 显隐 / 锁定 / 当前层落新部件都接上；**2026-12-13** 补层改名 / 层过滤 / 每行部件眼（`part.visible`） |

---

## 7. 实施顺序

1. **只写策略与测试**：`paint-policy.ts` + `paint-policy.test.ts`，不接 UI；先把 5×12 矩阵钉死。
2. **接状态轴**：`mode` / `editSub` / `skeletonTab` 收进 `transition()`；`subMode` 删除，改派生。**已落 `usePaintMode`。**
3. **接动作**：工具条、坞、画布、键盘全部读 `actions`；handler 同表再守。**部分**：骨架 tab / 进入骨架编辑 / 添加根骨入口已按面切；`paintPolicy` 尚未全面接管置灰。
4. **挪入口**：`添加根骨` → 编辑骨架空骨架；绑定 → 只对象态；骨架姿态 → 只 pose。**添加根骨已挪；绑定的对象态入口未补。**
5. **接可见性**：骨架 `bound`、编辑骨架 `tree`、编辑几何 `active`；画布只按传入的 surface 画。
6. **最后才动侧栏**：先定 `FigProto.parts` 扁平模型怎么映射 draw 的 layer 树；文档没写就单独拍板，不在策略层里臆造。**已落**：`FigProto.layers` + `Part.layer` + 侧栏 `layer → part` 树；层增删复制 / 拖拽 / 显隐 / 锁定 / 当前层落新部件也已接上。

---

## 8. 架构核对

- 不抽 `lib/`；`paint-policy.ts` 留在 `host/paint`，只被本页引用。
- 不把 draw 的 395 个 `if` 原样搬来；只搬“判定结果”，不搬“判定位置”。
- 不改 `projects/`，实测仍用临时工程。
- 侧栏“图层树”与 `arch-1.6` 的扁平 `parts` 存在未决冲突；本清单只把它标成 G10，不在状态策略里顺手造 `layers`。
- 每个新测试只测状态 / 策略，不用固定坐标或夹具几何反推需求。

---

## 9. 绘画台 D 阶段：对象态组合 / 合并 / 布尔（2026-12-13）

- 组合 / 解组：`Layer.groups` + `fig-group.ts`；同层至少 2 件、旧组摘出、解组收敛第一成员；选择点成员自动扩组。见 `change.log #138`。
- 合并 / 布尔：`fig-bool-kernel.ts` + `fig-area.ts`；合并世界烘焙、目标继承样式、删 `rot / pivot`；布尔恰好 2 件、同层、单面、无 wire、真有面积相交，结果多块拒绝；绑定件整批拒绝。见 `change.log #139`。
- UI：`PaintSelectionDock` 四按钮与 `title` 原因；`PaintShell` 成功后用返回选择集换选。实机 `_area-test` 四操作通过，截图 `docs/shots/2026-12-13-paint-area-*.png`。
- 尚未做：程序化实例与 path 画法的布尔（按现口径拒绝）。合并后多面实例再做布尔已核 draw 也拒绝（`booleanOps.js` 要求各 1 面、无 wire），不是缺口；组内成员批量绑定 / 解绑按钮状态已按 draw 对齐。见 `change.log #142`。
- D 阶段第四段已落（2026-12-13）：组合 / 解组按钮状态对齐 draw；`sameGroup` 要求全部成员同组，混合选择时组合可用、解组灰「不都在组合里」；`ungroup` 部分在组里整批拒，解组不看图层锁，旧组解散后新组复用「组合 N」。截图 `docs/shots/2026-12-13-paint-groupstate-mixed.png`、`...-regroup.png`。`超级选择` 因缺悬停预览暂不做同名假入口。
- D 阶段第五段已落（2026-12-13）：对象态「超级选择」。右键菜单无选择时也可进；实例压暗 0.2、悬停件恢复 1；骨优先，部件重叠时按底层→顶层取最底层（有意偏离 draw 的顶层优先）；Shift 加减、Esc / 右键退出、组合整组预览。实机截图 `docs/shots/2026-12-13-paint-super-menu.png`、`...-super-hover.png`、`...-super-picked.png`、`...-super-shift.png`、`...-super-group-hover.png`。
- D 阶段第六段已落（2026-12-13）：旧 `proto.json` 迁到「`layers` 必填」的新形状后删掉读侧兜底；解绑按 draw 的 `unbindSelection` 改成「有选中骨只断这些骨，没选骨才整件」；超级选择补悬停名称标签（骨 / 实例 / 组合）与空白十字丝。见 `change.log #142`。
