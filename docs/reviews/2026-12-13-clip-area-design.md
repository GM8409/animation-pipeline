# 2026-12-13 剪辑区开发设计报告（草案）

> **历史文档（已过期，仅作追溯）**：这是旧剪辑区第一版设计（基于 `draw` 职责拆分与后续已废弃的 `channels/behaviors/groups` 抽象）。现行实现与交互以 [`docs/clip-area.md`](../clip-area.md) 为准。

> 性质：调查后的第一版设计，不是最终实现清单。
> 基线：`661c3b1`。
> 口径：**一个 app、不同页；基于 draw 的职责边界，不脱离 draw；本批先直接 import 无状态件，共性逻辑后续可抽 `lib/`。**
> 前置调查：`docs/reviews/2026-12-13-clip-area-investigation.md`。

---

## 1. 目标与非目标

### 目标

把 `host/app` 从“绘画台 + 时间轴”改回**真正的剪辑页**：

- 只做实例摆位、时间、行为、播放；
- 不改素材内部结构、几何、骨架、绑定、权重、图层；
- 保留当前能用的工程打开、素材列表、实例创建、拖动、时间轴、行为、播放、撤销；
- 与 `host/paint` 同属一个 Vite app、不同 HTML entry，共享纯类型 / 纯渲染 / 现有无状态组件；
- 不新造 `lib/` 的页面状态层；共性纯逻辑可按第 12 节后续抽共享层。

### 非目标

- 不重写 draw；绘画台继续以 draw 为参考补齐缺口（见 `todo-paint-gap-handoff.md`）。
- 不把剪辑页做成第二个绘画台。
- 不在剪辑页加骨架树 / 绑定 / 权重 / 点线面编辑。
- 不因为“一个 app”就强行做单页 SPA 路由；多 HTML entry 就是不同页。

---

## 2. 目标结构

```
一个 Vite app
├─ host/paint/index.html   绘画台：素材内部（对象 / 编辑 / 骨架）
├─ host/app/index.html     剪辑页：实例摆位 / 时间轴 / 行为 / 播放
├─ host/cam/index.html     摄像页：取景 / 视口 / 相机关键帧
└─ host/play/index.html    放映页：确定性播放
```

**构建**：`vite.config.ts` 的 `rollupOptions.input` 增加 `paint: 'host/paint/index.html'`。当前只有 `app / play / cam`，`host/paint/index.html` 存在但没进 build，这不算“一个 app 多页”。

**复用**：先直接 import 已有的无状态模块；两边都需要的纯函数 / 纯渲染可按第 12 节抽 `lib/`。允许跨页 import 纯函数 / 纯渲染 / 类型；不允许跨页 import 页面 store、commands、session、UI 坞。

---

## 3. 页面职责矩阵

| 能力 | 绘画台 `host/paint` | 剪辑页 `host/app` | 摄像页 `host/cam` | 放映页 `host/play` |
| --- | --- | --- | --- | --- |
| 工程打开 / 保存 | 是 | 是（只读快照 + 写 clip） | 是（读） | 是（读） |
| 素材列表 / 新建素材 | 是 | 只读列表 | 只读 | 只读 |
| 对象 / 编辑 / 骨架三态 | 是 | **无** | 无 | 无 |
| 画点 / 线 / 面 | 是 | **无** | 无 | 无 |
| 骨树 / 加删换父 / 绑定 / 权重 | 是 | **无** | 无 | 无 |
| 实例创建 / 删除 | 可（素材内） | 是（片子里） | 无 | 无 |
| 实例摆位（拖 / 行为参数） | 素材内 | 是 | 只读 | 只读 |
| 素材内部组 / 部件 / 骨作为可选项 | 是 | **无**（一个素材 = 一个实例） | 无 | 无 |
| 时间轴 / 行为 / 播放 | 无（绘画台不排片） | 是 | 相机关键帧 | 播放 |
| 取景 / 视口 | **无** | 画布即取景 | 是 | 是 |
| 参考图 / 引力场 / 手绘 | 是 | 无 | 无 | 无 |
| `pose:<骨>` 行为 | 可编辑素材姿态 | **只读通道 + 行为**（已拍板） | 只读 | 只读 |

> 剪辑页的“取景就是画布”来自 `arch-4`：它看到的是成片画面，不是绘画台的无限世界。绘画台没有视口、没有相机。

---

## 4. 剪辑页状态设计

### 4.1 只保留剪辑状态

```ts
interface ClipSession {
  t: number;                 // 播放头
  playing: boolean;
  selectedInstanceIds: string[]; // 素材实例 id；不是部件 / 组 / 骨的 id
  selectedBid: string | null; // 行为块
  dragPreview: { ... } | null;
  sideView: 'scene' | 'material'; // 如果现有侧栏需要
}
```

**实例语义（已拍板）**：一个素材进入剪辑页就是一个实例。该素材上的所有部件——有骨、无骨、绑了骨、没绑骨、彼此隔多远——都属于这个实例，共享同一个选择与包围盒。剪辑页不提供“按部件选”“按组选”“按骨选”。

不再有：

- `Mode = 'object' | 'edit' | 'skeleton'`
- `BoneRef`
- `Selection.bones`
- `visibleIn` 的骨架分支
- `expandGroups`
- `boneSelection`
- `nextMode`

### 4.2 命令表收成剪辑页的封闭表

```text
seek / play / pause
select.instance / clear.selection / box.select
select.bid
move.instance
add.instance / del.instance
edit.clip
pose.add        // 只读姿态通道 + 行为；已拍板保留
undo / redo
```

不再有：

```text
mode
select.bone
bone.*
bind.*
group.*
```

`arch-4 G6` 的要求是“不在表里的不是灰掉，是没有”。剪辑页不应该靠 disabled 隐藏绘画命令，应该根本不注册。

---

## 5. 剪辑页画布设计

### 保留

- 世界渲染：`runtime/render` / `host/app/canvas` 的现有绘制。
- 实例命中、外框、选中高亮。这里的“实例”是**素材实例**：包围盒取该素材**所有部件在当前时刻的几何并集**，不按可见性 / 绑定 / 骨 / 组拆选；有骨 / 无骨一样，部件隔得再远也装进同一个盒。
- 拖动摆位：pointerdown 选素材实例，pointermove 出 `dragPreview`，pointerup 一次 `move.instance`。
- 播放头 / 时间变化时的重绘。

### 剥离

- `CanvasArea.tsx:91-108` 的 `mode === 'skeleton'` 分支：不画骨、不压暗实例、不拖骨。
- `canvas/pointer.ts` 的 `skeleton` 命中 / 拖骨 / 绑定点拾取分支。
- `Editor.tsx:82` 把 `bones.edit` 传给画布。
- 任何 `visibleIn === 'skeleton'` 的过滤。

### 新增 / 保留的交互

- 单击选实例；Shift 加选；空白处清除选择。
- 拖动改位置；松手落一条 clip 行为或更新现有行为（沿用当前 `useMoveInstance` 的写入口，不新开内存写路径）。
- 选中行为块时，画布可以高亮该行为影响的实例；这是剪辑页的反馈，不是素材编辑。

### 不做

- 点 / 边 / 面命中。
- 骨命中、骨手柄。
- 绑定拾取。
- 框选后批量改素材。
- 按组 / 部件 / 骨单独选择：剪辑页只有“素材实例”这一级可选对象。

---

## 6. 坞与侧栏设计

### 保留 / 改造

| 区域 | 处理 |
| --- | --- |
| 顶部工具条 `ToolBar.tsx` | 删除三态开关；只留剪辑页动作（播放、选择模式如果需要、撤销） |
| 侧栏 `SidePanel.tsx` | 保留工程 / 场景 / 素材列表；删除 `BoneTree`、`onAddRoot` |
| 检查器 `Inspector.tsx` | 选中素材实例 → 实例 / 行为参数；选中行为块 → 行为参数；删除 `BonePanel` 分支 |
| 时间轴 `TimelineDock.tsx` | 保留 |
| 行为坞 | 保留 `params.ts` 驱动的参数表 |
| 姿态通道（已拍板保留） | 新增窄坞，只列素材暴露的 `pose:<骨>` 通道；不含骨树 / 父骨 / 长度 / 绑定 |
| `BonePanel.tsx` | 从剪辑页移除；绘画台继续用；若共享纯函数，只共享 `boneTreeOf` / `parentChoicesOf` 这类只读计算 |
| `PartBinds.tsx` | 从剪辑页移除 |
| `patch-bind.ts` / `patch-groups.ts` | 剪辑页不再引用写入口；组按素材内部处理 |

### `pose:<骨>` 的具体约束（已拍板保留）

- 数据只读：从当前素材的只读快照里取骨 id / 名称 / 可动范围；不拿 `rigStore` 的可写句柄。
- UI：`PoseChannels` 列表 + 参数表；选中通道后创建 / 编辑 `pose:<骨>` 行为。
- 仍属于剪辑命令：`pose.add` 写的是 clip 行为，不是 `proto.json`。
- 不出现：加子骨、删骨、换父、静息角、长度、骨名、绑定、权重。
- 骨不是可选对象；剪辑页选中的始终是素材实例或行为块，姿态通道只是行为参数入口。

---

## 7. 共享与复用

### 可直接复用（无状态）

| 资产 | 说明 |
| --- | --- |
| `contract/*` | schema / 类型；两边都只能读 |
| `runtime/render*`、`runtime/interpreters/*` | 纯渲染 / 纯解释；不持有页面状态 |
| `host/components/canvas/*` | 已有画布基础件；只做绘制 |
| `host/store/useSnap` | 只读快照订阅；不写页面状态 |
| `host/app/canvas/view.ts` | 视图变换纯函数；绘画台已 import，继续用 |
| `host/app/params.ts` | schema → 字段清单；纯函数 |
| `host/app/canvas/hit.ts` | 实例命中纯函数；剪辑页用，绘画台也可用 |

### 不共享

- `host/app/session.ts`、`host/paint` 的页面 session；
- `host/app/state.ts` 的 store；
- `commands.ts`；
- `ToolBar` / `SidePanel` / `BonePanel` / `PartBinds` 这类“页面坞”；
- 任何 `Mode` / `Selection.bones` / `drawStore` / `rigStore`。

### 关于“代码留在原地”

- 本批不新建 `lib/`；后续按第 12 节评估，两边都需要的纯逻辑再抽共享层。
- 纯函数可以留在原路径，通过直接 import 复用；如果路径在 `host/app` 下但绘画台也要用，保持原路径，不为了“好看”搬家。
- 绘画专用的 `useBoneEdit` / `useBoneDelete` / `BonePanel` / `PartBinds` 的 owner 应是 `host/paint`。实施时可以迁回 `host/paint/hooks` 或 `host/paint/docks`；如果暂不迁，至少剪辑页不再 import / 实例化，避免继续扩大跨页债。

---

## 8. 实施阶段

### P0 · 守卫与基线

1. 在 `host/app` 加静态守卫：不得出现 `骨架` / `BonePanel` / `useBoneEdit` / `select.bone` / `加根骨` / `绑定` 等结构入口（pose 通道除外，单独 allowlist）。
2. 给现有剪辑功能补 smoke：打开工程、选实例、拖动、时间轴、播放、编辑行为、撤销。
3. `vite.config.ts` 增加 `paint` 入口；确认 build 产物有 `host/paint/index.html`。
4. 不改行为，只加测试 / 构建入口。

### P1 · 会话与画布剥离

1. `session.ts` 收成 `ClipSession`；删 `Mode` / `BoneRef` / `Selection.bones` / 骨架 `visibleIn` / `expandGroups` / `boneSelection` / `nextMode`。
2. `state.ts` 去掉 `drawStore` / `rigStore`；`timelineStore` 只保留剪辑选择。
3. `commands.ts` 收成剪辑封闭表；删 `mode` / `select.bone` / `bone.*` / `bind.*` / `group.*`。
4. `CanvasArea.tsx` / `canvas/pointer.ts` 删除骨架分支与拖骨。
5. `Editor.tsx` 删除 `bones.edit`、`onAddRoot`、`onDeleteBone`、`onBindPart` 的传递。

### P2 · 坞与侧栏

1. `ToolBar.tsx` 删除三态。
2. `SidePanel.tsx` 删除骨树 / 加根骨。
3. `Inspector.tsx` 删除 `BonePanel` 分支；实例 / 行为参数保留。
4. `BonePanel.tsx` / `PartBinds.tsx` 从剪辑页移除；绘画台保留。
5. 新增 `PoseChannels`：只读素材接口，只列 `pose:<骨>` 通道，不出现骨结构。
6. `useShell.ts` 去掉 `useBoneEdit` / `useBoneDelete`；`commit.ts` 去掉 `dropBoneTracks`。
7. `CanvasArea.tsx` 的命中 / 包围盒按“素材实例”算：一个素材一个盒，罩住所有部件，有骨 / 无骨一样。

### P3 · 验证与收口

1. `npm run check` 全绿；`check-layers / check-size / check-migrate` 全绿。
2. 实机：`host/app` 无三态、无骨树、无绑定；能创建实例、拖动、时间轴、播放、编辑行为、撤销。
3. 实机：`host/paint` 仍能完成素材编辑。
4. 构建：一个 app 产出四个页面入口。
5. 更新 `change.log` / 相关 TODO / 截图。

---

## 9. 验收清单

- [ ] `host/app` 不出现「对象 / 编辑 / 骨架」三态。
- [ ] `host/app` 不出现骨树、加根骨、删骨、换父、绑定、权重、静息角、长度、骨名。
- [ ] `host/app` 不出现 `Mode` / `BoneRef` / `Selection.bones` / `drawStore` / `rigStore`。
- [ ] `commands.ts` 不再注册 `mode` / `select.bone` / `bone.*` / `bind.*`。
- [ ] 剪辑页仍能打开工程、创建实例、拖动、时间轴、播放、编辑行为、撤销。
- [ ] 一个素材 = 一个可选实例：有骨 / 无骨、远隔部件、绑定 / 未绑定都只出一个包围盒，不能按组 / 部件 / 骨拆选。
- [ ] `pose:<骨>` 只通过只读通道创建行为，不能改结构。
- [ ] `vite.config.ts` build input 含 `paint`，构建产物有绘画台页面。
- [ ] `npm run check`、`check-layers`、`check-size`、`check-migrate` 全绿。
- [ ] 本批不新建 `lib/`；共享层按第 12 节另行评估，不在剪辑页剥离这刀里混做。

---

## 10. 风险与已拍板项

已拍板：

1. **pose 保留**：剪辑页保留 `pose:<骨>` 行为，但只通过只读姿态通道；不得复用 `BonePanel` 的结构编辑。
2. **组不展开**：一个素材 = 一个剪辑实例；`Scene.groups` 不成为剪辑页可选集，`expandGroups` 应删。

实施风险：

1. **测试迁移**：现有测试可能通过剪辑页测绘画行为（因为剪辑页曾经有三态）。剥离时要把这些测试迁到 `host/paint`，不能为了测试保留越界入口。
2. **共享路径**：`host/paint` 反向 import `host/app/hooks/useBoneEdit.ts` 是既成事实；剥离时要么迁回 `host/paint`，要么明确 owner，不能继续让剪辑页实例化。
3. **构建**：`paint` 未进 build 是“一个 app 多页”的硬缺口，优先级高于视觉细节。
4. **包围盒**：要专门测“同一素材的部件隔很远”“有骨 / 无骨”“绑定 / 未绑定”三种情况都只出一个盒；不能沿用按部件求盒的旧命中。
5. **不要用 disabled 冒充边界**：剪辑页不注册绘画命令；不是把按钮灰掉。

---

## 11. 一句话总结

**剪辑页只拿素材的“接口”，不拿素材的“结构”。** 一个素材 = 一个实例，一个包围盒罩住它所有部件；画布只摆实例，时间轴只排行为，`pose:<骨>` 只作为只读通道使用；素材内部的点线面、骨树、绑定、权重全部留在绘画台。

---

## 12. 2026-12-13 追加：共享层口径改变

用户补充：绘画台与剪辑页已经是**一个 app 的多页**，不再按“两个 app”设边界。实例渲染（例如圆角）、世界渲染这类共性逻辑可以抽到 `lib/`，能少拐弯就少拐弯；素材自挂 `render` 仍可保留为接口，但不再因为“分 app”而拒绝共享。

这改变的是后续架构方向，不是当前这批的验收：本批仍只做剪辑页剥离，不顺手把渲染重构进 `lib/`，避免把“职责剥离”和“共享层搬迁”混成一条难回滚的改动。共享层单独开一批，先从圆角 / 实例渲染这种已经被两边同时需要的纯逻辑入手。

---

## 13. 2026-12-13 追加：教学片基线能力

对照 `anim/player` 的现状与 `player/docs`，本文第 3–6 节的职责矩阵还缺六组基线：**相机缩放/保持、实例变换与生命周期、注意力层、标注层、开窗/遮罩、字幕/拍点/音频/转场**。其中字幕、音频、标注、遮罩按“非舞台实例”处理：它们和舞台实例共享 id、生命周期与行为块，但 channel 不是 `stage`，不套世界包围盒；因此不需要给 `Clip` 再加 `subs` / `audio` 两套平行数组。`emphasize` 目前只有账本值、没有画面表现；旧 player 的 `derive`（1 个变多个）与新管线的 `derive`（骨角度派生）同名不同义，必须先改名。

详细的“要点册 + 缺口清单 + 待拍板项”见 `docs/reviews/2026-12-13-teaching-video-playbook.md`。本节的职责矩阵仍成立，但第 5 节“画布即取景”需要补成“世界画布 + 摄像头洞 + 洞外压暗”，第 6 节坞区需要补“相机 / 注意力 / 标注 / 字幕”的落位。文字实例的“文本框 vs 字号”与实例检查器的“公共模板 + 素材字段”见 `docs/reviews/2026-12-13-instance-inspector-design.md`。
