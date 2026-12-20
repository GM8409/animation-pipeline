# 2026-12-14 剪辑区现状核对（对照 12-13 设计）

> **历史文档（已过期，仅作追溯）**：本文核对的是旧 `Clip`（`entry/exit/channels/behaviors/groups`）阶段的实现，文中“UI 未实机 / 旧模型能力”等结论均已被后续 `ClipCore` 重写与界面迭代取代。现行实现见 [`docs/clip-area.md`](../clip-area.md)。

> 性质：调查结论，不是新设计。设计本身仍以 `2026-12-13-clip-area-design.md` 与
> `2026-12-13-teaching-video-playbook.md` 为准。
> 基线：`a2c39d9`（`npm run check` 132 文件 / 1105 tests 绿）。
> 方法：纯函数读代码（`Grep` 逐个查引用）；**未做浏览器实机**——`docs/shots/` 下至今没有剪辑页脚本，
> 这也是一条结论（见 §5）。

---

## 0. 补正（2026-12-14 晚，基线 `0937ada`）

写完本文后又有两批提交，**§1 与 §4 关于契约的部分已过时**，其余结论仍成立：

1. **`3d564a2` 已把 `cam` 降成 channel**：`Clip = { id, duration, entry, exit, channels, behaviors, groups }`，
   `channel.ts` 的块是 `{ bid, at, rect }`。所以现在准确的说法是"**cam 已经是 channel，字幕 / 音频 / 标注还不是**"，
   不是本文 §4 写的"没有 channel 概念"。
2. **这带来一个本文没看见的新风险**：`channels[].blocks` 与 `behaviors[]` 是**两套并行的时间块**
   （两套 bid 空间、两套撤销粒度、时间轴两种行）。而 playbook §4.3 拍板的是"字幕/音频是非舞台实例，
   用 appear/vanish 管生命周期、不进 `Clip.subs/audio`"——按那条字幕根本不需要轨。
   两条路都被文档授权过，必须先拍板走哪条（见 handoff §0.1）。
3. **`SCHEMA_VERSION` 仍是 1**，但删 `Clip.cam`、`channels` 必填是破坏性变更。仓库内 8 个工程已迁干净
   （`tools/migrate/cam-to-channels.mjs`），本机不疼；`--root` 指到仓库外时报的是 schema 错，不是"请跑迁移"。
4. **剪辑页没有"新建行为块"的入口**：`patch.ts::addInstance` 是一条 `appear`，此外没有任何 UI 能加块，
   `projects/demo/clips/body.json` 里 8 条行为全是手写 JSON。这比"缺六个能力"更靠前（见 handoff §0.1 第 3 条）。
5. **`fn-over-80` 的冻结档是单向的**：`tools/check-size.mjs:249` 是 `quota.has(key) → continue`，
   在名单里的函数涨多大都不报。`initProject` 89 → 93 就是这么静默过去的。

---

## 1. 一句话结论（**契约部分见 §0 补正**）

**"剥离"已经落地，"能力"还是空的。**

`host/app` 现在确实不再有对象 / 编辑 / 骨架三态、骨树、绑定、拖骨、权重——设计 P0–P3 的主干做完了。
但剪辑区自己的内容能力（`§13` 追加的六组基线）一项没做：契约里 `Clip` 只有
`{ id, duration, entry, exit, cam, behaviors, groups }`，**没有任何 channel 概念**，字幕 / 音频 / 标注 / 遮罩 / 开窗
在 `contract` / `runtime` / `host` 三层都找不到痕迹。

剩下的问题不再是"剪辑页还带着绘画台"，而是**所有权错位 + 三处死件 + 守卫扫描范围偏窄**——
都是半天能清完的活，但不清就会一直挡在新能力前面。

---

## 2. 逐项核对

| 设计条目 | 现状 | 证据 |
| --- | --- | --- |
| P0.1 `host/app` 静态守卫 | ⚠️ 有，但只扫指定文件 | `tests/host/clip-boundary.test.ts`：逐条 `read()` 具体文件断言 |
| P0.2 剪辑功能 smoke | ⚠️ 只有单测，无实机脚本 | `tests/host/{clip-boundary,inspector,session}.test.ts`；`docs/shots/` 无 app 脚本 |
| P0.3 build 加 `paint` 入口 | ✅ | `vite.config.ts:30-35`（app / paint / play / cam 四页） |
| P1.1 会话收成 `ClipSession` | ⚠️ 新会话有了，旧会话没删 | 新：`host/app/clip-session.ts`（`ClipSelection = { shapes }`）；旧：`host/app/session.ts` 仍导出 `Mode` / `BoneRef` / `Selection.bones` / `nextMode` / `expandGroups` / `visibleIn` / `boneSelection` |
| P1.2 去 `drawStore` / `rigStore` | ✅ | `host/app/state.ts:3` 注释；实际只剩 `sceneStore` + `timelineStore` |
| P1.3 命令表收成封闭表 | ✅ | `host/app/commands.ts` 只剩 `select` / `EMPTY` 相关，`host/commands.ts` 只剩 `drag.edge` |
| P1.4 画布去骨架分支 | ✅ | `host/app/CanvasArea.tsx:8` 头注 + 守卫断言 `drawBones` / `visibleIn` / `skeleton` |
| P1.5 壳去骨编辑传递 | ✅ | `host/app/Editor.tsx:6` 头注；守卫断言 `useBoneEdit` / `onAddRoot` / `onDeleteBone` / `onBindPart` |
| P2.1 工具条去三态 | ✅ | `host/app/ToolBar.tsx:3` 头注 |
| P2.2 侧栏去骨树 | ✅ | `host/app/SidePanel.tsx:3` 头注 |
| P2.3 检查器去骨面板分支 | ✅ | `host/app/docks/Inspector.tsx:6` 头注 |
| P2.4 `BonePanel` / `PartBinds` 退出剪辑页 | ❌ 文件仍住 `host/app`，唯一消费者是绘画台 | `host/paint/docks/SkeletonDocks.tsx:7-9` 反向 import |
| P2.5 `PoseChannels` 只读通道 | ✅ | `host/app/docks/PoseChannels.tsx` 存在（现 83 行） |
| P2.6 去 `useBoneEdit` / `dropBoneTracks` | ❌ 反向依赖仍在 | `host/paint/PaintShell.tsx:10` 引 `../app/hooks/useBoneEdit.ts`；`host/app/commit.ts:16,164` 引 `patch-bind.ts::dropBoneTracks` |
| P2.7 包围盒按素材实例算 | ✅（未逐条实测） | `CanvasArea` / `canvas/hit.ts` 已无 `visibleIn` 分支；建议补一条"部件隔很远 / 有骨无骨 / 绑定未绑定"三例单测 |
| P3 构建四页 / 门禁 | ✅ | `vite.config.ts` 四入口；`npm run check` 132/1105 |

---

## 3. 四个残留（都有证据，不是印象）

**3.1 死件被测试续命。**
`host/app/session.ts` 在 `host/` 下零 import，唯一引用是 `tests/host/session.test.ts:7-8`
（`boneSelection` / `boxSelect` / `nextMode` / `visibleIn` / `select` / `EMPTY`）。
`host/app/docks/BoneTree.tsx` 同理，唯一引用 `tests/host/bonetree.test.tsx:13`。
这正是设计 §10.1 预判的那条风险，只是方向反了——当初怕"为了测试保留越界入口"，
现在成了"测试给已删的设计续命"。`clip-session.ts` 的头注还写着"与绘画台的 `session.ts` 分开"，
这句话现在也不准确：`host/paint` 有自己的一套状态，`app/session.ts` 谁都不用。

**3.2 owner 反了。**
`BonePanel`（216 行，正在被拆）与 `PartBinds` 是绘画台的件，却住在 `host/app/docks/`；
`useBoneEdit` 也一样。设计 §7 明确它们的 owner 应该是 `host/paint`。
按依赖方向，现在的事实是 `host/paint → host/app`，与"一个 app 多页、各页不互相拿页面状态"的口径相反。

**3.3 死导出。**
`host/app/commit.ts:190 commitGroup()` 全仓零调用，只有定义行与注释。
设计里"剪辑页不注册 `group.*`"已经生效（`host/commands.ts` 只剩 `drag.edge`），
但这条写盘函数还留着；`patch-groups.ts` 同理只剩它一个消费者。

**3.4 守卫扫描范围偏窄。**
`clip-boundary.test.ts` 断言的是 `ToolBar` / `SidePanel` / `Editor` / `state` / `commands` / `CanvasArea` /
`pointer` / `Inspector` / `vite.config` 这九个具体路径。新增一个 `host/app/docks/BoneXxx.tsx`
（或把 `BonePanel` 从 `paint` 又搬回来）守卫不会响。应该改成：**扫整个 `host/app/**`，只留一条 allowlist**
（`docks/PoseChannels.tsx` 允许出现"骨"字）。

---

## 4. 真正的缺口：内容能力（`§13` 六组）

契约层的硬事实（`contract/schema/clip.ts`，115 行）：

```ts
Clip = { id, duration, entry, exit: Seam, cam: CamTrack, behaviors, groups }
```

- **cam 是"必填的专用轨"**（`CamTrackSchema`，`keys[].{at, rect}` 且 `at` 严格递增），不是 channel；
- 没有字幕 / 音频 / 标注 / 遮罩 / 开窗的任何字段或类型；
- 全仓搜 `subtitle|字幕|audio|音频|annotation|标注|mask|遮罩`：只命中
  `runtime/interpreters/text-layout.ts:31` 的一句注释；
- `emphasize` 停在 `contract/schema/verbs.ts:134-147,232`：**只有参数、没有画面表现**；
- `hold` / `callout` / `curtain` / enter-exit 五阶段：`runtime` 里没有对应设施。

对照 `2026-12-13-teaching-video-playbook.md` 的六组基线：

| 基线 | 现状 |
| --- | --- |
| 相机缩放 / 保持 | 🟡 有 `cam` 轨与摄像页，但不可像 clip 一样编辑 / 校验 / 撤销，且没有 channel 抽象 |
| 实例变换与生命周期 | 🟡 摆位 / 增删 / `entry` / `exit` 缝隙有；enter-exit 五阶段没有 |
| 注意力层（`emphasize` / 压暗 / spotlight） | ❌ 只有参数与旧 player 的笔法参考 |
| 标注层（`ring` / `callout` / `ghostValue` / `verdict`） | ❌ |
| 开窗 / 遮罩（`curtain` / `veil`） | ❌ |
| 字幕 / 拍点 / 音频 / 转场 | 🟡 转场有 `Seam`（cut / fade）；字幕 / 音频 / 拍点没有 |

---

## 5. 缺失的验证手段：剪辑页没有剧本脚本

`docs/shots/` 下现有 `m0 / m1 / m2 / m3 / m4 / p2` 六组，全是绘画台的。
设计 P3 要求"实机：无三态、无骨树、无绑定；能创建实例、拖动、时间轴、播放、编辑行为、撤销"——
这条现在无法重复验证，只能靠当时的人眼一次。

建议补一份 `docs/shots/m5/clip-basic.py`，六步一条命令跑完：

1. 打开工程（`paint` 与 `app` 共用 `?root=&writer=`）；
2. 选素材 → 创建实例 → 断言时间轴上多一条行为块；
3. 拖动实例 → 松手断言状态栏"已提交一次编辑"与磁盘上的 `move`；
4. 拖行为块右端改时长 → 断言 `dur` 变化且 `at` 不变；
5. 播放 1s → 断言播放头推进；
6. `Ctrl+Z` → 断言回到上一版。

再补两条**边界**断言（就是 P2.7 说的三种情况）：同一素材部件隔很远 / 有骨 / 绑了骨，都只出一个包围盒。

---

## 6. 建议顺序（我的判断）

1. **先清残留（半天）**：`BonePanel` / `PartBinds` / `useBoneEdit` 迁 `host/paint`；删 `app/session.ts`、
   `app/docks/BoneTree.tsx`、`commit.ts::commitGroup`；`dropBoneTracks` 跟 `useBoneDelete` 一起搬；
   守卫改扫整目录 + 单条 allowlist。三处测试跟着改 import / 目标（`session.test.ts` → `clip-session.ts`）。
   理由：不清，之后每加一个剪辑能力都要先绕开 app 里的绘画残留；而且守卫现在护不住新增文件。
2. **再做 channel 抽象**：把 `cam` 从"必填专用轨"降级为"一种 channel"，
   字幕 / 音频 / 标注 / 遮罩共用"id + 生命周期 + 行为块"这套主干。
   理由：设计 §13 已经拍板"不给 `Clip` 加 `subs` / `audio` 平行数组"；先做字幕 UI 再补契约，
   就会重演 player 的四份平行结构，序列化 / 撤销 / 时间轴每加一类改四遍。
3. **字幕先上**：纯文本、能复用 `text-layout`，是最能把 channel 抽象跑通的一类。
   但**先还"文字被卡压住"那口债**——字幕和它同源，同一套文本框定位。
4. **音频照抄 player 已验证口径**：不参与时间求值、只跟播放头、漂移超 0.25s 硬拉回
   （`player/web/screen.js`）。这条别重新发明。
5. **标注 / 开窗最后**：本质是笔法，旧 player 的 `spotlight` / `ring` 可直接借形，等 channel 稳了再数据化。
6. **两个欠账现在就该记名**：`derive` 在新旧两边同名不同义（旧 = 1 个变多个，新 = 骨角度派生），
   做衍生实例前必须改名；`emphasize` 只有账本值，做标注层时一起兑现画面，否则时间轴上"写了没反应"。

---

## 7. 风险

1. **测试迁移不是删测试**：`session.test.ts` 里那批三态语义断言，该迁到 `host/paint` 的等价断言，
   不是直接删；否则绘画台的三态行为失去唯一覆盖。
2. **`BonePanel` 正在被拆**（`fn-over-80` 那批）：迁移要等这次拆分落地后再做，别在同一个文件上双写。
3. **`runtime/evaluate.ts`** 是 channel 求值的必经之路，但它此刻在"87–102 冻结档"里（`evaluateAt` 83 行）；
   加 channel 求值会让它长回去，届时应按"新代码 80 线上限"重新拆，而不是靠扩冻结名单过门禁。
4. **不要用 disabled 冒充边界**：剪辑页不注册绘画命令，这一点现在是对的，别在加新能力时退回去。
