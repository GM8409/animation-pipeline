# 交接：两个对话的分工（2026-12-14）

> 工程：`E:\github\animation-pipeline`（draw 绘画台重写版：TS + React 19 + zod）。
> 目的：把"全量测试偶发串味（cam 一带报警最多）"和"`fn-over-80` 拆函数"两件事**分给两个对话同时做**，
> 各自动自己的文件，不碰对方的范围。施工日志见 `todo-paint-debt.md` §8。
>
> **状态（2026-12-14 晚）：A 区已交付**（`8a905ba` dispatch 墙钟改同进程相对基线 + `track` 补 `root.unmount`；
> `7df5c13` 把性能门禁整体拆出成 `tools/bench-scene.mjs` / `npm run bench`，测试只验内容一致）。
> B 区已拆到 `fn-over-80` 18 条，并按新口径**冻结 87–102 一档**（见 §8「拆函数的分界」），
> `CamBody` 98 行因此也留在原地不用拆。下面 A 段内容是当时的分工记录，留作背景。

## 0. 一页速览

| | A（接手的对话） | B（原对话，继续） |
| --- | --- | --- |
| 任务 | 查清并修掉**全量跑时的跨文件串味**，重点是 `cam-drag` 一带 | 把 `fn-over-80` 剩下的 22 个函数继续拆小 |
| 可动范围 | `host/cam/**`、`tests/integration/{cam-drag,track,store,bonetree}.test.tsx`、`tests/host/paint-bind.test.tsx`、`vitest.config.ts` | `host/paint/**`、`host/app/**`、`runtime/**`、`writer/**`、`debt.json` |
| 硬约束 | 不许开 `isolate:true`、不许改断言降到"能过" | 不许碰 `host/cam/**`、不许动测试文件 |
| 共同 | `npm run check` 必须 132 文件 / 1105 tests 全绿；提交按具体路径 `git add`；跑完脚本 `git checkout -- docs/shots` | 同左 |

**判据**：两边都改完后，`npm run check` 连跑 3 次不许再出现"单跑绿、全量红"。

---

## A · 接手方的范围：cam 一带的串味

### A.1 现象（实测数据，不是猜）

- 今天 8 次全量 `npm run check` 里 **2 次红**：一次 39 条、一次 55 条；
- 失败集中在：`tests/integration/cam-drag.test.tsx`（5 条全红，报 `世界视图没挂上`）、
  `tests/integration/track.test.tsx`（9–12 条）、`tests/host/bonetree.test.tsx`（3 条）、
  `tests/host/paint-bind.test.tsx`（4 条）、`tests/integration/store.test.tsx`（3 条）、`tests/integration/open-flow`、`project-modal`；
- **同一批文件单跑 24/24 全绿**（`npx vitest run tests/host/bonetree.test.tsx tests/host/paint-bind.test.tsx tests/integration/cam-drag.test.tsx tests/integration/track.test.tsx`），
  重跑全量也绿；
- 两次红都发生在"同一台机器上还有 vite(5199) / writer(5180) 在跑、刚跑完 UI 脚本"之后。

### A.2 已经排除的方向

- **不是某次拆函数改坏的**：红过的那几个文件当天代码没变（`cam-drag` 整批没动过）；单跑永远绿。
- **`isolate:true` 已量过不能用**：全量 411 s（现在 32–48 s，9 倍），且全量跑时 `lock-to-file` 的"重读之后再写就通了"报 `/op 500`，单跑 6/6 过。**保持 `isolate:false`**。

### A.3 具体要看的地方（按可疑度排）

1. `tests/integration/cam-drag.test.tsx:47-70` —— `beforeEach` 新建 `div` + `createRoot`，`mount()` 断言 `host.querySelector('[data-testid="world"]')`。
   `WorldView`（`host/cam/WorldView.tsx:55` 那个 `data-testid="world"`）在什么条件下**不渲染外层节点**？
   先查它的早退分支、`useLayoutEffect` 里量尺寸 / `ResizeObserver` / `clientWidth===0` 的门槛——happy-dom 下若某次全量跑时尺寸读成 0，就会整块不挂。
2. **`projects/demo` 是磁盘夹具**：这一族测试都 `readFileSync(process.cwd()/'projects/demo/...')`（`cam-drag.test.tsx:24-40`）。
   `tools/shots.mjs` 跑 UI 脚本时会**重启 writer**（`projects/_m0check`），确认它 / 任何脚本有没有顺手写 `projects/demo`。
   若夹具被写过，`validate` 会失败（会报 schema 错，不会报"没挂上"），但值得先排除。
3. **模块级可变状态**：`isolate:false` 下同 worker 内多个测试文件共享模块实例。找 `host/app/state.ts` 一带的单例 store、
   `host/store/dispatch.ts` 的 `setActive`、`host/app/lookup.ts` 之类的模块级缓存——谁没在 `finally` 里清，后面读到的就是别人的。
   已知纪律：凡是 `setActive` 的用例必须 `finally` unmount（`paint-bind` / `inspector` / `bonetree` 已是这么写的）。
4. **`IS_REACT_ACT_ENVIRONMENT` 全局旗标**：`cam-drag.test.tsx:21` 在模块顶层置真。多个文件都这么干，谁改成 `false`/没置，`act` 行为会变。
5. **并发/端口**：全量红的两次都伴随 vite/writer 在跑。先做个对照实验：**关掉 5199/5180 再跑全量 3 次**，若不再红，
   就是环境侧（文件句柄 / 端口 / 监听器）而不是测试逻辑——这也要写清结论，因为"人肉 CI"就是在这台机器上跑。

### A.4 修法边界

- 只许改：`host/cam/**`、上面列的 5 个测试文件、`vitest.config.ts`（可以调 `pool` / `maxWorkers` / `sequence`，**不许开 `isolate:true`**）。
- 不许：把断言放宽、加 `try/catch` 吞错、`retry` 掩盖（真需要 `retry` 必须先解释为什么这是可接受的）。
- 改完要交：**根因一句话** + **复现方式**（跑几次能复现）+ **连跑 3 次全量的结果**。
- 若最后证实是"环境侧"（vite/writer 在跑才红），也要落一条纪律到 `todo-paint-debt.md` §8，别只留在对话里。

---

## B · 原对话这边的范围：继续拆函数

### B.1 现状

`fn-over-80`：32 → **18**。已拆的 11 批各自提交（`4687fbc` `e4933d1` `01c122e` `9d63ca9` `e2285ae` `42c2295` `34f8465`
`ab91182` `83dc2db` `b563143`），基线 132 文件 / 1105 tests 全绿。`node tools/check-size.mjs --list-fn` 随时重列。
**新口径：80 行只当新代码上限，存量 87–102 一档冻结不拆**，只动 ≥120 的四个。

### B.2 我接下来会动的文件（接手方别碰）

```text
host/paint/PaintShell.tsx::PaintRight
host/paint/canvas/paint-canvas-create.ts::usePaintCreate
host/paint/canvas/PaintStageCanvas.tsx::PaintStageCanvas
host/paint/docks/CreateDock.tsx::BrushPanel
host/paint/docks/PaintSide.tsx::PaintSide
host/paint/docks/SkeletonDocks.tsx::SkeletonPoseDock
host/paint/docks/paint-edge-actions.ts::edgeDockActions
host/paint/hooks/paint-brush-session.ts::usePaintBrushSession
host/paint/hooks/usePaintDraft.ts::useDraftWrites
host/paint/hooks/usePaintWeight.ts::useWeightActions
```

`host/app/**`（`BonePanel` 216 / `CanvasArea` 158 / `ProjectModal` 122 / `SidePanel` 101 / `Editor` 84 / `PoseChannels` 83）
排在绘画台之后；按 2026-12-14 的新口径，只有 ≥120 的三个才真拆，`SidePanel` / `Editor` / `PoseChannels` 冻结。

**`host/cam/CamShell.tsx::CamBody`（98 行）**：原本划给 A 区顺手处理；A 区已交付且不拆它，按新口径它落在 87–102 冻结档，B 区也不动。
`runtime/**`（`filletEdges` 185 / `figEdit` 89 / `evaluateAt` 83）与 `writer/**`（`createWriterServer` 145 / `initProject` 89）放最后单独一批。

### B.3 一批怎么走（已跑通 7 次的套路）

1. 先分"取数 / 排版 / 判定"三段，别按行数切：入参类型搬 `xxx-model.ts`（**不带 `= 默认值`**）、
   判定搬纯函数（`selectionInfoOf` / `pullReasonOf` / `editHintOf` 这类）、JSX 按语义块拆、handler 收进 `xxx-drop.ts` / `useEscClose()`。
2. `npm run check:types` → `node tools/check-size.mjs` → 下调 `debt.json`（删 `file::name`、`count` 减 1、`where` 的"N 个函数"同步）。
3. 涉画面的跑 `node tools/shots.mjs docs/shots/<批次>/<脚本>.py`，跑完 `git checkout -- docs/shots` 并删掉未跟踪的 png。
4. `npm run check`（后台跑 + 轮询）→ 单文件复跑 → `git add` 具体路径 → 一次编辑一次提交。

### B.4 四个坑（已写进 §8，接手方也不用管）

`undefined !== null`（判"外部没给"用 `!= null`）、JSX 顺序即行为、返回 JSX 的文件必须 `.tsx`、
`check-size` 的名单是集合判据（改名要换名）。

---

## 共同红线

- 不许碰用户并行在改的三个文件：`host/components/canvas/raster2d.ts`、`runtime/interpreters/fig-paint.ts`、`text-layout.ts`。
- `projects/`、`docs/shots/**/*.png` 不进提交。
- 端口：vite **5199**（`http://localhost:5199/host/paint/index.html`）、writer **5180**；`node tools/shots.mjs` 一条命令起服务并跑脚本。
- 视觉基线（`check:baseline`）**暂不挂进 `check`**，"文字被卡压住"等做剪辑区时一起处理——不是 A 的任务，也不是 B 的。
