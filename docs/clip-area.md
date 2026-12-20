# 剪辑区当前实现与交互（2026-12-20，随实现更新）

> 本文是剪辑区的现行口径：只记录**当前代码真实行为**，不再沿用旧 `channels / behaviors / groups` 模型。
> 历史调查与设计稿（`docs/reviews/2026-12-13-*`、`2026-12-14-clip-area-status.md`、`2026-12-18-clip-interaction-audit.md`、
> `docs/todos/todo-clip-area-handoff.md`、`hand-test-clip.md` 等）保留原文作追溯，顶部均已标注“历史文档”。
> 如果实现和本文冲突，先改代码再同步本文；不要按旧文档恢复已删除的能力。

---

## 1. 页面结构与数据流

一个 Vite app 内分「绘画 | 剪辑」；剪辑区是 `host/clip/`，通过顶部标题栏的工程胶囊切换/打开工程，`localStorage['anim.area'] = 'clip'` 进入剪辑区。

- **左栏**：片段清单（`ClipClipList`）+ 实例列表 + 固有素材（文字框 / 卡片）+ 其他素材（工程原型）。左右栏可拖边调整宽度、可收起；宽度与开合状态记在 `localStorage`（左栏 140–360px，默认 210px；右栏 190–460px，默认 258px）。
- **中间**：画布 `ClipStage`（上方工具条：播放 / 逐拍播放、时间读数、撤销、重读等）+ 底部时间轴区（主轴 `ClipMainAxis` 或进入某段后的片段内轴 `ClipTimeline`）。
- **右栏**：未选实例时是片段属性 + 节拍区 + 工程输出；选中实例 / 镜头帧时切到对应检查器（`ClipInspector` / `CameraInspector`）。
- **时间轴高度**可拖，高度记 `localStorage`。

数据写盘走 `host/clip/clip-doc.ts` 与 writer：clip 文件写 `clips/*.json`（走 `.bak`），工程级改动写 `project.json`（带 hash 回传）。片段编辑与工程编辑共用内存撤销栈（最多 30 步）：

- 片段编辑：Ctrl+Z / 顶栏「撤销」/ `CLIPLAB.undo()` 回退 writer `.bak`；刷新后栈清空，仍可退回 `.bak`。
- 工程编辑（拍点、画幅、fps 等）：写前存 `Project` 快照，撤销时按当前 hash 写回 `project.json` 并同步界面。
- 两类操作按最后写盘顺序后进先出，一次工具提交 = 一步撤销。

---

## 2. 数据模型

### 2.1 `project.json`（`contract/schema/project.ts`）

- `clips: { clip, file }[]`：播放顺序就是数组顺序；`clip` 是注册名（左栏显示），`file` 是相对工程根的 clip 路径。文档内 `id` 可以与显示名不同。
- `output: { w, h }`、`fps?`（1–240，缺省 30）、`framing`、`background?`、`camera?`（剪辑区取景框，缺省 400×300 居中）、`prototypes` 登记表、`marks?` 等。
- `beats?: { bpm?, beats: { at, intent?, note?, loop? }[] }`：**项目级唯一一份拍点表，单位是全片全局秒**；`loop: true` 表示循环拍点。渲染器不读拍点表。
- 拍点编辑全部经纯函数 `host/clip/beat-ops.ts` 校验并写回：BPM 只改值不重排；`按 BPM 生成` 从 0s 等间隔生成并覆盖现有拍点（片尾整点不生成）；重复/越界拒绝；`loop` 只接受布尔值。

### 2.2 `ClipCore`（`contract/schema/clip-core.ts`）

```ts
ClipCore = {
  id: string
  duration: number                 // 秒；>= MIN_DUR(0.1)
  background?: string              // 片段背景色覆盖（CSS 颜色）；缺省回落 project.background
  transitionIn?: { kind: 'crossfade' | 'dip' | 'morph' | 'reveal'; dur: number }
  exit: { kind: 'cut' } | { kind: 'fade'; dur: number }
  instances: ClipInstance[]        // 数组下标 = z 序：0 最后层（先画），越靠后越靠前
  camera?: { cx, cy, zoom, keys?: { t, cx, cy, zoom, ease? }[] }
}
```

`ClipInstance`：

- `id`、`proto`（绑定原型 kind；文字框 / 卡片固有实例写 `proto: ''`，分别带 `text` / `card`）。
- `existence: { at, dur, lane?, enter?, exit? }`：`at` 是 **clip 内绝对秒**；`dur >= 0.1`；`enter / exit = { dur, opacity?: [from,to] }`，渐入 + 渐出不能重叠、各自不超过 `dur`；`exit` 落到 0 的帧不再返回实例。`lane` 缺省按实例行自动排轨，同轨存在块不能重叠，轨道行从上到下 = 最前层到最后层。
- `placement: { x, y, rot, scale }`：`x/y` 是实例包围盒中心在画幅坐标的像素位置（原点左上角，1920×1080 居中为 960/540）；`rot` 度、顺时针为正；`scale > 0`，绕中心旋转/缩放。
- `pose?: Record<boneId, number>`：无骨轨道时的静态骨增量角（0 = 静息）。
- `motion?: { base?: { x?, y?, rot?, scale? }, bones?: Record<boneId, TrackKey[]> }`：**按通道存关键帧**，`TrackKey = { t, v, ease? }`，`t` 是**相对存在起点的局部秒**，范围 `[0, existence.dur]` 且严格递增。`ease` 写在段起点帧上，作用于到下一帧：`linear`（缺省）/ `inOut`（smoothstep）/ `hold`（定格）。第一帧前保持首帧，末帧后保持末帧；基础变换与骨姿态互不覆盖，合成顺序为「基础变换 × 骨姿态」。
- `spec?`：程序化素材（`engine: 'code'`）实例参数，缺省回落素材声明默认值。
- 实例 `id` 在片段内唯一；存在块结束与所有关键帧、镜头帧必须落在 `[0, duration]`；片段时长缩短不能截断任何实例，也不能短于出口渐出 / 入口转场。

### 2.3 固有素材

**文字框（`text`）**：`content`、`fontSize`、`color`、`weight`、`lineHeight`、`align`（left/center/right）、`vertical`（top/middle/bottom）、`width`、`minHeight`、`fontFamily?`（sans/serif/kai/mono/latin）、`formula?`、`subtitle?`。

- 宽度限制换行，高度是下限、实际框高随排版增长，文字永不裁剪。
- `formula: true` 时 `content` 为裸 LaTeX（无 `$`），走 `runtime/math-tex.ts` 子集排版（分数、上下标、根号、常用符号）；普通文本不要写裸 LaTeX 记号。
- `subtitle: true` 是**屏幕 HUD 字幕**：固定在输出画幅底部安全区（底边距 `round(outH*0.07)`，水平居中，多行向上长），不吃 placement / motion / 镜头；只吃实例存在与透明度。视频导出保留，PPT 导出（画面、缩略图、拍点）整类剔除。

**卡片（`card`）**：`width`、`height`、`radius`、`fill`、`fillOpacity?`（0..1，缺省 1；0 = 只留边线）、`borderWidth`、`borderColor`、`borderStyle?`（solid / dashed）。旧字段 `fillTransparent` 只做读取兼容，新写入统一 `fillOpacity`。卡片平移/旋转/缩放仍走实例 `placement / motion`。

**变时长规则**：实例存在块或关键帧超出当前 clip 时长时，对应 clip 时长自动延后；拖动/添加实例不会丢失内容。

---

## 3. 时间、拍点与播放

### 3.1 主轴双视图

`ClipMainAxis` 有「时间轨 | 总览」两个视图（`clip-axis-view-timeline` / `clip-axis-view-overview`），默认时间轨，选择持久化 `localStorage['anim.clip.axisView.v1']`。

- **时间轨**（默认，全局编辑主视图）：`GlobalTimeline` 严格线性 `x = t * pps`，左侧 40px 标签列只有两行：
  - **时间行**（高 34px）：上半 20px 刻度，下半 14px 叠放橙色拍点菱形（不单独设节拍行/轨）。点/拖刻度 seek，双击刻度空白加拍点；点拍点选中并定位，拖拍点改时间（6px 内吸附片段边界 / 入口转场结束点）；命中区**只认菱形本体**，菱形上方刻度文字区和按钮盒四角不抢拍点事件。
  - **片段行**：紧凑蓝块（已播进度填充），单击选中、双击进入片段内轴；带入口转场的后段左缘叠 16×16 `⋈` 转场按钮。
  - 播放头竖线贯穿两行；Ctrl+滚轮以指针为锚缩放，普通滚轮竖转横；工具行有「＋ 在播放头加拍点」与缩小/适配/放大。视图缩放 `pps`、适配态与滚动位置在从片段内轴/总览返回后保持上一次位置；点「适配」才重置。
- **总览**：`ClipAxisBlock` 大块 + 首帧缩略图（块高 128，宽 `max(duration*pps, 228)`，228 保底即 16:9 同 PPT 缩略图比例；视口可见 4–5 块），块内显示 `本地/总时长` + 进度光条 + 边界光线；**不渲染拍点/节拍轨**。点缝上方形转场按钮编辑入口转场；顶栏节拍 chip 在总览里是按钮，点击切回时间轨编辑拍点。注意总览块里显示的 `xx/xxs` 是对应段的 `filmT` 本地时间，不是相机镜头。

### 3.2 片段内轴

`ClipTimeline`（进入某段后替换主轴区）：存在块拖身/拖左右缘（改起点/时长）、拖出轨道换轨；关键帧菱形拖动吸附（6px 按像素）块两端与标尺刻度，撞到邻帧/越界就拒绝并在时间轴栏就地提示；镜头轨独立一行，镜头帧可拖、改 ease、删除。标尺与参考线按该 clip 的全局区间换算局部拍点，拖块边缘/关键帧/镜头帧可在 6px 内吸附拍点；选中后可点「对齐拍点」。循环拍点在标尺和区间带上高亮。

### 3.3 键盘与播放

- `Space`：按住并拖动 = 抓手平移画布；没拖动松手 = 播放/暂停（主轴播整部成片，片段内轴播当前段）；焦点在按钮上也生效，输入框里让路。
- `Ctrl+Space` / 左上「逐拍播放」：从当前播放头以 1× 播到下一拍暂停；**拍点播放途中再按一次 = 跳拍**：直接落到当前目标拍点，立刻继续播向下一拍（跨段按全局拍点继续）；末尾重新从 0 找第一拍；后面没有拍点则播到片段/全片末尾停。当前轴无拍点时按钮禁用。
- 普通播放与逐拍播放的循环规则：`project.beats` 中 `loop: true` 的拍点为循环起点，区间 `[L, R)`，`R` = **同一 clip 内**下一个拍点（没有则到该 clip 末尾），不跨 clip。普通播放在区间内回绕；逐拍播放 / 跳拍走逐拍目标，绕过回绕并正常停在下一目标，最终可跳出；视频导出不读 `loop`。
- `Ctrl+Z` 撤销；`Delete` / `Backspace` 按优先级删选中：拍点 > 镜头帧 > 关键帧 > 实例（删帧后保留实例选择，再按一次才删实例；按住自动重复不连删第二层；输入框里让路）。拍点与实例/镜头选中互斥，删拍点后清空选中。`F` 适配选中实例（没选适配画幅），`Ctrl+0` 适配画幅，`Esc` 取消正在拖的拍点。
- 普通播放在循环区间内手动 seek / 切轴会暂停并清在途逐拍目标，避免下一帧被拉回。

### 3.4 右栏节拍区

`ClipPanel` 的「节拍」区（未选实例/镜头时显示）：BPM 输入、`＋ 在播放头加拍点`、`按 BPM 生成`、`自动补拍本段`、`删选中`、`清空`（保留 BPM）、循环复选框（`选中拍点为循环拍点`）。`自动补拍本段` 是**显式工具**：

- `runtime/film-ppt.ts::autoClipBeats(clip, index)` 收集实例 `motion.base / motion.bones` 关键帧的绝对时刻 `existence.at + key.t`，跳过 `t=0`、入口转场窗口 `<= entryT`，相邻 ≤0.08s 合并，丢弃无视觉变化的保持段。
- `host/clip/beat-ops.ts::patchProjectAutoFillClipBeats` 只补当前段缺口（距已有/本轮新增拍点 ≤0.08s 视为已有），保留已有拍点、`note / intent / loop` 与 BPM；无新增不写盘。
- **PPT 计划只认 `project.beats`**；没有任何隐式自动聚类兜底。点「自动补拍本段」/ `CLIPLAB.autoFillClipBeats()` 才会把落拍写进拍点表。

---

## 4. 画布、左栏与编辑交互

### 4.1 左栏片段清单（`ClipClipList`）

- 标题 `片段 N`；无搜索时默认折叠只显示前 8 段（`CLIP_LIST_COLLAPSED_COUNT`），超过 8 段列表下方有 `显示更多（还有 N 段）` / `收起列表` 按钮；折叠后实例区不再被挤出首屏。
- 搜索框 placeholder `搜片段 / 实例 / 文本…`，有内容时右侧 `×` 清除并回焦，`Esc` 清空；下方显示 `匹配 X / Y 段` 或 `没有匹配`，无结果显示可搜范围提示。搜索时展示全部命中。
- 搜索核心 `host/clip/clip-search.ts` 与 `CLIPLAB.searchClips(query)` **共用**：trim + 小写后做连续字符子串匹配，大小写不敏感；匹配字段：片段名 → 片段文档 id → 实例 id → 原型 kind → 实例文本（含字幕与 LaTeX 原文）；`docs[file]` 未加载仍可按片段名命中。
- 排序：先按最佳命中来源档位（片段名 > 片段 id > 实例 id > 原型 > 文本），同档看从头/完全命中，多字段命中只做小计（≤+3），不让低档累加反超高档；同分保持工程顺序。命中行两行显示，主行 `<mark>` 高亮片段名，副行带来源标签 + 摘要（文本折单行截命中前后加省略号）。
- 点击命中行 / 当前片段行直接进入该片段；片段内轴时当前行高亮，主轴时不强制高亮。

### 4.2 实例、固有素材与其他素材

- 实例列表：显示每实例存在时间范围，点击选中、行尾 `→` 跳到起点；选中实例后画布叠加选中框/手柄（支持拖拽移动、拖角缩放、旋转柄旋转）；带骨实例显示骨架，可点骨、拖骨调 FK/IK 姿态；有骨绑定实例在未选中时隐藏骨架。
- 固有素材：点「文字框」创建 `text` 实例（宽度限宽换行、高度自动包裹），点「卡片」创建 `card` 实例；两者都不是原型，不进「其他素材」。
- 其他素材：列出工程登记的原型（`engine: 'fig' | 'code'`），空素材显示「空」并拦截加入（`EmptyMaterialError` / `materialIssue`）。点击加入新实例后自动居中并选中；超出片尾时自动延后 clip 时长。
- 程序化素材：`prototypes/<kind>/code.js` 按契约导出 `spec / inspect / measure / draw`，`draw(raster, box, spec, ctx)` 的 `ctx.time` 由播放/导出时间驱动；`draw` 内禁止 `Math.random`、DOM、网络等。源码断言与导出形状校验统一在 `contract/code-source.ts`（writer `POST /proto/code` 与前端 `CLIPLAB.registerMaterial` 共用同一校验），前端再用 blob import 验证导出形状。例子见 `projects/proc-cube/prototypes/cube3d/code.js`。

### 4.3 画布与镜头

- 画布以工程输出画幅（如 1920×1080）适配送入，支持滚轮以指针为锚缩放、缩放药丸（百分比 + / −）、空格/抓手平移、`F` 适配选中、`Ctrl+0` 适配画幅；左上显示播放头时刻与在场实例数，右上显示镜头倍率/镜头固定徽标。
- 选中实例后拖动/缩放/旋转在松手时提交，拖拽中即时预览；数值与缩放比例实时显示，写盘防抖（显示不放抖）。
- 镜头是片段级轨道 `camera`（不是实例通道）：`CameraInspector` 可改静态机位、`聚焦镜头` 给选中实例打镜头帧、`打镜头帧` 在当前时刻写/改帧、`固定镜头` 把镜头操作转换为画布移动；镜头帧可拖时间、改 ease、删除，并可在片段内轴对齐拍点。无 `camera` 时看完整画幅（等价 `cx=w/2, cy=h/2, zoom=1`）。
- 带骨实例：骨架叠加显示，拖骨按 FK（绕骨起点）或 IK（CCD，链式，自动成链）；选中骨仅显示当前骨绑定实例，权重/影响半径面板保留；`复位` 将所有骨角度归零；`自动落帧`（`autoKey`，画布拖拽自动打关键帧）与画布落帧独立于拍点自动补拍，别混淆。

### 4.4 属性面板与工程输出

- 选中实例：位置/尺寸/旋转等数值双向实时显示（保存防抖、显示不等）；有键帧的通道在播放头处插值显示；未选实例显示片段属性（时长、背景色、出口、入口转场）+ 工程输出（画幅、fps、视频/PPT 播放器 HTML 导出按钮与回执）。
- 文字框属性：内容、字号、颜色、粗细、行高、对齐、字体、公式、字幕；公式/字幕开关同一行不换行，长说明收进 `?` help。卡片属性：填充、边色、透明度滑条（0%=实心，100%=只留边线）、边线实线/虚线；滑条拖动即时预览，松手/失焦提交一次。
- 输出导出按钮：`视频播放器 HTML` / `PPT 播放器 HTML`，生成自包含单 `.html`（样式、脚本、`code.js` 源码、图片 base64 内联，零额外附件，`file://` 可打开）。

---

## 5. 成片与 PPT 导出（`runtime/film*.ts` / `tools/export-html.mjs`）

- **成片时间轴** `runtime/film.ts`：按 `project.clips` 顺序拼段，带入口转场（后一段开头 `dur` 秒）与出口 `fade`；`morph` 按 id + 同类型匹配实例插值（基础变换与固有属性），`reveal` 圆形揭示背景 + 圆内 morph；字幕单独进 `frame.subtitles`，不参与转场 morph；视频导出保留字幕。
- **两种只读 HTML**：
  - `html-video`：连续成片播放器（播放/暂停、进度、倍速、全屏等），时间轴是唯一驱动。
  - `html-ppt`：一 clip 一页；左侧缩略图竖条 + 右舞台 + 底栏（上一张 / 下一步 / 下一张 clip / 拍点计数 / 页码 / 全屏），只读，`?slide=N` 1-based 直跳。全屏隐藏左栏与顶栏；首帧缩略图与首页初始帧要保证有内容。
- **PPT 页计划** `runtime/film-ppt.ts::filmPptPlans`：
  - `entryT = index > 0 ? min(transitionIn.dur, duration) : 0`；首页不吃入口转场。
  - 本页拍点只取 `project.beats` 中落在本页的拍点（经 `beatTimesInClip` 从全局秒换算局部秒）；贴近项目拍点 ≤0.06s 的关键帧归到同一次点击，目标时刻 `max(拍点, 组内最后关键帧)`；没有项目拍点或本页无拍点就是 0 拍；无视觉变化的保持段目标丢弃；循环起止点强制保留。字幕整类剥除。
  - 每页产出 `{ entryT, beats, loops? }` 写入导出 payload，播放器只消费数字。
- **PPT 交互（`host/export/ppt-controller.ts`）**：
  - 静止态点下一步/空格/点画面 → 以 1× 播到下一拍（phase=`beat`）停住；拍点播放途中再点一次 = **跳拍**：直接落到当前目标拍点并立刻播向下一拍，不先停成 idle。
  - 最后一拍/无剩余拍点后下一步 → 进下一页；下一页若有入口转场先播转场（`autoPlay`），转场结束/落页后按顺序：① 落点正好是循环区间起点 → 自动进循环；② 下一页有拍点 → 自动从入口播到第一拍停住（**clip 开始视作一拍**）；③ 下一页无拍点 → 自动播到该页最后一帧停住。末页无剩余拍点且已在最后一帧时下一步禁用；转场目标是末页时下一张 clip 禁用。
  - 循环区间（`loops`）：到循环起点自动回绕 `[L,R)`；循环中下一步先播到循环终点停下并跳出，不立刻掉进下一个首尾相接的循环；若退出拍仍在播放途中再点一次则落到循环终点后直接去下一页自动续播。循环不跨 clip。
  - 「下一张 clip」/ 缩略图 / 上一张 / `jump()` 只落页，不自动起播（页入口本身是循环起点除外；跳页前先完成在途转场）；转场中途点击先落到转场终点，再按该转场是否 `autoPlay` 决定是否续播。
  - 字幕在 PPT 画面/缩略图/拍点中均不出现；旧 `ClipCore.pptLoop` / 「PPT 循环播放」已删除，**不要恢复**。

导出命令：`node tools/export-html.mjs <project-dir> --player ppt|video --out <file.html>`（由 writer `POST /export` 或右栏按钮调用同一编译链）。

---

## 6. 剪辑区结构化控制面 `window.CLIPLAB`（dev only）

接口类型 `host/clip/clip-lab.ts`，会话胶水 `host/clip/hooks/useClipLab.ts`，只读快照 `host/clip/lab/clip-lab-snapshot.ts`，纯编辑组合 `host/clip/lab/clip-lab-edit.ts`。只描述状态与动作，不模拟鼠标/像素；与 UI 共用同一条写盘链和撤销栈。

常用入口（完整方法与行为测试见 `animation-pipeline` skill §6 与 `tests/behavior/test_clip_agent_ops.py`）：

- 只读：`state()`（含 `clipIndex: { loaded, total }`）、`clip()`、`project()`、`instances()`、`timeline()`、`frame(t?)`、`materials()`。
- 定位与打开：`newClip()`、`openClip(file)`、`searchClips(query)`（与左栏搜索共用 `host/clip/clip-search.ts`，返回 `{ index, file, clip, clipId, matches }[]`；实例/文本命中需先等 `state().clipIndex.loaded === state().clipIndex.total`）。
- 编辑：`addInstance / addText / addCard / setExistence / moveBlock / removeInstance`、`keyPose / setPose / moveKey / removeKey / setKeyEase / solveIk / resetPose`、镜头系列、`setText / setCard / setSpec / setClipDuration / setClipExit / setClipTransition`。
- 工程与拍点：`setProjectOutput / setProjectFps`、`beatMap / setBeatMap / setBpm / generateBeats / addBeat / moveBeat / removeBeat / setBeatLoop / clearBeats / autoFillClipBeats`。
- 撤销：`undo()`（片段/工程共用栈）。

行为测试夹具现场生成临时工程（不读磁盘正式 fixture）：`tests/behavior/clip_scene.py::write_clip_project` 生成 `arm`、`empty`、`tex`、`rigidtex`、`cube3d` 原型与两段空片段 `clips/intro.json` / `clips/intro-2.json`。

---

## 7. 代码地图

| 路径 | 职责 |
|---|---|
| `contract/schema/clip-core.ts` | `ClipCore` / `ClipInstance` / 存在 / 关键帧 / 文字 / 卡片 / 镜头 schema 与边界校验 |
| `contract/schema/project.ts` | `Project` / `BeatMap` / 拍点 `loop` 字段 |
| `contract/schema/instance-kind.ts` | 实例 kind（card / text / proto）注册表：类型判别、显示标签与默认能力集中一处 |
| `contract/core-motion.ts` | 关键帧时间并集、通道与 ease 读取等只读换算 |
| `runtime/core-eval.ts` | 实例与片段纯函数求值（存在 gate、插值、渐入渐出、姿态合成）；关键帧采样共用 `runtime/sample.ts::sampleKeyed`（与镜头 `runtime/camera.ts` 同一套采样内核） |
| `runtime/color.ts`、`contract/code-source.ts` | 颜色解析/插值公共内核；程序化素材源码断言与导出形状校验 |
| `runtime/core-card.ts`、`runtime/text-box.ts`、`runtime/math-tex.ts`、`runtime/subtitle.ts` | 固有卡片/文字/LaTeX/字幕几何与排版 |
| `runtime/camera.ts`、`runtime/bones.ts`、`runtime/pose.ts`、`runtime/weights.ts` | 镜头、骨链、IK、权重 |
| `runtime/film.ts`、`runtime/film-transition.ts`、`runtime/film-ppt.ts`、`runtime/film-types.ts` | 成片拼接、转场/morph/reveal、PPT 页计划 |
| `runtime/beat.ts` | 拍点表规范化、循环区间/回绕、片段内拍点换算、吸附、逐拍目标 |
| `host/clip/ClipShell.tsx` | 剪辑区壳：组合左右栏/画布/时间轴与各控制 hook，不再直接堆播放、撤销、选择路由与快捷键细节 |
| `host/clip/clip-playback.ts`、`useClipTransport.ts` | 播放/逐拍/循环/时间推进纯函数与传输控制 hook |
| `host/clip/clip-write-queue.ts`、`useClipUndoBridge.ts` | 工程写盘队列与片段/工程统一撤销桥接 |
| `host/clip/clip-selection.ts`、`useClipSelection.ts` | 选中删除目标判定与右栏面板路由纯函数 / 钩子 |
| `host/clip/clip-shortcuts.ts`、`useClipShortcuts.ts` | 全局快捷键判定纯函数与监听绑定 |
| `host/clip/ClipMainAxis.tsx`、`GlobalTimeline.tsx`、`BeatLane`（`host/components/clip/BeatLane.tsx`） | 主轴双视图、时间轨、拍点叠加 |
| `host/clip/ClipTimeline.tsx`、`ClipBlock.tsx`、`clip-drag.ts`、`clip-lanes.ts` | 片段内轴、存在块/关键帧/镜头帧拖拽与吸附 |
| `host/clip/ClipStage.tsx`、`clip-stage-math.ts`、`clip-stage-hit.ts`、`clip-stage-end.ts`、`clip-stage-paint.ts` | 画布壳 + 手势纯数学/镜头与卡片换算、点选命中、松手/取消决策、单帧绘制；另有 `clip-draw.ts`、`clip-transform.ts`、`clip-bones.ts`、`clip-scale.ts` |
| `host/clip/ClipPanel.tsx`、`ClipInspector.tsx`、`CameraInspector.tsx`、`InspectorFields.tsx`、`clip-inspector-state.ts` | 右栏片段/实例/文字/卡片/镜头/节拍/输出面板；独立字段组件与面板派生逻辑单独成文件 |
| `host/clip/ClipClipList.tsx`、`clip-search.ts` | 左栏折叠 + 搜索、UI 与 CLIPLAB 共用搜索核心 |
| `host/clip/clip-spans.ts` | 主轴总览与全局时间轨共用的片段累计起点 / 总时长纯函数 |
| `host/store/storage.ts` | `localStorage` 读写守卫（隐私模式 / JSON / 默认值）统一助手 |
| `host/clip/beat-ops.ts`、`clip-beat.ts`、`clip-undo.ts` | 拍点补丁、对齐、统一撤销栈 |
| `host/clip/hooks/useClip*.ts`、`useClipLab.ts`、`clip-lab.ts`、`lab/*` | 会话数据、CLIPLAB 控制面 |
| `host/export/*`、`tools/export-html.mjs`、`tools/export-assets.mjs` | 单 HTML 编译、视频/PPT 播放器壳与控制器 |
| `writer/*` | 工程读写、`POST /export`、`POST /proto/code` 等写路由 |

---

## 8. 文案与标签（UI 核对基准）

- 顶栏：`工程` 下拉 / `绘画 | 剪辑` / 当前工程路径；右栏输出按钮 `视频播放器 HTML`、`PPT 播放器 HTML`。
- 左栏：`片段 N`、`＋ 新建`、`搜片段 / 实例 / 文本…`、`匹配 X / Y 段` / `没有匹配`、`显示更多（还有 N 段）` / `收起列表`、`实例`、`固有素材`（`文字框`、`卡片`）、`其他素材`（空素材标 `空`、`code` 标程序化）。
- 工具栏：`播放`、`逐拍播放`、`撤销`、`重读`、`自动落帧`、`＋ 打关键帧`、`对齐拍点`、`镜头固定` / `镜头固定` 徽标。
- 节拍区：`节拍`、`BPM`、`＋ 在播放头加拍点`、`按 BPM 生成`、`自动补拍本段`、`删选中`、`清空`、`循环`、`选中拍点为循环拍点`。
- 画布：`镜头固定` 与 `镜头 x.xx×` 徽标、缩放百分比与 +/− 按钮、`%` 数值。
- 注意：`循环播放`、`PPT 循环播放`、`循环 clip`、`行为块`、`通道（旧 behaviors 语义）` 都是已废弃口径；现行文案统一用「拍点」「循环拍点」「片段」「实例」「存在块」「关键帧」。`通道` 仅用于指基础变换/骨姿态的关键帧通道。

---

## 9. 验证命令

```powershell
npm run check          # tsc + check-layers + check-size + check-migrate + vitest，全绿
npm run check:types
npx vitest run         # 148 文件 / 1211 条（2026-12-20）
E:\miniconda3\python.exe -m pytest tests/behavior/test_clip_agent_ops.py -q
E:\miniconda3\python.exe -m pytest tests/behavior -q
```

- 单测覆盖：`tests/schema/clip-core.test.ts`、`tests/unit/core-eval.test.ts`、`tests/unit/core-motion.test.ts`、`tests/host/core-edit.test.ts`、`tests/host/clip-drag.test.ts`、`tests/host/clip-spans.test.ts`、`tests/unit/beat.test.ts`、`tests/unit/film-export.test.ts`、`tests/host/ppt-controller-*.test.ts`、`tests/host/clip-search.test.ts`、`tests/projectops/export-html.test.ts` 等。
- 行为测试需要本机 writer / Vite / Playwright 环境；临时工程与写盘验证不污染正式工程。
- 门禁现状（2026-12-20）：`npm run check` 全绿。`check-layers` 已覆盖 `host/clip`（0 违规），`check-migrate` 已挂入 `check`；`check-size` 用根目录 `debt.json` 冻结 81 条存量超线（只许降不许涨，新增超线直接红），修好后从账本删除并下调 `count`。存量拆分属于后续重构项，不要当功能回归。