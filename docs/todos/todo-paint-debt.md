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

---

## 7. P1 施工记录

> 实际顺序是 ⑥ → ⑨ → ⑩ → ⑧ → ⑦：先搬目录（⑥ 虽大但机械、有脚本兜），再让新位置稳定下来，然后才动文件内部。⑦ 原在 §4 表里被排在 P2，实际跟着 ⑥ 一起做了——分完目录后再拆文件，新文件能直接落进对的子目录，省一次二次搬移。

| 项 | 状态 | 做了什么 / 判定 |
| --- | --- | --- |
| ⑥ 分四层 | ✅ 提交 `d1d934f` | 脚本搬 104 文件：`canvas/` 39、`hooks/` 32、`docks/` 14（含 `PaintBoneBatch.tsx`）、`ops/` 15，根留 4（`index.html`、`main.tsx`、`PaintShell.tsx`、`PaintChrome.tsx`）。改 292 文件 1394 条 import + docs 10 文件 35 处路径。**两次踩坑**：①先搬文件再按旧路径写回内容 → 旧路径"复活"出重复文件（`git checkout` 还原）；②只改"目标搬过的 import"，漏了"搬过的文件里指向未搬目标的相对路径要多一层 `../`"，且无扩展名 import（`'.../backdrop'`）要按 `moveTo + '.ts'/'tsx'` 探测。修好后两套 tsc + `check-layers`/`check-size` + 1088 tests 全绿（**零测试改动**），`m4-proto.py` 8 项全 `true`。 |
| ⑨ `ProtoKindSchema` | ✅ 提交 `e01feb3` | 落 `contract/schema/primitives.ts`：禁空、禁首尾空格、禁 `.`/`..`、禁 `/\` 与控制符；**允许内部空格**（"arm 副本"合法）。`writer/proto-ops.mjs` 的 `idOk` 改 `safeParse`，400 话术原样保留。新增 `tests/unit/proto-kind.test.ts` 4 条（空 / 首尾空格 / 斜杠 / 带空格的中文名）。 |
| ⑩ `parseArgs` 复用 | ✅ 提交 `7c64ca4` | `tools/project.mjs` 导出 `parseArgs(argv, withValue = [])`，补 `@returns {{flags: Record<string, unknown>, positionals: string[]}}`——**不写 JSDoc 会红**：`tsconfig.json` 的 checkJs 推出 `flags: {}`，`import-draw.mjs` 取 `flags.kind` 报 `Property 'kind' does not exist on type '{}'`。`import-draw.mjs` 删自写 `argsOf`，改 `parseArgs(process.argv, ['--kind'])` + `positionals.find(/\.json$/)`。新增 `tests/unit/parse-args.test.ts` 3 条 + `tests/integration/import-draw-cli.test.ts`（真进程跑 CLI，`--kind "arm 副本"` 带空格）。 |
| ⑧ writer 收口 | ✅ 提交 `4dcb541` | `ProjectOpError` 落 `writer/op-error.mjs`（`projectops.mjs` 继续 re-export，调用方不动）；新增 `writer/proto-registry.mjs`（`fileOf`/`idOk`/`kindsOf`/`withRegistry`/`appendProto`/`checkProject`/`checkProto` + `protoError.{missing,taken,outOfSync}`，8 导出）与 `writer/proto-write.mjs`（`assertDirFree`/`commitProto`，2 导出）。`proto-ops.mjs` 184 → **125 行**，五处 op 全复用。**中途超线**：初版 `proto-registry` 12 导出（硬线 8）→ 按"判据 / 落盘"拆两文件后过；`projectops` 删变死的 `rm` 导入。`check` 130 文件 / 1096 tests 绿。 |
| ⑦ 拆 400 行 | ✅ 本轮 | `PaintCanvas.tsx` 400 → **66 行**：`canvas-pointer-ctx.ts`（79，`CanvasIo`/`DragRefs`/`EditingHandles`/`PointerCtx`）、`canvas-pointer-handlers.ts`（267，`canvasDown`/`MoveA`/`MoveB`/`Move`/`Up`，每个 handler 开头先解构 ctx 以压住 80 行）、`useCanvasPointer.ts`（104，`useDragRefs` + 子钩子 + ctx 装配）、`usePaintScene.ts`（92，每帧画面 effect，`PaintSceneIo` 用 `Pick<PaintCanvasProps,…>`）。`fig.ts` 400 → **335 行**：`fig-child.ts` 接走 `setLenOf` / `addChildOf` + `NEW_BONE_LEN` / `freshBoneId` / `lastOfSubtree`，`figEdit` 只剩分发。`check` 130 文件 / 1096 tests 绿；m0 UI 脚本原输出通过。 |

**⑦ 里值得记的三个坑**：

1. `canvasDown` 一度写成 `return void ((event) => …)`——返回的是函数、没执行，画布点下去没反应且 tsc 不报（返回类型是 void）。这类"表达式位置写错"只能靠 UI 实测发现。
2. `CanvasIo` 漏了 `onFieldPoints`、`spaceRef`、`ikRef`（最后一个还有 `readonly string[] | null | undefined` 与 `canvasPointerDown` 窄类型不兼容，改 `props.ik ?? null`）——拆 ctx 时"哪些 props 被谁读"必须逐个 grep，不能凭记忆列。
3. **`check-size` 一直是假绿**：函数体从签名里第一个 `{` 起算，`PaintCanvas(props: {…})` 这种带对象解构的签名会让它认为函数只有几行。改成 `(props: PaintCanvasProps)` 后才暴露 `canvasDown` 真实 100+ 行，这才真正拆开。`figEdit`（返回 `{ proto; bone; select? }`）**现在仍是假绿**，待下一步修 `check-size` 的起算逻辑（已修，见 §8）。

**P1 自评（哪里还可以更好）**：

- ⑥ 的搬移脚本第一版就直接写磁盘，靠 `git checkout` 兜——应该先 `--dry` 打全量清单再执行（脚本后来加了这个开关，但第一次没用）。
- ⑧ 初版把 12 个导出塞进一个文件，明知硬线 8 还抱着"先写完再拆"的侥幸；应该一开始就按"判据 / 落盘"分两文件。
- ⑦ 拆 `PaintCanvas` 时按"函数边界"切，切完才发现 ctx 字段漏了三个——更稳的做法是先 `console.log(Object.keys(ctx))` 把 prop 依赖打全，再切。

---

## 8. P2 进展（2026-12-14）

| 项 | 状态 | 结论 |
| --- | --- | --- |
| **修 `check-size` 函数体定位** | ✅ 提交 `4a65aa6` | 旧版从 `match.index` 起找第一个 `{`，会落进参数解构 / 返回类型对象：`figEdit`、`PaintStage`、`PartBox` 这类被算成 1–2 行，**32 个函数全假绿**。现在箭头函数在 `=>` 之后找、具名函数先配对参数括号再跳过返回类型（对象 / 泛型 / 联合都跳）。量准后 32 个真身超线，落 `debt.json` 的 `fn-over-80` 名单（`file::name` 集合判据：名单内不报、名单外红、名单里已修好的报"该下调"），`check-size --list-fn` 随时重列。新增 `tests/unit/check-size.test.ts` 5 条。 |
| **`tools/check-debt.mjs`** | ✅ 提交（同上批 `check-debt` 那次） | 三项与债表比对：`render-exports`（数 `runtime/render.ts` 值导出）、`output-reads`（`project.output` 按**行**数，runtime+host）、`dead-exports`（只出现一次的类型导出）。涨了红、**降了也红**（逼着下调）。挂进 `npm run check`，另给 `npm run check:debt` + `--show` 列清单。`debt.json` 的 `output-reads` where 改成"文件×处数"——原记的行号已漂（写的 film 98,99 实际在 play），`dead-exports` 名单也按现算改对（`Screen` 在、`PoseSchema` 不在）。 |
| **⑪ `check:baseline` 并入 `check`** | ⛔ 卡住，需你定 | **基线自 B5c 起就是红的**：`body` 段 t=1.854 / 2.562 / 3 三帧 hash 对不上。查了原因：基线表停在 `52e0b4c`（B5c-2），之后 M2 手绘、B8b 绑定都改了图元；更要紧的是 `projects/demo` 的 proto 已随 schema 换代（`bones[].at/angle`、`paint.points/faces`、`layers`），拿旧代码回放**连读都读不进去**。所以现在重刷基线 = 把"当前这套"认定为真值，得先过视觉确认（`docs/shots/p2/baseline-frames.py` 已写好，会截这三帧）。我看过 t=1.854 那张：卡、文字、底色都在，构图完整，但"文字被卡压住"到底是不是设计意图，我判断不了。**在你点头之前 `check` 不挂基线**。 |
| **⑫ `tools/shots.mjs`** | ✅ 提交 `f1d20c5` | 一次跑一个 py 脚本：writer **默认重启**（`--project` 指哪就是哪，不赌旧进程）、vite 没在听才起、跑完只收自己起的进程（`--keep` 留着）。踩坑：vite 只听 `::1`、writer 只听 `127.0.0.1`，只探一个会把"已在听"判成"没起"。顺手把 5 个脚本写死的 5173 统一到 5199（本机两套 vite 并存，脚本各打各的，结果对不上号）。 |
| **⑬ `isolate:false`** | ↩️ 试了，不改 | `isolate:true` 实测 **411 s**（现在 44 s，9 倍），且全量跑时 `lock-to-file` 的"重读之后再写就通了"报 `/op 500`——单跑该文件 6/6 过，判为 run 级不稳定（不是 isolate 本身带来的信息）。9 倍换一个仍会偶发的门禁不划算，**保持 `isolate:false`**，纪律写死：凡是 `setActive` 的用例必须在 `finally` 里 unmount（`paint-bind` / `inspector` / `bonetree` 已是这么写的）。 |
| **⑭ Python 脚本进 CI** | ⛔ 无 CI 可进 | 仓库里没有 `.github/`、没有 CI 配置，`check:baseline` / `verify` 都是本机脚本。这一项先落空，等真有 CI 再说；在那之前 `tools/shots.mjs` 就是"人肉 CI"的入口。 |

**拆函数批次（`fn-over-80` 名单逐项兑现，32 → 20）**：

| 项 | 状态 | 做法 |
| --- | --- | --- |
| `PaintStage` 337 → 约 40 | ✅ 提交 `457829d` | props 类型 → `canvas/paint-stage-model.ts`；画布本体 → `canvas/PaintStageCanvas.tsx`（`flagsOf()` 算 showBones/boneEdit/poseMode/objectMode，`refViewOf()` 收 refs）；右键菜单 → `canvas/StageOpsMenu.tsx`；坐标与开关 → `canvas/useStageOps.ts`（`open`/`close` 走 `useCallback` 稳身份，四条 effect 管"离开对象态关 / 绑定拾取关 / superPick 时 Esc 只关拾取"）。**顺带修真 bug**：真键盘 Esc 关不掉右键菜单——`PaintOpsMenu` 的监听依赖 `onClose` 身份、每次渲染重挂，而 Esc 又触发转态重渲染，浏览器在派发中快照监听器、被摘掉的就不再调用（合成事件能关，所以此前没人发现）。改 `closeRef` + 监听只挂一次，新增 `docs/shots/p2/ops-menu.py` 四条断言。新拆出的 `PaintStageCanvas` 81 行顶线，故名单项换成它，count 不动。 |
| `PartBox` 243 → 约 70 | ✅ 提交 `62a75b8`，**count 32 → 31** | 类型与推导 → `canvas/part-box-model.ts`（`PartBoxProps` / `PartStyle` / `PartPaint` / `paintOf()`，`PartPaint` 里放收窄后的 `proto: FigProto` 免得各处判 engine）；字段块拆 `PartFillFields` / `PartStrokeFields` / `PartPointFields` / `PartAlphaField`。testid 与行为一字不动，`m3-part-alpha.py` 原输出通过。 |
| `PaintDocks` 219 → 约 40 | ✅ 提交（本次），**count 31 → 30** | 入参 96 行类型 → `docks/paint-docks-model.ts`（`PaintDocksProps`，**不含**任何 `= 默认值`，默认值留在分发处，避免"两处默认"）；对象态 → `docks/ObjectDocks.tsx`（实例属性 + `CreateDock`）；编辑态 → `docks/EditDocks.tsx`（点边面坞 + 手绘坞，**两块可同时出现**，不能二选一 return）；骨架/结构 → `docks/SkeletonPanels.tsx`（页签、树、姿态、`RigDock`、归点坞，按 `skeleton`/`editSub==='bone'` 各自出）。`PaintChrome.tsx` 只剩"按态挑坞 + 摆公共块（`selectionDock`/参考图/日志/视图）"。 |
| `PaintRight` 130 → 约 15 | ✅ 提交（本次），**count 22 → 21** | 40 多条坞 props → `docks/paint-right-props.tsx` 的 `docksPropsOf()`（分 `docksBaseProps` / `docksEditProps` 两段拼，类型也一分为 `PaintDocksBase & PaintDocksEdit`，否则两个 helper 各自"缺一半字段"过不了 tsc）；侧栏 → `docks/PaintSideBlock.tsx`。`PaintRight` 只剩挂三块（坞 / 侧栏 / 路径面板）。 |
| `PaintWeightDock` 125 → 约 55 | ✅ 提交（本次），**count 23 → 22** | 入参 → `docks/weight-dock-model.ts`；手动笔刷字段（添加/移除、正常/0 权、笔刷大小）、范围字段（影响半径 / 半径内 / 应用 / 重置）、两个预览开关 → `docks/WeightFields.tsx`。壳里只剩方式行 + 统计 + 消息 + 分支。`vitest -t weight` 8 条绿。 |
| `PaintOpsMenu` 139 → 约 50 | ✅ 提交（本次），**count 24 → 23** | 入参类型 + `menuItem()` + `useEscClose()` → `docks/ops-menu-model.tsx`（**注意扩展名**：`menuItem` 返回 JSX，写成 `.ts` 直接报一堆 `TS1005`）；步长行 → `docks/OpsMenuStep.tsx`。`useEscClose` 那条"Esc 监听只挂一次"的注释原样带走——它是此前真 bug 的取证记录，别在搬动时丢掉。`ops-menu.py` 四条原输出通过。 |
| `PaintToolbar` 142 → 约 55 | ✅ 提交（本次），**count 25 → 24** | 入参 → `docks/paint-toolbar-model.ts`；模式组（对象/编辑/骨架）、编辑子态组（点/线/面/骨架 + 完成/取消）、绑定按钮 → `docks/ToolbarGroups.tsx`；分隔条收成 `ToolbarSep`。**同时清了真债**：`PaintRailBar.tsx` 还留着"三个坞搬去 `PaintChrome` 之前"的 20 多条 import（`DockFrame`、四个 Skeleton 坞、`PartBox`、`EditPointDock`…），tsc 不报但读这个文件的人会被误导，一并删掉。 |
| `PaintSelectionDock` 170 → 约 55 | ✅ 提交（本次），**count 26 → 25** | 读数与"能不能点"的判定（`partLabel` 的 `图·层` 读法、组归属、组合/解组/布尔四种原因）→ `docks/selection-model.ts` 的 `selectionInfoOf()`，组件里不再判任何 disabled；列表 / 组合解组 / 布尔四格 → `docks/SelectionParts.tsx`。testid 与 title 原样。 |
| `PaintLayers` 135 → 约 60 / `LayerRow` 170 → 约 60 | ✅ 提交（本次），**count 28 → 26** | 类型 + 两个"算落点"的纯函数（`layerMoveTo` / `partMoveTo`）+ `pullReasonOf` → `docks/layers-model.ts`；工具条 → `docks/LayerTools.tsx`；不透明度 → `docks/LayerOpacity.tsx`（`settle()` 收三处松手）；单行拆 `LayerRow` + `LayerHead`（把手 + 锚定/锁/显）+ `PartRowItem`（实例行），四个拖拽 handler → `docks/layer-drop.ts`（拖层 `text/plain`、拖实例 `application/x-paint-part`，实例行自己 `stopPropagation`）。UI 三条脚本原输出通过：`m3-part-move.py`（跨层/同层上/下/锁定不可拖/撤销）、`m3-layer-opacity.py`（拖动 30% 不写盘→松手 0.3→撤销回 100）、`m3-layer-batch.py`（全显/全锁/全解/撤销重做/上下移）。 |
| `EditPointDock` 201 → 约 75 / `FilletControls` 86 → 拆两半 | ✅ 提交（本次），**count 30 → 28** | 类型 + 三段纯文字（`shapeSig` / `editSummaryOf` / `editHintOf`）→ `docks/edit-point-dock-model.ts`；三排动作按钮 + 引力场 → `docks/EditPointActions.tsx`（`PointActions` / `EdgeActions` / `FaceActions` / `FieldBlock`，只吃"选中了什么 + 回调"）；圆角 → `docks/FilletControls.tsx`（会话状态留组件里，三个控件再拆 `FilletFields`）；细分 → `docks/EdgeSubdivide.tsx`。`Shape` / `PaintSubdivide` 的定义挪进 model 文件、组件文件按 `export type` 转出，`paint-docks-model.ts` 改从 model 取。UI 三条脚本原输出通过：`m1-fillet.py`（边 30/40%、撤销、面 32→192→1152 点）、`m1-subdivide.py`（8 段 39 边 / 改 4 段 35 边 / 两次撤销回到 32）、`m2-field.py`（半径 14%、拖动落点、撤销回原坐标、手绘与边态不给引力场按钮）。 |


| `usePaintCreate` 169 → 约 69 | ✅ 提交（本次），**count 21 → 20** | 草稿迁移与落件判定 → `canvas/paint-create-draft.ts`（`rectDownOf` / `rectMoveOf` / `rectPartOf` / `appendPointOf` / `hoverOf` / `commitDraftOf`，全是纯函数，`StepArgs` 一把收 proto·bone·tool·point·pending·tol·snapOn）；预览 → `canvas/paint-create-preview.ts`（`drawCreatePreview` 只按"有没有草稿 + 哪种工具"分支，画法仍归 `paint-create-overlay.ts`）；四条键盘监听 → `canvas/paint-create-keys.ts`（`useCreateKeys`：Enter/Esc、finishKey、cancelKey、换工具清空——换工具那条复用 `cancel`，两者本来逐字相同）。会话只剩 refs + 指针三段。手测：矩形拖框 →「已生成「矩形 1」」→ 取消回原状；圆形拖框、多边形三点 + 回车（预览活头跟鼠标）、线两点 + Esc、骨链两点 + Esc（待定链「完成/取消」亮起）全部符合。 |

| `PaintStageCanvas` 81 → 约 13 | ✅ 提交（本次），**count 20 → 19** | 摊字段的活搬 `canvas/paint-stage-canvas-props.ts`：`flagsOf` / `refViewOf` 一并带走，再按"取景 / 骨 / 拾取 / 编辑点面 / 手绘与引力场 / 创建 / 落盘回调"七组各写一个构造器，`canvasViewOf()` 返回 `Omit<PaintCanvasProps,'proto'>`——**必填键少一个 tsc 就报**；可选键用一条编译期兜底（`Uncovered extends never ? true : Uncovered`）挡住"少写一个开关但 tsc 不报"的静默退化。`PaintStageCanvas` 只剩"挡非 fig + 按 `kind` 换代 key + 一次展开"。UI：`m0-check`（对象/编辑/骨架三态、绑定、姿态、两步撤销）、`m3-part-move`（跨层/同层/锁定）、`m2-field`（引力场开关与拖点落盘）原输出全通过。 |

| `PaintSide` 84 → 约 11 | ✅ 提交（本次），**count 19 → 18** | 入参形状 + 两路分派 → `docks/paint-side-model.ts`：`PaintSideProps = PaintLayersProps & 8 项`（侧栏字段本来就是"图层管理器那组 + 素材/工程视图自己的几项"，不再各写一份同名字段），`assetsOf` / `layersOf` 两个构造器显式列字段；素材面板（选择素材 + 所属工程 + 复制/重命名/删除）整件搬 `docks/PaintAssets.tsx`。`PaintSide` 只剩 `section` + 一个三元。UI：`m4-proto`（复制/重命名/删除/回退）、`m3-layer-opacity`（拖 30% 不写盘 → 松手 0.3 → 撤销回 100）原输出通过。 |

**这次拆出来的两个坑（都是"默认值从解构签名搬到 props 类型"带来的）**：

1. **`undefined !== null`**：旧签名 `selectionDock = null`，新类型是 `selectionDock?: ReactNode`；`ObjectDocks` 里照着写 `props.selectionDock !== null`，等于"没传也算有"，`实例属性` 整块消失——`paint.test`/`paint-bind` 4 条红。改成 `!= null`（同时吃 `undefined`/`null`）才对。**判"外部没给"一律用 `!= null`，别用 `!== null`。**
2. **JSX 顺序是行为**：原函数里 `selectionDock` 在"点边面坞"之后、"实例属性"之前，骨架坞还在更后面。重排成"骨架/编辑/对象三组并列"会把多选坞挤到骨架坞下面，视觉顺序变了但 tsc 不报。现在是 `EditDocks → selectionDock → ObjectDocks → SkeletonPanels → refDock → logDock → ViewDock`，与旧 DOM 顺序逐段对齐。


**夹具 `projects/_m0check` 会被脚本改成脏状态（2026-12-14 记）**：`m3-layer-batch.py` 结尾"全锁 → 撤销 → 重做"会把两层**重新锁上**；`m3-part-move.py` 最后一步也锁 `layer1`。
这些脚本下次开跑时若前一次没跑完（或跑完没复位），会以"源图层已锁定"开头一路歪下去——
今天 `m3-part-move` 就因此先红了一次，复位 `proto.json` 的 `layers[].locked=false` 后原输出通过。
纪律：**跑 `m3-layer-*` / `m3-part-move` 之前先确认两层未锁**；脚本失败先看是不是夹具脏了，再怀疑代码。

**全量 `vitest run` 的偶发串味（2026-12-14 记，未修）**：今天 8 次全量里 2 次报 39 / 55 条红，集中在 `cam-drag`（"世界视图没挂上"）、`track`、`bonetree`、`paint-bind`、`store`；**同一批文件单跑 24/24 全绿**，重跑全量也绿。判为 `isolate:false` 下跨文件共享模块状态 + 并发 worker 的次序问题（⑬ 已量过 `isolate:true` 要 411 s，9 倍）。纪律：**全量红了先单跑失败文件**，单跑绿就重跑全量，别照着报错去改代码。

**同一类红的另一种签名（2026-12-14 晚，拆 `PaintStageCanvas` 后）**：一次全量 12 文件 / 58 条红，日志里带 `connect ECONNREFUSED 127.0.0.1:5180`（UI 测试自起的 writer 没起来）、以及 `expected null not to be null` 这类"渲染出空"；单跑 `bonetree` / `inspector` / `paint-bind` = 32/32 绿，紧接着重跑全量 132/1105 绿。**推断同一根因**：红的那次紧跟在 `tools/shots.mjs` 之后开跑，vite（5199）仍在听、writer 已被收走，`ui-to-file` / `open-flow` 这批要写盘的用例先崩，随后同一 worker 里排队的其它文件跟着空渲染。
纪律再加一条：**跑完 UI 脚本别立刻开全量**，先等 `5199` 上的 vite 静一会儿，或干脆 `git checkout -- docs/shots` 之后再起 `check`。

**拆函数的分界（2026-12-14 定，用户口径）**：80 行这条线**只当新代码的上限**（棘轮：防新函数再长成 300 行），
不再拿它催着拆旧账——**不到 100 行的不值得为数字硬拆**，一块 87–102 行的函数正好是一个完整语义（"一块坞 / 一段会话"），
再切就是往 `xxx-model.ts` 里搬字段，读的时候多跳一次文件，收益为负。

**UI 脚本这一层现在不能当回归门禁（2026-12-15 夜查清）**。30 条脚本串行全跑一遍：23 绿 / 7 红
（`m1-face-melt`、`m1-face-pick`、`m1-face-split`、`m2-stroke-undo`、`m3-layer-pull`、`m3-log`、`m3-nudge`）。
逐条看错因，全是同一件事，不是代码回归：

1. **它们共用一份可变夹具** `projects/_m0check`，前一条脚本画上去的部件、删掉的面、锁上的层，后一条直接吃。
   实测签名：`m2-stroke-undo` 报 `paint-done` 一直禁用（= 没有待处理编辑），因为那几笔画到的已经不是原来那件；
   `m2-brush` 落成部件的序号随历史累加（4 → 5 → 6），**序号本身不是几何信号**，别拿它当断言。
2. **点画布靠猜像素**：`canvas 盒 + 固定偏移`（`m3-layer-pull.py:52` 的 `+280,+410` 之类）。
   而画布是 `fitOf` 居中等比的（`paint-geom.ts:21`），**夹具内容一变、画布尺寸一变，同一个像素就落到别处**。
   实测：把竖条 120→48（画布 800→872）跑 `m2-brush`，落笔直接换部件；改回 120 又回到 4。
3. 今天这份夹具已经漂得很远：`board` 的 `box` 被 `m3-part-move` 改过、`board` 还挂上了骨 `arm`、多出过 part4/5/6。
   **仓库里没有夹具快照，也没有生成器**，所以"标准态"已经无从对照——这是这套脚本最贵的一处。

已加的三个工具（都只增不改行为）：

- `tools/shots.mjs --snapshot` / `--reset`：把当前夹具存成 `projects/.m0check-base`，跑之前从它恢复。
  **拍快照前先手工确认夹具干净**；这一步迟早要做一次，做完上面第 1 条才算解掉。
- `host/paint/canvas/paint-test-hook.ts` + `usePaintScene.ts:78`：dev 下把 `fitOf` 结果挂到 `window.__paintFit`（只读，生产不挂）。
- `docs/shots/_stage.py`：`click_part(page, PROTO, "part1")` / `click_scene(page, x, y)` 按**素材局部坐标**点画布。
  已用一次性探针验过（`part1 → part1`、`part3 → part3`）；挂骨的件会显式抛 `NotImplementedError`，不静默点歪。
  下一步是把 7 条红脚本改成用它，**改完它们就不再怕布局变化**——这也是 UI 计划里 P1 的前置条件。
所以 `SkeletonPoseDock` 102 / `usePaintBrushSession` 101 / `BrushPanel` 101 / `CamBody` 98 / `useDraftWrites` 92 /
`edgeDockActions` 91 / `figEdit` 89 / `initProject` 89 / `useWeightActions` 87 / `Editor` 84 / `PoseChannels` 83 / `evaluateAt` 83
**全部冻结**，只在"正好要改那一块"时顺手拆；真正该动的只有 ≥120 的四个：
`BonePanel` 216 / `CanvasArea` 158 / `createWriterServer` 145 / `ProjectModal` 122。

**下一步建议（按性价比）**：

1. ⑪ 你给个话：这三帧算数就 `npm run baseline:write` 重刷 + 把 baseline 挂进 `check`；不算数就先盯 `body` 段的构图。
2. `fn-over-80` 还剩 18 条，按上面的分界只剩四个该拆，其余冻着；顺序建议 `BonePanel`（216，最肥）→ `CanvasArea`（158）→ `ProjectModal`（122）→ `createWriterServer`（145，writer 侧单独一批）。
3. `output-reads` 14 处收敛成 `layoutOfStage(project)`：这是债表里唯一"改一处要动十四处"的真风险。
**同日收口（2026-12-15 上午）：上面那段"不能当门禁"已过期。** 结论没变（7 条红都是脚本硬编码、不是回归），
但把"红"变成了可判的：

1. 夹具冻进入库的 `fixtures/m0check/`（`fixtures/** -text`，字节级；`--reset` 从它恢复，`--snapshot` 显式覆盖）；
   口径与实测见 `docs/reviews/2026-12-15-fixture-spec.md`。
2. 7 条逐条定性：5 条钉旧几何、2 条钉旧件数/旧布局常量；`m3-log` 一条改成"比前后件数"已转绿。
3. 剩下 6 条记进 `fixtures/known-red.json`，`node tools/shots.mjs --all --reset` 分**绿 / 已知红 / 意外红 / 转绿**四档，
   只在意外红时失败。首次实跑：30 条 → 绿 24 / 已知红 6 / 意外 0，约 8 分钟。
4. 于是这条纪律改成：**改完 UI 跑 `--all`，只看"意外"那一栏**；有意外再单跑、再看输出。

---

## 9. 新增技术债：part 类型扩展靠散落分支，没有能力表/组件注册表（2026-12-19 记）

> 来源：参考图改为「参考图层」讨论中，用户要求顺手收录的扩展债。
> 结论：**有模式状态表，但没有 part 类型状态表/注册表**；新增一个 `paint.type` 要改 40+ 文件，属于结构债，不是单个功能的遗漏。

### 9.1 现状

- 已有表只覆盖「模式/面/动作/坞显隐」：
  - `host/paint/ops/paint-policy.ts`（surface × action 的 `enabled/reason`）
  - `host/paint/ops/paint-transition.ts`（mode/sub/tab 迁移清场表）
  - `host/paint/docks/dock-layout.ts`（坞 id / 互斥组 / 菜单）
- **没有**「part 类型 → 能力 / 渲染 / 编辑 / 组件」注册表。`paint-policy-input.ts` 只往策略里塞 `selection.shapes/bones` 的数量，不传类型能力；`editGeometry` 只看数量，非几何部件也能在策略层被算作 shape，真正拦截散在 handler 的类型判断里。
- 源码中 `paint.type` / `type === 'shape'` 一类分支：约 **49 个文件、101 处**（`contract` 2、`runtime` 24、`host` 23；不含 tests/docs）。集中处如 `fig-weight.ts`、`fig-palette.ts`、`fig-strokes.ts`、`fig-paint.ts`、`fig-part-rotate.ts`、`LayerRow.tsx`。
- 组件侧也没有注册表：`dock-layout.ts` 只登记开合/分组，真正渲染仍在 `PaintChrome` / `ObjectDocks` / `EditDocks` 里硬编码；`LayerRow` 的 swatch/类型名、`PartBox` 的字段、`EditPointDock` 的收窄都是按 `paint.type` 手写 if 链。`runtime/interpreters/registry.ts` 只登记 `engine`（fig/code/host），不是 part 画法注册表。

### 9.2 文字 / media / 程序化实例的状态收录情况

| 类型 | 契约 | runtime | 绘画台 UI | 剪辑区 | 当前是否进状态表 |
| --- | --- | --- | --- | --- | --- |
| `shape` | 完整 | 完整（渲染/拓扑/蒙皮/纹理/三角化） | 完整 | 走 fig 渲染 | 部分（只在个别函数里手写判 shape） |
| `paint`（手绘笔迹） | 完整 | 渲染/盒变换/旋转缩放/擦除 | 创建/笔刷/橡皮/对象变换 | 走 fig 渲染 | 否（散在 `paint.type === 'paint'`） |
| `text` | 有 `TextPaintShape` | `fig-paint.ts` 有排版绘制，支持实例 `content` 覆盖 | 只显示行标签「文字」，**没有创建/编辑入口** | 另有独立 `CoreText` 固有实例，不走 paint part | 否 |
| `media` | 有 `MediaPaintShape` | `createFig` 明确拒绝（无像素加载器），`fig-paint` 默认抛 | 只显示行标签「图片」，无入口 | 不支持 | 否 |
| 程序化原型 | `engine:'code' / 'host'`（不是 `paint.type`） | `code.ts` 可加载/画；`host` 抛“B6 未做” | 不设计程序化实例 | ClipCore 明确范围外 | 只在文档（arch-1.5/1.6、clip-core-model）记作范围外 |

所以：**模式状态表有，类型状态表没有**；文字目前是“契约/解释器可读可画、绘画台不可创建编辑”，`media` 是保留字段，程序化实例是另一条 engine 分支且被 ClipCore 隔离。这些都没有机器可查的登记表。

### 9.3 解决方向（分阶段，不阻塞参考图层）

1. **契约层**：保留 `PaintShape` 判别联合；在 `contract` 增 `PART_KIND_META` 纯数据表（类型、标签、box 权威、是否有几何/可挂笔迹/可吃权重/可创建等）。
2. **runtime 处理表**：新增 `fig` 内部 `part-kind` 注册表，用映射类型强制穷尽 `Paint` 的每个 `type`，登记 draw / rebox / rotate / scale / stroke / palette / mesh / migrate；`fig-part.ts`、`fig-paint.ts` 等分派进表，缺能力返回统一 `reason`。
3. **host 能力表 + 严格操作**：从注册表派生 `abilitiesOf(part)`，把 `paintPolicyFor` 的输入从“shape 数量”升级为选中件能力汇总，让 UI 按钮和 handler 读同一份 `enabled/reason`（对齐 draw 的 `defineOperation/operationView` 严格函数，而不是各处手写 `type !== 'shape'`）。
4. **host 组件表**：`PART_UI` 登记 label/swatch/属性面板组件，`LayerRow` / `PartBox` / `ObjectDocks` 只查表；组件仍留 host，不违反 `.tsx` 目录门禁。
5. **测试与样例**：建一份 `part-kinds` 用例，遍历 `PaintShape` 每个成员，强制存在注册项、能力表、样例文档与剪辑渲染路径；新增类型缺登记直接红。

### 9.4 参考图层的关系

参考图走 `LayerShape.kind = 'ref'` + `ref` 字段，**不进 `parts`、不进 `paint.type`**，因此不受本条 part 类型散落分支的债影响；实施时参考层判断也应集中在单个 `layer-kind` helper/注册项里，不再复制散落的 `kind === 'ref'` 分支。

### 9.5 小范围试点（2026-12-19）

- **契约表**：新增 `contract/schema/part-kinds.ts` 的 `PART_KIND_META`（`label / geometry / brushEdit / strokes / weights / texture`），用 `satisfies Record<Paint['type'], PartKindMeta>` 强制穷尽；`partKindMetaOf()` 是统一取数口。
- **host 消费**：
  - `paint-policy-input.ts` 改收选中件 id，按元数据汇总 `geometry / brushEdit` 计数（`PaintSelection` 增加两个可选能力位）；文字 / 图片不再被当作几何实例，删除仍可用；手绘可进编辑续画，但 `editGeometry` 置灰。
  - `usePaintMode.ts` 进编辑 / 切点线面走同一份能力门禁（Tab / Digit1 也拦）；`usePaintState.ts` 传入选中件能力（草稿新拆出的部件未知时放行）。
  - `paint-scene.ts` 用 `partMetaOf / hasPartGeometry / hasPartBrushEdit` 取代 `isPaintPart`；`dock-availability.ts`、`EditDocks.tsx`、`paint-field-props.ts` 改为读能力位。
  - 手绘追加 / 橡皮扫层 / PAINTLAB 追加、归点目标筛选改查 `PART_KIND_META`；`LayerRow` 的色块 / 类型短词抽到 `host/paint/ops/part-view.ts` 并穷尽 `switch`。
- **测试**：`tests/unit/part-kinds.test.ts`、`tests/host/paint-policy-input.test.ts`、`tests/host/part-view.test.ts`，并补 `paint-policy.test.ts` 的非几何拦截用例。
- **未动**：runtime 侧 `fig-part / fig-paint / fig-stroke-edit` 的 `type` 分派尚未进 runtime 注册表，组件注册表也只试点到图层行展示；下一步从 runtime 处理表继续。

### 9.6 第二阶段：runtime part-kind 处理表（2026-12-19）

- **注册表本体**：新增 `runtime/interpreters/part-kind.ts`（`PART_KINDS` 按 `Paint['type']` 映射强制穷尽、`partKindOf(paint)`、`partAbilitiesOf(part)`）与 `runtime/interpreters/part-kinds/{types,shape,paint,text,media,stroke-render}.ts`；笔迹低层几何拆到 `fig-stroke-ops.ts` 避免循环依赖，`fig-strokes.ts` 保留原名转发。
- **运行时分派收口**：
  - `fig-paint.ts` 绘制、`fig-palette.ts` 色板、`fig-strokes.ts` / `fig-stroke-edit.ts` 笔迹读写与擦除、`fig-part-box.ts` 改盒、`fig-part-rotate.ts` 旋转、`fig-part-scale.ts` 缩放、`fig-part-style.ts` 样式编辑全部经 `partKindOf(paint)` 分发，原 `paint.type === ...` 分支删除；错误文案保持原样。
  - `fig-part.ts` 的改盒拒绝改用 `partAbilitiesOf(target).rebox`。
- **运行时能力细化**：`RuntimeAbilities` 增加 `rebox / rotate / scale / style / palette`；`shape` 的 `geometry` / `weights` 收紧为 `!path && points !== undefined`（紧凑矩形不再被当成几何实例），`texture / rebox / rotate / scale` 只要求非 path；手绘 / 文字 / 图片按各自支持项登记。
- **host 消费**：`paint-scene.ts`、`paint-policy-input.ts`、`usePaintState.ts`、`paint-brush-session.ts`、`paint-lab-brush.ts`、`paint-erase-drag.ts` 改查 `partAbilitiesOf(part)`，不再自己拼 `paint.type / points` 判断。
- **测试**：新增 `tests/unit/part-kind-runtime.test.ts`（穷尽与逐实例能力位），`tests/host/paint-policy-input.test.ts` 补紧凑矩形 / path 的几何收紧用例。
- **仍未动**：`fig-migrate / fig-weight / fig-weight-edit / fig-shape / fig-mesh / fig-tri / fig-chain / fig-skin / fig-texture / fig-order / fig-bind / fig-struct` 等形状内部拓扑判断；`host/paint/ops/part-view.ts` 仍读契约标签；组件注册表仍只覆盖图层行。

### 9.7 第三阶段：显式点集 / 迁移 / 权重与绑定入口收口（2026-12-19）

- **注册表补两项处理**：
  - `PartKindDef.points` + `partPointsOf(part)`：统一回答"这块部件有没有可编辑显式点集"；shape 仅在非 path 时返回 `paint.points`，紧凑矩形 / path / 手绘 / 文字 / 图片返回 `undefined`（path 即使带了 `points` 也不认）。
  - `PartKindDef.bake`：旧坐标迁移的按画法平移下放到各处理项（shape 点集平移并重算盒 / path 平移 / compact 搬盒 + 笔迹 / 手绘与文字只搬盒 / media 带 anchor）；`fig-migrate.ts` 只保留 `tx/ty/rot/pivot` 外层算式，SVG path 平移拆到 `fig-path.ts`，`round6` 提到 `runtime/round.ts`。
- **新增运行时能力位 `mesh`**：表示可展开成几何网格（含紧凑矩形，path 与其余画法不算）；`fig-area` 合并 / 布尔、`fig-skin` 蒙皮外轮廓、`fig.ts` 蒙皮绘制改读 `partAbilitiesOf(part).mesh`，不再手写 `type === 'shape' && path === undefined`。
- **点集 / 权重 / 绑定入口改查能力**：
  - `fig-weight.ts` / `fig-weight-edit.ts`：权重视图、范围归点、权重表写入与重置统一走 `partAbilitiesOf(part).weights` + `partPointsOf(part)`；顺手堵掉 "path 同时带 points" 在 `rigidRowsOf / rigidBaselineOf / isRigidWeights` 里的旧漏判。
  - `fig-chain.ts`、`fig-bind.ts`、`fig-struct.ts` 绑定基线 / 骨诊断 / 首次绑定铺基线改 `partPointsOf`；`fig-order.ts` 镜像复制、`fig-face-split.ts` 拆面、`fig-tri.ts` 三角化、`fig-part.ts` 改盒 / 圆角 / 点编辑前置改能力位。
- **测试**：`part-kind-runtime.test.ts` 增加 `mesh` 断言、`partPointsOf`（含 path 带 points 反例）与四种画法的 `bake` 用例；全量 vitest 114 文件 / 938 测试通过，行为测试（flow / agent_ops / texture / bone_relations / ui_bone_bind）18/18 通过。
- **仍未动**：`fig-shape / fig-mesh / fig-texture` 内部仍保留 `paint.type === 'shape'` 守卫（形状内部模块，且 `fig-shape` 被 `part-kinds/shape` 反向引用，不能改读注册表）；`fig-part-rotate` / `fig-stroke-*` 仍用 `paint.type` 拼错误文案；`fig.ts` 的 media 加载拦截仍是显式类型判断；`host/paint/ops/part-view.ts` 仍读契约标签；组件注册表仍只覆盖图层行。

### 9.8 第四阶段：宿主 UI 注册表与散落 `paint.type` 收口（2026-12-19）

- **宿主 UI 注册表**：`host/paint/ops/part-view.ts` 改为 `PART_UI`（按 `Paint['type']` 映射强制穷尽），每项登记 `label / panel / note / swatch / summary`，统一导出 `partUiOf(paint)`；`partSwatchOf / partSummaryOf` 委托查表。`label` 仍取契约 `PART_KIND_META`。
- **属性面板组件表**：新增 `host/paint/canvas/PartPanels.tsx`，导出 `PART_PANELS: Record<PartUiPanel, ComponentType<PartPanelProps>>`：
  - `ShapePanel`：圆角 + `PartFillFields / PartStrokeFields` + `{afterStyle}` + `PartPointFields`，保持原字段顺序；
  - `PaintPanel`：`{afterStyle}` + 手绘说明（`data-testid="part-paint-only"`）；
  - `NonePanel`：只渲染 `{afterStyle}`（文字 / 图片）。
  `PartBox.tsx` 现在只渲染名称、盒，再按 `partUiOf(paint).panel` 查 `PART_PANELS`；绑定区抽出同文件内非导出 `PartBindSection` 以守住 80 行函数硬线。`part-box-model.ts` 新增 `PartPanelProps`，`paintOf` 的 shape 判定改读 `partUiOf(def.paint).panel === 'shape'` 再窄化。
- **对象态部件列表统一**：`host/paint/docks/ObjectDocks.tsx` 的 `paint-part-list` 行从硬编码色块 `#5b7fae` 与裸 `item.paint.type` 改为 `partSwatchOf / partSummaryOf`，与左栏图层行共用展示表（中文短词：圆角矩形→圆角、多边形→N 面、手绘件→N 笔、文字件→文字）。
- **runtime 能力 / 访问器补齐**：
  - `RuntimeAbilities` 新增 `strokeOnly`（仅手绘为 true，表示擦空笔迹后整块删除）；
  - `PartKindDef` 新增 `texture` 访问器（shape 非 path 返回 `paint.texture`，path 与其余画法返回 `null / undefined`）；新增 `partTextureOf(part)`。当前值导出为 `PART_KINDS / partKindOf / partAbilitiesOf / partPointsOf / partTextureOf`（5 个，≤8）。
- **宿主剩余 `paint.type` 判断清零**：下列文件改读 `partAbilitiesOf / partPointsOf / partTextureOf / partKindOf`：
  - `host/paint/hooks/paint-brush-session.ts`（`strokeOnly`）、`host/paint/ops/paint-mutations.ts`（`pointCountOf`）；
  - `host/paint/ops/paint-nudge.ts`（`nudgePointsOf`，同时修正编辑过程中误把未位移的 `points` 当返回值的问题，现返回 `next`）；
  - `host/paint/ops/paint-pending.ts`（`withTransformedPart`）；
  - `host/paint/hooks/usePaintState.ts`、`host/paint/hooks/usePaintTextures.ts`、`host/clip/hooks/useProtoTextures.ts`（纹理源扫描改收 `FigProto | null`，走 `partAbilitiesOf(target).texture / partTextureOf`）；
  - `host/paint/canvas/paint-snap.ts`、`paint-canvas-rotate.ts`、`paint-geom.ts`；
  - `host/paint/docks/EditPointDock.tsx`、`host/paint/ops/paint-live-edit.ts`、`host/paint/lab/paint-lab-geometry.ts`、`host/paint/lab/paint-lab-snapshot.ts`（`strokes` 用 `partKindOf(...).strokes?.read`；`type` 字段仍如实上报 `item.paint.type`，属展示数据不是分支）。
  - 扫描结果：整个 `host/` 不再有散落 `paint.type` 判断，仅剩 `part-view.ts` 注册表内部取键 / 注释与 `paint-lab-snapshot.ts` 的展示上报。
- **测试**：
  - `tests/unit/part-kind-runtime.test.ts`：补 `strokeOnly` 与 `partTextureOf`（含 path 反例）用例；
  - `tests/host/part-view.test.ts`：补 `PART_UI` 覆盖四种画法与 `label / panel / note` 断言，media fixture 补 `src` 以过 tsc；
  - 类型检查（`tsconfig.json` + `tsconfig.host.json`）exit 0；全量 vitest **114 文件 / 940 测试通过**；门禁 `check-size.mjs` 73 条超线（较历史基线 74 少 1，PartBox 拆分后自身不再超 80 行，`PartPanels.tsx` 无违规）、`check-layers.mjs` 无新增越界；
  - 行为测试 5 套件 18/18 通过（一次并发与全量 vitest / 浏览器校验同跑时出现 2 条超时 / 断言失败，隔离与单独整套复跑均通过，判定为并发资源抖动而非回归）；
  - 浏览器实测：对象态列表 4 行中文短词 + 色块正确；切图层 rail 后左栏 4 行一致；逐个点选矩形 / 多边形 / 手绘 / 文字，右侧面板分别出现形状字段、点状态「4 点 · 2 面 · 0 线」、手绘说明、纯公共壳；console error 0。
- **仍未动**：`fig-shape / fig-mesh / fig-texture` 内部仍是形状内部守卫，不读注册表；`fig-part-rotate` / `fig-stroke-*` 错误文案里的 `paint.type`；`fig.ts` 的 media 加载拦截；`contract/schema/fig.ts` 保持只允许 `contract/` 与 `runtime/interpreters/` 读取。
- **后续小清理（2026-12-20）**：`host/paint/ops/paint-pending.ts`、`host/paint/hooks/usePaintPull.ts`、`host/paint/hooks/usePaintIk.ts` 的 `FigProto` 类型导入从引擎私有 `contract/schema/fig.ts` 改走 `contract/fig-types.ts` 只读类型窗口，host 读引擎私有区清零；`check-layers` 16→13（剩 12 条 `host/clip/*.tsx` 白名单与 1 条 `writer/proto-code.mjs` 旧账），两套 `tsc --noEmit` 通过。

## 10. 碎片文件整合试点（2026-12-21）

- **背景**：paint 文件级超线已清零，但 204 个 TS/TSX 文件中位数只有 75 行，大量 10–40 行的壳/参数打包文件；函数债仍在。本轮不继续拆文件，先做小范围合并试点。
- **合并 7 个小文件，不新建文件**：
  - `hooks/usePaintWeightFor.ts` → 删除纯参数打包层，`use-paint-edit-tools.ts` 直接调用 `usePaintWeight(options)`；`usePaintState` 对应改传 `PaintWeightOptions` 对象。
  - `hooks/usePaintUndo.ts` → 并入 `hooks/usePaintHistory.ts`（撤销/重做同域）。
  - `hooks/usePaintPreview.ts`、`hooks/paint-display.ts` → 收进 `hooks/usePaintState.ts`（页面会话归属）；`PaintPreviewHandle` 类型移到 `ops/paint-live-edit.ts`，去掉 ops 反向引用 hooks 类型的依赖。
  - `docks/weight-dock-model.ts` → 并入 `docks/PaintWeightDock.tsx`（唯一消费者）。
  - `docks/dock-close.ts` → 并入 `PaintShell.tsx`（仅 PaintShell 使用）。
  - `canvas/PaintStageCanvas.tsx` → 并回 `canvas/PaintStage.tsx`（仅 PaintStage 使用）。
- **效果**：paint TS/TSX **204 → 197**，中位数 75 → 78 行，最大文件仍为 `usePaintWeight.ts` 371 行；`usePaintState.ts` 298 行、`PaintShell.tsx` 248 行、`PaintStage.tsx` 81 行，均未超 400；`debt.json` 冻结债不变（文件 11 / 导出 12 / 函数 39）。
- **验证**：`npm run check` 通过（148 测试文件 / 1199 测试）；`check-size` / `check-layers` / `check-migrate` 通过；paint 行为烟测 3 文件 9 条通过（首轮 `test_create_rect` 出现“part 已更、docks 尚未展开”的竞态断言失败，单跑与整套串行复跑均通过）。
- **下一步**：观察本次合并后的导航手感；若可接受，再决定扩到 hooks/docks 其余小件，或转去处理 18 条 paint 函数债（先 `usePaintState` / `EditPointDock` / `PaintArea`）。

## 11. `usePaintState` 第一刀：创建流程并回创建会话（2026-12-21）

- **目标**：处理 paint 最大函数债 `usePaintState`（225 行），不新建文件，按同一职责把创建流程收进已有 `usePaintCreateSession.ts`。
- **改动**：
  - `usePaintCreateSession.ts` 新增同域 `usePaintCreateFlow`（54 行）与私有 `beginPendingWithTexture`（27 行）；收拢 `createNote` / `createTool` / `createOpen` / `textureJobRef`、参考图纹理异步补件、`toggleCreate` / `chooseCreateTool` / `exitCreate` / `finishCreate` / `applyCreateTool` 与 `beginPending` / `commitPending` / `cancelPending` 外层包装。原 `usePaintCreateSession`（75 行）不动。
  - `usePaintState.ts` 删除上述创建状态与闭包，改为调用 `usePaintCreateFlow` 并解构原字段；`PaintState` 返回契约与所有 DOM/testid/交互语义不变。`usePaintBoneChain` 调用顺序前移以把 `boneChain.cancel` 注入创建流程，其余逻辑不动。
- **效果**：`usePaintState` **225 → 162 行**（-63，文件 304 → 238 行）；`usePaintCreateSession.ts` 94 → 217 行（仍远低于 400）；无新增文件；paint TS/TSX 数量不变；冻结债仍为 文件 11 / 导出 12 / 函数 39（`debt.json` 中 `usePaintState` 账额下调 225 → 162）。
- **验证**：`npm run check` 通过（148 测试文件 / 1199 测试）；`check-size` / `check-layers` / `check-migrate` 通过；paint 行为测试 9 文件 **28 passed**（92.49s，覆盖创建流程、纹理提取、写盘、骨绑定/骨关系、新原型、逐点创建、参考层、PAINTLAB 对照）。
- **下一步**：第二刀可把 `selPoints/edges/faces/addMode/clearEditSelection` 约 25 行收进已有 `usePaintSelection.ts` 或同文件小 hook，预计 `usePaintState` 降至 ~135 行；再往下涉及 123 字段 `PaintState` 契约与消费者，按停手原则先不动。

## 12. `usePaintState` 第二刀：编辑选择态并入选择集（2026-12-21）

- **目标**：接 §11，把编辑子态的点 / 边 / 面散装选择从 `usePaintState` 收进已有的 `usePaintSelection.ts`，不新建文件。
- **改动**：
  - `usePaintSelection.ts` 新增导出接口 `PaintEditSelection`（`PaintSelection` 继承它），同文件新增私有 `useEditSelection`（26 行），承接 `selPoints` / `point` / `point2` / `setPoint` / `setPoint2` / `pickPoints` / `edges` / `setEdges` / `faces` / `setFaces` / `addMode` / `setAddMode` / `clearEditSelection`。
  - `usePaintSelection` 改为自己创建编辑选择态并 spread 返回，删除外部传入的 `clearEditSelection` 参数；`selectPart` / `selectParts` 仍用同一份 `clearEditSelection` 清散装选择，行为不变。
  - `usePaintState.ts` 删除这段状态与 `PaintAddMode` 导入，从 `usePaintSelection` 解构原字段。`superPick` 留在 `usePaintState`（对象态拾取模式，不属于编辑子态）；`PaintState` 返回契约与键名不变。
- **效果**：`usePaintState` **162 → 144 行**（-18；文件 238 → 219 行）；`usePaintSelection.ts` 215 → 264 行（`usePaintSelection` 62 行、`useEditSelection` 26 行，均 ≤80）；无新增文件；冻结债仍为 文件 11 / 导出 12 / 函数 39（`debt.json` 中 `usePaintState` 账额下调 162 → 144）。
- **验证**：`npm run check` 通过（148 测试文件 / 1199 测试）；`check-size` / `check-layers` / `check-migrate` 通过；paint 行为测试 9 文件 **28 passed**（89.04s）。
- **停手**：`usePaintState` 余下 144 行主要是各状态声明与子 hook 接线；继续压需要改 123 字段 `PaintState` 契约与消费者，属于高风险结构改造，暂不继续。

## 13. `PaintArea` 拆分与工具条互斥收口（2026-12-21）

- **目标**：拆 `PaintShell.tsx::PaintArea`（170 行），把散在 JSX 内联闭包里的工具条互斥接线收到已有模型文件；延续“paint 文件已碎，不新建生产文件”的约束。
- **改动（无新增生产文件）**：
  - `docks/paint-toolbar-model.ts`：新增 `PaintToolSource` / `PaintToolCallbacks` 与 `paintToolCallbacksOf(src)`，集中 7 个工具条动作 `onCreate / onSelect / onField / onBrush / onSkeleton / onEdit / onBind` 的旧有互斥顺序（统一先 `brush.exit()`；选择按条件退创建、关引力场、切绑定；引力场仅编辑态非骨子页生效；手绘只切 dock）。新增 `toolbarPropsOf(paint)` 拼装除 `dockMenu` 外的全部 `PaintToolbarProps`，`dockMenuStateOf(paint)` 生成 `DockState`；原私有 `offToolsOnClose` 移入模型并改窄结构入参，行为不变。
  - `docks/dock-events.ts`：新增 `dockEventStateOf(paint)`（22 行），收掉 `PaintArea` 内联的 18 行 `DockEventState` 对象。
  - `PaintShell.tsx`：新增私有 `PaintLeftDock`（22 行）与 `PaintToolbarBlock`（14 行），`PaintArea` 只留 hook 接线、状态栏文案和整体布局，**170 → 52 行**；文件 248 → 160 行；`paint-toolbar-model.ts` 57 → 212 行，`dock-events.ts` 125 → 154 行；paint TS/TSX 数量仍 197。
  - `debt.json`：移除 `host/paint/PaintShell.tsx::PaintArea`（170），函数债 count **39 → 38**；文件债 11 / 导出债 12 不变。
- **新增测试**：`tests/host/paint-toolbar-model.test.ts` 7 条纯逻辑测试，锁定 7 个工具条回调、选择收工具条件、引力场守卫、手绘按钮，以及 `offToolsOnClose` 对 field/create/brush/weight/rig/layer 的状态清理。
- **验证**：`npm run check` 通过（149 文件 / 1206 tests，18.08s；`check-size` / `check-layers` / `check-migrate` 均通过）；paint 行为测试 9 文件 **28 passed**（94.08s，覆盖创建流程、纹理提取、写盘、骨绑定/骨关系、新原型、逐点创建、参考层、PAINTLAB）；测试改写的 `docs/shots/2026-12-17-create-new-proto-rect.png` 已还原。
- **停手**：`PaintArea` 只负责页面装配，`PaintState` 契约、DOM/testid 与样式未动；未顺手改工具条互斥语义（如 `onCreate` 关闭绑定/引力场）以免夹带行为变化。
- **下一步**：继续按既排序处理 `EditPointDock`（paint 最大函数债、叶子坞分支）；是否动手等确认。

## 14. `EditPointDock` 按子流程收口（2026-12-21）

- **目标**：拆 `EditPointDock.tsx::EditPointDock`（178 行），按状态所有权把线子流程（圆角 / 细分）与面子流程（三角化）从主壳里分出来，而不是继续搬派生变量或新建文件。
- **改动（无新增生产文件）**：
  - `EditPointDock.tsx`：`EditPointDock` 只负责块解析、空态守卫、`triDensity` 跨部件保留、点 / 线 / 面三支分发，**178 → 47 行**；文件 204 → 315 行（仍 ≤400），值导出数不变。
  - 同文件内新增私有组件（均 ≤80 行）：`PointDock`（27）、`EdgeDock`（63）、`EdgeSubPane`（51）、`FaceDock`（68）、`EditMainBody`（22）。
    - `EdgeDock` 自己持有 `pane / pickedEdges / entryShape` 和进入 / 应用 / 取消；换部件或切子态通过 `key={scope}` 重挂复位，不再需要集中 `useEffect`。
    - `FaceDock` 自己持有 `facePane / triEntry`，三角化进入、密度变化、应用 / 取消收在面子流程；`triDensity` 仍由 `EditPointDock` 持有以保持“换部件 / 切子态后保留密度”的原行为。
    - `EditMainBody` 统一点 / 线 / 面主视图的已选计数、摘要、动作区、帮助区骨架，DOM 顺序与 testid 不变。
  - **死 props 清理**：`EditPointDockProps` 去掉未使用的 `field / texture / onSubdivide`（40 → 37 个字段），`EditDocks` 删除对应转发；并顺带清掉父链上已无消费者的 `partTexture`（`paint-docks-model.ts` / `paint-right-props.tsx`）与 `onSubdivide`（`paint-docks-model.ts` / `paint-edge-actions.ts`）。
  - `debt.json`：移除 `host/paint/docks/EditPointDock.tsx::EditPointDock`（178），函数债 count **38 → 37**；文件债 11 / 导出债 12 不变。
- **新增测试**：`tests/host/edit-point-dock.test.tsx` 6 条组件行为测试（happy-dom），覆盖点主视图与加点模式、细分边进入 / 取消、换部件复位、圆角实时幅度与取消、三角化进入 / 调密度 / 应用及密度跨子态保留、换部件时密度保留。**先在重构前旧代码上跑过 6/6 作为基线，重构后 6/6 通过。**
- **验证**：`npm run check` 通过（**150 文件 / 1212 tests**，26.44s；`check-layers` / `check-size` / `check-migrate` 均通过，`check-size` 报 文件 11 / 导出 12 / 函数 37）；paint 行为测试 9 文件 **28 passed**（130.22s，覆盖创建流程、纹理提取、写盘、骨绑定/骨关系、新原型、逐点创建、参考层、PAINTLAB）；测试改写的 `docs/shots/2026-12-17-create-new-proto-rect.png` 已还原。
- **停手**：不改 `PaintState` 契约、不改 DOM/testid/文案/样式，不顺手改子面板行为；`EdgeSubPane` 仍接受整个 `EditPointDockProps` 以减少倒手，但不改变对外契约。
- **下一步**：按 paint 函数债剩余清单再选下一项。
