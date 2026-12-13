# 交接：把 `fn-over-80` 剩下的 22 个函数拆完（2026-12-14）

> 这份是**接手文档**，给另一个对话的人看。上面这份 `todo-paint-debt.md` §8 是施工日志（做过什么、踩过什么），
> 这里只写"现在到哪了、下一批怎么干、哪些坑别再踩一遍"。

## 1. 一句话现状

工程 `E:\github\animation-pipeline`（draw 绘画台重写版：TS + React 19 + zod）。
`npm run check` 里那条 `check-size` 的 **80 行函数硬线**是这一批的主线：原 32 个真身超线的函数已拆到 **22 个**，
每一批都按"拆一个 → 下调 `debt.json` → `npm run check` + UI 脚本 → 单独提交"走过，基线 **132 文件 / 1105 tests 全绿**。

## 2. 剩哪 22 个（`node tools/check-size.mjs --list-fn` 随时重列）

| 行数 | 函数 | 备注 |
| --- | --- | --- |
| 216 | `host/app/docks/BonePanel.tsx::BonePanel` | 最大的一块，还没动 |
| 185 | `runtime/interpreters/fig-fillet.ts::filletEdges` | 纯几何，属"运行时"批，最后做 |
| 169 | `host/paint/canvas/paint-canvas-create.ts::usePaintCreate` | 创建会话的钩子，状态多 |
| 158 | `host/app/CanvasArea.tsx::CanvasArea` | 剪辑页画布 |
| 145 | `writer/server.mjs::createWriterServer` | Node 侧，`tsconfig.host.json` 那套 tsc 管 |
| 130 | `host/paint/PaintShell.tsx::PaintRight` | 右坞取数组装 |
| 122 | `host/app/ProjectModal.tsx::ProjectModal` | 打开 / 新建面板 |
| 101 | `host/app/SidePanel.tsx::SidePanel` | |
| 102 | `host/paint/docks/SkeletonDocks.tsx::SkeletonPoseDock` | |
| 101 | `host/paint/docks/CreateDock.tsx::BrushPanel` | |
| 101 | `host/paint/hooks/paint-brush-session.ts::usePaintBrushSession` | |
| 98 | `host/cam/CamShell.tsx::CamBody` | |
| 92 | `host/paint/hooks/usePaintDraft.ts::useDraftWrites` | |
| 91 | `host/paint/docks/paint-edge-actions.ts::edgeDockActions` | 纯函数，好拆 |
| 89 | `runtime/interpreters/fig.ts::figEdit` | 分发器，拆时别动语义 |
| 89 | `writer/projectops.mjs::initProject` | |
| 87 | `host/paint/hooks/usePaintWeight.ts::useWeightActions` | |
| 84 | `host/app/Editor.tsx::Editor` | |
| 84 | `host/paint/docks/PaintSide.tsx::PaintSide` | |
| 83 | `host/app/docks/PoseChannels.tsx::PoseChannels` | |
| 83 | `runtime/evaluate.ts::evaluateAt` | 运行时核心，最后做 |
| 81 | `host/paint/canvas/PaintStageCanvas.tsx::PaintStageCanvas` | 上一批新拆出来的，刚好顶线 |

## 3. 一批怎么走（照抄就行）

1. **读全文，先分"取数 / 排版 / 判定"三段**，别按行数切。已经验证有效的切法：
   - 入参类型搬 `xxx-model.ts`（**不要带 `= 默认值`**，默认值留在分发处，否则会出现"两处默认"）；
   - "能不能点 / 该说什么话"这类判定搬成纯函数（`selectionInfoOf`、`pullReasonOf`、`editHintOf`）；
   - JSX 按语义块拆成小组件（一排按钮 / 一行 / 一个字段区）；
   - 拖拽、键盘这类 handler 收到 `xxx-drop.ts`、`useEscClose()` 里。
2. **改完立刻** `npm run check:types`（单跑 tsc 约 40 s），再 `node tools/check-size.mjs`。
3. **下调债表**：`debt.json` 的 `fn-over-80` 删掉对应 `file::name` 项、`count` 减 1、`where` 里的"N 个函数"同步改。
   不减会报"已修好但没下调"；这是故意的，别绕过。
4. **UI 回归**（涉及画面的都跑）：`node tools/shots.mjs docs/shots/<批次>/<脚本>.py`，跑完 `git checkout -- docs/shots`，
   未跟踪的 `docs/shots/**/*.png` 要删掉（脚本会重写字节）。
5. **整条门禁** `npm run check`（后台跑 + 轮询，别前台干等）。
6. **提交**：`git add` 按具体路径，禁 `git add -A`；一次编辑一次提交。

## 4. 四个已经踩过的坑（别再踩）

1. **`undefined !== null`**：把 `selectionDock = null` 这类解构默认值搬进 props 类型后，判空必须是 `!= null`，
   写 `!== null` 等于"没传也算有"，整块 UI 会消失且 tsc 不报。
2. **JSX 顺序是行为**：`PaintDocks` 里 `selectionDock` 夹在"点边面坞"和"实例属性"之间，重排成三组并列会把多选坞挤到骨架坞下面。
   拆之前先把旧 DOM 顺序抄下来，拆完逐段对齐。
3. **返回 JSX 的模块必须是 `.tsx`**：`ops-menu-model.ts` 里放了 `menuItem()`（返回 `<button>`），报一屏 `TS1005`，改扩展名即可。
4. **`check-size` 的名单是集合判据**：名单里已修好的会报"该下调"、名单外超线会红、改了名字（比如拆出 `PaintStageCanvas`）要把旧名换成新名。

## 5. 门禁偶发串味（**不要照着报错改代码**）

今天 8 次全量 `npm run check` 里 2 次报 39 / 55 条红，集中在 `cam-drag`（"世界视图没挂上"）、`track`、`bonetree`、
`paint-bind`、`store`；**同一批文件单跑 24/24 全绿，重跑全量也绿**。判为 `isolate:false` 下跨文件共享模块状态 + 并发 worker 次序
（`isolate:true` 实测要 411 s，9 倍，已否决）。纪律：

- 全量红了 → 先单跑失败文件（`npx vitest run tests/<路径>`）；
- 单跑绿 → 直接重跑全量，不要动代码；
- 只有单跑也红，才是真错。

## 6. 明确**不在**这批范围里的

- `debt.json` 的 `output-reads` 14 处收敛成 `layoutOfStage(project)`（债表里唯一的真风险，单独一批）。
- 视觉基线（`check:baseline`）：`body` 段三帧对不上是已知的图元换代；用户已定"文字被卡压住"留到做剪辑区时一起处理，**基线暂不挂进 `check`**。
- `dead-exports` 那 6 个纯类型词汇表：不处理，是口径。
- 用户并行在改、**不许碰**的文件：`host/components/canvas/raster2d.ts`、`runtime/interpreters/fig-paint.ts`、`text-layout.ts`。

## 7. 常用命令

```powershell
cd E:\github\animation-pipeline
npm run check:types                       # 两套 tsc（前端 + host/writer）
node tools/check-size.mjs                 # 只看行数硬线
node tools/check-size.mjs --list-fn       # 重列超线函数（带行数）
node tools/check-debt.mjs --show          # 三项债与 debt.json 比对
npm run check                             # 全量门禁（后台跑）
npx vitest run tests/host/paint.test.tsx  # 单文件复跑
node tools/shots.mjs docs/shots/m0/m0-check.py   # 起 vite(5199)+writer(5180) 跑 UI 脚本
```

夹具工程 `projects/_m0check`（`arm` 3 骨 2 部件 / `twoquad`）；`projects/` 与截图不进提交。
