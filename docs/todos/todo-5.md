# todo-5 · B4 摄像（01-01 → 01-04，4 天）

> 正式版。草稿见 `draft-B4.md`，背景编号指向 `docs/refs/draw-facts.md`。
> 目标：**拖取景，输出变、世界不变**。这一批只做"从哪看"，不做一帧新画法。

---

## background（来自 draw 的实测）

1. **相机换算带视差层**：`z = 1 + (zoom−1)*depth`，`depth` 长在实例上（R5）。arch-3 F2 第 4 条已落成"depth 是实例属性、不进世界盒子、不进 z 序"。
2. **命中用屏幕包围盒、从上层往下找**，素材只给盒子不给判定（R9）。
3. **编辑态的"看见"与渲染的"算准"是两件事**（R6 / arch-1.7 D11）。蒙版两种态都显示，但输出图只能取 `edit:false`。

---

## 要动的文件

```
runtime/cam.ts              keys 插值（线性 + 缓动）+ fit(boxes, pad)
runtime/framing.ts          letterbox + depth 的完整换算
runtime/render.ts           接视口：world → viewport → screen，三处都用 brand 类型
contract/schema/clip.ts     cam.keys 的校验（至少 1 个 key，rect 必须合法）

host/cam/main.tsx           createRoot(<CamShell/>)
host/cam/CamShell.tsx       CanvasHost + 蒙版 overlay + 时间轴（关键帧轨）
host/cam/state.ts           cam 树
host/cam/commands.ts        cam.*（5 条）
host/cam/mask.ts            挖洞蒙版：世界铺满 + 视口处 knockout
host/cam/CamDock.tsx        数值面板：rect / 锁定比例 / 输出尺寸

host/components/widgets/KeyTrack.tsx   关键帧轨（复用 Scale.tsx）

tests/unit/{cam,fit,framing}.test.ts
tests/integration/cam-drag.test.tsx
```

---

## 数据结构形状

```ts
Clip.cam = { keys: [{ at: Secs, rect: { x, y, w, h } }] }   // 单 key = 硬切
Project.framing = { aspect: number, lock: boolean }
Project.output  = { w: number, h: number }
Project.background?: string                                  // 越界时露出的世界底色

// 换算（三处都 brand）
world → viewport(=cam.rect) → screen(=output 内 letterbox 后的矩形)
depth 只在最后一步乘：z = 1 + (zoom − 1) * depth
```

`fit(boxes, pad)` 的 `pad` 是**世界单位**（arch-3 F3-3），返回世界矩形，不写盘。

---

## 验收怎么跑

```bash
npx vitest run tests/unit tests/integration/cam-drag.test.tsx
npm run probe
```

1. **世界不动**：同一 t，拖视口前后，`frameAt(t).instances[*].box` 逐个 deep equal；
2. **输出会变**：同一 t，拖视口前后，`callHash` 不同；
3. **fit 稳定**：同一输入两次 `fit` 结果相等，且 `pad` 翻倍时矩形按世界单位外扩；
4. **锁定生效**：`lock:true` 时拖角只等比缩放，宽高比误差 < 1e-6；
5. **越界**：视口部分出世界，输出里露 `background` 色而不是白。

---

## 排期内节点

| 段 | 天 | 到什么 | 段末一条命令 |
|---|---|---|---|
| 前置 | 1 | 核 `CanvasHost` 有没有绑死绘画区的 state；读 R5/R9 原文；假设表填完 | — |
| a 换算 | 0.5 | `framing` 的单 key 换算 + letterbox，无界面 | `npx vitest run tests/unit/framing` |
| b 蒙版与命令 | 0.5 | `mask` 挖洞 + `CamShell` + `cam.keys` 插值 + `cam.*` 落盘 | `npm run probe` |
| c fit | 0.5 | `fit(boxes, pad)` + 锁定比例 + 越界露底色 | `npx vitest run tests/unit/fit` |
| 反思 | 1.5 | 五条验收；五问逐条答 | — |

> 估算约 800 行。a 段是纯函数、不碰 DOM，**可以提前到 B3 中段做**（T5 段级唯一允许的提前）。b 段若蒙版到 D2 结束还不能拖，砍"锁定比例"（`lock` 恒 false，靠数值面板输宽高比）。

---

## 风险

1. **`cam.state` 与 `timeline.state` 互相读。** 一旦摄像区 import 了绘画区的选中态，arch-5 I2 第 5 条就破了，可拆性测试当场红。
2. **letterbox 归输出，视口只管取景。** 混成一个量就会出现"改分辨率把取景改了"。
3. **屏幕空间效果必须显式声明**，否则推镜时暗角会跟着缩放，露出世界边缘。

---

## 待确定点

| 事项 | 建议 | 死线 |
|---|---|---|
| `cam.keys` 少于 2 个时要不要走插值代码 | 不要，直接返回唯一 key（少一条分支，少一种边界） | D1 |
| 蒙版画在 overlay canvas 还是 DOM 四块 div | overlay canvas（与世界同一套变换，不用同步四个 div 的位置） | D2 |
| 多 key 插值用线性还是 smoothstep | 线性 + 参数化缓动名，不引曲线编辑器 | D3 |

---

## 已知坑

1. **`fit` 的 pad 用世界单位。** 按输出比例算，同一 fit 在 1600×900 与 1280×720 下留白不同，等于"换输出就变构图"。
2. **越界露底色，但底色必须是世界的一部分**（`project.background`），不是"没画到的地方"，否则视口一动边缘露白。
3. **输出图只能取 `edit:false`。** 蒙版在编辑态显示是为了操作，不是为了出片。
4. **视口关键帧不需要贝塞尔。** 线性 + 缓动够用；曲线属编辑器功能，T7 明确不做。

---

## 阶段一 · 前置分析（D1 半天）

**结论（2026-12-11，B3 收工后立刻做）**

1. **`island.ts` 可以直接复用，不用改**。它只吃 `{container, width, height, stage, raster?}`，不读 store、不碰 React（b 段定的纪律），`CamShell` 挂它一块就够。但**视口手柄需要第二块 canvas 或 DOM 层**：island 只画帧，不画"可以拖的框"。倾向 DOM 四个手柄（`div`），因为手柄要 pointer 事件、要好命中，画在 canvas 上等于自己再实现一遍命中。
2. **换算链已经有一半，缺三样**。`runtime/framing.ts` 的 `layoutOf`（letterbox，一个 `scale`）+ `toScreen`（世界盒 → 画布盒）就是"单 key 的完整换算"；缺 **`depth`**（R5 的视差）与 **`fit(boxes, pad)`**（还没写）。另一处要收：`render.ts` 有 **三处**直接读 `clip.cam.keys[0]`（`layoutFor`、`render` 里取 `camRect`、`screenBoxOf`），B4a 必须收敛成 `camAt(clip, local)` 一个出口——三处各读一次，插值一进来就会漂。
3. **`callHash` 现在**不**含视口（这是本批最要紧的发现）**。`frameAt` 的 hash 只覆盖实例 args（世界盒、alpha、z……），`layoutFor` 的结果完全不进 hash。于是 todo-5 验收第 2 条"拖视口 → `callHash` 不同"按现状**永远不成立**，而它恰恰是"输出会变"的唯一自动判据。B4a 必须先把这个红点立起来：hash 要么扩成 `cam + instances` 的联合，要么再加一个 `camHash`，两条都要能被"确定性重放"用上（现在的重放只比 `callHash`）。
4. **schema 只差顺序**。`CamTrackSchema` 已有 `keys.min(1)`，`BoxSchema` 管住了 `w/h > 0`；**没有校验 `at` 升序**。插值必须先排序，但"静默排序"会让文件里的书写顺序与求值顺序不一致（改一个字就跳帧）。加载期拒绝降序、比排序更省事。

| 要确认的 | 去哪看 |
|---|---|
| B3 的 `CanvasHost` 能不能被摄像区复用而不带绘画区状态 | 已查：`host/app/canvas/island.ts` 只要 stage + 尺寸，不 import store |
| 参照处照抄还是改进 | `refs/draw-facts.md` R5（`z = 1 + (zoom−1)*depth`，照抄）、R9（屏幕包围盒命中，只用于拖视口手柄）、R6（`edit:false` 才出片） |
| 换算链有没有第三处 | 已查：`render.ts` 三处读 `keys[0]`（结论 2）；`framing.ts` 一处 |

**本批待验假设**

1. [已推翻 2026-12-11] 蒙版用 `globalCompositeOperation='destination-out'` 比四个 div 省——**不用合成模式**：世界与视口都是矩形，差集就是**四个矩形**，`raster.fillRect` 四次即可；`destination-out` 要多一层 canvas + 绘制顺序纪律，happy-dom 还测不了。改成纯函数 `maskRects(world, view): Box[4]`，单测直接比四个数。
2. [验法已改] letterbox 后 `callHash` 仍跨机可比——**前半对、后半错**：hash 本来就不含 `output`（所以跨机可比），但它也**不含 cam**，推镜在 hash 上是隐形的。验法：①同 t 同片两份 stage → hash 相等；②改 `project.output` → hash 不变（证明与屏幕无关）；③改 `cam.keys` → **B4a 之后必须变**（现在是"不变"，正是那个红点）。
3. [已验 · B4d] `depth` 只在最后一步乘、与 z 序不冲突——`parallaxCam` 单测两端（0/1）+ 中间线性；`parallax.test` 断言"同 t 只改 depth → `view.box` 逐个相等、`callHash` 必变"，且 `render` 同帧出现两套 `translate/scale` 并配合两张实测图（`b4d-depth-t26.png` 卡片不动 / `b4d-depthoff-t26.png` 卡片全跟）。**注**：实现用取景插值，不是 R5 的 `z = 1 + (zoom−1)*depth`；两端与 R5 等价，理由写在 `framing.ts` 的文件头。
4. [未验] 单 key 直接返回、不进插值——验法：`camAt` 单 key 时返回同一个 rect 引用（`toBe`）；多 key 在相邻 `at` 之间线性插值 + 端点严格等于 key（`at` 落在 key 上时 `toEqual`）。

---

## 阶段二 · 施工记录

| 日期 | 动了什么 | 与预期不符的 | 当场处置 |
|---|---|---|---|
| 12-11 | a 段：`camAt` 单出口、`CamTrackSchema` 加 `at` 严格递增、`frameHashOf(cam, calls)`、`render` 三处 `keys[0]` 收敛、`buildStage` 允许多 key；`probe --shot` | 两条断言我自己算错（t=1.5 的 scale 是 4/3 不是 1.5；屏幕盒 240/340 不是 −920/20） | 改断言，**不是改实现**；撞红两次（hash 不吃 cam / schema 不校验顺序）后提交 `e966ac9` |
| 12-11 | b 段：`maskRects` 四块、`fit(boxes,pad)`、`render` 加 `cam` 覆盖、`host/cam` 整页（WorldView/CamDock/KeyTrack/commit/useEditCam）、`probe IS_CAM` | 首张截图里"框外压暗"看不出来（留白 5% + 蒙版 0.72 在深色底上只差 8/255）；`worldOf` 的 pad 与 world 互为输入 | 留白改 0.2、蒙版改 0.78（口径留旧值）；pad 按并集自身尺寸算，不做第二次 `worldOf`；撞红两次后提交 |
| 12-11 | c 段：`render` 先铺整块工程底色、`resizeRect` 第 4 参换 `ResizeOpts {min?,aspect?}`、`CamShell` 从 `project.framing.lock` 给不给 `aspect` | 我自己算错一条断言（拖 se 角时锚点是左上，不是对角） | 改断言；撞红一次（aspect 分支改 `if (false)`）后提交 `b3c1dbd` |
| 12-11 | **d 补段（段表未列）**：`appear.params.depth`（0..1，默认 1）→ `InstanceState.depth` → `InstanceView.depth` → draw args；`parallaxCam` 取景插值；`render` 逐实例 `save/translate/scale`；`screenBoxOf` 第 5 参 + `island.hit` 传 depth | ① `verbs.test` 的"schema 没有表外数值字段"红了（depth 是单值、不在 `SEED_PAIRS`）；② `fig/code-engine/ledger/demo` 里手写的 View 夹具全部缺 `depth` | ① 把 `depth` 记进 known 并注明由 `applyAppear` 直接读；② 三个 helper 各补一处 `depth: 1`；撞红一次（`pCam = camRect` + `state.depth = 1`）红了 3 条，正好是"读 params / 进 hash / 逐实例取景"三条 |

---

## 阶段三 · 收工反思（D3-D4，五问逐条答）

1. **夹具冒充逻辑**："世界不动"这条验收的实例盒子是不是手抄的常量，而不是前一帧的真实输出？
2. **兼容层在长**（应为 0；摄像区若 import 了绘画区的选中态，I2 第 5 条当场破）：
3. **散弹式修改**：改输出尺寸要动几处？
4. **超 500 行还在加**：`framing.ts` 与 `CamDock.tsx` 各多长？
5. **作废的假设**：
