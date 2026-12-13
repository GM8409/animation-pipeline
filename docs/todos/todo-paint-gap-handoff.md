# todo-paint-gap-handoff · 绘画台 draw 缺口交接

> 2026-12-13：按本文件 + `paint-gap-audit.md` 已重排为 `todo-draw-completion.md`；施工以那份的 ID、依赖和验收为准。
>
> 交接对象：接手绘画台补功能的人。
> 基线：`661c3b1`（2026-12-13），当时 `npm run check` 为 91 文件 / 867 tests 全绿。
> 唯一参考：`E:\github\anim\apps\paint`（draw 的源码、`web/index.html`、`tests/studio/*`）。
> 原则：**先实机对照 draw，再写代码**；共性纯逻辑可以抽 `lib/`（2026-12-13 口径更新，优先圆角 / 实例渲染），页面状态不抽；没有 draw 入口或没有语义依据的按钮不加；不把“字段有”当“功能能用”。

---

## 0. 先看结论

绘画台不是“整体搬完了”。**对象态和骨架态的主干已对齐，编辑态的拓扑操作、手绘笔刷、参考图、引力场还缺。**

| 缺口 | 重要度 | 依赖 | 当前判断 |
| --- | --- | --- | --- |
| 编辑态边 / 面拓扑 | P0 | 无 | draw 有完整坞与测试，我们只有基础增删 |
| 引力场 | P0 | 编辑态点集 | 独立的点位移工具，**不是权重笔刷配套** |
| 手绘笔刷 / 笔迹 | P0 | 新数据模型 | draw 的独立素材来源，我们完全没有 |
| 对象态拆分 / 拆面 | P1 | 编辑态面操作 | `PartBox` 因缺口暂不放假按钮 |
| 参考图 | P1 | 图层 / 工程读写 | draw 的 `ref` 坞完全没有 |
| 编辑态方向键微移 | P2 | 点 / 实例选中 | 小而独立 |
| `socket` / 骨 `mirror` | P2 | 导入兼容 | draw 只有 API / 预设展开，没有画布编辑入口 |

**不要重做的已有能力：**

- 对象态：选择 / 框选 / Shift 加减、单块与组变换、组合 / 解组、合并 / 布尔、复制 / 镜像、超级选择、图层树、绑定、权重坞。
- 骨架态：骨架树、加 / 删 / 换父、FK / IK、姿态、`limit` 夹取、多骨链绑定、选骨解绑、批量半径。
- 编辑态基础：拖点、面内加点、连接两点（**已经同时包含切分面**，见 `connectAndSplit`）、增加中点 / 自由加点、删点、删边、删除内面、删整面。

> `连接两点` 已由 `runtime/interpreters/fig-cut.ts` 的 `connectAndSplit` 承担“连线 + 同面切分”，不要再单独实现一套切分面。draw 分了两个按钮，我们合并成一个，这是语义层优化，不是缺口。

---

## 1. P0-A：编辑态边 / 面拓扑

### 1.1 现状

- 坞控件：`host/paint/docks/EditPointDock.tsx:60-95` 只有点态「面内加点 / 连接两点」、边态「增加中点 / 自由加点 / 删除内面」。
- 数据操作：`runtime/interpreters/fig-part.ts:92-106` 的 `PartEdit` 只有 `pointAdd / pointConnect / pointInsert / pointDelete / edgeDelete / faceDelete / holeCut`。
- 拓扑底座：`runtime/interpreters/fig-topo.ts`、`fig-cut.ts` 已有环、面、wire、切面的一部分能力，可在其上扩展。

### 1.2 要补的边操作

| 操作 | draw 入口 / 函数 | 语义要点 | 我们缺什么 |
| --- | --- | --- | --- |
| 细分数 2–32 + 快速细分 | `#edgeSubN`、`subdivideSelectedEdges(nSeg)`、`edgeSubLive` | 选中边均分成 N 段；闭合轮廓的 wrap 边也要处理；共享边两侧面一起更新；细分后改 N 按基准重刷，其他编辑让重刷失效 | 无 `edgeSubdivide`，无重刷状态 |
| 从选中边建面 | `fillSelectedEdges` / `#edgeFillBtn` | 选中的独立边首尾相接时重建闭合面；开口链要拒绝 | 无 |
| 融并边 | `dissolveSelectedEdges` / `#edgeDissolveBtn` | 删边并把两侧面合并；边界边 / 独立线退化为删边；洞环边只解除洞标记；非流形跳过 | 无 |
| 删除边+点 | `deleteSelectedEdgesWithPoints` / `#edgeDelVertBtn` | 边和两端点一起删，端点其它边与引用面销毁，剩余边保留 | 只有 `edgeDelete`（仅边） |
| 边 / 线圆角 | `filletSelectedWires(pct, segs)`、`applyLiveFillet` | 百分比 0–50、插值点 2–32；每次从基准快照重算；开放链保留端点；闭合线环 | 只有创建期圆角 `paint-create.ts`，没有实例态圆角 |

draw 的验收原文优先抄：

- `tests/studio/test_edge_subdivide.py`：均分、多边、undo、闭合 wrap、点 / 面态拒绝。
- `tests/studio/test_mesh_edit.py:97-122`：fill 重建面、开口拒绝。
- `tests/studio/test_mesh_edit.py:957-1084`：融并边、边界边退化、非流形跳过、洞环解除。
- `tests/studio/test_mesh_edit.py:344-598`：面 / 线圆角、共享角、凹角、开放链、闭合环。
- `tests/studio/test_fillet_concave_shared.py`：凹角加料与共享角跳过。

### 1.3 要补的面操作

| 操作 | draw 入口 / 函数 | 语义要点 | 我们缺什么 |
| --- | --- | --- | --- |
| 删面清边 | `deleteSelectedFacesClean` / `#faceDelCleanBtn` | 删面并把只属于它的边一起清掉；公共边、已有独立线保留 | 只有 `faceDelete`（只删面） |
| 消融面 | `meltSelectedFaces` / `#faceMeltBtn` | 面消融进相邻面：公共边保留，专属边和随之孤立的点删除 | 无 |
| 融并面 | `dissolveSelectedFaces` / `#faceDissolveBtn` | 相邻多面删公共边合成一个面；无共享边拒绝 | 无 |
| 拆出选中面 | `startFacePick` / `confirmFacePick` / `splitSelectedFaces` / `#shapeSplitBtn` | 对象态进入面拾取；点中一个面复制成新实例，源实例只丢该面；拾取中再点 / Esc / 右键取消 | 无，`PartBox.tsx:3-4` 明确因此没做对象态拆分 |

验收原文：

- `tests/studio/test_mesh_edit.py:747-930`：融并面、无共享边拒绝、拆面新实例、消融保留公共边、拆面复用消融。
- `tests/studio/test_mesh_edit.py:825-930`：`splitSelectedFaces` 与 `meltSelectedFaces` 的完整链路。
- `tests/studio/test_mesh_contract.py:132-188`：merge / split 必须走 `remapRings`，topo 与 fillet 分层，不碰 undo / render。

### 1.4 数据与实现约束

- 继续放在 `runtime/interpreters/fig-topo.ts` / `fig-cut.ts`，新增 `PartEdit` 时只加“几何改什么”，不把 UI 状态写进 schema。
- 每个操作必须一次 `figEdit`、一次撤销；不要 pointermove 每帧落盘。
- 圆角必须区分“创建期切角”和“实例态圆角”：前者是 `paint-create.ts` 的生成点，后者是编辑态的拓扑重算，不能混。
- 边细分要处理共享边：两侧面都更新；否则会出现“一面细分、另一面还挂旧点”的坏拓扑。

---

## 2. P0-B：引力场（field）

### 2.1 先纠正语义

**引力场不是权重笔刷的配套工具。** 它是编辑态里独立控制“点位移”的工具：

- draw 顶栏 `#fieldBtn`，坞 `fieldR` 滑杆 2–40（百分比），提示“开启后按住左键拖动，半径内的点跟着走”。
- `edit.js:1000-1018` 的 `applyField`：
  - 半径 `Rr = fieldR * scale`；
  - 只对当前几何实例的点生效；
  - 每个点按距离做 smoothstep：`t = 1 - dist / Rr`，`w = t*t*(3-2*t)`；
  - 点位移 = 指针位移 × `w`，不碰权重、不碰骨、不碰绑定。
- 它和 `weights` 的 `wtR / brushApply` 是两套东西；不要复用权重半径语义。

### 2.2 我们要补的

- `PaintTool` 增加 `field`（目前是 `select / create / brush / add`，`brush` 只是占位）。
- 编辑态顶栏加“引力场”开关；坞只有半径，不要塞权重字段。
- 拖动过程只改浮层 / 草稿点集，松手一次 `PartEdit` 写盘；不能每帧 POST。
- 半径按 draw 的屏幕比例语义换算到世界单位；带 `rot` 的实例要先把指针位移旋回局部坐标。
- 只对当前选中几何实例生效；手绘 / path / 无点集不进入。

验收：抄 `applyField` 的平滑核；实机对照 draw 的 `#fieldBtn` 显隐（`tests/serial/test_interaction_polish.py:1122-1142`：点 / 线 / 面可见，骨架 / 手绘不可见）。

---

## 3. P0-C：手绘笔刷 / 笔迹

### 3.1 draw 的事实

- 顶栏「手绘」`#toolBrush`；坞「手绘」有笔刷 / 橡皮、颜色、粗细、浓度、完成 / 清空。
- 数据不是 points / faces：
  - `layer.shapes[]` 里可以有 `kind:'paint'` 的手绘实例；
  - 手绘实例有 `strokes[]`，每笔 `{ id, points, color, width, alpha }`；
  - 也可以把笔迹追加到已有几何实例的 `shape.strokes`（draw 的“绑定到该实例”）；
  - 手绘实例不可编辑点线面，只能整体移动 / 缩放 / 旋转；编辑态再点「手绘」继续追加。
- 橡皮有“整笔”和“精细切开”两种；撤销要按一次完成 / 一次擦除记。
- 绘制会话先攒在 `state.paintSession`，点「完成」才写工程；「清空」丢弃本批。

### 3.2 我们先要拍的数据模型

这块不能直接照 `Part.paint.type` 硬塞。建议按 draw 的最小事实落地：

```ts
// 方向之一：手绘实例
type PaintPart = {
  paint: {
    type: 'paint';
    strokes: Stroke[]; // id? points, color, width, alpha
  };
};

// 方向之二：几何实例上的笔迹
type ShapePart = {
  paint: { type: 'shape'; points; faces; ... };
  strokes?: Stroke[];
};
```

先定“手绘实例”和“几何实例上的 strokes”是否都要；draw 两者都有。不要在没定之前先给 `type:'paint'` 开按钮。

### 3.3 验收

- 对象态画一批 → 完成 → 生成手绘实例；取消 / 清空不落盘。
- 编辑态选手绘实例 → 追加笔迹仍是同一实例；手绘实例的点线面工具全部不可用。
- 整笔橡皮删一笔；精细橡皮按半径切开笔迹；撤销一次恢复。
- 手绘实例可整体移动 / 缩放 / 旋转，外框按笔迹包围盒算。
- 优先抄：`tests/studio/test_edit_ops.py`、`test_edit_session.py:357-583`、`test_instance_model.py:155-250`、`test_ui_canvas.py:125`。

---

## 4. P1：对象态拆分 / 拆面

- 依赖第 1.3 的 `splitSelectedFaces` / `confirmFacePick`。
- draw 的 `#shapeSplitBtn` 在对象态进入面拾取，点中面后复制成新实例；源实例只保留剩余面 / 线还在用的点。
- 我们已有合并 / 布尔 / 组合，但没有拆分；`PartBox.tsx:3-4` 明确写了“先不放假按钮”，这次补齐后再开。
- 验收：`tests/studio/test_mesh_edit.py:825-930`。

---

## 5. P1：参考图

- draw 的 `ref` 坞：选择图片、三线定标（头顶 / 脚底 / 身体中线）、移除、显示勾选、透明度（默认 45%）。
- 它是绘画台的辅助层，不参与导出、不进剪辑页。
- 需要先定：参考图二进制存工程哪里、`project.json` 只存相对路径还是元数据、换工程怎么失效。
- 验收：`tests/studio/test_refimage.py`（上传后真的画在画布上，不出现 404）。

---

## 6. P2：编辑态方向键微移

- draw `nudge(dxPx,dyPx)`：编辑态移动选中点；选中全部点时连笔迹一起走；对象态移动整个实例。
- 我们现在没有方向键微移。它是小功能，但属于“手感”主路径，建议和编辑态拓扑一起做。

---

## 7. P2：`socket` / `mirror`（数据兼容，不是 UI）

- `socket`：schema 有 `sockets`，draw 有 `rig.socket / sockets / moveSocket`，我们 runtime 没有消费者，UI 也没有入口。
- `mirror:'R'`：draw 在加载时自动展开镜像骨、镜像限制取反；我们没有字段与展开。
- 这两个在 draw 的画布 / 坞里也**没有编辑入口**，所以不先做 UI；只有“导入 draw 工程不能坏”时才优先。

---

## 8. 建议施工顺序

1. **编辑态拓扑底座**：边细分 → 边填充 / 融并 / 删除边+点 → 面删清 / 消融 / 融并 → 圆角。
2. **拆分 / 拆面**：复用上面的面操作。
3. **引力场**：独立点位移，和权重笔刷分开。
4. **手绘笔刷**：先定数据模型，再做工具 / 坞 / 橡皮 / 完成取消。
5. **参考图**。
6. **方向键微移**、`socket` / `mirror` 按需要补。

## 9. 完成定义

- 每个操作都能在 draw 找到入口 / 函数 / 测试；没有“看字段猜出来”的按钮。
- 每个操作一次编辑、一次撤销；拖动期间只改浮层，松手落盘。
- 至少一条 draw 测试被抄成我们的单测；涉及画面的，实机截图放 `docs/shots/`。
- `npm run check` 全绿；`check-layers / check-size / check-migrate` 全绿。
- 共性纯逻辑可以抽 `lib/`（2026-12-13 口径更新）；新增纯函数也可先放已有 `runtime/interpreters/*`，UI 放 `host/paint/*`。页面状态不抽共享层。
