# 2026-12-13 公共面调查：要不要提 `lib/`

> 基线：`e3a8664`（剪辑页剥离后）。
> 问题：绘画台与剪辑页已经是一个 app 的多页，公共面到底有多大；有没有必要新提一个 `lib/` 文件夹；原来的算法有没有已经单独写成 TS。
> 方法：扫 `host/app`、`host/paint`、`runtime`、`contract`、`host/components`、`host/store` 的相对 import，按“谁依赖谁”聚合；再逐个看候选模块的职责、行数、导出数。

---

## 1. 结论先说

**现在不值得新提一个根级 `lib/`。**

原因不是“共享太少”，而是**共享的东西已经有家**：

1. 纯算法已经在 `runtime/`（尤其 `runtime/interpreters/*`），而且 writer / compile / tests / host 都在吃这一层。再提 `lib/` 会变成第四层，归属和层门禁都要重写。
2. 绘画台反向依赖剪辑页的 39 条 import 里，**33 条是 host 级基础设施**（画布视图、sceneStore、lookup、openProject、ProjectModal、useSceneLoad、useUndo），**6 条是绘画台自己的骨编辑**（useBoneEdit、BonePanel）。这些应该分别搬去 `host/components` / `host/store` / `host/paint`，不是搬进 `lib`。
3. 圆角这类算法**已经单独写成 TS** 了：`runtime/interpreters/fig-shape.ts` 的 `fillet` / `smoothMesh`。真正的问题是 `host/paint/ops/paint-create.ts` 又抄了一份 `filletPoints`，属于**重复实现**，先合并这一份，比新开 `lib` 收益大。

一句话：**先消灭重复和反向依赖，再判断要不要 `lib`；现在提 `lib` 只是给已有的 `runtime` 和 `host/components` 再套一层。**

---

## 2. 依赖面：绘画台单向依赖剪辑页

扫描结果（相对 import 边，共 834 条）：

| 方向 | 条数 |
| --- | ---: |
| `host/paint -> host/paint` | 212 |
| `host/app -> host/app` | 137 |
| `host/paint -> host/app` | **39** |
| `host/app -> host/paint` | **0** |
| `host/paint -> runtime/bones.ts` | 35 |
| `host/paint -> runtime/interpreters/*` | 22 |
| `host/app -> runtime/render.ts` | 19 |
| `host/app -> host/store` | 21 |
| `host/app -> host/components` | 15 |
| `host/paint -> host/components` | 11 |
| `host/paint -> host/store` | 2 |

关键事实：**绘画台依赖剪辑页，剪辑页不依赖绘画台。** 这不是“共享层缺失”，是绘画台有一部分基础设施还放在 `host/app` 里。

### 39 条反向依赖的具体目标

| 目标 | 条数 | 性质 | 应该去哪 |
| --- | ---: | --- | --- |
| `host/app/canvas/view.ts` | 15 条 / 13 文件 | 纯视图数学（64 行） | `host/components/canvas/view.ts` |
| `host/app/state.ts` | 8 | 只用了 `sceneStore` / `SceneState` | `host/store/scene.ts` |
| `host/app/hooks/useBoneEdit.ts` | 5 | 绘画台骨结构编辑（247 行） | `host/paint/hooks/` |
| `host/app/lookup.ts` | 4 | 纯场景查找（55 行） | `host/store/lookup.ts` |
| `host/app/openProject.ts` | 2 | URL / sessionStorage 工程定位 | `host/store/openProject.ts` |
| `host/app/ProjectModal.tsx` | 2 | 打开 / 新建 / 出片面板（149 行） | `host/components/project/` |
| `host/app/hooks/useSceneLoad.ts` | 1 | 读工程快照 | `host/store/useSceneLoad.ts` |
| `host/app/hooks/useUndo.ts` | 1 | 撤销写盘 | `host/store/useUndo.ts` |
| `host/app/docks/BonePanel.tsx` | 1 | 绘画台骨面板（285 行） | `host/paint/docks/` |

**33 条是 host 公共设施，6 条是绘画台自己的东西。** 没有一条需要“新算法层”。

---

## 3. 算法层其实已经单独成 TS

`runtime/interpreters/` 里已经是按算法拆的模块，不是一坨：

| 模块 | 行数 | 导出 | 职责 |
| --- | ---: | ---: | --- |
| `fig-shape.ts` | 227 | 8 | 点集 / 面 / 线 / 圆角 / 渲染期平滑 |
| `fig-part.ts` | 399 | 3 | 部件盒 / 圆角 / 拆分等“形”的编辑 |
| `fig-frames.ts` | 123 | 8 | 骨链帧、部件局部点集、角点 |
| `fig-skin.ts` | 155 | 9 | 蒙皮 / 逐点权重后的点 |
| `fig-topo.ts` / `fig-area.ts` / `fig-poly.ts` | — | — | 拓扑 / 面积 / 多边形 |
| `runtime/round.ts` | 13 | 1 | 全局 round4 原语 |

圆角就是现成例子：

- `fig-shape.ts` 里 `rectPoints` 把 `box + radius` 展开成圆角点集；
- `fillet` 是圆角与平滑共用的折线圆润算法，注释写明“逐字照 draw 的 `shapekit.js:135-216`”；
- `smoothMesh` 只在渲染时平滑，不回写 proto。

所以“原代码有没有把这种算法单独写成 ts”的答案是：**有，而且已经在 `runtime/interpreters/fig-shape.ts`。** 缺的不是模块，是**绘画台没有 import 它**。

---

## 4. 真正的重复：两份 `fillet`

| 位置 | 函数 | 用途 |
| --- | --- | --- |
| `runtime/interpreters/fig-shape.ts` | `fillet`（私有） | 矩形 `radius` 展开、`tension` 平滑 |
| `host/paint/ops/paint-create.ts` | `filletPoints`（私有） | 创建矩形时的倒角 |

两份的数学是同一套：去重、沿邻边内收、角平分线求圆心、圆弧采样、闭合去尾点；只是参数名和 `skip` 支持不同。`fig-shape` 的 `fillet` 多一个 `skip`（保留尖角），`paint-create` 的 `filletPoints` 没有。

**建议：把 `fillet` 从 `fig-shape.ts` 导出（或抽到 `runtime/interpreters/fig-fillet.ts`），`paint-create.ts` 直接 import。** 这是一次小改动，能消掉约 65 行重复，且让创建期圆角与渲染期圆角走同一条算法。比新提 `lib` 更直接。

`cleanPoints` / `dist` 也是两份，随 `fillet` 一起收口。

---

## 5. 为什么现在不提 `lib/`

如果提根级 `lib/`，会遇到四个具体问题：

1. **和 `runtime/` 抢位置。** `runtime` 已经被 writer、compile、tests、host 共同依赖；算法搬去 `lib` 后，`runtime` 要么反向依赖 `lib`，要么留一份转发，层门禁（`check-layers`）要改。
2. **host 公共件不等于算法。** `canvas/view.ts`、`sceneStore`、`ProjectModal` 是 host 级基础设施，放 `host/components` / `host/store` 更自然；放 `lib` 会让“算法”和“页面基础设施”混在一层。
3. **没有第二个非 host 消费者。** 目前没有 writer / tools / 外部包需要圆角算法；`runtime` 自己就是那个消费者。等真出现第二个消费端，再抽不迟。
4. **收益不在“文件夹名字”。** 现在 39 条反向依赖里 33 条是位置问题，搬家就能消；提 `lib` 但不搬家，依赖图不会变。

**什么时候才值得提 `lib/`：**

- 同一份算法同时被 `runtime`、`writer`、`tools`、`host` 里的两类以上消费，且放 `runtime` 会造成反向依赖；
- 或者出现与 UI 完全无关、但又不属于“动画运行时”的通用几何 / 数学库，且预计会被多个 app 复用。

目前两条都不成立。

---

## 6. 建议的下一批（先做小的，不混刀）

按收益/风险排序：

1. **P0 · 合并 `fillet`**：`fig-shape.ts` 导出 `fillet`，`paint-create.ts` 删 `filletPoints` 副本；补一条“创建圆角与渲染圆角同点集”的测试。
2. **P1 · 搬 `canvas/view.ts`**：15 条 import，纯函数，搬到 `host/components/canvas/view.ts`，app / paint 一起改。
3. **P2 · 拆 `sceneStore`**：`SceneState` + `sceneStore` 搬到 `host/store/scene.ts`；`state.ts` 只留 `timelineStore` 并 re-export 过渡，paint 改 import。消 8 条。
4. **P3 · 搬 `lookup` / `openProject` / `useSceneLoad` / `useUndo`**：纯查找与工程定位去 `host/store`，hook 去 `host/store` 或 `host/components`。消 8 条。
5. **P4 · 搬 `ProjectModal`**：去 `host/components/project/`，连带 `modal/*`、`useListing`。消 2 条。
6. **P5 · 搬绘画台自己的**：`useBoneEdit` / `useBoneDelete` / `BonePanel` / `PartBinds` 去 `host/paint/`。消 6 条。

做完 P0–P5，`paint -> app` 从 39 降到 0，`app -> paint` 仍是 0；这时再回头看是否需要 `lib`，答案大概率仍是“不需要”。

---

## 7. 不建议现在做的

- 不要为了“统一”把 `runtime/interpreters/*` 全部搬进 `lib`；那会把已经稳定的算法层打散。
- 不要先建空 `lib/` 再往里塞；目录不是架构，依赖方向才是。
- 不要把 `sceneStore` 这种页面共享状态放进 `lib`；它是 host 运行时状态，不是算法。
- 不要在同一刀里既合并 `fillet` 又搬 39 条依赖；先 P0，验证圆角一致，再搬位置。
