# 2026-12-13 剪辑区调查 · 现在到底混进了什么

> **历史文档（已过期，仅作追溯）**：本文调查基于旧 `Clip` / `channels` / `behaviors` / `groups` 模型（基线 `661c3b1`）。现行剪辑区数据模型、界面交互、拍点/循环拍点与 PPT 导出以 [`docs/clip-area.md`](../clip-area.md) 为准，不要按本文恢复已删除的旧模型。

> 目的：在动 `host/app` 之前，把“剪辑页应该是什么”和“它现在多做了什么”查清。
> 基线：`661c3b1`，工作区干净。
> 依据：`docs/archs/arch-4.md` 的页面职责、用户已确认的职责分离口径、`host/app` 当前代码。
> 结论先行：**当前剪辑页 = 绘画台的对象态 + 骨架结构编辑 + 时间轴，不是“剪辑页”。**

---

## 1. 文档口径

`docs/archs/arch-4.md` 写得很直接：

- `:32-34`：只有一个**剪辑页**；它只做实例摆位、时间与行为，**不画素材、不改结构**。绘画台保持 draw 的职责边界，剪辑页拿到的是“说清了自己接口（`pose:<骨>` + 几何）的素材”。
- `:50`：两块的真实分界是 **素材内部**（结构、绑定、几何怎么长）与 **片子编排**（谁在哪、什么时候动）。
- `:54`：`host/paint/index.html` = 绘画台（素材列表 / 画布只画当前素材 / 骨架树与骨坞；没有段、时间轴、播放）；`host/app/index.html` = 剪辑页（实例摆位、时间轴、行为、播放；**没有骨架结构编辑**）。
- `G3`：共享白名单只有 `contract` 类型、世界渲染函数、`project` 只读快照 + `clipId` + `playhead`；**UI 组件不在状态白名单里**。
- `G7`：坞是“数据 → DOM”的 React 映射，画布是命令式孤岛；坞里不存工程数据副本。

用户本轮再次明确：

> “两者说白了一个 app，不同页但是也有可复用的东西。”
> “核心是基于 draw，不是脱离 draw。”

所以不是另起一套剪辑产品，而是**把 draw 已经分好的“素材内部 / 片子编排”落到两个页面上**。

---

## 2. 当前剪辑页实际有什么

### 2.1 对齐职责的部分（应保留）

| 能力 | 位置 | 判断 |
| --- | --- | --- |
| 打开工程、项目弹窗 | `host/app/ProjectModal.tsx`、`session.ts` | 保留 |
| 场景 / 素材列表 | `host/app/SidePanel.tsx` 的 scene / 素材部分 | 保留，但要去掉骨树 / 加根骨 |
| 画布世界渲染、选中实例外框 | `host/app/CanvasArea.tsx`、`canvas/` | 保留渲染与实例命中，去掉骨分支 |
| 实例拖动摆位 | `CanvasArea.tsx` + `useMoveInstance` | 保留 |
| 时间轴、播放头、播放 | `TimelineDock.tsx`、`useStage`、`timelineStore` | 保留 |
| 行为块选择与参数编辑 | `docks/Inspector.tsx`、`params.ts`、`patch-clip` | 保留 |
| 撤销 | `useUndo` / `commit` | 保留 |
| 创建 / 删除实例 | `useInstanceOps`、`useCreateInstance` | 保留 |

### 2.2 越界的部分（应剥离 / 迁回绘画台）

| 越界能力 | 代码位置 | 为什么越界 |
| --- | --- | --- |
| 顶部「对象 / 编辑 / 骨架」三态 | `host/app/ToolBar.tsx:5-40` | 剪辑页没有“编辑素材”态；`Mode` 只属于绘画台 |
| 画布按 `mode` 切骨架、压暗实例、拖骨 | `host/app/CanvasArea.tsx:91-108`、`canvas/pointer.ts` 的 `skeleton` 分支 | 剪辑页只摆实例，不编辑骨 |
| 加根骨 | `host/app/Editor.tsx:95`、`SidePanel.tsx:10,44-46` | 骨架结构编辑 |
| 删骨 / 换父 / 绑部件 | `Editor.tsx:110-120`、`docks/BonePanel.tsx`、`docks/PartBinds.tsx` | 素材内部结构 / 绑定 |
| 选中骨进 `BonePanel` | `docks/Inspector.tsx:71-90` | 剪辑页不应有骨选择 |
| `Selection.bones` / `BoneRef` / 骨架作用域 | `session.ts` 的 `Mode`、`BoneRef`、`visibleIn`、`boneSelection`、`nextMode` | 页面状态混入素材结构 |
| `drawStore` / `rigStore` | `host/app/state.ts:35-47` | 绘画台状态被剪辑页持有 |
| `useBoneEdit` / `useBoneDelete` | `hooks/useShell.ts:15-16,31-32` | 剪辑页实例化骨架编辑 |
| `dropBoneTracks` | `commit.ts:16` | 剪辑页提交路径带骨架 |
| `patch-bind` / `patch-groups` 写入口 | `Editor.tsx`、`commands.ts` | 绑定、组展开属于素材内部 |
| 构建入口缺 `paint` | `vite.config.ts` 的 `rollupOptions.input` 只有 `app / play / cam` | 一个 app 多页，但绘画台没进 build |

> `host/app/docks/BonePanel.tsx` 的特殊性：它**同时**承担“姿态行为（`pose:<骨>`）”和“结构编辑（加子骨 / 删骨 / 换父 / 静息角 / 长度 / 骨名 / 绑定）”。不能整块保留，也不能整块删；见第 4 节。

---

## 3. 状态与命令的现状

### 3.1 页面状态

`host/app/session.ts` 目前混了三种东西：

1. **剪辑页自己的状态**：`t`、`playing`、`selectedInstanceIds`、`selectedBid`、`dragPreview`、`sideView`。
2. **绘画台状态**：`Mode`（object / edit / skeleton）、`Selection.bones`、`BoneRef`。
3. **素材内部作用域**：`visibleIn` 的 skeleton 分支、`expandGroups`、`boneSelection`。

`host/app/state.ts` 里还保留 `drawStore`、`rigStore`；`timelineStore` 本身是剪辑状态，但选择结构里混入 `bones`。

### 3.2 命令表

`host/app/commands.ts` 同时有：

- 剪辑页该有：`seek`、`play`、`select.instance`、`select.bid`、`move.instance`、`add.instance`、`del.instance`、`edit.clip`、`undo`。
- 不该有：`mode`、`select.bone`、`bone.*`、`bind.*`、`group.*`（如果组按素材内部处理）。

`arch-4 G6` 的原则是“命令表可枚举、封闭；不在表里的不是灰掉，是没有”。当前表明显不是剪辑页的封闭表。

---

## 4. 已拍板的关键点

### 4.1 `pose:<骨>` 行为：保留，但只做只读通道

已拍板：**保留**。

- 素材侧已经承诺“说清自己接口（`pose:<骨>` + 几何）”。剪辑页完全不做 `pose`，骨骼动画就无法在片子里编排。
- 但剪辑页**不能**出现骨树、父骨、静息角、长度、绑定、删骨。

落地约束：

- 数据来源：只读素材接口（骨名 / 可动通道），不读 `rigStore` 的可写结构。
- UI：一个窄的“姿态通道”列表，能选通道、建 `pose:<骨>` 行为、调参数、看关键帧；没有加骨 / 删骨 / 换父 / 绑定 / 静息角。
- 不复用 `BonePanel` 整块；把 `PoseChannels` 做成剪辑页自己的坞，内部只复用 `params.ts` 与 `pose` schema。
- 这条等价于：**剪辑页能“用”骨架接口，不能“改”骨架结构。**

### 4.2 组（`Scene.groups`）：不展开，一个素材 = 一个剪辑实例

已拍板：**不在剪辑页展开组。**

语义按用户口径固定：

- 一个素材进入剪辑页，就是**一个实例**；素材上的所有部件，不管有没有绑骨、不管在素材里隔多远，都属于这个实例。
- 实例的选择 / 拖动 / 包围盒按**整个素材**算，不按组、不按部件、不按骨拆成多个可选对象。
- 有骨素材和无骨素材都必须有包围盒；包围盒罩住该素材**所有部件在当前时刻的几何并集**，不按可见性、绑定、骨、组拆选。骨不是剪辑页的可选对象，不因为“有骨”就换一套实例模型。
- 组仍然是素材内部的组织方式；`Scene.groups` 只影响素材内部渲染 / 编辑，不成为剪辑页的可选集。
- 当前 `session.ts` 的 `expandGroups`、`patch-groups` 的写入口属于越界，应删除或只留给绘画台。

### 4.3 实例变换的范围

剪辑页可以做：

- 拖动摆位（现有）。
- 通过行为参数改位置 / 缩放 / 旋转 / 透明度（如果 verb schema 已有）。
- 选择、框选、Shift 加减。

剪辑页不可以做：

- 改点 / 线 / 面。
- 改骨 / 绑定 / 权重。
- 改图层 z / 部件层级。
- 拆分 / 合并 / 布尔。

### 4.4 `host/paint` 反向 import `host/app/hooks/useBoneEdit.ts`

这是跨页依赖债。按“不抽 `lib/`、代码留在原地”的约束：

- 不能新造共享层；
- 绘画专用 hook 的 owner 应是 `host/paint`；
- 实施时可以“把文件迁到 `host/paint/hooks/`”，也可以“文件暂留 `host/app` 但剪辑页不再实例化”，但后者会让 owner 继续错位。
- 建议：**归回绘画台**；剪辑页不再 import 任何 `useBone*` / `BonePanel` / `PartBinds`。

---

## 5. 结论

1. 当前剪辑页不是“剪辑页”，是“绘画台对象态 + 骨架结构 + 时间轴”的合体。
2. 要保留的是：工程 / 素材列表、实例创建与摆位、时间轴、行为、播放、撤销。
3. 要剥离的是：三态、骨选择、骨树、加 / 删 / 换父、绑定、权重、骨架可见性、组展开、绘画 store。
4. 骨架接口只保留 `pose:<骨>` 行为，且必须换成只读的“姿态通道”坞，不能复用带结构编辑的 `BonePanel`；已拍板保留。
5. 剪辑页不展开组：一个素材 = 一个实例，包围盒罩住该素材所有部件（有骨 / 无骨都一样），不按组 / 部件 / 骨拆成多个可选对象。
6. 一个 app 多页的目标还没落地：`vite.config.ts` 的 build input 缺 `paint`。
7. 在删任何东西前，先加“剪辑页不得出现骨架结构入口”的守卫测试；否则删完会把现有测试和用户工作流一起打断。

> 下一步设计见 `docs/reviews/2026-12-13-clip-area-design.md`。
