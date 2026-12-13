# 绘画台缺口核实报告（对 draw 134 条能力面）

- 被核对象：`E:\github\animation-pipeline`（`host/paint/*`，React 19 + zod）
- 比对基准：`E:\github\anim\docs\draw-lab\能力面.md`（13 域 / 134 条）
- 交接文档：`docs/todos/todo-paint-gap-handoff.md`（基线 `661c3b1`，867 tests 全绿）
- 核实日期：2026-12-13
- 核实手段：**纯函数读代码 + 浏览器交互实测**（Playwright 驱动本地 vite 页面，真实点击 / 键盘 / 框选，落截图）

## 0. 结论

**85 条完成（63%）· 36 条没做（27%）· 13 条做歪或只做了一半（10%）。**

- 交接文档列的 7 项缺口，**全部仍是"未做"**，不是"做了一半"：全仓 `*.ts,*.tsx`（排除 `node_modules`/`dist`）搜 `subdivid / edgeSub / fillSelected / dissolve / melt / applyField / fieldR / paintSession / refImage / nudge / redo`，**11 个关键词全部 0 命中**。
- 完成度分布很不均匀：骨架与权重这条线（J/K 域）几乎满格，**手绘（L 域 0/7）与"编辑态高阶拓扑"（H4–H7、I2–I7）整片空白**。
- 真正的风险不在"没做"（那是已登记的债），而在 **13 条做歪**里那三条会伤手感的：编辑态撤销、编辑按钮不设门槛、实例「点状态」语义被换掉。

| 域 | 条数 | 完成 | 做歪/部分 | 没做 |
| --- | --- | --- | --- | --- |
| A 工程与素材 | 9 | 4 | 2 | 3 |
| B 图层 | 19 | 11 | 1 | 7 |
| C 三态与工具 | 16 | 12 | 2 | 2 |
| D 选择与变换 | 16 | 14 | 1 | 1 |
| E 实例属性 / 骨属性 | 12 | 6 | 4 | 2 |
| F 创建几何 | 7 | 7 | 0 | 0 |
| G 编辑 · 点 | 7 | 6 | 1 | 0 |
| H 编辑 · 线 | 10 | 5 | 0 | 5 |
| I 编辑 · 面 | 7 | 1 | 1 | 5 |
| J 编辑 · 骨架 | 10 | 8 | 1 | 1 |
| K 骨架态 | 8 | 7 | 0 | 1 |
| L 手绘 | 7 | 0 | 0 | 7 |
| M 视图与辅助 | 6 | 4 | 0 | 2 |
| **合计** | **134** | **85** | **13** | **36** |

## 1. 怎么核的

实测页面：`http://localhost:5199/host/paint/index.html?root=E:/github/animation-pipeline/projects/bones&writer=http://127.0.0.1:5174`。工程 `projects/bones`：1 份素材 `arm`、1 层 `layer1`、2 块部件（`upperArm` 0,-14,120,28 绑 `upper`；`foreArm` 0,-11,100,22 绑 `fore`，两个盒同原点、默认 `foreArm` 隐藏）、骨架 `root → upper → fore`。

截图与结构化结果都在 `docs/shots/verify/`：`01-object-empty` `02-part-selected` `03-edit-point` `04-edit-edge` `05-edit-face` `06-edit-bone` `07-skeleton-pose` `09-selection` `10-marquee-try`，以及 `audit.json` / `audit-multi.json` / `audit-marquee.json`（每态的 `data-mode/data-part/data-bone`、坞全文、全页按钮的 `disabled`/`title`）。

三条实测硬结论（可直接引用）：

1. 编辑态点坞（`03-edit-point.png`）：「面内加点」可点、「连接两点」灰且 title 为"选 2 个点"；点全部 32 个顶点都画出来了，状态栏是 `编辑（点）：拖点移动 · Shift 点第二个点可连接 · 双击边加中点 · Delete 删选中点`。
2. 编辑态面坞（`05-edit-face.png`）：**只有一个 dock 标题和一句说明，没有任何按钮**——面域除"选面 / Delete 删面留 wire"外确实一片空白。
3. 多选两块部件后（`10-marquee-try.png`）：右坞从「实例属性」换成「选中」，`组合/解组/合并/外裁剪/内裁剪/求并/清空选择/删除选中/解绑选中` 全在，抬头是"已选 2 项（2 实例 / 0 骨）"；换成"1 实例 + 1 骨"时「组合」「合并」的 title 分别变成"先选至少 2 个实例""先只选实例"。

顺带踩到的工具链缺陷（影响所有 `--fs-root` 用法，见 §6.5）：`writer/server.mjs` 用 `--project` 启动才放行工程根，`--fs-root` 被静默忽略。

## 2. 交接文档 7 项：逐项核实

| 项 | 交接要求 | 核实结论 | 证据 |
| --- | --- | --- | --- |
| P0-A 边/面拓扑 | 细分 2–32、快速细分、从选中边建面、融并边、删除边+点、边/线圆角；面：删面清边、消融面、融并面、拆出选中面 | **未做（0/9）** | `subdivid/edgeSub/fillSelected/dissolve/melt` 全仓 0 命中；`fillet` 只在 `CreateDock.tsx:107`（创建期圆角滑杆）与 `paint-create.ts`；`splitFace` 只在 `fig-cut.ts`（两点切面），不是"拆出选中面" |
| P0-B 引力场 | 独立点位移，`applyField`，`Rr=fieldR*scale`，`w=t²(3-2t)` | **未做** | `applyField`/`fieldR` 0 命中；编辑态点/线/面坞（`EditPointDock.tsx:62-77`）只有 5 个按钮，无引力场 |
| P0-C 手绘笔刷 | `kind:'paint'` 实例 + `strokes[]`、笔刷/橡皮/颜色/粗细/浓度/完成清空、整笔 vs 精细橡皮 | **未做（0/7）** | `paintSession` 0 命中；`body.innerText` 探针"手绘/橡皮"均 false；`runtime/interpreters/fig-paint.ts` 仅 50 行且是实例级文案，不是笔迹 |
| P1 对象态拆分 / 拆面 | 十字丝选面拆成新实例 | **未做** | `PartBox.tsx:3-5` 注释明说"拆分要先有'拆出选中面'的编辑子态，暂不在对象态给假按钮" |
| P1 参考图 | `ref` 坞：选图、三线定标、移除、显示、透明度 45% | **未做** | `refImage` 0 命中；文案探针"参考图"false |
| P2 方向键微移 | `nudge` + 步长 | **未做** | `nudge` 0 命中；`PaintOpsMenu.tsx:87-93` 菜单只有 6 项，无步长区 |
| P2 `socket` / 骨 `mirror` | 只做导入兼容，不做 UI | **符合交接预期**（导入保留、无 UI） | `socket` 只见于 `contract/schema/fig.ts`、`fig-assert.ts`、`index.ts`；`mirror` 是 `duplicate(mirror)`（`paint-mutations.ts:75-77`）与骨展开，**没有** `mirror:'R'` 字段 |

结论：7 项里 6 项是真缺口、1 项（socket/mirror 兼容层）与交接描述一致；**交接文档的缺口表仍然准确，没有被后来的批次悄悄补掉**。

## 3. 逐条比对

图例：✅ 完成（含等价实现与"比 draw 更好"）· ⚠️ 做歪 / 部分 · ❌ 没做。

### A 工程与素材（4 / 2 / 3）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| A1 | 新建空白工程 | ✅ | `paint-new` 按钮 → `ProjectModal`（`host/app/modal/modes.ts:12`）+ `initProject`（`host/store/fsClient.ts:49`）；实测按钮存在可点 |
| A2 | 复制工程 | ❌ | 无 duplicate 路由/按钮 |
| A3 | 删除工程 | ❌ | 无 |
| A4 | 重命名工程 | ❌ | 只有新建页的"片名"输入（`ProjectModal.tsx:126 onTitle`），不是对已有工程改名 |
| A5 | 工程列表 | ✅ | 侧栏「选择素材 n」（`paint-assets`，`PaintChrome.tsx:81`）+ 打开面板目录树，等价 |
| A6 | 切换 / 载入工程 | ✅ | `paint-open` → `ProjectModal` mode=open |
| A7 | 保存 | ⚠️ | **没有保存按钮**：改为"完成即写盘"（`usePaintDraft.ts:78-92` → `bones.write`），另有「另存」（modes `saveAs` → `exportAt('project')`）。语义更自动，但少了"手动存一份"的抓手，且未保存态只能靠状态栏一行字 |
| A8 | 导出全部（写 chars.js） | ⚠️ | 有「出片」`exportAt('film')`（`ProjectModal.tsx:58`、`fsClient.ts:66`）与「另存」，但没有 draw 的 `assets/characters/chars.js` 导出物；`modes.ts:14` 自己写着"调编译（B5c 前会失败）" |
| A9 | 新建素材 | ✅ | rail `paint-new-proto`（`PaintChrome.tsx:73`）+ 侧栏 `paint-add-proto`（`PaintSide.tsx:90`） |

### B 图层（11 / 1 / 7）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| B1 | 选中图层并切当前层 | ✅ | 图层行 `paint-layer-<id>`（`PaintLayers.tsx:137`） |
| B2 | 展开 / 收起实例 | ✅ | `paint-layer-caret-<id>`（`:168`），无实例时 disabled |
| B3 | 图层改名 | ✅ | 双击行内 input `paint-layer-rename-<id>`（`:173`） |
| B4 | 显示 / 隐藏图层 | ✅ | `paint-layer-eye-<id>`（`:186`） |
| B5 | 锁定 / 解锁 | ✅ | `paint-layer-lock-<id>`（`:178`），锁定后部件行按钮 disabled |
| B6 | 视角锚定到图层 | ❌ | 无 |
| B7 | 新增图层 | ✅ | `paint-layer-add`（`:83`） |
| B8 | 复制图层 | ✅ | `paint-layer-dup`（`:86`） |
| B9 | 删除图层 | ✅**更好** | `paint-layer-del`（`:89`）带 `confirm()`；且 `paint-policy.ts:120-124` 规定"至少保留一层"（draw 无此保护），实测单层时置灰、title="至少保留一层" |
| B10 | 上移 / 下移一层 | ❌ | 只有拖拽（B14），无菜单式上下移 |
| B11 | 全部显示 / 隐藏 | ❌ | 无 |
| B12 | 全部锁定 / 解锁 | ❌ | 无 |
| B13 | 参考图设置… | ❌ | 无 |
| B14 | 拖动调整图层顺序 | ✅ | 图层行可拖 + `layerMove` 落盘（`paint-mutations.ts`）；写法见 `PaintLayers.tsx:137-195`，本轮未逐一拖动验证落盘 |
| B15 | 图层属性 · 名称 | ✅ | 双击改名即字段入口，无独立输入框 |
| B16 | 图层不透明度 | ❌ | 图层行只有 caret/名/锁/眼四项（`PaintLayers.tsx:130-195`） |
| B17 | 迁入实例 | ❌ | 无 |
| B18 | 实例行：选中 / 隐藏 / 拖动换序 | ⚠️ | 选中 ✅（`.paint-part-row`，`:200`）、隐藏 ✅（`paint-part-eye-*`，`:197`）；**拖行换序没做** |
| B19 | 筛选图层 | ✅ | `paint-layer-filter`（`:63`）+ 本地 `useState` 过滤（`:47-49`），无匹配时给空态文案（`:80`）；实测输入框在，未做长列表验证 |

### C 三态与工具（12 / 2 / 2）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| C1 | 对象模式 | ✅ | `paint-object`（`PaintChrome.tsx:154`） |
| C2 | 编辑模式 | ⚠️ | **按钮恒可点**：`PaintChrome.tsx:157` 没有 `disabled`（对照 `:182` 的 `paint-done disabled={!dirty}`）。draw 是"未选实例就禁用并给 title"。这里没有选中也能进编辑态，坞里用一句"先在对象态选一块部件，再切「编辑」"兜底（实测 `03` 之前那轮 `audit.json` 的 edit 三子层就是空 part 态）。等于**把门槛从按钮挪到了坞内提示**——能用，但丢掉了 draw"点不动"的明确性 |
| C3 | 骨架模式 | ✅ | `paint-skeleton`（`:160`），无骨也能进 |
| C4 | 子层 点/线/面 | ✅ | `paint-sub-point/edge/face`（`:170`）+ 键位 1/2/3（`paint-keys.ts:32-40`），实测切层生效 |
| C5 | 子层 骨架 | ✅ | `paint-sub-bone`（`:178`） |
| C6 | 工具 · 选择 | ✅ | `paint-select`（`:190`）是**状态标签**不是开关（`onClick` 空、`data-on="1"` 恒真），与 draw 的"选择工具"语义不同但结果一致 |
| C7 | 工具 · 创建几何 | ✅ | 对象态右坞常驻「创建几何」，五种类型（`CreateDock.tsx:140-152`），实测可点 |
| C8 | 工具 · 绑定 | ✅ | `paint-bind`（`PaintChrome.tsx:196`），`paint-policy.ts` 的 `bind` 给全 5 种禁用原因（无工程/无骨架/未选/图层锁/非对象态） |
| C9 | 工具 · 手绘 | ❌ | 无 |
| C10 | 工具 · 归点笔刷 | ✅ | `paint-weight-brush`（`PaintWeightDock.tsx:34`）+ `weight` 策略"一次只刷一根骨、且该骨有绑定几何"（`paint-policy.ts`），实测单选未绑骨的 `root` 时置灰且提示正确 |
| C11 | 工具 · 引力场 | ❌ | 无 |
| C12 | 完成编辑 | ✅ | `paint-done`（`:182`）`disabled={!dirty}`，实测无改动时置灰 |
| C13 | 取消编辑 | ✅ | `paint-cancel`（`:185`）同上 |
| C14 | 撤销 / 重做 | ⚠️ | **只有一级、没有重做**：`usePaintUndo.ts:16-22` = 先 `draft.cancel()` 再 `useUndo`（后端 `.bak` 快照）；`redo` 全仓 0 命中。draw 是三层作用域（工程栈 / 编辑会话 / 骨架平面）且可重做 |
| C15 | 适配全部 | ✅ | `paint-fit`（`:215`），双击画布也 fit（`08` 状态栏"双击适配"） |
| C16 | 骨架页签 树/姿态 | ✅ | `paint-skeleton-tab-tree/pose`（`SkeletonDocks.tsx:10-28`） |

### D 选择与变换（14 / 1 / 1）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| D1 | 点选实例 | ✅ | 组合展开 `expandGroupIdsOf`（`usePaintSelection.ts`） |
| D2 | Shift 加/减选 | ✅ | `onPick(..., event.shiftKey)`；实测 Shift 点画布 → 已选 1 实例 + 1 骨 |
| D3 | 框选 | ✅ | `blankDown` → `marqueeRef`（`paint-canvas-down.ts:282-288`）、`usePaintMarquee.ts`（任一角入框即选中）；实测全画布框选得"已选 2 项（2 实例 / 0 骨）"。注意：**空白左键拖 = 框选，中键/空格才平移**（`:277`），和状态栏文案"空白拖平移"矛盾，容易劝退 |
| D4 | 选中骨 | ⚠️ | **优先级反了**：对象态 `downObjectBone` 先试骨（`paint-canvas-down.ts:162-164`），draw 是"实例优先，空白才落骨"（`contextMenu.js:71-81`）。骨线 7px 阈值，一般不会误中，但在骨与部件交叠处会"点到骨" |
| D5 | 超级选择 | ✅ | 右键「超级选择」（`PaintOpsMenu.tsx:87`）+ `superHitOf`（骨优先、部件自底向上穿透 `paint-super-pick.ts:28-32`） |
| D6 | 整体移动 | ✅ | `usePaintMoveDrag`，`08` 截图可见外框随动 |
| D7 | 拖角缩放 | ✅ | 8 方柄 + 4 边柄（`08-marquee.png` 可见黄色手柄）；组合走组 OBB（`paint-canvas-down.ts:292-297`） |
| D8 | 旋转 | ✅ | 顶部圆柄（`08` 截图可见），`onRotates`/`grotate`/`rigrotate` 对应 |
| D9 | 方向键微调 | ❌ | `nudge` 0 命中；右键菜单无步长区 |
| D10 | 清空选择 | ✅ | `paint-selection-clear`（`PaintSelectionDock.tsx:159`） |
| D11 | 删除选中 | ✅ | 对象态 Delete/Backspace（`paint-keys.ts:22`）、`paint-selection-delete`（`:163`）、`part-delete`（`PartBox.tsx:167`）；锁图层时 `deleteSelection` 置灰 |
| D12 | 组合 / 解组 | ✅ | `paint-selection-group`（`:121`）/`ungroup`（`:131`），理由文案齐全（"先选至少 2 个实例"等），理由文案齐全；2 实例同层时「组合」在列（`10-marquee-try.png`），可用性由 `groupReason` 判 |
| D13 | 合并实例 | ✅ | `paint-selection-merge`（`:148`，`AreaOp 'merge'`） |
| D14 | 外裁剪 / 内裁剪 / 求并 | ✅ | 同上（`trim`/`trimIn`/`union`），`areaReasonOf` 提供前置原因 |
| D15 | 复制 / 镜像复制 | ✅ | 右键菜单（`PaintOpsMenu.tsx:92-93`）→ `onDuplicate(parts, mirror)`（`PaintStage.tsx:273-284`）。**注**：选中含骨时不禁用（draw 会禁用并提示"骨镜像暂不支持"），这里骨被静默忽略 |
| D16 | 置顶 / 置底 | ✅ | `onTop/onBottom`（`PaintOpsMenu.tsx:89-90`） |

### E 实例属性 / 骨属性（6 / 4 / 2）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| E1 | 改名 | ✅ | `part-name`（`PartBox.tsx:55`） |
| E2 | 填色（色板 token + 取色器） | ⚠️ | 有取色器 + α（`:88-110`），**没有 draw 的"色板 token"下拉**（`index.html:274` 的 `colorTokens`），配色体系无处落地 |
| E3 | 填充 α | ✅ | `part-fill-alpha`（`:100`），实测显示 100% 可拖 |
| E4 | 描边开关 / 色 | ✅ | `part-stroke-on`（`:117`）/`part-stroke-color`（`:124`），关掉色块 disabled |
| E5 | 线宽 | ✅ | `NumberInput`（`:133`） |
| E6 | 平滑 | ✅ | `part-tension`（`:148`），实测 0%，映射 `tension/1.6*50` |
| E7 | 透明度 | ❌ | 明确不做：`PartBox.tsx:3-4` 注释——"透明度在 arch-1.7 是剪辑侧 `InstanceView.alpha` 的事，素材页不设第二个权威" |
| E8 | 查看绑定 + 解除 | ⚠️ | 实例属性里**没有绑定行**；替代物有两处：图层行 badge（未绑骨 / 骨名，`PaintLayers.tsx:202`）与「选中」坞的解绑（`paint-selection-unbind`，`:170`） |
| E9 | 点状态（单骨 / 混合 / 无权重） | ⚠️ | **语义被换成拓扑计数**：`PartBox.tsx:162-165` 显示 `32 点 · 1 面 · 0 线`；draw 的 `inspector.js:113-121` 显示的是权重状态。等于权重坏了没有可视入口 |
| E10 | 删除（文案随选择变） | ✅ | `part-delete`（`:167`），文案固定"删除选中实例"；骨走骨架坞 `delete-bone-*` |
| E11 | 拆分 → 拆出选中面 | ❌ | `PartBox.tsx:4-5` 明说不放 |
| E12 | 骨属性：骨名 / 诊断 / 删骨树 | ⚠️ | 骨名 ✅（`BonePanel.tsx:129`）、静息角 `:118`、骨长 `:144`、＋子骨 `:155`、删骨 `:175`、换父 `:196`；**"诊断"（骨 id · 零件数 · 点数）没做** |

### F 创建几何（7 / 0 / 0）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| F1 | 线 / 矩形 / 圆形 / 多边形 / 骨 | ✅ | `paint-create-*`、`paint-rect`（`CreateDock.tsx:140-152`），实测五种按钮全在且可点 |
| F2 | 矩形：自由/正方形、圆角、插值点 | ✅ | `paint-opt-free/square`（`:88/91`）、`paint-opt-fillet`（`:107`）、`paint-opt-segs`（`:108`）；**注**：这组只在选中类型后渲染（`:156`），本轮只核到代码 |
| F3 | 拖框创建矩形 | ✅ | `paint-create.ts` 的 finishRect 路径存在；本轮为不污染工程数据没有真落一个实例 |
| F4 | 逐点建线 / 多边形 | ✅ | 逐点 + 完成（`paint-create-done` `:160`）/ 取消（`:163`） |
| F5 | 连续建骨链 | ✅ | 骨链计数进状态栏（`PaintShell.tsx:202`："骨链：n 点 · 未保存（完成才写盘）"） |
| F6 | 完成 / 取消 | ✅ | `:160/:163`，**有草稿才渲染**（`:157` `hasPending || bonePending`）——draw 是常驻置灰，这里是按需出现，等价偏好 |
| F7 | 端点吸附 | ✅ | `paint-opt-snap`（`:101`）开关，默认可开 |

### G 编辑 · 点（6 / 1 / 0）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| G1 | 点选 / Shift / 框选点 | ✅ | `EditPointDock.tsx:62-77` + `paint-points.ts` 命中；`03` 截图 32 点全绘 |
| G2 | 拖点移动 | ✅ | 状态栏"拖点移动"，`pointDragRef`（`PaintCanvas.tsx:52`） |
| G3 | 面内加点 | ✅ | `paint-add-inside`（`:62`），实测可点 |
| G4 | 连接两点（并自动切面） | ✅ | `paint-connect`（`:65`），实测未选满 2 点时置灰；切面由 `connectAndSplit` 承担（= G5） |
| G5 | 切分面 | ✅ | 与 G4 合并，draw 的两条能力在这里是同一个按钮 |
| G6 | 删除选中点 | ✅ | 没给按钮，走 Delete（`usePaintEditDelete.ts:25`），dock 内有文案说明；draw 的 Delete 同样有效，入口等价 |
| G7 | 已选计数（已选 n / m） | ⚠️ | 点坞抬头只显示"32 个点 · 1 个面"，**没有"已选 n"**，多选点/边时看不到自己选了几条 |

### H 编辑 · 线（5 / 0 / 5）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| H1 | 边选择 | ✅ | `hitEdge`（`paint-points.ts`），`04` 截图线属性坞可用 |
| H2 | 增加中点 / 自由加点 | ✅ | `paint-add-mid`（`:71`）/ `paint-add-free`（`:74`） |
| H3 | 在边上加点（工具式） | ✅ | 同上（`addMode`） |
| H4 | 快速细分 2–32 | ❌ | `subdivid`/`edgeSub` 0 命中 |
| H5 | 从选中边建面 | ❌ | `fillSelected` 0 命中 |
| H6 | 线圆角（滑杆 + 插值点，可回退） | ❌ | `applyLiveFillet` 无对应；`fillet` 仅创建期 |
| H7 | 融并边 | ❌ | `dissolve/melt` 0 命中 |
| H8 | 删除边（保留点） | ✅ | Delete（`usePaintEditDelete.ts`） |
| H9 | 删除边 + 两端点 | ❌ | 无 |
| H10 | 删除内面（挖洞 / 删面留边） | ✅ | `paint-hole-cut`（`:77`），实测未闭合环时置灰 |

### I 编辑 · 面（1 / 1 / 5）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| I1 | 面选择 | ✅ | `hitFace`；`05` 截图面属性坞存在但只有说明 |
| I2 | 面圆角（外环 + 洞环内收） | ❌ | 无 |
| I3 | 删除整面 | ⚠️ | 只有 Delete 删面留 wire（`表面`文案："Delete 只删面，边界留成 wire"），**没有"整面连边一起删"**这一档；draw I3/I4 是两档 |
| I4 | 删面清边 | ❌ | 无 |
| I5 | 消融面 | ❌ | `melt` 0 命中 |
| I6 | 融并面 | ❌ | `dissolve` 0 命中 |
| I7 | 拆面成新实例 | ❌ | 无 |

### J 编辑 · 骨架（8 / 1 / 1）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| J1 | 选骨 / Shift 多选 | ✅ | `paint-bone-<id>`（`SkeletonDocks.tsx:29+`），实测点击换骨 |
| J2 | 拖末端改长度 / 角度 | ✅ | 静息角 / 骨长字段（`BonePanel.tsx:118/144`）+ 画布拖（`paint-canvas-down.ts:348-365`） |
| J3 | 添加根骨 / 子骨 | ✅ | `add-bone-<id>`（`:155`）、空骨架「添加根骨」（`SkeletonDocks.tsx:162`），`paint-policy.ts` 里 `addRoot` 只在 `boneCount===0` 时可见 |
| J4 | 删除骨（连子树 + 自动解绑） | ✅ | `delete-bone-<id>`（`:175`）；删完自动选父（`PaintShell.tsx:355`） |
| J5 | 换父骨 | ✅**更好** | `parent-<id>`（`:196`）+ **批量换父** `parent-all`/`parent-all-apply`（`:256-272`），draw 没有批量 |
| J6 | 绑定实例到当前骨 | ⚠️ | 只能从对象态走：选骨（可 Shift 带实例）→ `paint-bind` → 点实例（`bindPick`）。**骨侧没有"绑定实例"按钮**——`PartBinds.tsx` 存在但全仓零引用（见 §5.3） |
| J7 | 范围归点 | ✅ | `paint-weight-method-range`（`:26`）、`paint-weight-radius`（`:74`）、`paint-weight-rangecount`（`:107`）、`paint-weight-range`（`:110`）、缓冲区/前置轮廓（`:121/125`） |
| J8 | 手动归点笔刷 | ✅ | `paint-weight-brush`（`:34`）+ 添加/移除/正常/0 权（`:55-66`）+ `paint-weight-wtr`（`:92`） |
| J9 | 重置权重 | ✅ | `paint-weight-reset`（`:113`） |
| J10 | 已绑定列表 + 逐行解绑 | ❌ | 按骨聚合的列表没接进 UI（`PartBinds` 死代码） |

### K 骨架态（7 / 0 / 1）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| K1 | 骨架树浏览 / 点选 | ✅ | `SkeletonTreeDock`（`SkeletonDocks.tsx:29`），实测 `root 0 / upper 120 / fore 100` |
| K2 | 设为 IK 链 | ✅ | `paint-ik-set`（`:110`），`tree.length<2` 时灰 |
| K3 | 取消 IK | ✅ | `paint-ik-clear`（`:113`），无 IK 时灰（实测） |
| K4 | FK 拖动 | ✅ | `poseDragRef`（`PaintCanvas.tsx:43`） |
| K5 | 复位姿态 | ✅ | `paint-pose-reset`（`:107`），无姿态时灰（实测） |
| K6 | IK 开关 | ✅ | `paint-ik-toggle`（`:116`），实测标"IK 开"且无 IK 时灰 |
| K7 | 已绑定列表 + 解绑 | ❌ | 姿态坞实测只有 复位/IK×3/缓冲区/前置轮廓/进入骨架编辑，没有绑定列表 |
| K8 | 空骨架占位 → 进入骨架编辑 | ✅ | `paint-enter-bone`（`:133`）常驻（draw 只空骨架时出占位，这里更强） |

### L 手绘（0 / 0 / 7）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| L1–L7 | 笔刷 / 橡皮 / 整笔 vs 精细 / 颜色粗细浓度 / 完成 / 清空 / 手绘实例续画 | ❌ | `paintSession` 0 命中；`图` 内文案探针"手绘/橡皮"全 false；无 `kind:'paint'` 实例生成路径 |

### M 视图与辅助（4 / 0 / 2）

| # | 能力 | 状态 | 证据 |
| --- | --- | --- | --- |
| M1 | 滚轮缩放（指针为锚） | ✅ | 状态栏"滚轮缩放"；`viewRef` + `cam` |
| M2 | 平移 | ✅ | 中键 / 空格+左键（`paint-canvas-down.ts:277`） |
| M3 | 适配全部 | ✅ | `paint-fit` + 双击 |
| M4 | 显示开关 ×4 | ✅ | `paint-show-others/axes/grid/solid`（`ViewDock.tsx:25-37`），实测四项都在 |
| M5 | 参考图 | ❌ | `refImage` 0 命中 |
| M6 | 日志 | ❌ | 无（文案探针"日志"false） |

## 4. 做歪的 13 条：按危害排序

### 4.1 编辑态撤销 = 退出一级文档撤销（最伤手感）

`usePaintUndo.ts:16-22` 的动作顺序是 **先 `draft.cancel()`（丢掉这一轮所有改动）→ 再撤上一份落盘文档**，而且后端只有一级 `.bak`、没有重做（`redo` 0 命中）。

后果：在编辑态按 Ctrl+Z，用户以为"退回上一个点"，实际是"**这一轮全没了 + 退到上一版文档 + 强制回对象态重选**"（`onReset`）。draw 是三层作用域（工程栈 / 当前实例编辑会话 / 骨架平面），编辑态撤销只回退会话内一步。这是本轮唯一一条"用起来会疼"的差异。

实测补充：在编辑态按 Ctrl+Z、草稿不脏、且没有 `.bak` 可撤时，模式仍停在 `edit`（`audit.json` 的 `after_ctrl_z_in_edit = {mode:edit, part:upperArm}`），说明这个键在"没东西可撤"时不报错也不提示。反过来，**只要草稿是脏的，Ctrl+Z 就只有"全丢这一轮"这一个结果**，没有"回退一步"的档位。

### 4.2 编辑按钮不设门槛（C2）

draw：没选实例时「编辑」按钮 disabled + title 提示。这里按钮恒亮，进去之后坞里写"先在对象态选一块部件"。
判断：不算功能缺失，但把"点不动"变成"点了没反应"，多一次试错。产物里已经出现这个后果——第一轮实测脚本就停在"编辑态但 part 为空"的假状态上。

### 4.3 实例「点状态」被换成拓扑计数（E9）

`PartBox.tsx:162` 显示 `32 点 · 1 面 · 0 线`。draw 的同一行是权重状态（单骨 / 混合 / 无权重）。这条信息在调权重时是唯一的"坏了没坏"判断依据，现在没有替代物：只能看画布上的颜色深浅猜。

### 4.4 绑定入口只剩一半（E8 / J6 / J10 / K7 同源）

`host/app/docks/PartBinds.tsx` 写完了（按骨列部件、逐行绑/解绑），`BonePanel.tsx:20` 也 import 了它、L223 会渲染 `<PartBinds …>`——**但没有任何调用方给 `BonePanel` 传 `parts` / `onBindPart`**（`PaintChrome.tsx` 的 `RigDock` 一直没递这两个 prop），所以这块 UI 从未显示过。不是死代码，是**没接线**。结果是：

- 骨侧"绑定实例"按钮没有（J6 只能从对象态反向绑）；
- 按骨的"已绑定列表 + 逐行解绑"没有（J10 / K7）；
- 实例侧的"绑定行 + 解除"也没有（E8）。

三个入口塌成一个（对象态 bind + 选中坞解绑），而且坏掉的组件还躺在 `host/app/docks/` 里，容易被误认为"已做"。

> 2026-12-13 修复：M0-03 已接线。实例属性加「绑定」行（`part-bind-status` / `part-unbind`），骨坞 `RigDock → BonePanel → PartBinds` 递入 `parts` / `onBindPart`，姿态坞加「已绑定部件」（只列当前骨挂的）。三条入口共用 `partBindsOf(found.proto)`，测试见 `tests/host/paint-bind.test.tsx`。

### 4.5 其余 9 条（可接受，但要记账）

| 条目 | 差异 | 判断 |
| --- | --- | --- |
| A7 保存 | 无手动保存，提交即写盘 | 方向更好（少一步），但缺"手动留一份快照"的抓手，重做/试错都没退路 |
| A8 导出 | 出片/另存替代 chars.js 导出 | 产物形态变了，需在文档里写清"不再有 chars.js" |
| B18 实例行拖换序 | 只能靠图层拖拽 | 层内换序没有入口，等于 D16 置顶/置底是唯一手段 |
| D4 拾取优先级 | 骨先于部件 | 交叠区会误选骨，与 draw 相反 |
| E2 无色板 | 只有取色器 | 主题色体系无法沉淀 |
| E12 骨诊断 | 骨名/角/长有，"骨 id · 零件 · 点数"没有 | 排查绑定问题少一条线索 |
| G7 已选计数 | 只显示总数不显示已选 | 多选点/边时是盲选 |
| I3 删整面 | 只有"删面留 wire"一档 | draw 的两档（整面 / 清边）少一档 |
| D15 镜像含骨 | 不禁用、静默只复制部件 | 用户以为镜像了骨 |

## 5. 额外长出来的（超出 134 条的能力，算加分）

1. **另存 / 出片**（`modes.ts` 四模式：打开 / 新建 / 出片 / 另存）——draw 没有另存。
2. **实例盒圆角** `part-radius`（`PartBox.tsx:82`）——draw 的圆角只在创建期与编辑期，实例盒上没有再调入口。
3. **至少保留一层**（`paint-policy.ts:120-124`）——draw 的 B9 无此保护。
4. **批量换父**（`BonePanel.tsx:256-272`）。
5. **图层筛选框**（`paint-layer-filter`）——draw 的 B19 有，但这里是实时过滤 + 命中层自动展开。
6. **策略表单一入口**（`paint-policy.ts`：5 面 × 18 action，`visible/enabled/reason` 三态齐全）——draw 的可用性散在 `inspector.js` 各函数里。这是本仓比 draw 结构更硬的一处。
7. **编辑事务按素材存草稿**（`usePaintDraft.ts`）——"切对象/切骨架不清草稿"，语义上比 draw 的按实例缓存更省心（单实例编辑时完全等价）。

## 6. 顺带核出的缺陷

### 6.1 `--fs-root` 被静默忽略（工具链）

`tools/project.mjs` 的 `FLAG_WITH_VALUE` 用 `a.slice(2)` 得到 `fs-root`（连字符），消费处读 `flags.fsRoot`（驼峰）→ 永远 `undefined` → writer 回落到 `HOME`，外部工程根一律 400「工程根必须在 --fs-root 之内」。

绕过方式（本轮实测采用）：`node writer/server.mjs --project 'E:\github\animation-pipeline\projects\demo'`，让 `fsRoot = dirname(root) = projects\`，于是 `projects/bones` 可读。

### 6.2 状态栏文案与实现矛盾

`PaintCanvas` 的状态文案写"空白拖平移"，但 `paint-canvas-down.ts:277` 只有**中键/空格**才平移，空白左键拖是**框选**。实测按文案去拖会得到一次框选（`10-marquee-try.png` 就是被这句文案误导后才试出来的）。这条直接违反了"UI 说的就是代码做的"。

### 6.3 `paint-select` 是个假开关

`PaintChrome.tsx:190`：`data-on="1"` 恒真、`onClick={() => undefined}`。它有"工具"的样子，但没有任何状态。draw 的"选择"是真工具（决定空白拖是框选还是别的）。现在只是标签，建议改成纯文本标签或补上真实工具态。

### 6.4 没接线的 `PartBinds.tsx`

见 §4.4。组件与渲染位都在，缺的是"谁把 `parts` / `onBindPart` 递进来"——已在 M0-03 补上（实例属性「绑定」行 + 骨坞逐行、姿态坞「已绑定部件」三条入口共用一份 `partBindsOf`）。

## 7. 建议的下一步（按性价比）

1. **撤销（C14）**：把编辑态撤销改成"会话内逐步回退"（草稿保存前 n 步快照，或 `useBoneEdit` 每次变更压栈），编辑态 Ctrl+Z 不再退出编辑；文档级撤销仍走 `.bak`。这一条改动小、收益最大。
2. **接入 `PartBinds`（J6/J10/K7/E8）**：组件已写好，只差一个坞位与三个回调，一次补 4 条。
3. **编辑按钮门槛（C2）**：`paint-edit` 复用 `actions.editGeometry.reason`，与 draw 对齐；顺手修状态栏"空白拖平移"文案。
4. **点状态（E9）**：`PartBox` 加一行权重状态（单骨/混合/无权重），复用 `fig-weight.ts` 已有计算。
5. **已选计数（G7）**：点/边/面坞抬头改成"已选 n / m"，数据已在选择集里。
6. 之后才是交接文档里的 P0-A/P0-B/P0-C（拓扑高阶、引力场、手绘）——它们是大块新功能，不该插在上面这些"接线"问题前面。

## 8. 复现方式

```powershell
cd E:\github\animation-pipeline
npm run dev -- --bypass-lock            # 5199，只监听 ::1，用 localhost 打开
node writer/server.mjs --project "E:\github\animation-pipeline\projects\demo"   # 5174
# 页面：http://localhost:5199/host/paint/index.html?root=E:/github/animation-pipeline/projects/bones&writer=http://127.0.0.1:5174
```

实测脚本（临时）：`%TEMP%\paint-audit.py`（各态 dump + 截图）、`%TEMP%\paint-marquee.py`（框选 + 多选选中坞）。

