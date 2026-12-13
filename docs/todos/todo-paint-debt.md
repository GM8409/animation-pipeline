# todo-paint-debt · 绘画台技术债复核（M0–M4 收口后，2026-12-14）

> 触发：M0–M4 全部完成、`npm run check` 126 文件 / 1085 tests 全绿之后，回头收一收"这几十个文件里哪些在漂"。
> 输入：`docs/archs/arch-6.md`（债务额度制度）、仓库根的 `debt.json`（唯一落数表）、本批 36 条台账。
> 方法：**纯读代码 + 重新计数**（每条都写 grep 得到的 file:line）；不做 UI 手测，本轮不改行为。
> 结论先给：存量 7 条里 **2 条恶化、1 条好转一半、4 条仍成立**；本批新增的债主要是"同一种动作写了三份"和"目录平铺"两类。

---

## 0. 先对齐制度：`debt.json` 现在没人守

`arch-6.md:156-167` 定的是"额度制"：每次 `check` 重新统计，任何一项超过 `debt.json` 就红；改好了必须同步下调。但现状是：

- `package.json` 的 `check` = 两套 tsc + `check-size` / `check-layers` / `check-migrate` + vitest，**没有 debt 这一项**；
- `tools/` 下没有 `check-debt.mjs`；
- `debt.json` 的 `updatedAt` 停在 `2026-12-11`，里面的数字此后没人再核。

所以"债务可计数、不可增长"这半条目前只停在文档上。这份复核顺手把每个数重新量了一遍，供后面把门禁补上时直接用。

---

## 1. 存量 7 条复核

| id | 记的数 | 复核结果（2026-12-14） | 结论 | 建议 |
| --- | --- | --- | --- | --- |
| `render-exports` | `runtime/render.ts` 值导出 **8** | 仍是 8（`buildStage / clipAt / ledgerOf / frameAt / camOf / layoutFor / render / screenBoxOf`），仍顶在 `check-size` 的 8 上限 | 成立 | 其中 **`ledgerOf` 全仓只在定义处出现一次**（`runtime/render.ts:130`，测试也没用）——先把它内部化，立即降到 7，给后面留一格 |
| `output-reads` | `project.output` 被 **11** 处各读一次 | **14 处**：`render.ts:240,289,304` / `host/film/main.ts:65,66,98,99` / `host/paint/canvas/paint-scene.ts:21,22` / `host/app/CanvasArea.tsx:105,117,118` / `host/cam/CamShell.tsx:84` / `host/cam/WorldView.tsx:43` | **恶化（+3）** | 新增的是绘画台画布尺寸（`paint-scene` 2 处）。`layoutOfStage(project)` 收敛这条仍然值得做，但先把这个数改对，别让它继续悄悄涨 |
| `keys0-nonframing` | `keys[0]` 非取景用途 **2** | 只剩 **1** 处：`host/cam/patchCam.ts:75` | 好转一半 | 下一次动 cam 时顺手换成 `camAt(keys, local)`；同步把数字改成 1 |
| `point-no-paint` | `point` 只进账本 / hash，画面无消费 | 仍成立：`render.ts:161` 与 `:219` 只是把 `relation` 透进 `InstanceView` / 账本，没有指针、连线或高亮 | 成立 | 要么补消费面，要么在 arch-1.7 写明"point 是语义标注，不画"（一句话就能结案） |
| `carry-missing` | 跨段 carry 未实现 | 仍成立：`evaluate.ts:297-298` 注释明说"接续上一段的末态要 B8 的 carry 表，这里不假装知道" | 成立 | 等 clip 多段实际编排时再做，别提前实现 |
| `type-on-code` | `engine:'code'` 原型上的 `type` 只进 hash | 仍成立：`code.ts` 的 draw 入参里没有 `content`，`ATTR_GROUPS` 只在校验 `writes` 时用 | 成立 | 同 point 那条，先文档化 |
| `mask-second-proof` | 框外压暗只有"框外是底色"一张实测图 | 仍缺：`docs/shots` 下没有 mask 对比图（`verify/` 32 张、`m0–m4` 里都没有） | 成立 | 等 cam 页那批再做，一张截图的事 |

---

## 2. 本批（M0–M4）新增 / 放大的债

### 2.1 P0 · 同一种动作写了多份（纯收拢，不改行为）

**① HTTP 信封 5 处（4 种形状）。** 都是"拼 headers + fetch + 读 `{ok, errors}` + 抛/返回一句人话"：

- `host/store/dispatch.ts:111` `postDoc`、`:142` `createProto`
- `host/paint/ops/paint-ref-apply.ts:30-44` `uploadRef`（二进制）、`:47-55` `deleteRef`（DELETE）
- `host/paint/hooks/usePaintProject.ts:47-63` `run`（本轮新增，**和 `createProto` 几乎同构**）

→ 收敛成 `postJson(target, route, body)`（文件上传另开一个 `postBinary`），4 处调用点各减 10 行左右。风险低，现有 1085 tests 能覆盖。

**② "命令 + 整份重读 + `sceneStore.set`" 3 份。**

- `host/paint/hooks/useProtoCreate.ts:22-50`（建素材）
- `host/paint/hooks/usePaintProject.ts:45-63`（本轮：复制 / 改名 / 删除）
- `writer` 侧返回整份 scene 的其它命令（`/op` 走 `postDoc` + 调用方局部更新，是另一条路）

三处的差别只在"成功之后选中谁、状态栏说什么"。→ 抽一个 `useSceneCommand`（`target → 命令 → loadScene → store.set`），各调用方只留"成功回调"。**这是我这轮最该重写的一段**：当时明明有 `useProtoCreate` 的模板，却又手写了一遍。

**③ 错误文案两种口径。** `useProtoCreate.ts:42-45` 把 `SceneError.issues` 全 join；`usePaintProject.ts:17-18` 的 `lastText` 只取第一条。同一类失败（schema 报 3 个字段）在两处说法不一样 → 统一走 `SceneError` 的 issues 全量。

**④ 疑似死导出 13 个**（全仓只出现一次，含类型）。先列出来，逐条判定"删 / 留作公开 API"：

| 文件 | 导出 |
| --- | --- |
| `runtime/render.ts` | `ledgerOf` |
| `runtime/interpreters/fig-bool-kernel.ts` | `BOOL_EPS` |
| `runtime/interpreters/fig-strokes.ts` | `strokePointsOf` |
| `host/paint/canvas/paint-overlay.ts` | `drawPartBox` |
| `host/paint/canvas/paint-canvas-rotate.ts` | `obbCornersOf` |
| `host/commands.ts` | `Command` |
| `contract/types.ts` | `ClipId` |
| `contract/schema/fig.ts` | `FigSpec`、`PoseSchema` |
| `contract/schema/verbs.ts` | `SeedGroup`、`PoseParams` |

`drawPartBox` 是"画选中部件的框"，现在画布已经走 `drawHandles` / `drawPoints` 那条，它多半是上一轮换手感的遗留。

`bones.ts` 的 `tipOf` / `drawAim` 原本也在这张表里，2026-12-14 已按决定**删掉**（见 §6 ④）：change-log-b5 记的"关节到指针虚线 + 角度读数"在 B8d3 重写拖拽时就没接回，留着是"功能没接"的墓碑；真要就专门重做一版，不靠这段旧代码。

**⑤ 测试里的类型绕过。** `tests/integration/proto-ops.test.ts` 里 `saved.bones[2]` 后面跟着一堆 `(b: { id: string })` 判型，是当时为了绕过 `Prototype` 三分支联合写的。改成 `FigProto` 收窄后可以直接 `.bones.map((b) => b.id)`。同类还有 `tests/unit/draw-import.test.ts` 的 `as unknown as`。

### 2.2 P1 · 结构

**⑥ `host/paint` 平铺 103 个文件**（101 个模块 + `index.html` + `main.tsx`）：

- `use*.ts` 29 个、`paint-*.ts` 52 个、`*Dock.tsx` 7 个、`Paint*.tsx` 13 个、其余 5 个（`backdrop.ts`、`PartBox.tsx`、`SkeletonDocks.tsx` 等）。
- 问题不是"文件多"，是**一层平铺之后找东西只能靠记名字**：`paint-canvas-*` 8 个、`paint-*-dock` 混在 hooks 里。建议按职责分四层：`canvas/`（画布与命中）、`docks/`（右坞 / 左栏）、`hooks/`（会话状态）、`ops/`（纯函数编辑操作）。
- 风险明确：这是一次**纯移动 + 改 import**，必须单独一批、不和任何行为改动混；`check-layers` 只管 import 方向，不管目录，搬完应该零判据变化。

**⑦ 两个文件顶死 400 行硬线**：`host/paint/canvas/PaintCanvas.tsx` 400、`runtime/interpreters/fig.ts` 400。再加任何一行就红。另有 6 个 ≥370：`PaintShell` 378、`PaintLayers` 377、`paint-canvas-down` 374、`usePaintWeight` 372、`fig-struct` 395、`fig-part` 391、`fig-weight` 389。

**⑧ writer 的"目录 + 登记表"纪律写了 5 遍**：`writer/projectops.mjs` 的 `createProto`，和 `writer/proto-ops.mjs` 的 `duplicateProto` / `renameProto` / `deleteProto` / `importDrawProto`。每份都在做"校验 → 建/删目录 → 写 `proto.json` → 改登记表 → 失败回滚"。→ 抽 `registerProto(root, {kind, doc})` 与 `withDirRollback(dir, fn)` 两个小函数，能把 184 行的 `proto-ops.mjs` 收到 120 行以内。

**⑨ 素材名规则是"手写第二份"。** `proto-ops.mjs:25-40` 的 `idOk`（一层目录名：非空、首尾无空格、不含 `/ \` 与控制符）本该和 schema 一起长在 `contract/schema/primitives.ts` 里——`IdSchema` 禁空白、却放行 `a/b`，所以我在 writer 侧另写了一条。现在只有这一处消费者，但下一个要"建/改名素材"的地方还会再写一遍。建议落 `ProtoKindSchema`，writer 引用它。

**⑩ `tools/import-draw.mjs` 自写参数解析**，与 `tools/project.mjs` 的 `parseArgs` 重复一份（且它还要特殊处理"`--kind` 的值可能带空格"）。→ 导出 `parseArgs` 复用它。

### 2.3 P2 · 验证与流程

**⑪ `check:baseline` 不在 `check` 里。** `package.json` 的 `check` 不跑基线，只有 `verify` 跑。基线是"画面别退"的唯一自动判据，容易整批忘掉 → 建议并进 `check`，或至少在收口文档里写成必跑项。

**⑫ 实测脚本依赖手动起服务。** `docs/shots/m0…m4/*.py` 全部假设 writer 在 5180、vite 在 5199，且要手动复位夹具（我这次改了 writer 代码后忘了重启，脚本会打到旧进程上）。→ 一个 `tools/shots.mjs`：起 writer（随机端口）+ 传 `?writer=`、跑脚本、停了收拾，脚本读环境变量而不是写死端口。

**⑬ `vitest` 是 `isolate: false`。** 同一个 worker 跑完所有文件，断言失败又没走到 unmount 时，残留 DOM 会把后面的用例一起带挂（M3-07 实测踩过，台账里有记）。要么改成 `isolate: true`（会慢），要么把它写成测试纪律：**每个 setActive 的用例必须在 `finally` 里 unmount**。

**⑭ 4 个 Python 脚本是证据、不是门禁。** 它们证明过 M1–M4 的行为，但不在 `npm run check` 里，重构时不会红。要不要进 CI 由你定；我的建议是先做 ⑫ 再考虑。

---

## 3. 自评：这轮（M0–M4）我写歪 / 写重的地方

不客气地列，按"如果再写一遍会怎么做"排：

1. **`usePaintProject.run` 是第三份同构流程**（②）。当时 `useProtoCreate` 就在同一个目录里，我没看就直接手写了 fetch + 重读 + set。合并时这 95 行里大概 50 行会被删掉。
2. **素材名校验绕过 contract**（⑨）。发现 `IdSchema` 不合适是对的，但就地写正则不对——那是典型的"第二份契约"种子，`check-migrate` 只能挡 zod，挡不住这个。
3. **`proto-ops.mjs` 四个函数各写一遍回滚**（⑧）。184 行里有约 40 行是同一套 mkdir / writeDoc / rm 的复制粘贴。
4. **测试为了绕联合类型用了 `as` 和行内断言对象**（⑤），可读性明显低于本仓其它测试。另外我用 PowerShell here-string 往测试文件尾部追加，导致文件结尾多了一组空行和一段"文件末尾才出现的 describe"，和上半部分风格不一致。
5. **`draw-import.mjs` 用 `any` 穿透**（`@param {any} draw`）。对"外来格式"这样处理可以接受，但代价是：draw 侧字段改名时没有任何编译期提示，只有测试兜。真要长期用，应该给 draw 形制一个只读 `DrawRig` 接口。
6. **`tools/import-draw.mjs` 自写解析**（⑩），明明同目录就有 `resolveProject` 的处理逻辑。

做得对、可以留作后面抄的三点，也记下来免得只写坏话：

- M4 三条 writer 命令都严格"先校验、再动磁盘、最后写登记表"，失败回滚，且单测覆盖了失败分支（`409`、`404`、回滚后登记表原样）。
- `--fs-root` 那条修的是**两个静默失败**（flag 被忽略 / 值变成位置参数），属于"文档写了但代码没生效"的典型，值得以后每批都查一遍"文档里提到的 flag 有没有被真正解析"。
- 参考图与素材命令都坚持"整份重读 `/scene`，不在内存里拼一半"，这条纪律避免了第二个真理。

---

## 4. 建议批次与验收

| 批次 | 内容 | 规模 | 验收 |
| --- | --- | --- | --- |
| **P0** | ① HTTP 信封收敛 + ② 命令流程抽 `useSceneCommand` + ③ 错误文案统一 + ④ 死导出逐条判定 + ⑤ 测试类型收口 + `ledgerOf` 内部化 | 半天 | 无行为变化：1085 tests 全绿、`docs/shots/m4/m4-proto.py` 与 `m3-ref.py` 回归通过、tsc/三关全绿；`debt.json` 的 `render-exports` 降到 7 |
| **P1** | ⑥ `host/paint` 分四层 + ⑧ writer 登记表抽函数 + ⑨ `ProtoKindSchema` 落 contract + ⑩ `parseArgs` 复用 | 1–2 天 | 纯搬：零判据变化，diff 里不应出现逻辑行变化；`check-size` 里 `PaintCanvas`/`fig.ts` 各留出空间 |
| **P2** | ⑦ 两个 400 行文件拆 + ⑪ baseline 并入 check + ⑫ `tools/shots.mjs` + `tools/check-debt.mjs` | 2–3 天 | `check` 一条命令覆盖结构/尺寸/契约/基线/测试/债务；shots 脚本不再依赖人工起服务 |

**为什么 P0 先做**：它全是"同一个动作的多份实现"，改完能直接用现有测试网证明等价；而且 ② 是我这轮自己造的，留着会继续被抄成第三份、第四份。

---

## 5. `debt.json` 建议落数（等批准后一次改对）

| id | 现在记的 | 建议改成 |
| --- | --- | --- |
| `render-exports` | 8 | 7（摘掉 `ledgerOf` 之后）；未摘前仍 8 |
| `output-reads` | 11 | 14（`where` 补 `host/paint/canvas/paint-scene.ts:21,22`） |
| `keys0-nonframing` | 2 | 1（`where` 只留 `host/cam/patchCam.ts:75`） |
| 新增 `http-envelopes` | — | 5（`dispatch.ts` ×2、`paint-ref-apply.ts` ×2、`usePaintProject.ts` ×1） |
| 新增 `paint-flat-files` | — | 101 个模块 / 0 个子目录（`host/paint`） |
| 新增 `proto-registry-dup` | — | 5 份（`projectops.createProto` + `proto-ops` 四条） |
| 新增 `dead-exports` | — | 13（见 2.1 ④ 的表） |

**同时建议**：`check-debt.mjs` 只自动核"数得清"的三项（`render-exports` 用导出计数、`output-reads` 用 `\.output\b` 计数、`dead-exports` 用"总出现次数 = 1"计数），其余手写条目保持人工更新并在 `updatedAt` 上体现。这样至少三条不会再漂。

---

## 6. P0 施工记录

> 每做完一项记一行，验收跑在最后一次性做。

| 项 | 状态 | 做了什么 / 判定 |
| --- | --- | --- |
| ④ 死导出 | ✅ 7 删 6 留 | **删**：`render.ts` 的 `ledgerOf`（`frameAt` 自己 `buildLedger`，这个包装没人用；顺带删掉 `Ledger` 类型导入）、`fig-bool-kernel.ts` 的 `BOOL_EPS`（文件内一直用 `EPS`，导出没人用）、`fig-strokes.ts` 的 `strokePointsOf`、`paint-overlay.ts` 的 `drawPartBox`（对象态已走 `drawHandles`）、`paint-canvas-rotate.ts` 的 `obbCornersOf`、`host/app/canvas/bones.ts` 的 `tipOf` / `drawAim`（2026-12-14 用户定：**删**，"后面哪天想要会专门做的"——change-log-b5 那条 aim 在 B8d3 重写拖拽时就没接回，留墓碑不如空出来；`jointOf` 仍在用）。**留**：`ClipId` / `FigSpec` / `PoseSchema` / `SeedGroup` / `PoseParams` / `Command` 六个类型导出——它们是词汇表，删了对体积无收益、对后来人反而少一个名字。 |
| ① HTTP 信封 | ✅ 收成 1 个 | `dispatch.ts` 新增 `postJson(target, route, payload)`：一处判 `response.ok && body.ok === true`、一处抛 `SceneError(\`${route} ${status}\`, errors)`、一处取回包。`postDoc` 改叫它（`/op` 的耗时仍由 `postDoc` 计，`ms` 语义不变），`createProto` 一度也改叫它，但在 ② 里随"只留一条命令路"一起删掉了——它唯一的调用方 `useProtoCreate` 改走 `sceneCommand`，留着就是一条没人走的第二路。回包字段校验（`kind`/`file` 是不是字符串）随 `createProto` 一起消失：`useProtoCreate` 现在只取 `kind`，`sceneCommand` 统一 `typeof === 'string' ? … : null`。 |
| ② 命令 + 重读 + set | ✅ 3 份 → 1 份 | 新增 `host/paint/ops/paint-command.ts` 的 `sceneCommand(route, body)`：判 `root` / `target` → `postJson` → `loadScene` → `sceneStore.set`，成功只回 `{ok:true, kind}`，失败回 `{ok:false, error}`。`useProtoCreate` 整份改走它（`create` 只剩"说什么话、返回谁"，39 行 → 30 行）；`usePaintProject.run` 从"自己 fetch + 自己解析 errors + 自己重读"改成"调 `sceneCommand` + 包一句 `复制素材完成：…`"（16 行 → 6 行）。第三份（参考图 `commitProject`）这轮没动：它写的是 `project.json` 的 `ref` 字段、要处理"删字段"，与"整份重读 scene"不同源，硬合会把两种语义搅在一起，留到 P1 再看。 |
| ③ 错误文案 | ✅ 2 口径 → 1 口径 | `reasonOf(error)` 放在 `paint-command.ts`：`SceneError.issues` 全 join（`路由 状态码：path msg；path msg`），`usePaintProject` 删掉 `lastText`（只取第一条那版），失败文案统一为 `{动作}失败：{reasonOf}`。新增 `tests/unit/paint-command.test.ts` 3 条钉住：无 issues 只报路由、3 个字段全带上、`Error`/字符串都能说人话。 |
| ⑤ 测试类型收口 | ✅ 两处 `as` 清零 | `tests/unit/draw-import.test.ts` 的 `figOf` 不再 `result.data as Prototype`，改成 `PrototypeSchema.safeParse` 再收窄——顺带把"回包真的是 Prototype"从口头断言变成校验（schema 挂了会先在这里响）。`tests/integration/proto-ops.test.ts` 的 3 处 `JSON.parse(...) as { kind: string }` 收成一个 `fieldOf(file, key)`（`Reflect.get` 取、判字符串），`registry()` 改 `ProjectSchema.safeParse` 取 `prototypes`。两个文件里已无 ` as `。 |
| ⑥ 验收 | ✅ | `npm run check` 全绿（**127 文件 / 1088 tests**，比基线 126/1085 多 3 条：`paint-command` 3 条；`draw-import`/`proto-ops` 两个原有文件只改写法没加条数）；`docs/shots/m4/m4-proto.py` 8 项全 `true`（`logged` 里三条命令的话术已是新口径）；`docs/shots/m3/m3-ref.py` 9 项全 `true`；`render.ts` 值导出 7。 |

