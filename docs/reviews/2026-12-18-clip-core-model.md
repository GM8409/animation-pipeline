# 2026-12-18 剪辑区核心数据模型（最小版）

> **历史设计记录 + 核心模型语义说明**：本文 §3–§4 的关键帧/存在/求值语义仍是现行模型的基础，但文中“不包含文字、卡片、镜头、转场、程序化素材”等范围限制只描述当日最小落地版本；**当前完整实现、新增字段、界面交互、拍点/循环拍点与 PPT 导出见 [`docs/clip-area.md`](../clip-area.md)**。

> 状态（2026-12-18 当日）：本轮只落**核心数据模型 + 求值 + 纯编辑操作**，不动旧 `ClipSchema` 与界面。
> 目标：先把“实例 = 存在 + 关键帧姿态”做到自洽；文字、程序化素材、摄像机、分组、跨段 carry、
> 素材私有动作先全部隔离在外，下一轮再往上挂。

## 1. 现在模型的问题

1. **实例不是实体，只是 behaviors 里同 id 的一堆行**。实例出生依赖 `appear`，存在区间、渐入、视差、
   原始位置、原型绑定全挤在 `appear.params` 一个对象里。
2. **动作的层级混在一起**。`move` / `pose:<骨>` 是基础变换与骨姿态，`type` / `morph` / `emphasize` /
   `derive` / `point` 是素材或程序化能力；字幕又是 `channels` 里的 `text` 块。它们共用一个 `behaviors`
   平铺列表，却被不同求值分支以不同规则解释。
3. **基础变换没有统一模型**。平移只有 `appear.x/y` 与 `move`，旋转/缩放没有动画通道；`pose:<骨>` 是
   带 `at/dur` 的动作块而不是姿态轨道。基础变换与骨变换无法各自错峰、同时过渡。
4. **时间口径割裂**。动作块存 clip 绝对 `at/dur`，关键帧没有“相对存在起点”的概念；存在块搬动/裁剪时
   要额外维护内部动作的越界与裁切。
5. **兼容包袱挤在核心形状里**。`lifecycle: 2`、`vanish`、旧 `opacity`、carry、同刻冲突检测等让
   “最基础的时间与姿态关系”被迁移逻辑淹没。

## 2. 本轮的最小范围

只建模一个片段里最基础的对象关系：

```
ClipCore
├── id
├── duration
├── exit                  // cut | fade(dur)
└── instances[]
    ├── id
    ├── proto
    ├── existence         // clip 内绝对时间：at / dur / enter? / exit?
    ├── placement         // 出生布局：x / y / rot / scale（缺省姿态）
    └── motion?           // 关键帧轨道
        ├── base          // x / y / rot / scale 四条独立数值轨道
        └── bones         // 骨 id → 角度增量（度）轨道
```

范围外（本轮不建模、不兼容）：`channels`（cam / text）、groups、entry/carry、素材私有动作与能力表、
程序化原型参数、旧 `behaviors` 迁移。

## 3. 关键帧形状与语义

- **底层按通道存，界面可聚合成整体菱形**：每个通道是一条按 `t` 严格递增的关键帧数组；
  同一局部时刻上的多条通道关键帧在界面上合成一个菱形（由编辑层聚合，数据层仍各自独立）。
- **时间是存在内局部秒**：`t ∈ [0, existence.dur]`，相对 `existence.at` 计。拖存在块整体移动时，
  关键帧不需要改 `t`。
- **单帧字段**：`{ t, v, ease? }`。`ease` 写在段起点那帧上，作用于到下一帧的过渡：
  - `linear`（缺省）：线性；
  - `inOut`：smoothstep；
  - `hold`：保持起点值到下一帧（定格 / 逐帧感）。
- **轨道外插**：第一帧之前保持第一帧，最后一帧之后保持最后一帧；整条轨道不存在时回落到
  `placement`（基础变换）或 `0`（骨）。
- **基础变换与骨姿态互不读取对方数值**：求值输出两份独立读数 `base` 与 `pose`，由渲染层按固定顺序
  合成（世界矩阵 = 基础变换矩阵 × 骨姿态矩阵）。基础变换只写根节点，骨轨道只写局部增量角。
- **渐入/渐出只改 alpha**：`enter` 默认 0→1，`exit` 默认从当前 alpha→0；与姿态采样互不干扰。
  渐出落到 0 的那一帧不再返回实例；`enter/exit.dur` 不能超过存在时长。

示例：

```json
{
  "id": "intro",
  "duration": 6,
  "exit": { "kind": "fade", "dur": 0.3 },
  "instances": [
    {
      "id": "card",
      "proto": "card",
      "existence": { "at": 1, "dur": 4, "enter": { "dur": 0.5 }, "exit": { "dur": 0.5 } },
      "placement": { "x": 100, "y": 200, "rot": 0, "scale": 1 },
      "motion": {
        "base": {
          "x": [{ "t": 0, "v": 100 }, { "t": 2, "v": 300, "ease": "inOut" }],
          "rot": [{ "t": 2, "v": 30 }],
          "scale": [{ "t": 2, "v": 1.2 }]
        },
        "bones": {
          "arm": [{ "t": 0, "v": 0 }, { "t": 1.5, "v": 45 }]
        }
      }
    }
  ]
}
```

## 4. 编辑语义（纯函数）

- `writeCorePoseKey(clip, id, localT, pose, ease?)`：在局部时刻写整体关键帧；同一时刻已有帧则更新值
  （不传 `ease` 保留原值）；只写快照里给出的通道。
- `moveCorePoseKey(clip, id, fromT, toT)`：把该时刻的整体关键帧挪到新时刻；不改值；
  必须落在 `[0, dur]` 且不能越过/碰到相邻关键帧（中间帧拖动会同时改变左右两段时长）。
- `removeCorePoseKey(clip, id, t)`：删掉该时刻所有通道的关键帧；空轨道与空 `motion` 自动清掉。
- `patchCoreExistence(clip, id, {at?, dur?})`：只改 `at` 等于整体平移存在块，关键帧原样跟随；
  缩短 `dur` 若会把关键帧挤出区间则**拒绝**（不静默删数据），渐入/渐出也不能长过新寿命。

## 5. 落地文件

| 文件 | 职责 |
|---|---|
| `contract/schema/clip-core.ts` | `ClipCoreSchema` / `ClipInstanceSchema` / 关键帧与存在 schema 及边界校验 |
| `contract/core-motion.ts` | 只读换算：整体菱形时间并集 `coreKeyTimes`、最晚关键帧 `coreMaxKeyTime` |
| `runtime/core-eval.ts` | 纯函数求值：`sampleTrack` / `evaluateCoreInstance` / `evaluateClipCore` |
| `host/app/core-edit.ts` | 纯编辑操作：写 / 拖 / 删关键帧、改存在区间（抛 `CoreEditError`） |
| `tests/schema/clip-core.test.ts` | schema 合法/非法边界 |
| `tests/unit/core-eval.test.ts` | 存在 gate、插值、错峰、同时过渡、渐入渐出 |
| `tests/host/core-edit.test.ts` | 关键帧写入/拖动/删除与存在区间约束 |

**2026-12-20 补记（已接入）**：旧 `ClipSchema`、旧求值路径与旧剪辑区 UI 已由 `ClipCore` 接管；文字框、卡片、镜头轨、入口转场、程序化素材实例参数、字幕、拍点/循环拍点、成片与 PPT 单 HTML 导出均已接入（文件职责与现行行为见 [`docs/clip-area.md`](../clip-area.md)）。本模块仍是核心数据真源；旧的 `move`/`pose:*` 动作已改为通道关键帧，`type`/`morph` 等能力走独立层。

## 6. 补记（同日 · 片段级参数与边界校验）

- **渐入 + 渐出不能重叠**：`enter.dur + exit.dur ≤ existence.dur`；schema 与
  `patchCoreFade` / `patchCoreExistence` 同口径拒绝（"还没淡入完就开始淡出"）。
- **存在时长下界** `MIN_DUR = 0.1s`：定义在 `host/app/core-edit.ts`，时间轴拖拽与属性面板共用；
  比它更短的 `dur` 在 `patchCoreExistence` 里直接拒。
- **片段级编辑**：`patchClipDuration(clip, duration)`（缩短不能截断任何实例，也不能短过出口渐出）、
  `patchClipExit(clip, {kind:'cut'} | {kind:'fade', dur})`（渐出 > 0 且 ≤ 片段时长）。
- **工程级输出**：`project.output {w,h}` 与可选 `project.fps`（缺省 `DEFAULT_FPS = 30`，`init` 模板写 30）。
  剪辑区右侧面板在未选中实例时显示「片段属性」（片段时长 / 出口 + 画幅 / fps），
  工程级改动走 `commitProject` 写回 `project.json`，新 hash 回传 `sceneStore.hashes`。

## 7. 补记（同日 · 关键帧手感：选中、ease、吸附与拒绝）

- **选中关键帧**：`ClipShell` 新增 `selectedKey`（相对选中实例出生时刻的局部秒，`null` = 没选）；
  点时间轴 ♦ 或面板里的时间胶囊都会选中它并把播放头放到 `at + t`（胶囊原先只 seek，现在一并选中）；
  换实例 / 点空白 / 删帧 / 重读后若该时刻不存在则自动清掉。选中的 ♦ 高亮（`.clip-tl-key.on`）。
- **这一刻写了什么**：`contract/core-motion.ts` 新增 `coreKeyChannels(instance, t)`（只列在该时刻
  真正有关键帧的通道：base 按 x→y→rot→scale、骨按 id 字典序，ease 缺省归一为 `linear`）与
  `coreEasesAt(instance, t)`（同刻 ease 集合，混合时长度 > 1）。面板在「关键帧」区显示只读读数，
  改值仍走上面的姿态输入（= 在播放头写关键帧）。
- **ease 上 UI**：`core-edit.ts` 新增 `setCoreKeyEase(clip, id, localT, ease)`——同一时刻所有通道的
  关键帧一起改；`linear` 是缺省值，写 linear 即删除 `ease` 字段；该时刻没有关键帧则抛
  `CoreEditError`。面板下拉：线性 / 缓入缓出 / 保持（定格）；聚合最后一帧禁用并说明「后面没有过渡段」；
  各通道不一致时显示「混合」。ease 写在段起点那一帧上，作用于到下一帧的过渡。
- **时间轴拖拽纯运算**抽到 `host/clip/clip-drag.ts`：`dragExistenceMove` / `dragExistenceLeft`
  （右端钉住、dur 随动）/ `dragExistenceRight`（夹在 `[MIN_DUR, duration - at]`）/ `dragKeyTarget`
  （位移 → 夹在 `[0, dur]` → 吸附）/ `dragKeyTo`（走 `moveCorePoseKey`）。`ClipTimeline` 只算 `dt`。
- **拖 ♦ 的吸附**：`KEY_SNAP_PX = 6`（按像素，缩放后口径一致），候选 = 块两端 `0 / dur` +
  `tickStepFor(pps)` 的标尺刻度落进块内的局部时刻。**不**把别的关键帧当吸附目标：同刻只能有一个
  聚合帧，吸上去必然撞帧被拒（`moveCorePoseKey` 抛「不能越过下一个关键帧」），拒绝原因就地显示在
  时间轴栏的提示里（`.clip-tl-hint.warn`，松手清掉），数据保住上一个合法状态。
- **测试**：`tests/host/clip-drag.test.ts`（拖块身夹取、左缘右端钉住、右缘夹取 / 撞关键帧 / 撞渐入拒绝、
  吸附候选与半径、`dragKeyTo` 撞前后帧）；`tests/host/core-edit.test.ts` 追加 `setCoreKeyEase`；
  `tests/unit/core-motion.test.ts` 覆盖 `coreKeyChannels` / `coreEasesAt`。