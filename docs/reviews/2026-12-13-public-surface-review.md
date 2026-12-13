# 公共面与文件组织评审（2026-12-13）

> 范围：`E:\github\animation-pipeline` 工作区，基线 `accd3be`（剪辑侧检查器模板与文字布局）。
> 另一侧 M1 的未提交改动计入行数统计，但不作为评审对象。
> 结论先行：**现在不建 `lib/`。** 真正能共用的算法只有 `text-layout` / `fig-frames` / `runtime/fit` 这几类，它们已经在 `runtime/`；再开一层 `lib/` 会变成第三套层，门禁和 import 方向都要改，收益不抵成本。

---

## 1. 尺寸与散装程度

本次统计（工作区，排除 `node_modules` / `dist`）：

| 目录 | 文件数 | 总行数 | 平均行数 |
| --- | ---: | ---: | ---: |
| `host/paint` | 79 | 8452 | 107 |
| `runtime/interpreters` | 31 | 4847 | 156 |
| `host/app` | 25 | 2190 | 88 |
| `host/app/hooks` | 13 | 852 | 66 |
| `host/cam` | 12 | 797 | 66 |
| `host/app/docks` | 7 | 754 | 108 |

**没有源码文件超过 400 行。** 当前最大的源码文件是 `host/paint/canvas/PaintCanvas.tsx` 389 行、`host/paint/PaintShell.tsx` 389 行；超过 400 的只有测试（`paint.test.tsx` 534、`inspector.test.ts` 464），而 `check-size` 本来就跳过 `tests/`。

所以“400 行门径”不是这轮散装的直接原因。真正的原因是另外两条限制和拆分习惯：

- `check-size` 同时限制单函数 80 行、单文件值导出 8 个；
- 很多文件是“一个纯函数一个文件”，例如 `paint-display.ts` 14 行、`paint-canvas-move.ts` 28 行、`paint-canvas-size.ts` 28 行、`paint-add.ts` 34 行、`usePaintIk.ts` 19 行。

小于等于 40 行的文件，`host/paint` 与 `runtime/interpreters` 合计有 25 个。它们大多不是坏代码，而是**没有归组**：同一件事的纯函数、hook、组件平铺在同一层目录里。

---

## 2. 公共面到底有多少

### 2.1 真正可共用

| 候选 | 现状 | 判断 |
| --- | --- | --- |
| `runtime/interpreters/text-layout.ts` | 本次新增；`breakText` / `layoutText` 只吃文本框、字号、测量函数，不碰 DOM | **共用**。绘画台的 text 部件和剪辑页的文字实例都该走这一份，避免“画的时候一个换行规则、排的时候另一个” |
| `runtime/interpreters/fig-frames.ts` | `framesOf` / `frameOfPart` / `pivotOf` / `cornersOf`，绘画台的骨链与剪辑页的 `pose` 都读它 | **共用**。已经在 `runtime/`，不要再抄一份到 host |
| `runtime/fit.ts` | `fit(boxes, pad)` 只做世界盒并集，`host/cam/world.ts` 的 `worldOf` 已经在用 | **共用**。镜头世界和剪辑取景都该走这一份 |

### 2.2 看起来像、其实不能合并

| 文件 | 为什么不能并 |
| --- | --- |
| `host/app/canvas/view.ts`（`applyView` / `unapplyPoint` / `zoomAt`） | 这是**编辑器视口**：人此刻怎么缩放/平移画布，不落盘、不进 frame |
| `host/cam/world.ts`（`worldOf` / `handleAt` / `resizeRect`） | 这是**片子里的镜头**：写进 clip、进基线、影响输出。两者语义相反，合并会把“看”与“拍”混成一条链 |
| `host/paint/canvas/paint-geom.ts` | 文件头自己写了“只有绘画台用它，剪辑台不 import”；它做的是素材局部 ↔ 画布像素，含骨静息角与 `unit` |
| `host/paint/canvas/paint-canvas-geom.ts` | 文件头同样写明“不是共享层”；`inBox` / `hitHandle` / `withBox` 都依赖绘画台的 `editPartOf` 预览语义 |
| `host/paint/ops/paint-color.ts` | 只解析字面量颜色给属性坞；剪辑侧的颜色来源和透明度落点还没定，先不抽 |

### 2.3 小重复，不值得开层

- `round4` 在 `runtime/round.ts`，`round1` 在 `host/paint/canvas/paint-canvas-geom.ts`。两者精度不同，合并成一个 `round(value, digits)` 只会让调用方多传一个常量，收益很小。
- `hitHandle` / `hitPoint` / `hitBone` 都是“最近点/最近角”，但容差空间不同（画布像素、素材局部、世界单位）。抽成通用命中库会迫使我们把“容差属于哪个坐标系”藏进参数，反而更容易错。

**结论：公共面不是“很多算法重复”，而是“少量纯算法 + 大量语义不同的页面代码”。** 抽 `lib/` 不会减少多少重复，只会多一层“这个函数到底属于 lib 还是 runtime”的判断。

---

## 3. 为什么不建 `lib/`

1. **层门禁只认四层**：`contract ← runtime ← writer ← host`。`tools/check-layers.mjs` 的 `LAYERS` 写死这四个；新开 `lib` 要么改门禁，要么让 `lib` 成为不受约束的第五层。
2. **host 已经能 import runtime**：纯算法放 `runtime/` 就能被绘画台和剪辑页同时用，不需要 `lib`。UI 组件放 `host/components/`，页面私有放 `host/paint` 或 `host/app`。
3. **一个 app 内“少拐弯”不等于“多一层”**：把 `text-layout` 放 `runtime/interpreters/`，调用方只多一个相对路径；再包 `lib/text/layout.ts` 只是多一次 re-export。

如果以后真出现“host 两个页面共用、但 runtime 不该知道”的东西（例如纯 UI 的拖拽手势），优先放 `host/components/` 或 `host/app/shared/`，仍然在 host 层内，不改四层方向。

---

## 4. 400 行评审：哪些该分组，哪些不该继续切

### 4.1 接近上限但不应再切

| 文件 | 行数 | 判断 |
| --- | ---: | --- |
| `host/paint/canvas/PaintCanvas.tsx` | 389 | 画布协调器：ref、事件顺序、各 hook 接线。再切会把“谁先处理 pointerdown”拆到两个文件，读的顺序成本更高 |
| `host/paint/PaintShell.tsx` | 389 | 页面壳：状态、坞、画布、快捷键的组合。它本来就是“组合根”，不是算法堆 |
| `host/paint/hooks/usePaintWeight.ts` | 352 | 归点笔刷会话：一笔的状态机在这里完整；切开会把 `WorkingStroke` 的提交时机拆散 |
| `host/paint/canvas/paint-canvas-down.ts` | 344 | 按下分支策略：归点 → 绑定 → 非骨架 → 骨架，顺序就是语义；切开后分支顺序不再一眼可见 |

这四份都接近 400，但它们是**协调器/状态机**，不是“把五个无关函数塞在一起”。继续按行数切，会得到更多跨文件跳转，而不是更清楚的责任边界。

### 4.2 该做的是“归组”，不是“再切”

`host/paint` 79 个文件平铺，建议按职责收成子目录（只移动，不改内容）：

```
host/paint/
  canvas/      PaintCanvas / PaintCanvasSurface / paint-canvas-*.ts / paint-geom / paint-points
  interact/    paint-*-down / move / rotate / scale / snap / super-pick / marquee / keys
  docks/       CreateDock / EditPointDock / PaintLayers / PaintSelectionDock / PaintWeightDock / SkeletonDocks / ViewDock / PartBox
  hooks/       usePaint*.ts / useSpacePan.ts
  state/       paint-policy* / paint-draft-stack / paint-pending / paint-scene / paint-status / paint-display
  create/      paint-add / paint-create* / paint-create-overlay / useProtoCreate / usePaintCreateSession
```

`runtime/interpreters` 同理，但**不要现在动**：另一侧 M1 正在改 `fig-part.ts` / `fig-edge-points.ts`，此时移动 `fig-*` 会把未提交改动变成冲突。等 M1 收口后再按 `fig/`、`code/`、`text/` 分组。

---

## 5. 门禁建议

- **保留** 400 行 / 80 行函数 / 8 个值导出。它们逼出了现在的切分，也让 `fig.ts` 这类大文件及时拆出了 `fig-frames` / `fig-paint`。
- **补一条人工评审口径**：拆文件必须能说出“这是哪条责任边界”；说不出来就留在原文件，用注释分段。不能为了过 8 个导出而把同一状态机切成 `xxx-a.ts` / `xxx-b.ts`。
- **测试文件继续豁免**：`check-size` 已跳过 `tests/`；`paint.test.tsx` 534 行是场景夹具多，不是产品代码。
- **不要新增自动“最小文件行数”门禁**：那会逼着人把无关小函数合并，和现在的散装问题反向。

---

## 6. 这轮已经落下的东西

- `accd3be`：`contract/inspector.ts`、`Material.inspect`、`host/app/instance-template.ts`、`runtime/interpreters/text-layout.ts`，以及两份单测（14 个用例通过）。
- 单独类型检查：`text-layout.ts` / `instance-template.ts` 及其测试通过；全量 `npm run check:types` 在本轮收口时已通过（另一侧 M1-04 提交后）。
- 下一步仍建议在剪辑侧：先把 `text` 实例接到 `text-layout` 与 `Material.inspect`，不要先动目录。目录归组等 M1 收口后单独一次提交，避免和功能改动混在一起。
