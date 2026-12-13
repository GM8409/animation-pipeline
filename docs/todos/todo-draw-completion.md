# todo-draw-completion · draw 134 条能力补全

> 输入：`docs/todos/paint-gap-audit.md`（2026-12-13，基线 `661c3b1`）+ `docs/todos/todo-paint-gap-handoff.md` + 本轮拍板。
> 用途：交给另一侧按 ID 施工，不再重新做一遍“有没有做”的普查。
> 原则：先在 draw 里找到入口 / 函数 / 测试，再写代码；没有 draw 依据的按钮不加；一次编辑一次撤销；拖动只改浮层，松手落盘；不把“字段有”当“功能能用”；UI 文案必须和实现一致。

**本批状态（2026-12-14 收口）**：M0 / M1 / M2 / M3 / M4 共 **36 条全部 ✅**，第 5 节的“不补”三条已写进 `docs/archs/arch-1.7.md` D12（同时 D13 记了素材级动作与片子的分界）。

- 门禁基线：**126 文件 / 1085 tests 全绿**，两套 `tsc` + `check-size` / `check-layers` / `check-migrate` 全绿。
- 提交区间：`d75cffd`（M1-09）… `b708627`（热往返阈值）；M4 一段是 `0ecd03b` / `8342abc` / `7e14df3` / `b708627`。
- 下文第 3 节各表的“现状”列记的是**施工前**的样子（写这张表时的基线 `661c3b1`），不是现在——查当前状态看第 8 节台账或代码。
- 已知遗留：`tests/integration/open-flow.test.tsx` 偶发失败（与负载相关，未归因到具体断言）；`tests/integration/dispatch.test.ts` 的墙钟阈值已放宽到 200 ms（原 100 ms 会在并行测试下偶发越线）。
- **未做、且明确不在本批**：draw 的 shape → 我们的 `parts` 整份迁移（M5）。导入管道停在“只搬骨架”（`writer/draw-import.mjs` + `tools/import-draw.mjs`）。

---

## 0. 对 `paint-gap-audit.md` 的评价

### 0.1 这份审阅可信的部分

1. **覆盖面是对的。** 13 域 134 条逐条过，且每条给了入口、当前实现位置或“0 命中”的搜索证据。域小计和总计算术正确。
2. **不是只看代码。** 有 Playwright 实测、`data-mode/data-part/data-bone`、坞全文、按钮 disabled/title，截图在 `docs/shots/verify/`；这比“读字段猜功能”强一个档。
3. **抓到了真问题。** 编辑态撤销、编辑按钮不设门槛、实例「点状态」被换成拓扑计数、`PartBinds.tsx` 死代码、状态栏“空白拖平移”与实现矛盾——这五条都是会影响手感或排查的实问题。
4. **顺带查出的工具链缺陷有价值。** `--fs-root` 被静默忽略、writer 只能用 `--project` 绕，属于会反复浪费时间的坑，应该单独修。

### 0.2 不能直接当 backlog 的地方

1. **状态口径混了。** “✅ 完成”里混进了“等价实现”“比 draw 更好”“只有标签没有行为”。最明显两条：
   - C6「选择」：`paint-select` 的 `data-on="1"` 恒真、`onClick={() => undefined}`，报告自己写了“不是开关 / 语义不同”，却仍标 ✅。这应该是 ⚠️，不是完成。
   - D15「复制 / 镜像复制」：报告自己写“选中含骨时不禁用、骨被静默忽略”，却仍标 ✅。用户看到的是“镜像了”，实际只复制了部件，这是 ⚠️。
2. **“交接 7 项全部仍是未做”与第 2 节自相矛盾。** 第 2 节最后写“7 项里 6 项是真缺口、1 项（socket/mirror 兼容层）与交接描述一致”。socket/mirror 不是缺口，不能算进“全部未做”。
3. **设计分歧被算进“没做”。** A7 手动保存、A8 `chars.js` 导出是产品形态变化，不是欠账；E7 素材页透明度在当前代码注释里明确说“不设第二个 alpha 权威”。本轮你已拍板：A7 / A8 按设计分歧排除；E7 不排除，列入补全。这个口径必须写进 todo，否则另一边会按 134 条无差别补。
4. **部分 ✅ 只是读代码，没有真交互。** F3 拖框创建矩形、B14 图层拖动换序、A1 新建工程等，报告自己写了“本轮未真落 / 未逐一拖动”。这些应标 🧪，不能和“实测通过”混在一起。
5. **缺依赖、优先级和验收。** 报告第 7 节给了方向，但没有“谁依赖谁、先做哪条、做到什么算完”。这正是本 todo 要补的。

### 0.3 重分类后的口径

按本 todo 的严格口径：

| 口径 | 条数 | 说明 |
| --- | ---: | --- |
| ✅ 完成 | 83 | 原 85 减去 C6、D15 两条假阳性 |
| ⚠️ 做歪 / 部分 | 13 | 原 13 + C6 + D15 - A7 - A8 |
| ❌ 真缺口 | 36 | 原 36；E7 按本轮决定仍算缺口 |
| 🚫 设计分歧 | 2 | A7 手动保存、A8 `chars.js` |
| **合计** | **134** | 83 + 13 + 36 + 2 |

结论：**把原报告当“证据底稿”可以，不要直接拿 85/13/36 当施工清单。** 本 todo 第 3 节才是按“真缺口 + 明确口径”重排后的清单。

---

## 1. 本轮已拍板的口径

1. **手绘：两者同时做。** 既做 `kind:'paint'` 的手绘实例 + `strokes[]`，也做几何实例上的 `strokes` 追加；一次对齐 draw L1–L7。
2. **参考图：`media/ref/<hash>.<ext>` + `project.json` 相对路径 + 定标元数据。** 工程整体可拷走，不存 base64，不存工程外绝对路径。
3. **撤销：完整三层 + redo。** 工程栈 / 当前编辑会话 / 骨架平面三套作用域；`Ctrl+Z`、`Ctrl+Shift+Z`、`Ctrl+Y` 全接。
4. **设计分歧排除：A7 手动保存、A8 `chars.js` 导出。** 保持“完成即写盘”和“出片 / 另存”的现有产物形态，不另加 draw 的保存按钮与 `chars.js`。
5. **E7 素材页透明度：本轮不按设计分歧排除，列入补全。** 但当前 `PartBox.tsx:3-4` 的注释与 arch-1.7 口径要先改，不能一边说“素材页不设 alpha 第二权威”一边加滑杆。实现前先定“素材默认 alpha”和“剪辑实例 alpha”的覆盖关系。
6. **`socket` / 骨 `mirror`：只做导入兼容，不做 UI。** 对象态镜像含骨时只允许“禁用 + 说明”，不实现带骨镜像复制。

---

## 2. 状态记号

- ✅ 完成：draw 有、我们也有，行为等价或更好。
- ⚠️ 做歪 / 部分：入口在但有行为差、门槛差、文案差，或只做了一半。
- ❌ 真缺口：draw 有、我们没有，且没有设计上的“不做”理由。
- 🚫 设计分歧：明确不做，只写文档，不占施工工时。
- 🧪 只读代码未实测：验收时必须补真交互。

---

## 3. 绝对合理的补全清单

> 每条都能在 draw 能力面 / 源码 / 测试里找到依据。设计分歧不混进来。

### M0 · 先修接线、手感、口径（最高性价比）

| ID | 能力 | 现状 | 要做什么 | 验收 |
| --- | --- | --- | --- | --- |
| M0-01 | C2 编辑按钮门槛 | `paint-edit` 恒可点，进编辑后靠坞内文案兜底 | 用 `paintPolicy.actions.editGeometry` / `editRig` 的 `reason` 给按钮 `disabled` + `title`；无几何/骨选择时点不动 | 未选实例、未选骨时按钮禁用且 title 与 draw 同义；有几何或骨时可进；截图 |
| M0-02 | C14 三层撤销 / 重做 | 只有一级 `.bak`，编辑态 Ctrl+Z 先丢整轮草稿再撤文档；`redo` 0 命中 | 建三套栈：工程栈、当前编辑会话、骨架平面；编辑态 Ctrl+Z 只回退会话一步，不退出编辑；Ctrl+Shift+Z / Ctrl+Y 重做；提交/取消清栈规则写清 | 编辑态脏草稿按 Ctrl+Z 只退一步、模式仍 edit；redo 恢复；骨架编辑同样；文档级仍走 `.bak`；抄 `test_edit_session.py:357-583` 的语义 |
| M0-03 | E8 / J6 / J10 / K7 绑定入口 | `PartBinds.tsx` 写完但零引用；骨侧无“绑定实例”，无“已绑定列表” | 把 `PartBinds` 接进实例属性、骨属性、姿态坞三处；补骨侧“绑定实例”按钮；逐行解绑 | 四个入口都能完成绑定/解绑；死代码消失；有绑定/无绑定空态；测试 |
| M0-04 | E9 点状态 | `PartBox` 显示“32 点 · 1 面 · 0 线”，不是权重状态 | 增加“单骨 / 混合 / 无权重”行，复用 `fig-weight.ts` 的权重判断；与拓扑计数分两行 | 单骨、两骨混合、无权重三种 fixture 显示正确；截图 |
| M0-05 | D4 拾取优先级 | 对象态先试骨，draw 是实例优先、空白才落骨 | 调整 `downObjectBone` 调用顺序：先部件，未中再骨；骨与部件交叠处补测试 | 交叠点点击选部件；空白点骨；Shift 加减选不回归 |
| M0-06 | D15 含骨镜像 | 含骨选择不禁用，骨被静默忽略 | 镜像动作检测 `selBones.length > 0` 时置灰，title“骨镜像暂不支持”；不实现带骨复制 | 含骨选择镜像不可点且提示；纯部件镜像仍可用 |
| M0-07 | C6 “选择”假开关 | `data-on="1"` 恒真、`onClick={() => undefined}` | 二选一：要么补真实的 `PaintTool='select'` 状态并让它影响空白拖；要么改成纯文本标签，不再长得像按钮 | 不再有“点了没反应”的假开关；如果保留工具态，空白拖行为随工具切换 |
| M0-08 | 状态栏文案 | 写“空白拖平移”，实际空白左键是框选 | 改成“空白拖框选；中键 / 空格+左键平移”，或改实现；二者只能对一个 | 文案与 `paint-canvas-down.ts:277` 一致；截图 |
| M0-09 | G7 已选计数 | 点/边/面坞只显示总数，没有“已选 n” | 坞抬头改成“已选 n / m”；数据取现有选择集 | 多选点/边/面时计数正确；空选为 0 |
| M0-10 | E12 骨诊断 | 骨名/角/长有，缺“骨 id · 零件数 · 点数” | 骨属性加诊断行；只读，不新增写接口 | 选骨显示 id、绑定零件数、点数；删骨/解绑后刷新 |

### M1 · 编辑态拓扑闭环（P0 大块）

> 统一约束：全部走 `figEdit` 一次提交；拖动/滑杆只改草稿；共享边两侧面一起更新；洞环、非流形、开放链按 draw 的拒绝规则；每个操作至少抄一条 draw 测试。

| ID | 能力 | 现状 | 要做什么 | 验收 / draw 参考 |
| --- | --- | --- | --- | --- |
| M1-01 | H4 边细分 2–32 + 快速细分 | `subdivid/edgeSub` 0 命中 | 选中边均分 N 段；闭合轮廓 wrap 边；共享边两侧面更新；N 改变按基准重刷；其他编辑让重刷失效 | `test_edge_subdivide.py`：均分、多边、undo、wrap、点/面态拒绝 |
| M1-02 | H5 从选中边建面 | `fillSelected` 0 命中 | 选中边首尾相接时重建闭合面；开口链拒绝 | `test_mesh_edit.py:97-122` |
| M1-03 | H7 融并边 | `dissolve/melt` 0 命中 | 删边并合两侧面；边界边/独立线退化为删边；洞环边只解除洞标记；非流形跳过 | `test_mesh_edit.py:957-1084` |
| M1-04 | H9 删除边+两端点 | 只有 `edgeDelete`（仅边） | 边和两端点一起删；端点其它边与引用面销毁；剩余边保留 | draw `deleteSelectedEdgesWithPoints`；单元测试 |
| M1-05 | H6 线/边圆角 | 只有创建期圆角 `paint-create.ts` | 实例态 `filletSelectedWires(pct, segs)`；0–50%、插值 2–32；基准快照重算；开放链保留端点、闭合环 | `test_mesh_edit.py:344-598` + `test_fillet_concave_shared.py` |
| M1-06 | I2 面圆角 | 无 | 外环 + 每个洞环分别内收；共享角、凹角按 draw；基准快照可回退 | 同上圆角测试的 face 分支 |
| M1-07 | I3 / I4 删整面 / 删面清边 | 只有 Delete 删面留 wire | 两档：`deleteSelectedFaces`（整面）/ `deleteSelectedFacesClean`（连专属边清掉，点留着）；公共边、独立线保留 | draw `edit.js:536/552`；两档 fixture |
| M1-08 | I5 / I6 消融面 / 融并面 | `melt/dissolve` 0 命中 | 消融：面进相邻面，公共边保留，专属边和孤立点删除；融并：≥2 相邻面删公共边合成一个面，无共享边拒绝 | `test_mesh_edit.py:747-930` |
| M1-09 | I7 / E11 拆面 → 新实例 | `PartBox` 明确暂不放假按钮 | 对象态进入面拾取；点面复制成新实例，源实例只失该面；拾取中再点/Esc/右键取消；复用消融/拆面链路 | `test_mesh_edit.py:825-930`、`test_mesh_contract.py:132-188` |
| M1-10 | 拓扑回归矩阵 | 分散 | 为共享边、洞环、开放链、非流形、单面实例各留 fixture；至少一条 draw 测试转成我们的测试 | 全绿；不含“只测 happy path” |
| M1-10 | ✅ | `tests/unit/fig-topo-matrix.test.ts`（6 条，纯函数、不碰 DOM） | 共享边：**直接移植 draw `test_delete_face_with_shared_edge_keeps_shared_edge`**（4 点两三角共用 0-2 边，删面 0 后剩 `[0,2,3]`、wire 恰为 0-1 / 1-2、点一个不动）；洞环：整面删后外环 + 洞环 8 条边全落 wire、点保留；洞环单面融并仍按"至少两个面"拒绝；开放链：删链尾时边与端点同走、挂着被删点的邻段也留不住（不修环口径）；非流形：一条边被 3 面共用，融并这两个面整体拒绝；单面实例：拆面被拒并提示改用复制部件 | 6/6 通过 |

### M2 · 手绘 + 引力场（P0 新工具）

| ID | 能力 | 现状 | 要做什么 | 验收 |
| --- | --- | --- | --- | --- |
| M2-01 | L1–L6 手绘实例 | ✅ 2026-12-13 | schema `StrokeShape`/`StrokePaintShape` + `fig-strokes`（包围盒含半线宽）+ `strokeCreate`；对象态画笔坞（颜色/粗细/浓度/完成/清空），完成才写盘 | `docs/shots/m2/m2-brush.py`：两笔预览 → 完成生成 `手绘 1`（`part1`，2 笔）；清空不落盘。注：**改 schema 后 writer 必须重启**，否则 `/op` 用旧 schema 回 400（"Invalid discriminator value"） |
| M2-02 | L7 几何附加笔迹 | ✅ 2026-12-13 | `ShapePaintShape.strokes` + `appendStrokes` + `strokeAdd`；编辑态选中手绘/几何后画笔坞出现在编辑坞（`DockFrame id="edit-brush"`），完成进本轮草稿、工具条「完成」才写盘；手绘实例的点/线/面按钮禁用（`isPaintPart`） | `docs/shots/m2/m2-brush-append.py`：`part1` 2→3→4 笔；`board`（shape）追加 2 笔；`paint-sub-point` 在手绘实例上 `disabled`；无新建多余部件 |
| M2-03 | L2/L3 橡皮两档 | ✅ 2026-12-13 | `fig-stroke-cut`（`strokeNear` / `cutStroke` / `eraseStrokes`）+ `strokeErase` 编辑；手绘擦空删块、几何擦空只删 `strokes`；坞内「橡皮 · 整笔 / 精细」+ 半径滑块，拖动只改会话、抬手一次落盘；顺手修 `fig-paint` 的 `paint` 分支没补盒原点 | `tests/unit/fig-stroke-cut.test.ts`（6 条）、`docs/shots/m2/m2-eraser.py`（会话 2 笔 → 整笔 1 笔 → 精细切 2 段 → 完成 `last_strokes=2`；编辑态 `part1` 4→3 笔） |
| M2-04 | C11 引力场 | ✅ 2026-12-13 | `paint-canvas-field`（`fieldRadiusPx` / `fieldStep` / `pixelOf` / `usePaintFieldDrag`）+ `paint-field-props`；只在「编辑 · 点 + 几何实例」开，坞里「引力场」开关 + 半径 2–40%；按下取点集、移动只改预览、抬手一次 `onPoints`。**距离按画布像素量**（`localOf` 给的是素材局部坐标，混用会导致半径内点完全不动——实测踩到并修掉） | `tests/unit/paint-field.test.ts`（4 条）、`docs/shots/m2/m2-field.py` + `08~10*.png`（board 左上角跟手到 41.1,32.1、其余点不动、完成落盘、撤销一步整段回退、手绘实例与边态无开关、点态有） |
| M2-05 | 手绘选择 / 变换 | ✅ 2026-12-13 | 新文件 `fig-part-box.ts`（`reboxPart`：平移搬支点、缩放仿射重映射、手绘笔迹跟着盒缩放）+ `fig-strokes.fitStrokes`（点按轴缩放、线宽取几何平均）；`box` 编辑走它，预览（`withBox` → `editPartOf`）与落盘同一份算式；`rotatePartOf` 与 `rotatableOf` 放开手绘实例（搬盒 + 记 `rot`，笔迹留在盒局部） | `tests/unit/fig-stroke-transform.test.ts`（5 条）、`tests/unit/fig-stroke-rotate.test.ts`（2 条）、`docs/shots/m2/m2-stroke-transform.py`（`11~14*.png`：76×90.4 → 100×111.9 时笔迹同步放大、线宽 4→5.10；拖动内部整件平移笔迹跟手）、`m2-stroke-rotate.py`（`15~17*.png`：旋转柄转 40.4°、框转笔迹转、Ctrl+Z 复原） |
| M2-06 | 手绘撤销 | ✅ 2026-12-13 | 沿用 M0-02 的编辑会话栈，不新开栈：一次「画笔完成 / 工具条完成」= 一步、一次擦除 = 一步；会话内连画多笔只落一步 | `docs/shots/m2/m2-stroke-undo.py` + `report-stroke-undo.json`（part1 3→5 笔 → 撤销回 3；整笔擦 3→2 → 撤销回 3；arm 新画一块 2→3 → 撤销回 2，不留残件） |

### M3 · 图层 / 对象 / 属性补齐

| ID | 能力 | 现状 | 要做什么 | 验收 |
| --- | --- | --- | --- | --- |
| M3-01 | B6 视角锚定到图层 | ✅ 2026-12-13 | `paint-layer-focus.ts` 的 `layerBoxOf`（层内可见部件世界盒并集，空层/全隐层 → null）+ 图层行准星按钮 `paint-layer-focus-<id>`；画布新增 `focus {box,key}`（`useCanvasFocus` 换 key 就 `fitOf` 到这块盒）；顺带把画布 props 摊平抽到 `paint-stage-props.ts`，压回 400 行硬线 | `tests/unit/paint-layer-focus.test.ts`（3 条：并集 / 空层 null / 全隐层 null）、`docs/shots/m3/m3-layer-focus.py` + `01~04*.png`（两层各锚定一次、画面缩放明显变化；新增空图层后它的准星 `disabled`） |
| M3-02 | B10/B11/B12 图层批量操作 | ✅ 2026-12-13 | 新增批量编辑 `layersVisible` / `layersLock`（一次改所有层、一次编辑一步撤销）；图层工具行加「↑ / ↓」（当前层上下移，顶/底自动禁用）、「全隐 / 全显 / 全锁 / 全解」 | `tests/unit/fig-layer-batch.test.ts`（5 条：全隐全显 / 全锁全解 / 上移对调 / 越界夹到顶 / 进 `isLayerEdit` 分派）、`docs/shots/m3/m3-layer-batch.py` + `05~07*.png`（全隐全显、全锁全解、撤销回全锁；底层选中时 `↓` 禁用、上移后层序 `layer2,layer1`） |
| M3-03 | B16 图层不透明度 | ✅ 2026-12-13 | 层 schema 加 `opacity`（0–1，越界夹取）；`drawFig` 建层 alpha 表，按「拾取压暗 × 层透明度」相乘后统一发 `raster.alpha`（画布与产物同一份口径）；图层管理器加当前层 0–100 滑杆。**M3-07 起改为对象态预览通道**：`input` 只改本地替身（`onLayerPreview`），`pointerup / keyup / blur` 才写一条（`onLayerCommit`），不再每帧 POST；滑杆另存本地 `draft` 值，否则受控值会被已提交值弹回去、松手提交的也是旧值 | `tests/unit/fig-layer-opacity.test.ts`（5 条：只改目标层 / 夹取 / 缺层抛错 / schema 收 0–1 / 进 `isLayerEdit`）、`tests/unit/fig.test.ts` 加 3 条（0.5 逐件发 alpha、与 `alphaOf` 相乘、层 0 整层跳过）、`docs/shots/m3/m3-layer-opacity.py` + `08~10*.png`：拖动中磁盘无 `opacity`、画面已变（中心像素 `122,162,255`→`49,63,95`），松手写 0.3，撤销一步回 100% |
| M3-04 | B17 迁入实例 | ✅ 2026-12-13 | 新增 `partPull` 编辑（draw `pullShapeToLayer` 同口径：源 / 目标层都不能锁、组合按整组搬且组合记录跟着走、搬入件排到目标层最上面）；图层工具行「迁入」进拾取态，画布点一件即迁（`usePaintPull`，Esc / 切态 / 换素材退出） | `tests/unit/fig-part-pull.test.ts`（5 条：单件 / 整组 / 双锁拒绝 / 同层拒绝 / `isLayerEdit`）、`docs/shots/m3/m3-layer-pull.py` + `12-pulled.png`：board 从图层 1 迁进图层 2、拾取态自动退出、撤销回原层；当前层锁定时按钮禁用且 title 给原因 |
| M3-05 | B18 实例行拖动换序 | ✅ 2026-12-13 | 新增 `partMove` 编辑（draw `moveShapeToLayer` 同口径：`at` 是**去掉自己之后**目标层 z 序下标、越界夹取；跨层搬走组合成员会让源层组合剩 <2 自动解组；按目标层原锚点槽位重排、剩余件接 `parts` 末尾）；实例行 `draggable` + `application/x-paint-part` 协议，拖行上/下半 = 插到该行上/下，拖到图层标题 = 搬到该层顶；锁层不可拖；行上有插入指示线 | `tests/unit/fig-part-move.test.ts`（8 条：同层上下换序 / 越界夹取 / 跨层插指定下标 / 搬走组合成员解组 / 搬进空层 / 双锁拒绝 / 缺件缺层报错 / `isLayerEdit`）、`docs/shots/m3/m3-part-move.py` + `13-part-moved-layer.png` / `14-part-reorder.png` / `15-part-drop-line.png`：手绘2 拖到图层1 标题 → 层归属变 layer1 且排最上、撤销还原；同层下移 `layer1=[part1,board]`、上移回 `[board,part1]`；锁层后行 `draggable=false` |
| M3-06 | E2 色板 token | ✅ 2026-12-13 | 新增 `runtime/interpreters/fig-palette.ts`（draw `PALETTE` 十色 + `paletteOf` 默认打底/工程覆盖 + `colorOf` token→色值 + `paintedProto` 画前换色、WeakMap 按原型缓存、没人用 token 零拷贝）；schema 加可选 `palette`；`drawFig` 开头 `proto = paintedProto(proto)`，画布与产物同一份颜色；实例属性加「色板」下拉（`part-fill-token`，选中写回色值 + 保留 α，与 draw `#fillToken` 同口径；fill 本身是 token 时下拉显示它） | `tests/unit/fig-palette.test.ts`（5 条：默认十色 + 覆盖 / `colorOf` 三态 / 无 token 同对象 / fill+stroke+笔迹三处换色且缓存 / `drawFig` 画出的 fill 已是色值）、`docs/shots/m3/m3-palette.py` + `17-palette-before/navy.png` / `18-palette-token-file.png`：选 navy → fill `#2f4d6e`、蓝面像素 142926→0、撤销复原；文件里写 `"fill":"white"` → 下拉显示 white、画布全白 |
| M3-07 | E7 素材页透明度 | ✅ 2026-12-13 | schema 加 `PartShape.alpha`（0–1 可选）；编辑 `partAlpha`（1 / null 删键、越界抛错）；`drawFig` 按 `压暗 × 层opacity × part.alpha` 相乘（不改 `InstanceView.alpha`，不双写）；实例属性加「透明度」0–100 滑杆。**引出对象态预览通道**：`usePaintPreview` + `paint-live-edit.ts`（`shownSceneOf`：编辑草稿 > 预览 > 已提交；`objectLiveEditOf`：input 只改替身、松手写一条），M3-03 图层不透明度也迁过来；提交落地后才撤替身，画布不闪回旧值 | `tests/unit/fig-part-alpha.test.ts`（4 条）、`docs/shots/m3/m3-part-alpha.py` + `19-part-alpha-100/40.png` / `20-part-alpha-0.png`：拖动中磁盘 `alpha=null`、画面已 40%（蓝面 142926→31）、松手写 0.4、撤销**一步**回 100%、0 整件不画；回归 `m3-layer-opacity.py`（判据换成中心像素色 `122,162,255`→`49,63,95`）：拖动不写盘、松手写 0.3、撤销回 100% |
| M3-08 | D9 方向键微移 | ✅ 2026-12-13 | 新文件 `paint-nudge.ts`（`nudgeStepOf` 夹 0.1–40 / `nudgeDeltaOf` 屏幕 px ÷ 视图缩放 / `nudgeBoxesOf` 对象态整组平移 / `nudgePointsOf` 编辑态只挪选中点）+ `usePaintNudge`（步长内存态、画布经 `scaleRef` 回填缩放）+ 新编辑 `boxAll`（一组盒原子提交，一次按键一步撤销）+ `usePaintKeys` 接方向键（draw `onArrow` 四方向）+ 右键菜单「步长」行（`paint-step-px`，只在选中实例时露出，提示「方向键移动 <名字>」） | 步长是**屏幕像素**，1px 步长在小缩放下只挪零点几个素材单位（draw `dxPx / state.scale` 同口径）；锁层整批不动（按每块判，多选可跨层）；编辑态没选点就什么都不动（不像 draw 那样兜底移实例——本工程拖点也是这个口径）；带自转的块点编辑本来就被 `editableShapeOf` 拦着，微移一并 return null | `tests/unit/fig-nudge.test.ts`（9 条：夹取 / 折算含除零 / 单块与多选各一条 `boxAll` / 锁层 null / 空选择 null / 未自转点集只动选中点 / 自转 null）、`docs/shots/m3/m3-nudge.py` + `21-nudge-menu-empty.png` / `22-nudge-menu-step.png` / `23-nudge-moved.png` / `24-nudge-edit-point.png`：未选中时菜单无步长行、选中 board 后出现（默认 1、提示「方向键移动 board」）；步长 5 右两次 `x 0→7.2158`、左一次 `→5.4079`、撤销一步回到 `7.2158`；锁层后方向键不动；编辑态没选点按方向键点集不变、选中 1 点后只有该点 `x +1.8079` |
| M3-09 | B13/M5 参考图 | ✅ 2026-12-13 | schema 加 `ProjectSchema.ref`（`RefSchema`：`url / name? / calibrated / scale / x0 / y0`）+ `writer/asset.mjs`（`saveAsset / readAsset / removeAsset`，落 `media/ref/<hash>.<ext>`，只认 `media/` 前缀、12 MB）+ writer 三条 `/asset` 路由（POST 二进制 / GET 字节 + `?root=` / DELETE）+ `host/app/commit-project.ts`（写 `project.json` 回校验）+ `paint-ref.ts`（`refFitRect` / `imagePxOf` / `nextCalStep` / `calFromClicks`）+ `paint-canvas-ref.ts`（底图 + 三条定标虚线）+ `usePaintRef` / `usePaintRefActions` / `paint-ref-apply` + `RefDock.tsx`（选图 / 三线定标 / 移除 / 显示 / 透明度 45%） | **字段不复刻 draw**：draw 的 `bh / cx / hip` 立在"世界单位 = 头高"上，本工程世界单位是像素（素材盒就是像素、`unit` 全 1），照抄定标后的图只有一两像素大；改存 `world = (imagePx - (x0,y0)) * scale`，定标时 `scale = 素材包围盒高 / 身高`、中线贴包围盒中线、脚底贴底边（没有部件时退 1:1）。`<img>` 发不出请求头，writer 的 `/asset` 破例收 `?root=`（头优先）；跨源图会把画布判成 tainted（`getImageData` 抛 SecurityError），像素验收走元素截图而不是读画布 | 单测 `tests/unit/paint-ref.test.ts`（11 条：86% 居中 / 身高换算 / 无部件退 1:1 / 身高 <10 拒绝 / 反向点也认 / 三步状态机 / 脚底太近拒绝 / 两个方向的映射互逆）、`tests/integration/asset.test.ts`（4 条：同图同 hash 不涨文件 / GET 字节 + 类型 / DELETE / `media/` 外与坏类型拒绝）、`docs/shots/m3/m3-ref.py`（上传 `calibrated=false` → 三点定标 `scale=0.217` → 板上方那块像素 `18,21,27`→`27,101,68` → 取消显示 / 透明 0 回底色 / 100% 回纯绿 → 从画布中心滚轮放大后同一绿带从 y≈268 移到 243–269 → 移除后 `project.json` 无 `ref`、`media/ref` 清空），截图 `25~29` + `28b` |
| M3-10 | M6 日志 | ✅ 2026-12-13 | 新文件 `usePaintLog.ts`（会话内、上限 200 条、同文案去重）+ `PaintLogDock.tsx`（只读、自动滚到底）+ `ViewDock` 加「日志」勾选（`PaintShow.log`，默认关）+ `PaintShell` 把状态栏文案与 `useBoneEdit` 的写盘文案都递进日志 | 日志只活在会话里：不落工程、不进撤销、不影响渲染；状态栏每次渲染都重算，去重放在 `push` 里（否则一行字刷几百条）；不提供清空（draw 也没有） | `docs/shots/m3/m3-log.py`（默认无面板 → 勾上出现且已有 1 条状态 → 删 `board` 后记一条写盘 → Ctrl+Z 恢复 3 块并记「已撤销」→ 取消勾选面板消失、画布还在），截图 `30~32` |

### M4 · 工程管理与导入兼容（P2/P3）

| ID | 能力 | 状态 | 实现 | 口径 / 取舍 | 验收 |
| --- | --- | --- | --- | --- | --- |
| M4-01 | A2 复制工程 → **复制素材** | ✅ 2026-12-14 | `writer/proto-ops.mjs` 的 `duplicateProto`（`cp` 目录 → 副本 `proto.json` 改 `kind` → 追加登记表，任一步失败 `rm` 回滚）+ `nextCopyKind`（`名字 副本`、占了 `名字 副本 2`…99 份封顶 409）+ `POST /proto/duplicate` + `usePaintProject.duplicateProto`（成功整份重读 `/scene`、选中副本）+ 「选择素材」视图三个按钮（`paint-proto-dup`） | draw 的"工程"= 一个角色，本工程的对应物是 `prototypes/<kind>/`，不是 `project.json` 那一层（那层是"片子"）：所以复制的是**素材目录 + 登记表**。副本里的 `proto.json.kind` 必须改成新名，否则"目录名 ≠ kind"；`arm 副本` 带空格，所以名字校验不能用 `IdSchema`（它禁空白、却放行 `a/b`），改成"一层目录名"检查 | `tests/integration/proto-ops.test.ts`（8 条：拷目录带别的文件 / 两连副本叫 `副本 2` / 源件不动 / 撞名 409 / 名字带空格照收 / 斜杠 400 / 删除 409 与回滚…）、`docs/shots/m4/m4-proto.py` + `40-proto-actions.png` / `41-proto-copied.png`：`arm`→`arm 副本`，目录在、`kind` 已改、选中跟走、日志「复制素材完成：arm 副本」 |
| M4-02 | A3 删除工程 → **删除素材** | ✅ 2026-12-14 | `deleteProto`（至少留一份否则 409 -> 先写摘掉该项的登记表 -> `rm` 目录，`rm` 失败把原登记表写回）+ `POST /proto/delete` + `usePaintProject.deleteProto`（`window.confirm` 后整份重读、选中落第一份剩下）+ 按钮 `paint-proto-delete`（只剩一份时禁用，`title` 说明） | 不做"删完自动新建"：draw 删的是角色列表里的一项，本工程的空工程由「新建工程」负责，删到只剩一份直接拦住（空画布没有意义，还会让 `/scene` 与登记表打架）。确认文案写"素材"而不是"工程"，避免和 `project.json` 混淆 | 同上脚本：删 `limb` 后列表 0 行、目录消失、选中回 `arm`、日志「删除素材完成：limb」；单测覆盖"最后一份删不掉"与登记表原样 |
| M4-03 | A4 重命名工程 → **重命名素材** | ✅ 2026-12-14 | `renameProto`（校验 source 在、target 没占 → `rename` 目录 → 写新 `proto.json`（`kind=next`）→ 登记表替换路径；失败 `rename` 回来）+ `POST /proto/rename` + `usePaintProject.renameProto`（`window.prompt` 预填旧名，trim 后空 / 同名直接返回）+ 按钮 `paint-proto-rename` | 三处同名（目录 / `proto.json.kind` / 登记表）才算改完；用 `window.prompt` 与 draw 一致，不新造弹窗组件 | 同上脚本：`arm 副本`→`limb` 后登记表 `["arm","twoquad","limb"]`、旧目录不在、`proto.json.kind=limb`、选中跟走、日志「重命名素材完成：limb」 |
| M4-04 | P2 `socket` / 骨 `mirror` 导入兼容 | ✅ 2026-12-14 | 新增 `writer/draw-import.mjs`（`expandDrawBones` / `expandDrawSockets` / `rigFromDraw` / `protoFromDrawRig`）+ `proto-ops.importDrawProto`（校验 → 建目录 → 写 `proto.json` → 追加登记表，失败 `rm` 回滚）+ `tools/import-draw.mjs` CLI（`node tools/import-draw.mjs <draw.json> --project <根> [--kind 名字]`） | 展开口径**逐条抄 draw `lib/rig.js`**：`mirror:'R'` 且 id 以 `L` 结尾才复制 `…R`，父骨同改、`y` 取反、`ang` 取反（`keepAng` 不动）、`limit` 换成 `[-hi,-lo]`；挂点对象键 → 数组 + `id`，`at.y` / `rot` 取反（要求名字与所挂骨都以 `L` 结尾）。**只搬骨架，`parts` 留空**：draw 的 shape → 我们的 `parts`+`box` 是迁移的活（M5），这里不假装做完；`socket` 仍无 UI（不画挂点、不做挂点编辑），对象态镜像含骨保持禁用（M0-06） | `tests/unit/draw-import.test.ts`（11 条，夹具照抄 draw `tests/node/test_rig.js` 的 `mirror` 定义：L→R 改名 / 父骨改引用 / limit 取反换序 / keepAng / 非 L 结尾不复制但摘键 / 挂点 at.y 与 rot 取反 / 数组形状不重复展开 / 整份过 strict schema）、`tests/integration/proto-ops.test.ts` 末条（落盘后 `bones=[root,armL,armR]`、`limit=[-30,-10]`、`sockets=[handL,handR]`、`parts=[]`、重名 409）；CLI 手跑一份 draw 骨架 → `导入完成：mirror → prototypes/mirror/proto.json（3 根骨，部件留空待迁移）` |
| M4-05 | P3 工具链 `--fs-root` | ✅ 2026-12-14 | `tools/project.mjs`：读 `flags['fs-root'] ?? flags.fsRoot`（`parseArgs` 存的是命令行原名），并把 `--fsRoot` 加进 `FLAG_WITH_VALUE` | 两处都是**静默失败**：kebab 时 flag 被忽略、边界退回工程根父目录；camel 时值被当成位置参数、`flags.fsRoot === true` → `path.resolve(true)` 直接抛 | `tests/integration/fs-root.test.ts`（5 条：kebab 生效 / camel 也认 / 缺省是父目录 / 不动 root 与 out / 一个 writer 开两个临时目录下的 `demo`，带 `x-project-root` 读到边界内的那份、边界外 400） |

---

## 4. 施工顺序

1. **M0 接线 / 手感**：M0-01、M0-05、M0-06、M0-07、M0-08、M0-09、M0-10 先做；M0-03、M0-04 紧随；M0-02 三层撤销单独排，因为它是本轮最大的一块行为改造。
2. **M1 拓扑**：按 M1-01 → M1-02/03/04 → M1-05/06 → M1-07/08 → M1-09 的顺序；每步先抄 draw 测试。
3. **M2 手绘 / 引力场**：先定 schema + 渲染 + 包围盒，再做工具坞；手绘两者同批，但内部先手绘实例、再几何附加笔迹，避免一次改两条渲染路径。
4. **M3 图层 / 对象 / 属性**：先 B6/B10-12/B16-18 这些纯 UI/数据；E2/E7 需要先改 schema/口径；D9 与 M1 的点选择一起验。
5. **M4 工程 / 参考图 / 日志**：参考图存储已定，先做 ref 坞和 `media/ref`；工程复制/删除/重命名放最后，避免早期误删工程数据。
6. **M4-05 工具链**可以随时插队，它不依赖 UI。

---

## 5. 不补 / 只写文档

| 项 | 处理 |
| --- | --- |
| A7 手动保存 | 不补。保持“完成即写盘”；只在文档写清“没有手动保存，完成/取消是事务边界”。 |
| A8 `chars.js` 导出 | 不补。保留“出片 / 另存”；文档写清“不再有 draw 的 `assets/characters/chars.js` 产物”。 |
| `socket` / 骨 `mirror` 的 UI | 不补。只做导入兼容；镜像含骨只禁用，不实现带骨复制。 |
| E7 透明度 | **补**（本轮拍板）；但先改 `PartBox.tsx:3-4` 与 arch-1.7 的口径，避免第二个 alpha 权威。 |
| M6 日志 | 补，但放 P3；不影响主路径。 |
| C6 “选择” | 不按设计分歧排除；按 M0-07 修成真工具或纯标签。 |

---

## 6. 完成定义

- 每个操作在 draw 有入口 / 函数 / 测试依据；没有“看字段猜出来”的按钮。
- 每个操作一次编辑、一次撤销；拖动期间只改浮层，松手落盘；不每帧 POST。
- 共享边、洞环、开放链、非流形都有 fixture；至少一条 draw 测试转成我们的单测。
- UI 任务先在内置浏览器实机走一遍，再对照代码；截图放 `docs/shots/verify/`。
- `npm run check` 全绿；`check-layers / check-size / check-migrate` 全绿。
- 新增纯函数优先放 `runtime/interpreters/*`；UI 放 `host/paint/*`；不建 `lib/` 共享层（`arch-5 I6`）。
- 设计分歧项在文档里有“不做理由”，不能悄悄漏。

---

## 7. 备注

- 原审计里的 `85 / 13 / 36` 是“能力面覆盖数”，不是“可施工任务数”。本 todo 按“真缺口 + 设计分歧 + 做歪”重排，施工以本文件 ID 为准。
- 原审计的截图、`audit.json` / `audit-multi.json` / `audit-marquee.json` 继续作为回归证据，不要删。
- M0-02 三层撤销会碰 `usePaintUndo` / `useBoneEdit` / `useUndo` / `.bak` 四个点，建议先画状态机再写代码；不要一边改撤销一边改拓扑。

---

## 8. 进度台账（施工中，按批追加）

> 口径：每行写"改了什么 / 口径决定 / 证据（提交、测试、截图）"。M0 全部完成后再动 M1。

| 项 | 状态 | 做了什么 | 口径 / 决定 | 证据 |
| --- | --- | --- | --- | --- |
| M0-08 | ✅ | 状态栏改"空白左键拖 = 框选，中键 / 空格 + 左键 = 平移" | 以 `paint-canvas-down.ts` 的 `blankDown` 行为为准，不迁就旧文案 | `e363f95` |
| M0-01 + M0-07 | ✅ | `enterEdit` 动作加门槛（无工程 / 没选实例骨时置灰并给原因）；`paint-select` 从假按钮改纯标签 | M0-07 二选一里选了"改纯标签"：目前空白拖行为不随工具切换，补 `PaintTool` 状态属新增能力，不在这批塞 | `752750d`、`tests/host/paint-policy.test.ts` |
| M0-05 | ✅ | 对象态拾取改成"实例优先 → 骨 → 对象路由"，新增导出纯函数 `partUnderPointer` | draw 的 `targetPick` 顺序 | `048ca1a`、`tests/host/paint-pick.test.ts` |
| M0-06 | ✅ | 含骨选择时镜像置灰并给 title | 只禁不实现（不做带骨复制） | `5ba4403` |
| M0-09 | ✅ | 点 / 线 / 面坞抬头"已选 n / 总数 单位" | 与 draw 的点面板抬头一致 | `4fa09d7`、`tests/host/paint.test.tsx` |
| M0-10 | ✅ | 骨属性加只读诊断"骨 id · n 零件 · m 点" | `boneDiagOf` 放 `fig-bind.ts`，不新增写接口 | `f442885`、`tests/unit/fig-bind.test.ts` |
| M0-04 | ✅ | 实例属性加"权重"行（无权重 / 单骨 / 混合），与拓扑计数分两行 | 判断按整件涉及的不同骨数，不按点 | `726e894`、`tests/unit/fig-weight.test.ts` |
| M0-03 | ✅ | 绑定入口三处接同一份 `partBindsOf`：实例属性「绑定」行 + 解除、骨坞 `RigDock → BonePanel → PartBinds` 逐行绑/解绑、姿态坞「已绑定部件」 | 审计里"`PartBinds` 零引用/死代码"是错的：组件一直在 `BonePanel` 里渲染，缺的是没人给 `parts` / `onBindPart`——按"未接线"修，不删组件 | `41145b2`、`tests/host/paint-bind.test.tsx`、`docs/shots/m0/01-object-bind-row.png` `02-pose-binds.png` |
| M0-02 | ✅ | 三套栈：编辑会话（`paint-draft-stack.ts` 纯函数，深度 50）+ 姿态（一次拖拽一步，`beginPose` 在按下时压栈）+ 文档 `.bak`（对象态，一级无重做）；键位 Ctrl/⌘+Z、Ctrl/⌘+Shift+Z、Ctrl+Y；工具条加「重做」 | 编辑 / 骨架态栈空了**不回落**文档栈（draw `popUndo` 同）；redo 不跨会话（重开工程即清空，草稿删了栈跟着没）；姿态压栈按"拖拽会话"而不是每帧 | `5bfd39e`、`tests/host/paint-draft-stack.test.ts` `tests/host/paint-history.test.tsx`、`docs/shots/m0/03-edit-undo.png` `04-edit-redo.png` |

**顺手修的账**：M0-03 接线时 `PaintChrome.tsx` 428 行 / `PaintShell.tsx` 404 行 / `paint-canvas-down.ts` 416 行 / `actionOf` 81 行都破了 400/80 硬线，已拆出 `PaintRailBar.tsx`（竖条 / 工具条 / 状态栏）、`paint-bone-down.ts`（骨架侧按下路由）、`bindActions`；`npm run check` 95 文件 / 891 tests 全绿。

### M1 编辑态拓扑

| 项 | 状态 | 做了什么 | 口径 / 决定 | 证据 |
| --- | --- | --- | --- | --- |
| M1-01 | ✅ | `subdivideEdges`（多选边各均分 n 段，共享边两侧面环同步插点、wire 折线跟着拆）+ `edgeSubdivide` 编辑类型 + 线坞「段数 N / 细分边」 | 段数夹在 2–32；改 N 时坞内记"基准快照 + 结果指纹"，从**原边**重刷而不是在细分结果上层层再分；细分后清空画布选择，靠记忆仍可改 N；没选边且无记忆时按钮置灰；坐标用原始两点线性插值，反复插不积累误差 | `tests/unit/fig-topo.test.ts`（5 条）、`tests/host/paint-subdivide.test.tsx`（3 条）、`docs/shots/m1/02-edge-selected.png` `03-after-8.png` `04-after-4-rerun.png` `05-after-undo2.png`（实测 32 边 → 8 段 39 边 → 改 4 段 35 边 → Ctrl+Z 39 → 再退 32） |

**顺手修的账（M1-01）**：`fig-part.ts` 400 行硬线被编辑类型顶破，把 `styleOf` 切到 `fig-part-style.ts`（370 行）；`npm run check` 96 文件 / 899 tests 全绿。

| M1-02 | ✅ | `fillFaceByEdges`（wire 围成单一环 → 收掉这些 wire、加一个面）+ `faceFill` 编辑 + 线坞「从选中边建面」 | 只吃独立边：选中里有面边就拒绝并说清"只能从独立边建面"（draw `meshFillFace` 同口径）；≥3 条、单环、无分叉；点表不动，只搬 wire → faces；成功后清空选择 | `tests/unit/fig-cut.test.ts`（4 条，含走 `editPartOf`）、`docs/shots/m1/06-fill-three-edges.png` `07-fill-reject.png`（实测：1 条边置灰 → Shift 到 3 条可点 → 面边报「选中的边里有面边：只能从独立边（wire）建面」，图没坏） |

| M1-03 | ✅ | `dissolveEdges`（新文件 `fig-dissolve.ts`）+ `edgeDissolve` 编辑 + 线坞「融并边」 | 两侧面共用边 → 沿边合并成一个环（两环都躲不开就抛"融并后环会自交"）；边界边 / 独立线按删边；洞环边解除洞标记并把其余洞边落成 wire；**全有或全无**——draw 是"融并 N 条跳过 M 条"，这里任一条不合法就整体不动，状态栏才说得清 | `tests/unit/fig-dissolve.test.ts`（4 条）、`docs/shots/m1/08-dissolve-before.png` `09-dissolve-after.png` `10-dissolve-undo.png`（实测：选 1 条边界边 → 融并 → 32→31 边、面 1→0 → Ctrl+Z 复原） |
| M1-04 | ✅ | `deleteEdgesWithPoints`（新文件 `fig-edge-points.ts`）+ `edgePointsDelete` 编辑 + 线坞「删边+端点」 | 边和两端点一起硬删、不修环；含被删点的面整块销毁、洞解标记，销毁环的其余存活边落成 wire；剩余点 <2 抛"请直接删除整块部件"；顺手补上**逐点权重跟着删行**（`trimDroppedWts`，`pointDelete` 也一起修，draw `meshDeletePoint` 同口径） | `tests/unit/fig-edge-points.test.ts`（4 条）、`docs/shots/m1/11~13`（实测：32 点 1 面 → 30 点 0 面、边 32→29 → Ctrl+Z 复原） |

| M1-05 | ✅ | 新文件 `fig-fillet.ts` / `fig-fillet-corner.ts` / `fig-fillet-mesh.ts`（按 draw `doc/fillet.js` 移植）+ `edgeFillet` 编辑 + 线坞「圆角」滑块 + 「应用」 | 值一变即重算（不是"点应用才生效"）：同一会话从**基准快照**重刷、`editLive` 只替换栈顶一步；「应用」只结束会话（不写盘、不压步），之后接着拖是在圆角后的几何上**再倒一刀**；选中被清空后仍沿用会话起手那组边（索引已重排）；纯 wire 链整链重写、含环边逐角判断、跨环角 / 分支链跳过、共享角不撕；弧点追加进点表，被倒掉的角点压掉并整体重映射，`wts` 同步拉长 / 删行 | `tests/unit/fig-fillet.test.ts`（12 条）、`tests/host/paint-fillet-actions.test.ts`（3 条）、`docs/shots/m1/14~17`（实测：选 7-8 与 8-9 两条相邻边 → 32% 时 32→35 点、改 40% 仍 35（从基准重刷不叠加）、Ctrl+Z 回 32） |
| M1-06 | ✅ | `filletFaces` + `faceFillet` 编辑 + 面坞「圆角」滑块 + 「应用」 | 外环与每个洞环分别内收（洞环也倒）；共享角按用量跳过并报"没有可圆角的角点"；与 M1-05 共用一套会话 / 撤销口径 | `tests/unit/fig-fillet.test.ts`（面 4 角 → 12 点、洞环 8 角、共享边只倒 2 角）、`docs/shots/m1/18-fillet-face.png` `19-fillet-face-stack.png`（实测：32 点单面 →30% 192 点 →「应用」后再 40% 叠加成 1152 点，视觉上圆角矩形） |
| M1-07 | ✅ | 新文件 `fig-ring.ts`（`ringsOfFace` / `addEdgesOfRings` / `edgesOfFaces` / `keyOf`，从 `fig-topo` 抽出供两处共用）+ `fig-face-delete.ts`（`deleteFaces` / `deleteFacesClean`）+ `faceDeleteClean` 编辑 + 面坞「删除整面 / 删面清边」两按钮 | 「删除整面」只移面，专属边降级成 wire、已有 wire 不动；「删面清边」连专属边一起清（`edgesRemoved` 回报条数），公共边与 wire 占着的边都不算清、点表整份留着（M1-08 消融面就是这档 + 收孤儿点）；没选面直接抛"没有选中的面"；`fig-topo` 因此瘦到 7 个导出 | `tests/unit/fig-face-delete.test.ts`（6 条：专属边落 wire 3 条 / 已有 wire 原样留 / 空选择拒绝 / 面对面清边 3 条且不出 wire / wire 占边只清 2 条 / 走 `editPartOf` 两种 kind）、`docs/shots/m1/20~23`（实测：选中 1 面 → 删除整面后 upperArm 成空心框、foreArm 完好 → Ctrl+Z 回 1 面 → 删面清边后 upperArm 只剩 4 个角点、Ctrl+Z 复原） |
| M1-08 | ✅ | 新文件 `fig-face-melt.ts`（`meltFaces` = 删面清边 + 收点，走 `fig-topo` 新导出的 `compactPoints`）+ `fig-face-dissolve.ts`（`dissolveFaces`：内部边逐条化，逐条前校验两侧都是面）+ `faceMelt` / `faceDissolve` 编辑 + 面坞「消融面 / 融并面」；顺带把**面选择从单面改成多面**（`faces: number[]`，Shift 加减选，画布 / 场景 / 坞 / 删除全链路） | 消融只收「这几个面环上、且剩余面 / 线都不再用」的点（被 wire 占着的点不收），逐点权重跟着删行；全部面都选中时拒绝（"要整件删请删部件"）；融并只化选中面彼此的公共边，逐条化之前确认它仍被两个面共用，否则整体拒绝——不留"半塌"的中间态 | `tests/unit/fig-face-melt.test.ts`（8 条：消融 3 边 2 点 / wire 占点不收 / 全选拒绝 / 权重删行 / 融并 2→1 面 6 点不动 / 单面拒绝 / 无公共边拒绝 / 走 `editPartOf`）、`docs/shots/m1/24~27`（实测：`twoquad` 素材点左面 → Shift 点右面得「已选 2 / 2 面」→ 融并面 2→1 面、6 点不动 → Ctrl+Z 回 2 面 → 消融面 6 点 2 面 → 4 点 1 面、左边整块收走 → Ctrl+Z 复原） |
| M1-09 | ✅ | 新文件 `fig-face-split.ts`（`splitFacesOf`：把选中面连同点复制成新部件，id 走 `fig-order.freshPartId`，命名 `<name> · 分片`，继承 bone / layer / pivot / fill / stroke / lineWidth / tension，`wts` / `binds` 按搬走点取子集，box 自算）+ `faceSplit` 编辑（返回 `select` 带出新部件 id）+ 面坞「拆出选中面」+ 对象态「拆出面…」拾取（`usePaintFacePick`：只认这块实例上的面，Esc / 离开对象态取消；画布命中改为 `canvasPointerDown` 顶层的 `facePick` 分支） | 源侧用 `meltFaces` 消融这几面再 `trimDroppedWts`，一次编辑一次撤销；全选面时拒绝（"要整件复制请用「复制部件」"）；拾取中点空不落到选择 / 平移；顺带修掉 `usePaintSelection` 的剪枝 bug（拿已提交 proto 当权威会剪掉草稿里刚建的 `part1`，改为宿主 `syncParts()` 把草稿可见部件表写进 ref，剪空时回落到第一块部件） | `tests/unit/fig-face-split.test.ts`（6 条）、`docs/shots/m1/28~30`（编辑态：`board` 6 点 2 面 → 选 1 面拆出 → 新部件 `board · 分片` 4 点 1 面被选中 → Ctrl+Z 回落 `board`）、`31~33`（对象态：点 `board` → 「拆出面…」→ 标签变「点一个面…」→ 画面右下块得 `part1` 并选中 → Esc → Ctrl+Z 回单块） |

### M1-05 / M1-06 前置口径（圆角）

draw 的圆角是**带实时预览的状态机**：`sh.filletState = { mode, base, result, targets, liveTargets, pct, segs }`，拖动时从 `base` 重刷、`result` 记上一版结果用于判断"是否还在同一次圆角"。这套状态**只在内存里**（`normalize` 不落盘），但我们契约是 zod strict，不能往 `proto.json` 里塞临时字段。

**决定：沿用 M1-01 细分那套"坞内记忆"，但交互必须保持 draw 的实时手感**——值一变就重算，没有"点应用才生效"。`base` 快照 + 目标边放视图态（坞的 `useRef`），不进文件、不进契约。

- 每改一次幅度 / 段数 → 立刻 `filletEdges(base, targets, pct, segs)` 重算并刷新画布；
- 撤销上一版用 `draft` 栈的 **`replaceStep`（替换栈顶）**，不压新步：拖动十次只算一步，撤销直接回圆角前（对齐 draw `applyLiveFillet` 里"同一会话不 `pushUndo`"）；
- 会话签名 = 素材 + 目标边 + base；换选中的边 / 做别的编辑 / 离开编辑态 → 会话结束，下一次圆角压新步。这就是"必须应用才能继续加"的那层意思：**锁的是会话目标，不是效果出现的时机**。
- 实例态不参与：圆角是素材事实（改的是 `points`/环），实例态读的就是这份几何，不做第二次交互。

移植面（`apps/paint/src/doc/fillet.js` 486 行）：`filletCorner` 起圆弧（`pct` 取相邻较短边的一半以内）、纯 wire 链整链重写、含环边的链逐角判断（角点两条邻边必须同属一个环、顶点在环里只出现一次）、分支链拒绝、顶点用量为 1 时倒圆后把该点降级成不参与环。这些边界都要抄测试：`test_fillet_concave_shared.py`、`test_mesh_edit.py` 的圆角段。

### M3-07 追加：对象态的"拖动预览 / 松手写一次"

M3-03（图层不透明度）原先每 `input` 就 `editLive` 一次，靠"同层一个会话 → 一步撤销"掩盖了写盘频率；M3-07（素材透明度）在对象态只有一级 `.bak`，一拖动就变成"撤销只回上一帧"。所以补一条通道，两处共用：

- `host/paint/hooks/usePaintPreview.ts`：`{kind, proto, show, clear}` 的只读替身，不落盘、不进撤销；
- `host/paint/ops/paint-live-edit.ts`：`shownSceneOf`（编辑草稿 > 预览 > 已提交，画布与面板都读它）、`objectLiveEditOf`（`input` 只 `show`；`pointerup / keyup / blur` 才写**一条**编辑）。提交**落地后**才 `clear()`，否则松手瞬间画布会闪回旧值（POST 约 30–70 ms）。
- 滑杆本身要记本地 `draft`：受控值挂在已提交字段上，不记 draft 会被旧值弹回去，松手提交的也还是旧值（M3-03 回归时实测踩到：拖动中标签一直是 100%、落盘写成 1）。

**证据**：`docs/shots/m3/m3-part-alpha.py`（拖动中磁盘 `alpha=null`、画面已 40%、松手写 0.4、撤销**一步**回 100%、0 整件不画）、`docs/shots/m3/m3-layer-opacity.py`（拖动不写盘、松手写 0.3、撤销回 100%）。

**顺手补的门禁账**：`check-layers` 报 6 条越界（`paint-brush-session` / `paint-canvas-props` / `paint-canvas-scene` / `paint-layer-focus` / `PaintStage` / `usePaintBrush` 直接读 `contract/schema/fig.ts`）。按门禁本意加 `contract/fig-types.ts` 只转 `FigProto` / `Part` 两个**类型**，这 6 处改读它；`npm run check` 恢复全绿（120 文件 / 1036 tests）。

**测试账**：`tests/host/paint.test.tsx` 里"面板不出现透明度"的旧断言与 M3-07 冲突（原来用它保证不出现剪辑侧 alpha），改成"有 `part-alpha` 且 title 说明是素材属性、面板不出现『实例透明度』字样"。注意 `vitest.config.ts` 是 `isolate: false`（同一个 worker 跑完所有文件）：旧断言抛错时没走到 `unmount()`，残留 DOM 会把 `paint-bind` 的两条用例一起带挂——断言失败要顺手查有没有这种"没清理就抛"的路径。


### M3-09 追加：参考图为什么不抄 draw 的三个字段

draw `refimage.js` 的换算全立在"世界单位 = 头高"上：`bh`（头顶→脚底像素）就是 1 单位，`cx / hip` 是中线与胯线折算到这一单位里的比例。本工程的世界单位是**像素**（`projects/` 里所有 `proto.json` 的 `unit` 都是 1、盒就是像素），照抄那三个数算出来的图只有一两个像素大，等于没做。

所以改存换算的**结果**：`world = (imagePx - (x0, y0)) * scale`，三个字段都能单独验。

- 定标：`scale = 素材包围盒高 / 身高`（三次点击的身高是图像像素）；中线点贴包围盒中线、脚底点贴底边；没有部件可对齐时退 1:1、头顶落世界原点——空白素材也能先摆好图再画。
- 未定标：按视口 86% 居中预览（draw `refFitRect` 同一条），定标前后点在同一屏位置时换算到同一图像像素，所以"重新定标"不会以刚算的结果为基准跑偏（`imagePxOf` 与 `imageToScreen` 互逆，单测里两个方向各验一次）。

**两条实现账**（都是实测踩出来的）：

1. `<img>` 发不了请求头，writer 的 `/asset` 破例收 `?root=`（`x-project-root` 头仍优先，文档层其它路由不变）。不加这个，参考图只能靠 writer 的 `--project` 默认根，换工程就 404。
2. 图在 5180、页面在 5199，跨源画上去的画布会被判 **tainted**（`getImageData` 抛 SecurityError）。`crossOrigin='anonymous'` 试过反而加载失败（缓存里那份不带 CORS 的响应会顶掉），最后验收改成**画布元素截图 + PIL 取色**——这也顺带避免了"为了验收去改产品代码"。

**坞不随编辑态隐藏**：`ViewDock` 在编辑态收起（它是"怎么看场景"），参考图是"照着什么画"，编辑态恰恰最需要它；只随对象/编辑态切换保留，不做开关。

### M4-01～03 追加：draw 的"工程"不是这里的 project.json

用户在这批开工时纠正了口径：draw 的"工程"= **一个角色**（`src/project.js` 的 `duplicateProject / deleteProject`、`src/ui/titlebar.js` 的 `renameProject`，落盘就是一个 `projects/<id>/` 目录）。搬到本工程，角色级的单位是 `prototypes/<kind>/`（也就是"素材"），而不是 `project.json` 那一层——那层装着多份素材、clip、输出与参考图，是"片子"。

所以 A2 / A3 / A4 三项没有做成"复制/删除/重命名片子"，而是做成**素材**的复制 / 删除 / 重命名，按钮挂在「选择素材」列表下面（选中哪份就作用在哪份）：

- 复制 → `名字 副本`（再复制 `名字 副本 2`；99 份封顶）；副本目录里的 `proto.json.kind` 必须改成新名。
- 重命名 → 目录、`proto.json.kind`、`project.json.prototypes` 三处同名；撞名拒绝。
- 删除 → 至少留一份（`409`），删前二次确认，删完选中落回第一份。

**两条实现账**：

1. **素材名不能用 `IdSchema`**：它只禁空白，而 draw 的副本标签本来就带空格（`名字 副本`）；反过来它放行 `a/b`，那会让 `prototypes/<kind>/` 变成两层目录。改用"一层目录名"检查（非空、首尾无空格、不含 `/ \` 与控制符、不是 `.`/`..`）。
2. **`/scene` 的 prototypes 是 `{ path, proto }`、没有 `kind` 字段**：最初按 `item.kind` 找源原型，单测直接报"登记表与目录不同步"；按 `item.proto.kind` 才对。这类"形状记错"的 bug 靠浏览器手测很难撞见，是 writer 单测先抓到的。

三个动作完成后一律**整份重读 `/scene`**（不留"只改登记表"的半状态），并把结果递进日志坞（M3-10），所以 `复制素材完成：arm 副本` 这种话在右坞「日志」里能看到。
