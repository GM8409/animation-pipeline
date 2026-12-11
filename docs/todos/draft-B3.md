# draft-B3 · 外壳（2026-12-26 → 12-31）

> 依据：arch-0 ~ arch-4 与 todo-0。只写计划，不写实现。B3 交付见 T2：React shell（rail + side panel + canvas 孤岛 + 两个 dock）、`useSnap` / `dispatch`、命令表、A7 的验收打点（T2-B3）。

## 要动的文件

- 编辑入口页面：`edit.html`（E2：编辑态唯一入口，播放器什么都不挂；B3 只做编辑壳）。
- 坞（dock）组件：两个，G1 说新增的是时间轴坞、属性坞；G7 给了登记草案 `defineDock({ id, requires, Component })`。
- 时间轴最小组件：B2 已交付（显示块 + 拖右端改 `dur`，T2-B2），B3 把它挂进坞，组件放在平级 `ui/` 目录（G8），不叫共享层、零状态。
- 命令表：绘画区一张封闭命令表，按模块登记进 `command.<模块>`（G5/G6）；B3 只动绘画区侧，`cam.*` 属 B4（G6）。
- 状态树：`draw` / `rig` / `timeline` 三棵树属绘画区，不落盘，写回工程只走 `op`（G10.1、E5）。
- 信息不足：缺壳本身的文件清单（入口之外的 shell 组件文件、store 文件、dock 注册文件叫什么、放哪个目录）——arch 只给了 `ui/`、模块名，没给新工程的 host 目录树（卡住"建哪些文件"这一步）。
- 信息不足：缺 B3 壳与绘画台既有 `command.js` / `modePolicy.js`·`modes.js` / `dockRegistry.js`·`dockOps.js` 三件套的关系——G1 说"往这三张表里各加一行"像是复用，T2-B0 却是从零新建 Vite 工程，两套说法没接上（卡住"扩既有框架还是另建"这一步）。

## 数据结构形状

- `useSnap(selector)`：出只读快照；`dispatch(cmd)`：出去改（G7）。坞里不许存工程数据副本，`useState` 只存视图态（未提交草稿、折叠、滚动位置，G7）。
- 快照读的是 `InstanceView`（D3）：`id / box / alpha / focus / z / spec`；`InstanceView` 每帧算、永不落盘（D2）。
- 命令（G6 绘画区封闭表，B3 用到的）：`select` / `seek` / `play` / `drag.edge` / `toggle.dock` / `手控.<action>`，前缀 `shape.*` / `rig.*` / `behav.*`。
- `defineDock` 草案（G7，G13 未拍板）：`{ id: string, requires: 'instance'（无选中实例不渲染，空态由壳管）, Component }`。
- 状态三档（G11）：工程（行为/参数/拍子/视口关键帧，文件权威）；工作区（坞开合与宽度、当前编辑面、窗口位置，本地设置，不进工程不进 git）；会话（选中谁、播放头、拖拽临时值，内存，刷新即失）。
- op 通道形状：`UI → command → op → 工程文件 → 重新 load → 一帧`（G6、E5.3）；编排行为存盘形态为 `Behavior = { id, action, at, dur, params }`（D3、B8）。
- 信息不足：缺"坞里改一个数值"对应的命令名与 `POST /op` 请求体 schema——G6 点名 `set.spec` 在模块里不存在，而 T2-B3 验收要求"坞里改一个数值 → op → 文件"，改数值走哪条命令、payload 长什么样，文档没给（卡住"坞属性面板接 op"这一步）。

## 验收怎么跑

1. 坞里改一个数值 → 画面变 → 刷新仍在，走完 `UI → command → op → 文件`（T2-B3、E5）。
2. 播放 10 秒，canvas 区 **0 次** React re-render；拖动 1 秒，re-render **≤1 次**（松手那次）（A7、T2-B3）。
3. 打点必须留在代码里，不靠肉眼（T2-B3："A7 是铁律，不是感觉"）。
4. T3：批末 `npm run check` 绿 + 一个能打开的东西 + 验收结论（过了/没过/为什么）写进 todo；一批一次 commit（T3）。
- 信息不足：缺 re-render 计数打点的采集位置与方式（计数器挂在 React 渲染层还是 canvas 孤岛侧、怎么在测试里读出来）——T2-B3 只说"留打点"，没给形式（卡住"第 2 条验收怎么自动化"这一步）。

## 风险

- G13 两项未决（状态订阅、坞登记形状）死线在 B3 前，未拍板不许开工（T4）。
- A7 无打点则验收不可证，本批等于没交（T2-B3）。
- 坞里存工程数据副本，undo 后各处不一致，且没有一处是权威（G7）。
- 坞开合若误改世界/视口，会"拉一下时间轴，卡跑出画外"（G4）。
- ref 直写 `textContent` 逃生口变默认写法，坞会跟着 pointermove 跑（G7）。
- 砍单预案：坞组件化可退回手写 DOM（T6.4）。

## 待确定点

1. **状态订阅方案未定**：自研 `useSyncExternalStore` 薄封装（几十行零依赖）还是引现成 store（G13）；T4 死线 B3 前，现状未定。卡 `useSnap`/`dispatch` 实现。
2. **坞的登记形状未定**：沿用绘画台 `dockOps` 的 `{id, title, enable, run}` 再加 `Component`，还是另起只面向组件的登记（G13）；G7 的 `defineDock` 只是草案。卡两个 dock 挂载。
3. **"手控写回"的通道冲突**：T0 说"能被手控台拖动一个实例并写回文件"，但 G12 明确"不做编排时在画布上拖实例"，G6 又说 `drag.instance` 在模块里不存在；T2-B3 验收实际写的是"坞里改一个数值"。拖实例、拖数值、拖时间块三者指哪个，未对齐（T0 / T2-B3 / G12 / G6）。
4. **`set.spec` 被 G6 判不存在，坞改数值却要写回文件**：改参数的命令名与 op 形状缺失（G6 / T2-B3）。
5. **undo 路由归属**：arch-0 §七 列手控三路由 `GET /scene`、`POST /op`、`POST /undo`，T2-B0 只交付前两个；B3 壳要不要 undo 入口、`.bak` 由谁触发，未说（arch-0 §七 / A8 / T2-B0 / T4）。
6. side panel 在 B3 装什么：G1 只描述了绘画台现状（原型/图层，带 resizer），新项目侧栏职责未定义（G1）。

## 已知坑

- 禁止 `react-konva` / `react-three-fiber` 一类把画布托管给 React 的方案（A7）。
- 面板只问素材三张清单（`spec` 键、通用动作、私有动作），不许 `if (is3D)` / `if (isText)` 分支（B7）。
- 命令是唯一入口，不许面板直接改内存再同步文件（G6）。
- 坞占布局挤小主画布，只改 `output` 像素，不改世界与视口（G4）。
- `InstanceView` 是 `render(t)` 中间产物，坞拿到只读快照，改它不生效，想改就发动作（D2 / D6.2）。
- 选中态、播放头是会话态，写进文件会让 undo 把"选中"也撤了（G11）。
- 写函数签名只收自己模块的树，`DrawState` / `CamState` 是 brand 类型，越界编译不过（G10.2）；`cam` 属 B4，本批不建。
