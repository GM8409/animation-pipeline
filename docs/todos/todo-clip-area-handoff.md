# 交接：剪辑区能力（2026-12-14）

> **历史交接单（已过期，勿照做）**：本文以旧 `Clip` / `channels` / `behaviors` / 四页 app 与旧路由为路线图，均已被现行单 app 剪辑区与 `ClipCore` 模型取代。现行结构、交互、测试与导出见 [`docs/clip-area.md`](../clip-area.md)。

> 工程：`E:\github\animation-pipeline`（一个 Vite app 四页：paint / app / cam / play）。
> 本文件给**接手剪辑区能力的那个对话**。现状依据：`docs/reviews/2026-12-14-clip-area-status.md`；
> 设计依据：`docs/reviews/2026-12-13-clip-area-design.md` + `2026-12-13-teaching-video-playbook.md`。
> 原对话（下面叫 B 区）这段时间在拆超长函数，两边**大部分不冲突，但有四个文件要错开**（见 §3）。

---

## 0. 一页速览

| | B 区（原对话，还在跑） | C 区（接手剪辑区） |
| --- | --- | --- |
| 在做什么 | `fn-over-80` 里 ≥120 的四个：`BonePanel` 216 / `CanvasArea` 158 / `ProjectModal` 122 / `createWriterServer` 145；之后收口 | 剪辑区内容能力：channel 抽象 → 字幕 → 音频 → 标注 / 开窗 |
| 可动 | `host/app/**`、`host/paint/**`、`runtime/**`、`writer/**`、`debt.json`、`docs/todos/todo-paint-debt*` | `contract/schema/**`、`runtime/**`、`host/app/**`、`host/cam/**`、`docs/shots/m5/**`、新 review 文档 |
| 禁动 | `host/cam/**`、`tests/**`（除自己批次的必要改动）、`vitest.config.ts` | 同上，另加：`debt.json` 与 `todo-paint-debt.md` 的额度账本（B 区在记） |
| 共同 | `npm run check` 绿（基线 132 文件 / 1105 tests）；`git add` 具体路径；`projects/` 与 `docs/shots/**/*.png` 不进提交 | 同左 |

---

## 0.1 先拍这三条口径（否则后面必返工）

1. **`channel` 一个词现在指两件事，必须先改名。**
   `contract/schema/channel.ts` 的 `channel` 是**轨的种类**（`'cam'`，将来 text / audio / mark）；
   `contract/inspector.ts:9` 的 `InspectorChannel` 是**实例的渲染类别**（stage / overlay / audio），
   而 `host/app/instance-template.ts` 已经按后者写好了音频字段（src / gain / fadeIn / fadeOut / loop）。
   `'audio'` 两边都用、含义不同。
   **建议**：轨叫 `lane`（`lanes[] { lane: 'cam', blocks[] }`，块叫 `laneBlock`），实例那侧继续叫 `channel`。
   现在只有一支分支，改名成本近乎 0；先做，再谈音频。
2. **字幕 / 标注走实例，不走轨。**
   playbook §4.3 已拍板"非舞台实例用 appear / vanish 管生命周期、不进 `Clip.subs`"。
   所以 `lanes` 只留给"整段一个值序列"的轨（cam，将来调色 / 滤镜），
   字幕 / 标注 / 遮罩按实例 + 行为块处理，共用一套 bid、一套撤销。
   反过来说：现在 `channels[].blocks` 与 `behaviors[]` 两套并行块，长期只应保留 latter 一种落点。
3. **先有"新建行为块"的入口，再谈新动词。**
   `patch.ts::addInstance` 是一条 `appear`；除此之外没有任何 UI 能加块，
   `projects/demo/clips/body.json` 的 8 条行为全是手写 JSON。
   没有 `add.behavior`（选实例 → 选动词 → 给 at / dur → 落盘），
   `scale` / `rotate` / `alpha` 做出来也没地方落。字幕实例也复用它。

---

## 1. 开工前先做这三件事

```powershell
cd E:\github\animation-pipeline
git log --oneline -8          # 看 B 区拆到哪了，§3 那四个文件是否刚落
git status --short            # 有没有别人没提交的改动
npm run check                 # 确认 132 文件 / 1105 tests 绿，再动手
```

红的先按 `todo-paint-debt.md` §8 的纪律处理：**全量红了先单跑失败文件**，单跑绿就重跑全量，别照着报错改代码；
**跑完 UI 脚本（`tools/shots.mjs`）别立刻开全量**，等 5199 上的 vite 静一会儿。

---

## 2. 现状一句话（2026-12-16 更新）

**手测链路已经通了**：开工程 → 造实例 → 加/改行为块 → 加段删段 → 加字幕改样式 → 播放 / seek / 撤销。
剩下的大口子是**跨段承接**（段与段之间实例不接力）与**音频**。

- 剥离结束：`host/app` 已无三态 / 骨树 / 绑定 / 拖骨 / 权重，命令表只剩 `drag.edge`；
- `Clip = { id, duration, entry, exit, channels, behaviors, groups }`；
  `channels` 里 **恰好一条 `cam`（块 `{ bid, at, rect }`）、至多一条 `text`（字幕块 `{ bid, at, dur, text, size?/color?/place? }`）**；
- 段表可加可删（§4 第 5 步），段长在右栏直接改，缩段夹住块、拉长不动块；
- 字幕 at **允许重叠**（对白压旁白），渲染顺序 = 文件顺序；取景块仍严格递增；
- `emphasize`（`runtime/evaluate.ts:174` 自注"画面上暂时看不出差别"）与 `point`（`debt.json` 的 `point-no-paint`）
  在检查器里**能点、能改、画面不动**——按 `params.ts` 的 `IMPLEMENTED_VERBS` 全量生控件，这两种要先返回空 + 一句"暂无画面"；
- 冒烟**已有七套**（`tools/smoke/run.ps1`），不再"无法重复验证"。

细节与逐条证据见 status 文档 §2–§5，这里不重复。

---

## 3. 与 B 区的冲突点（重要）

B 区正在拆的四个函数，三个在 `host/app`，一个在 `writer`：

| 文件 | 状态 | C 区怎么处理 |
| --- | --- | --- |
| `host/app/docks/BonePanel.tsx` | **正在拆**（已生成 `BoneStructureBlock.tsx` / `bone-panel-model.ts` 等） | 完全别碰；而且它本该迁去 `host/paint`，等拆完再谈归属 |
| `host/app/CanvasArea.tsx` | 待拆（158 行） | 别改结构；如果必须加绘制/命中，等这条提交落地，只加不拆 |
| `host/app/ProjectModal.tsx` | 待拆（122 行） | 别碰；工程打开相关能力若要在剪辑页加，放到 `modal/` 下新件 |
| `writer/server.mjs` | 待拆（145 行） | 别碰；`/op`、`/scene`、`/fs` 的语义要改先找 B 区 |

**可安全并行的**：`contract/schema/**`、`runtime/**`（`evaluate.ts` 除外，见下）、`host/cam/**`、
`host/app/docks/` 下新建的坞、`docs/shots/m5/**`。

**`runtime/evaluate.ts::evaluateAt`（83 行）** 是 channel 求值的必经之路，它现在在"87–102 冻结档"里。
加 channel 求值会让它长回去——那时按"新代码 80 行上限"重新拆，**不要**把冻结名单当挡箭牌扩进去。

---

## 4. 建议路线与每步验收

### 第 0 步 · 清残留（半天，可与 B 区并行）

1. `BonePanel` / `PartBinds` / `useBoneEdit` 迁到 `host/paint`（**等 B 区把 `BonePanel` 拆完再迁**）；
2. 删死件：`host/app/session.ts`（唯一引用是 `tests/host/session.test.ts`）、`host/app/docks/BoneTree.tsx`
   （唯一引用是 `tests/host/bonetree.test.tsx`）、`host/app/commit.ts::commitGroup`（零调用）；
3. `dropBoneTracks` 跟着 `useBoneDelete` 一起搬，别让剪辑页继续背骨知识；
4. 守卫改成**扫整个 `host/app/**`**，只留一条 allowlist（`docks/PoseChannels.tsx`），
   顺带断言"`host/app` 不得 import `host/paint` 的页面件"（现在的方向是反的：`paint → app`）。

验收：`npm run check` 绿；`tests/host/session.test.ts` 的三态断言**迁**到 `host/paint` 的等价覆盖，
不是直接删（那是绘画台三态唯一覆盖）。

### 第 1 步 · channel 抽象（本批的真正核心）

- 把 `cam` 从"必填专用轨"降成"一种 channel"；
- 定 channel 的最小形状：`id` + `channel`（`stage` / `cam` / `text` / `audio` / `mark`…）+ 生命周期（`at` / `dur`）
  + 行为块（复用现有 `behaviors` 的 `bid` 唯一性校验）；
- **不许**给 `Clip` 加 `subs` / `audio` 平行数组（设计 §13 已拍板）；
- 迁移：现有工程里的 `cam.keys` 要有一次性 `check-migrate` 脚本，旧文件能读、新文件只写新形状。

验收：契约测试（schema 正反例）+ 旧工程迁移脚本 + `npm run check` 绿；
一条"cam 与 stage 混合"的 clip 能求值出同一帧。

### 第 2 步 · 字幕（先还"文字被卡压住"那口债）

- 字幕和"文字被卡压住"同源，都走 `runtime/interpreters/text-layout.ts`；
  先把文本框定位（文本框 vs 字号、被卡片压住）修掉，再做字幕坞；
- 字幕坞必须有剧本脚本（见 §5）。

**进度（2026-12-15 夜）：字幕做完了，"压住"那口债判为数据不是排版。**

- 已落：`channel: 'text'` 一支（`TextBlock` = `bid/at/dur/text` + 可选 `size/color/place`）、
  `runtime/subs.ts`（屏幕坐标、复用 `text-layout` 排版、半透明圆角底衬、画在所有实例之后）、
  `patch-subs` / `commit-subs` / `useSubEdit`、时间轴的字幕轨（重叠两句按行错开）、
  属性坞第四态（文本 + at/dur + 删块，播放头落在区间里显示"在播"）。
  字幕**不要求 `at` 递增**（对白压旁白是真实需求，渲染顺序 = 文件顺序），一段至多一条 text 轨。
- 与本文件第 109 行"channel 带生命周期 at/dur"的偏差同第 1 步：生命周期落在块上，channel 与 clip 同生共死。
- **"文字被卡压住"不是排版错**：绘制顺序是 `evaluateAt` 的 id 字典序（`runtime/evaluate.ts` 末尾），
  demo 的第三张白卡 `card`（b6，x=-70.35）本来就在 1.5s 滑到 `T:line1`（x=-240,y=40）身上，
  id 序又排在最后 → 压在上面。改排序不解决（它本来就最后进场）；要么改 demo 数据把卡挪开，
  要么等 B8 的 z / depth 进来。**暂不动**，等手测拍板。
- 顺带修的真 bug：坞里的按钮点不动——轨道的 `trackHandlers` 在 pointerdown 上 `setPointerCapture`，
  捕获之后按钮收不到 pointerup、`click` 不派发（字幕坞的「＋字幕」踩到的，别的坞以后也会踩）。

### 第 3 步 · 音频

- 照抄 player 已验证口径：**不参与时间求值、只跟播放头、漂移超 0.25s 硬拉回**（`player/web/screen.js`）；
- 不要重新设计同步策略，重做只会再踩一遍漂移。

### 第 4 步 · 标注 / 开窗

- 本质是笔法：旧 player 的 `spotlight` / `ring` / `ghostValue` 可直接借形；
- 等 channel 稳定后再数据化；顺带兑现 `emphasize` 的画面表现（现在只有账本值）。

### 第 5 步 · 段表（加段 / 删段）—— 已完成（2026-12-16）

- 侧栏段列表末尾有「＋ 段」，每行有 ×；段列表从 101 行的 `SidePanel` 抽成 `docks/SegmentList.tsx`。
- `patch-segment.ts`（纯函数）：`nextSegmentId` 取 seg 号最大值 +1 再避撞名；
  `makeSegment` 造一个**本身合法**的空段（满画幅取景块 + `cut` 出口 + 空 behaviors）；
  `dropSegment` 至少留一段，否则 throw。
- `commit-segment.ts`：加段是**两次 `/op`，先落 `clips/<id>.json` 再改 `project.json`**。
  顺序反了的话，登记了但文件不在 → 下一次 `/scene` 整个工程读不出来。
  删段只摘登记、文件留磁盘（撤销栈只写文档，不认"把文件变出来/变没"）。
- 加完把播放头跳到新段起点（与"加块之后播放头跟着块走"同一条纪律）；删完原地 seek 一次，
  `clampT` 按新总长夹回去。
- 负债：`output-reads` 14 → 15（满画幅取景块要读 `project.output`），已写进 `debt.json`。

**没做的**：段之间还没有承接（`entry` / carry 只在账本里认，`evaluateAt` 给 `exists: true`
但没有姿态，画不出来）。这条要动"单段独立求值"，风险大，等手测提了再做。

---

### 4.1 手测前实测扫到的四个真 bug（2026-12-16）

都是"看着通了、点下去没反应"那一类，共同点是**根因不在算法，在命中与 DOM 归属**：

1. **行为块右端手柄一半抓不住**：`right:-3 / width:6`，溢出块外的那 3px 在 `elementFromPoint`
   眼里是轨道本身。改成 `right:0 / width:8`（全在块内），并在拖边缘时也选中这块。
2. **播放过一次之后，seek 后时钟数字不动**：时钟既由 React 渲染 children、又被 `onLiveT`
   旁路写 `el.textContent`，而 textContent 会换掉 Text 节点 → React 之后一直往孤儿节点里写。
   新件 `host/components/dom-text.ts`（`writeText` / `useDomText` / `useDomClock`）只改
   `nodeValue`。摄像页 `cam-clock` 同一个病，一起修了。
3. **框选把看不见的实例框进来**：`selectBand` 少了一道 `alpha <= 0.01` 过滤，
   而 `island.hitAll` / `pickAt` 都有——三处判据现在一致。
4. **坞里的按钮点不动**（第 2 步记过的 `setPointerCapture` 坑）：别的坞以后还会踩，抬头写在 §4 第 2 步。

回归：`tools/smoke/` 已经八套（`run.ps1` 一键）：流程 / 定位与末尾 / 删块 / 段条与播放头 /
字幕 / 段表 / **播后操作** / **长段与空段**。第七套专门盯"播放过一次之后核心操作还在不在"——
那类 bug 单独测每个功能（没播过）全绿，只有连起来才露头。

### 4.2 时间轴与回执（2026-12-16 第二批）

1. **长段的尾部够不着**：`px` 夹在下限 60 之后，20s 的段是 1216px 而坞只有 1008px，
   而坞是 `overflow: visible` → 尾段既看不见也点不到。改成外层 `timeline-scroll` 横向滚动，
   刻度按 `px` 选间隔（`timeline-geometry.ts::stepFor`，两刻度至少 44px），
   seek 之后播放头自动拉回视野（`use-track-follow.ts`，播放中也跟）。
2. **手缩放**：Ctrl+滚轮改 px/s（30–600，一格 1.25 倍，`use-track-zoom.ts`）。
   必须用原生监听——React 把 wheel 挂成 passive，`preventDefault` 不生效就变成浏览器整页缩放。
3. **回执只有一份**：原先 `undo.status ?? edits.status` 拼，撤销过一句之后它一直挂着，
   后面删块 / 改段长 / 加字幕的回执全被盖住（手测里"删了块，右栏还说已撤销"）。
   现在 `host/app/status.ts` 一份，各 hook 用 `useSay()` 同时写本地与这份，界面只读这份。
4. **造完自动选中**：点"＋card"之后右栏就能直接加块，不用先去图层列表里把刚造的那个找出来。
5. 空段提示（`stage-empty`）、换段后"这个实例不在这一段"（`check` 在 `Inspector` 里）、
   `emphasize` / `point` 的"暂无画面"两处提示。

**已知限制**：长段里把块从 0 拖到 19s 时，鼠标贴边不会让轨道自动滚动（拖拽位移只算 `clientX`）。
现在的办法是先 Ctrl+滚轮缩小、拖过去、再放大。真要做边缘自动滚动，得让 `commandOf`
把"滚动位移"也算进 `dx`（`track-drag.ts` 的会话里记一份起始 `scrollLeft`）。

---

### 4.3 跨段承接与标注箭头（2026-12-16 第三批）

1. **carry（运行时）**：`runtime/carry.ts` 的 `seedsOf(clips, index)` = 「第 i 段初值 = 第 i−1 段
   在 `duration` 那一刻的全部状态」，只挑 `clip.entry` 点名的 id；`frameAt` 把它递进
   `evaluateAt`（新增 `seed` 参数）。段首初值与出口判定搬进 `runtime/boxed.ts`
   （`initialOf` / `boxedOf`），`evaluateAt` 从 83 行降到 80 以内、`debt.json` 同步出账。
   `buildStage` 的原型校验改成**跨段累加**的 `id → proto`，carry 的实例能回上游那段 appear 查骨名。
   两种数据错点名报：entry 点名却接不上、在场却没有原型。
2. **carry 的手测入口**：段表每段一个「接上段」勾选框（`carry-<段 id>`），勾上写
   「上一段收尾时在场的人」（`tailIdsOf` 现算），取消写空。名单没变不写盘。
3. **`point` 有画面了**：`runtime/annotate.ts` 画金色箭头（从盒子边上出去、头长固定、
   目标不在场就不画），画在实例之上、字幕之下，不进 `callHash`。
4. **`emphasize` 仍然没有画面**：账本里 `focus` 初值 1、`level` 上限也是 1，demo 那句 `level:1`
   等于原地不动。要画"强调"得先定 focus → 像素的映射（压暗别人还是抬亮自己），那是取舍。
5. **段尾淡出真画了**：`runtime/seam.ts::seamFadeOf`，`cut` 恒 1、`fade` 在最后 `dur` 秒线性降到 0，
   只乘像素（实例 / 箭头 / 字幕），不进 `callHash`；淡到工程底色而不是黑。
6. **删掉死件 `host/app/docks/BoneTree.tsx`**（唯一引用是它自己的测试，绘画台的骨树在
   `host/paint/docks/SkeletonDocks.tsx`），连带删 `tests/host/bonetree.test.tsx`。

**没做的**：`host/app/session.ts` 还活着（`host/app/canvas/bones.ts`、`BonePanel` 一族、
`BatchParent` 都在读 `BoneRef` / `Selection`），要搬去 `host/paint` 得连同这几个文件一起动，
是 §4「第 0 步 · 清残留」那件半天活；`spotlight` / `ring` 这类标注笔法只有箭头一支；
开窗（画中画）没做。音频按用户指示推迟。

---

## 5. 验收与脚本规范

- 每条能力都要配一份 `tools/smoke/*.py`（`run.ps1` 一键七套，自带复位与起服务），
  断言写进脚本输出，别只看截图。七套的覆盖面见 §4.1 末尾；**新加交互先问"播过之后再点还灵吗"**，
  灵不灵就补一条进 `m7-postplay.py`。
- 包围盒三例必须单独断言：同一素材**部件隔很远** / **有骨** / **绑了骨**，都只出一个盒（设计 §10.4）。
- 门禁：`npm run check` = `tsc` ×2 + `check-layers` + `check-size` + `check-migrate` + `check-debt` + `vitest run`。

---

## 6. 红线

1. 不把剪辑页做成第二个绘画台：不加三态、不加骨树 / 绑定 / 权重 / 点线面入口。
2. 不用 `disabled` 冒充边界：剪辑页**不注册**绘画命令，不是把按钮灰掉。
3. 不加平行数组：字幕 / 音频 / 标注 / 遮罩都走 channel。
4. 不放宽断言、不加 `retry`、不开 `isolate:true`（实测 9 倍慢）。
5. `projects/`、`docs/shots/**/*.png` 不进提交；端口 vite **5199** / writer **5180**。
6. ~~三个并行文件不许碰~~ **已解冻**（2026-12-16 用户确认"另一边早就没改了，直接做"）：
   `host/components/canvas/raster2d.ts`、`runtime/interpreters/fig-paint.ts`、`text-layout.ts`。
   动之前照老规矩先 `grep` 定位链路、改完跑 `npm run check`。
7. **改夹具数据要谨慎**：demo 是别人做的，动任何一条行为块之前先说清"它是为测什么存在的"。
   现在唯一挂着的是"文字卡被压住"（§4 第 2 步末），那是数据重叠，不是排版错。
