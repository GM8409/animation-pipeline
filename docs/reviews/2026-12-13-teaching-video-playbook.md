# 教学片制作要点册：player 现状 → 剪辑区基线能力

> **历史参考（2026-12-13）**：本文对照的是旧 `anim/player` 与剪辑区早期规划，不是当前剪辑区能力清单。现行数据模型、时间轴、拍点/循环拍点、成片与 PPT 导出见 [`docs/clip-area.md`](../clip-area.md)；教学片制作口径见用户技能 `anpp-video-craft`。

> 目的：把 `anim/player/docs` 里反复出现的教学片手法收成一册，再对照 `player` 代码现状，判断哪些是剪辑区的**基线能力**、哪些只是某部片子的画法。
> 基线：`animation-pipeline@900a20a`；`player` 代码读于 2026-12-13。
> 注意：`player/content` 当前只有 `index.json`，没有可复现的片子；下面的“现状”来自 `player` 代码与 `player/docs`，不是从某部片子的运行画面反推的。

---

## 0. 判定口径

### 0.1 什么算“反复提起”

不是某篇文档写了一句就进册。至少满足一条：

- 在 `叙事与注意力.md` / `视觉重点.md` / `标注层.md` / `实例.md` / `片子结构.md` 里出现 ≥2 次；
- 在多个场景（代码端、内存图、并置卡）都需要同一套设施；
- 换一部教学片仍然要重写一遍，说明它不是画法，是基础设施。

### 0.2 什么算“基础设施”

一个能力要同时有：

1. **数据形状**：能写进 clip / project，而不是只活在某个 `code.js` 的函数里；
2. **求值入口**：时间 t 一到就能算出状态；
3. **渲染面**：画布知道怎么画，且不依赖某份素材的内部结构；
4. **编辑面**：剪辑页能看见、能改、能撤销；
5. **验收**：能用截图 / hash / 单测证明它没漂。

只有画法、没有数据形状的，留在素材或一次性预设里，不升基础设施。

---

## 1. player 现状：代码有什么，文档说什么

### 1.1 代码真值

| 设施 | 位置 | 现状 |
| --- | --- | --- |
| 相机 | `player/insts/cam.js` | 关键帧 `{t, cx, cy, s}`；位置 smoothstep、缩放对数插值；`camBox` 算当前视口世界矩形；`camRect` 世界矩形换屏幕矩形。相机不在 `film.schema.json` 里，由 `code.js` 手写。 |
| 实例层 | `player/instances.js` | `reg / box / hit / scope / morph / band / sock / focus / veil / derive` 都在；`morph` 是同一实例两形状插值；`derive` 是“父格子长出子实例”，即 1 个变多个。 |
| 笔法 | `player/insts/gfx.js` | `ring`（圈/描边）、`spotlight`（矩形挖洞压暗）、`ghostValue`（旧值灰卡）、`pulseK`（呼吸）。 |
| 讲解件 | `player/insts/parts.js` | `focusBar`、`drawNotes`、`drawVerdictRow`、`beatW / paneA`（按拍子控制左右面板明暗）。 |
| 转场/字幕 | `player/web/screen.js`、`web/film.js` | `cut / fade` 两种转场，`FADE = 0.55`；字幕是 clip 的 `subs` 数组，DOM 层按时间取一句。 |
| 入场/退场 | `player/runtime/stocks/stage.js` | `ST.viewAt` 只做 `ENTER = 0.4` 的淡入；`ST.EXIT = 0.3` 声明了但没有任何地方读，退场是死常量。 |
| 音频 | `player/web/screen.js` | 音频不参与时间求值，只跟 `s.time` 走；漂移超过 0.25s 强行拉回。 |
| 数据契约 | `contract/film.schema.json` | 有 `transition: cut/fade`、`subs`、`enter` 枚举；没有 `cam`、没有 `focus`、没有 `exit`。 |
| 验证 | `player/tests` | `test_render_parity` 逐调用比对；`test_pixel_parity` / 截图 MD5 做画面基线；`stage.js` 还有 `pick` 探针。 |

### 1.2 文档承诺 vs 代码

| 文档里的设施 | 代码里有没有 | 说明 |
| --- | --- | --- |
| `curtain` 开窗（只露一块，四边遮） | **没有** | `screen.js` 里的 `curtain` 是“幕布合拢”，不是开窗；`grep` 不到叙事文档说的那个开窗函数。 |
| `hold` 呼吸拍 | **没有独立函数** | 现在靠“这一段什么都不写 + 光标闪”手工实现；没有 `hold(t, dur)` 设施。 |
| `callout` 右上角提示 | **没有独立函数** | 只有 `drawHud` / `drawNotes` 这类容器与注脚，不是“一句话提示”的统一件。 |
| `spotlight` / `ring` / `ghostValue` | **有** | `gfx.js` 已实现；但都是笔法，不是实例级数据。 |
| `focus` / `veil` | **有** | `instances.js` 已实现；场景未切换，仍靠手写压暗。 |
| `morph` / `band` / `sock` | **有** | `instances.js` 已实现；`band` 解决跨 clip 的实例运动，`sock` 只到实例级，骨级仍缺。 |
| `derive` 1 个变多个 | **有（旧 player）** | 和 `animation-pipeline` 里的 `derive` 不是同一件事：新管线 `derive` 是“把一根骨的当前角度派给另一根”，属 structure 组。 |
| `enter/exit` 逐实例时长 | **半有** | `enter` 只做淡入；`exit` 是死常量；没有“出现前/入场中/停留/退场中/已消失”五段求值。 |
| 相机缩放/推拉摇 | **有（手写）** | `camAt` 支持 `cx/cy/s` 关键帧；但没有相机轨道契约，不能像 clip 一样编辑、校验、撤销。 |

**一句话：player 的强项是“实例 + 标注 + 相机”三套运行时设施；弱项是“这些设施大多没有进数据契约”，所以只能由 `code.js` 手写，不能直接变成剪辑页的编辑面。**

---

## 2. 反复出现的教学片要点

| # | 要点 | 反复证据 | player 现状 | 新管线里的抽象 | 剪辑区基线？ |
| --- | --- | --- | --- | --- | --- |
| 1 | **镜头推拉摇**：`{t, cx, cy, s}` 关键帧；位置 smoothstep、缩放对数插值 | `叙事与注意力` §8、`视觉重点` “镜头：动一段，站一段”、`insts/cam.js` | 有手写实现 | `Clip.cam.keys[{at, rect}]`；rect 大小即缩放，但没有中心/对数语义的显式字段 | **是**：相机关键帧 + 缩放/平移/保持 |
| 2 | **动一段，站一段**：一次位移 1.3–2.4s，动完静止 ≥2s | `视觉重点` 镜头节、`叙事与注意力` 五拍 | 只能靠作者写 key 的间隔 | `Behavior.at/dur` 能表达；缺“镜头运动 vs 静止”的校验/辅助 | **是**：时间轴要能看见“运动段”和“静止段” |
| 3 | **构图：内容包围盒吃满画面**；内容变多就退镜，不重排 | `视觉重点` 构图节、`camBox` | `camBox` 可算视口；退镜靠手写 | `cam` + 实例盒；缺“按内容盒 fit 镜头”的编辑命令 | **是**：`fit to content` / `fit to camera` |
| 4 | **一帧一动、一亮、一句** | `视觉重点` 三条硬指标、`叙事与注意力` 硬规则 | 没有运行时约束，靠作者自律 | `emphasize` 只写 focus；缺“同时几处在动”的检查 | **是（校验）**：不是渲染功能，是时间轴/检查器告警 |
| 5 | **压暗 / spotlight / focus**：压暗非重点，保留对照 | `视觉重点` “压暗优于清场”、`叙事与注意力` spotlight、`标注层` focus/veil | `gfx.spotlight`、`AN.focus/veil` 都有 | `emphasize` 写 `focus`，但**画面暂无表现**（B2 只进账本与 hash） | **是**：attention 视觉层（veil/spotlight） |
| 6 | **圈 / 描边 / 呼吸高亮**：同目标 10s 内不重圈，红/琥珀限量 | `叙事与注意力` ring、`视觉重点` 高亮限量 | `gfx.ring` + `pulseK` | 没有；`point` 只进账本，没有 relation 渲染面 | **是**：实例级高亮/圈注 overlay |
| 7 | **呼吸拍 hold**：2.5–4s 静止，只留光标/扫描线 | `叙事与注意力` hold、`视觉重点` “动完必须站住” | 没有独立设施，手工静止 | 没有；可用空 behavior 表达，但没有语义 | **是（时间轴标记）**：不是视觉对象，是拍点/停顿段 |
| 8 | **旧值对照 / 结论 / 提示**：`ghostValue`、`verdict`、`callout` | `叙事与注意力` 5/6/7、`视觉重点` 就近标注 | `ghostValue`、`drawVerdict` 有；`callout` 无 | 没有；`point` 只有 target，没有文字/样式 | **是**：通用标注件，不要每部片子重写 |
| 9 | **开窗 / 整块滑入**：只改变“看到多少”，不裁半块 | `叙事与注意力` curtain、`视觉重点` 位移入场 | 文档有 `curtain`，代码没有开窗 | 没有；需要 screen-space mask/reveal | **是**：clip 级遮罩/开窗效果 |
| 10 | **同一实例形变 morph**：一行代码张开成一张表 | `实例` §5、`标注层` §7、`视觉重点` 代码→图 | `AN.morph` 已实现 | `morph` 只收 w/h；fig 原型画面不变 | **是**：shape 组；但要注意 fig 的 measure 不吃实例尺寸 |
| 11 | **一个变多个 derive**：1 行变 1 表 + 3 格，数量变化不插值 | `实例` §8.4、`标注层` §8.4 | 旧 player `AN.derive` 有 | 新管线 `derive` 是骨角度派生，**同名不同义** | **是，但必须先改名/分区** |
| 12 | **时间带 / 跨 clip 连续**：同一实例跨段继续动，不两段各自对齐 | `实例` §8.1、`标注层` §8.1、`视觉重点` 跨幕 | `AN.band` 有；旧 player 的 carry 不完整 | `Clip.entry` 有 carry；缺实例自带时间带 | **是**：跨段连续性 |
| 13 | **分幕不等于换场**：默认硬切，fade 只做例外 | `视觉重点` 分幕节、`片子结构` transition | `cut/fade` 有；`FADE=0.55` | `Seam` 有 cut/fade | **是**：转场 + 跨幕首尾帧对齐检查 |
| 14 | **字幕 / 拍点 / 音频同步**：字幕与画面同刻，音频不是第二时钟 | `叙事与注意力` 硬规则 8、`README` 音频节 | `subs` + `audio` 有；拍点靠 `beats` | `Project.beats` 有；字幕/音频可做成 `caption` / `audio` 实例，不必是 `Clip.subs` / `Clip.audio` 数组 | **是**：caption/audio 实例 + 拍点 |
| 15 | **深度 / 视差 / z 序**：depth 只影响 world→screen，不进世界盒 | `实例` §7 四层坐标、R5 | `depth` / `front` 有 | `InstanceView.depth` 有，`render` 已按实例算 `parallaxCam` | **部分**：数据有，编辑面没有 |
| 16 | **入场/退场**：逐实例类型 + 时长；入场只动缩放/位移/透明度 | `实例` §2–§5 | `enter` 只有淡入；`exit` 死常量 | `appear` 有 opacity；没有 exit/vanish 求值 | **是**：实例生命周期 |
| 17 | **屏幕空间 vs 世界空间**：`spotlight`/`veil` 必须在屏幕坐标，`link`/`hi` 在世界坐标 | `标注层` §6、§9 | `camRect` / `box(space)` 有 | `World/Screen` 品牌类型有；缺 overlay 层 | **是**：overlay 坐标系契约 |
| 18 | **安全区 / 字号随镜头**：顶部 110px HUD、底部 120px 字幕带；框大字大 | `视觉重点` 构图节、§8.1 | `camBox(padTop,padBot)` 有 | 没有安全区字段 | **是**：画布参考线 + 字号检查 |

---

## 3. 上一版剪辑区汇报说漏了什么

上一版只报了“舞台 / 取景 / 时间轴 / 素材实例 / 检查器 / 播放导出 / 相机关键帧”。按 player 的现状，至少漏了下面六组基线。

### 3.1 相机不只是“一个洞”

- **缩放/推拉**：`rect` 大小只是结果；作者要能直接改“镜头拉近/拉远”，并看到 `s` 的对数插值。
- **中心/平移**：`cx/cy` 是镜头看哪，不是实例挪哪；拖洞和拖世界必须分开。
- **运动段/静止段**：1.3–2.4s 动完、≥2s 站住；时间轴要能把“镜头运动”当一段看，而不是散 key。
- **fit 内容/ fit 取景**：内容变多时退镜，不是重排实例；要有“按内容包围盒算镜头”的命令。
- **安全区**：HUD / 字幕带 / 输出比例；`camBox` 已有 padTop/padBot 的先例。

### 3.2 实例不只是“摆位”

- **scale / rotate / alpha**：现在只说了拖动；`morph` 只有 w/h，`rot` 在新管线里没有入口。
- **depth / z 序**：depth 进视差，z 进遮挡；两者都不是“改位置”。
- **enter / exit**：逐实例的入场/退场类型和时长；不是全局淡入。
- **time band**：实例自己的运动带，跨 clip 连续；不是每段重写 key。
- **carry**：上一段留下的实例，下一段首帧同位置、同状态。

### 3.3 注意力是独立一层

- **focus / emphasize**：`emphasize` 已有数据，但画面没表现；要么补 `veil/spotlight`，要么别在剪辑页暴露。
- **dim / veil / spotlight**：压暗优于清场；遮罩在屏幕空间，不能跟着镜头缩放。
- **ring / pulse**：实例级高亮，同目标 10s 不重圈；需要 overlay 记 id，不是手写坐标。

### 3.4 标注是独立一层

- **link / socket / point**：线从实例的哪条边、哪个比例出去；`point` 现在只进账本，没有渲染面。
- **callout / verdict / ghost value**：一句提示、结论、旧值对照；都要能贴实例、跟着实例走。
- **就近原则**：结论贴着被判的对象，不另开侧栏；标注位置是几何结论，不是手写坐标。

### 3.5 开窗/遮罩是独立一层

- **curtain/open window**：只露一块，四边用底色盖住；不是裁半块。
- **整块滑入**：位移 + 轻微透明度，不是 `clip` 裁切。
- **遮罩层级**：内容之上、字幕之下；字幕永远不被遮。

### 3.6 叙事时间不只是“clip 时长”

- **beats / hold**：拍点、呼吸段、问句停顿；`Project.beats` 有数据，剪辑页没有编辑面。
- **caption 实例**：一句字幕一个实例，用 `appear / vanish` 管生命周期；不需要 `Clip.subs` 数组。字幕与画面同刻，靠的是同一个时间轴，不是两条数据。
- **audio 实例**：一条音轨或一个音效一个实例，用 `appear / vanish` 管起止，用 gain 行为管淡入淡出；不参与画面 hash。
- **transition**：默认硬切；fade 只做例外；跨幕首尾帧要对齐。
- **one motion / one bright / one sentence**：这不是渲染能力，是检查器/时间轴的告警规则，但属于基线体验。

---

## 4. 这些能力落到哪个抽象

### 4.1 已有抽象，直接扩

| 抽象 | 现在 | 要补 |
| --- | --- | --- |
| `Clip` | `duration / entry / exit / cam / behaviors / groups` | 不再加 `subs` / `audio` / `annotation` 数组；这些由 behaviors 创建的非舞台实例承载 |
| `Behavior` | `bid / id / action / at / dur / params` | `rotate`、`scale`（或统一 `transform`）、`vanish`、`audio.gain`；`hold` 不一定要 behavior |
| `CamTrack` | `keys[{at, rect}]` | 编辑面：缩放/平移/保持、fit content、安全区；显式 `s` 或从 rect 推 |
| `InstanceView` | `at / box / alpha / focus / depth / z / structure / content` | `channel`、`scale/rotation`、`visible/exit`、`timeBand`；非舞台实例不套 `box` |
| `Seam` | `cut / fade(dur)` | 跨幕对齐检查；更多转场不进基线 |
| `Project.beats` | `bpm / beats[{at,intent,note}]` | 剪辑页拍点编辑；hold 标记 |
| `Material` | `draw / measure` | 不把标注/遮罩塞进素材；素材只画自己 |

### 4.2 需要新开的抽象

| 抽象 | 为什么不能塞进现有 |
| --- | --- |
| **Overlay 实例** | 圈、线、结论、旧值、提示、开窗、spotlight 都是挂在实例 id 上的“非舞台实例”；它们不改 stage 实例状态，也不该由素材自己画。 |
| **Caption / Audio 实例** | 字幕和音频也是实例：有 id、有生命周期、有时间轴 block；只是 channel 不是 `stage`。这样不需要 `Clip.subs` / `Clip.audio` 两套平行数组。 |
| **Camera Editor** | 相机关键帧不是实例行为；可以共用 canvas，但命令/状态要独立（`cam.*`）。 |

### 4.3 实例不是“舞台素材”，是“时间轴身份”

这一步是把“inst is everything”落到不产生万能字段的形式：

| channel | 有什么 | 没有什么 |
| --- | --- | --- |
| `stage` | `at / box / depth / z / structure / content`；可被画、可被点 | 不画字幕、不播音频 |
| `overlay` | `anchor / rect / text / style / relation`；按实例 id 挂 | 不进世界盒、不改素材、不进导出 |
| `audio` | `src / gain / fade`；有起止、有音量 | 没有 `box`、没有 `draw`、没有 `hit` |

三者共享的只有：

- `id`：时间轴上的稳定身份；
- `proto`：它由哪种素材/内置件生出来；
- **生命周期**：`appear` 到 `vanish`，以及跨 clip 的 `carry`；
- **行为块**：`at / dur` 仍在 `Behavior` 上，不在实例上再写一份 `dur`。

这张表是“实例”与“素材”分家的关键：**实例是时间轴身份，素材只是 `stage` 实例的一种画法来源。** 字幕实例的“素材”是 `caption` 内置件，音频实例的“素材”是 `audio` 内置件；它们不因为叫实例就长出一个世界包围盒。

一个最小形状，说明不需要 `Clip.subs` / `Clip.audio`：

```text
cap-01  channel=overlay  proto=caption  spec={ text: "a 也变了" }
        behaviors: appear @3.0 dur .2 / vanish @6.4

vo-01   channel=audio    proto=audio    spec={ src: "audio.mp3" }
        behaviors: appear @0 / audio.gain @0..1 / vanish @12
```

`cap-01` 是一句字幕，`vo-01` 是一条音轨；两者都有 id、生命周期和行为块。时间轴看到的是“实例的生命周期条 + 它的行为块”，不是另一套 `subs` 表。

`channel=audio` 的实例不参与画面 `callHash`，否则加一条音轨会让所有视觉基线漂；但它仍要进 audio ledger，供播放/导出按 `t` 取 cue。`channel=overlay` 的 caption/标注如果出现在画面上，就应进视觉 hash；如果走 DOM，则至少进截图基线，不能两边都不验。

`link` / `point` 仍然按“关系”处理：`point` 是行为写 relation；`link` 可以作为 overlay 实例引用两个 id。相机、seam、beats、groups 不进实例：相机是取景单例，seam 是段与段的关系，beats 是时间标记，groups 是选择集。

文字实例的“文本框尺寸 ≠ 字号”、以及实例检查器的“公共模板 + 素材字段”落法，见 `docs/reviews/2026-12-13-instance-inspector-design.md`。

### 4.4 命名冲突：`derive`

这是本次调查最需要先拍板的一条：

- **旧 player 的 `derive`**：1 个可见块变多个，子实例从父格子长出来（数量变化，不插值）。
- **新管线 `derive`**：把一根骨的当前角度派给另一根（structure 组）。

两者同名不同义。建议：

- 旧语义改名 `spawn` / `grow` / `emerge`（选一个），归“实例派生/生长”；
- 新管线骨角度派生保留 `derive`，或改成 `pose.derive`；
- 在 schema 里只留一个 `derive`，另一个必须换名，避免作者和实现都按错的那套理解。

---

## 5. 剪辑区基线补全清单

> 优先级按“没有它，教学片就拍不出来”排，不按文件大小排。

### P0 · 没有它就不是剪辑页

| ID | 能力 | 验收 |
| --- | --- | --- |
| C0-1 | 世界画布 + 摄像头洞 + 洞外压暗；洞内=导出 | 洞内截图与 `render(t)` 输出 hash 一致；蒙版不进导出。纯裁剪可单 pass；若保留 depth/parallax，必须把 output pass 贴进洞，不能拿大 cam 直接裁 |
| C0-2 | 相机关键帧：平移/缩放/保持；对数插值 | 1.3–2.4s 位移、≥2s 静止；两 key 中间无“漂” |
| C0-3 | 实例整体变换：move / scale / rotate / alpha | 一个素材一个盒；变换只改 clip，不改 proto |
| C0-4 | 实例生命周期：appear / vanish / enter / exit | 出现前/入场中/完全可见/退场中/已消失五帧可验 |
| C0-5 | 时间轴：clip、behavior、播放头、beats | 拖动/缩放/撤销不改素材结构 |
| C0-6 | 转场：cut / fade；跨幕首尾帧对齐 | 切点前后对象位置差 ≤20px（或明确豁免） |
| C0-7 | caption / audio 实例：一句字幕一个实例、一条音轨/音效一个实例 | `appear/vanish` 定生命周期；字幕与画面同刻；音频漂移 ≤0.25s 拉回；音频不进画面 hash |

### P1 · 教学片反复用，缺了就得每片手写

| ID | 能力 | 验收 |
| --- | --- | --- |
| C1-1 | attention：`emphasize` 的视觉（veil/spotlight） | focus=1 不压、focus=0 压到底；同帧只有一处亮 |
| C1-2 | ring / pulse 高亮 | 同目标 10s 不重圈；颜色语义只有青/琥珀 |
| C1-3 | 标注：link / socket / callout / verdict / ghost | 线从实例边/比例出；标注跟实例走；结论贴对象 |
| C1-4 | 开窗 / 整块滑入 | 不裁半块；遮罩在字幕之下 |
| C1-5 | 实例时间带 / carry | 跨 clip 同位置；不重写两段 key |
| C1-6 | morph（shape） | 一行张开成表；fig 原型明确“画面不变”的边界 |
| C1-7 | derive 1→多（改名后） | 1 个变 3 个，`dur=0` 等价硬切 |

### P2 · 有更好，没有也能先拍

| ID | 能力 | 验收 |
| --- | --- | --- |
| C2-1 | depth / parallax / z 编辑面 | depth 只改 world→screen，不进世界盒 |
| C2-2 | fit content / fit camera | 内容盒变，镜头退；实例不重排 |
| C2-3 | 安全区参考线（HUD/字幕带） | 内容不撞 110/120px 带 |
| C2-4 | 字号随镜头检查 | 正文 ≥13、值 ≥14、卡头 ≥12（设计尺寸） |
| C2-5 | 导出范围 / 输出比例 | 16:9 与工程 output 一致；letterbox 不裁内容 |
| C2-6 | 逐帧截图/ hash 基线 | 改前后同 t 同 hash；不稳定帧先剔除 |

---

## 6. 待拍板的口径

1. **`derive` 改名**：旧 player 的“1 变多”和新管线的“骨角度派生”不能共用一个名字。先定旧语义叫 `spawn` 还是 `grow`。
2. **相机页还是剪辑页**：取景洞一定在剪辑画布；相机关键帧是独立页 `host/cam`，还是剪辑页的“相机”页签？状态/命令必须独立，UI 可以合并。
3. **`emphasize` 是否先上剪辑页**：数据已有、视觉没有。要么先补 veil/spotlight，要么先不暴露，避免“能点但没效果”。
4. **caption / audio 实例的 channel 边界**：字幕和音频按实例处理，不再做 `Clip.subs` / `Clip.audio` 平行数组；要拍板的是它们各自的 channel、渲染层（DOM / canvas / 音频引擎）和“不进画面 hash”的规则。
5. **overlay 实例的坐标与层**：圈、线、结论、旧值、提示、开窗、spotlight 都作为 overlay 实例；要拍板世界坐标还是屏幕坐标、压在字幕之上还是之下。
6. **开窗 `curtain` 是否升基础设施**：文档反复提，但代码没有；如果只在一部片子用，先做预设；如果多部片子用，做 clip 级 reveal。

---

## 7. 一句话总结

**player 已经证明“实例（含舞台 / 标注 / 字幕 / 音频）+ 相机”是教学片的柱子；新管线目前只有“舞台实例 + 行为 + 相机矩形”的半根。** 剪辑区要补的不是更多按钮，而是把相机缩放/保持、注意力、标注、开窗、字幕/拍点、转场这几层从 `code.js` 手写提升成有数据形状、能编辑、能验收的基础设施；`derive` 的同名冲突必须先解决，否则后面每一条“派生”都会理解错。
