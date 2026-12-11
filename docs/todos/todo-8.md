# todo-8 · B8：把骨架语义改回 draw（骨不是素材的私产；绑定是素材的事实）

> 依据：`E:\github\anim` 的**测试原文**，不是文档转述。抄的是断言，不是措辞。
> 口径变更（2026-12-11）：`arch-1.6 H2` 的"骨属于 fig 原型、部件必挂骨"作废。旧口径见 `change.log #008`；
> 新口径：**骨是一份声明式的树（`x/y` 是父局部偏移），绑定是素材事实 `Part.bone`——剪辑侧不出现骨名**。
> （2026-12-12 第二次更正：上一条曾写"存绝对静息坐标、实例用 `binds` 决定吃哪几根骨"。绝对坐标是读错 draw（见下方第 22 行），实例侧 `binds` 是职责错位（见 `arch-1.6` H2 的"再更正"）——`InstanceView` 与 clip 里都没有 `binds` 了。）
>
> 一句话判据：**draw 的测试能抄过来跑通，才算语义对上；抄不过来的，就是我还在发明。**

---

## draw 的事实（读代码/测试得到，不是回忆）

一个角色 = 一个文件 `data/projects/char-xxxx.json`：

```
skeleton: { bones: [{id, parent, x, y, ang, len, limit?, mirror?}], sockets, unit, anchor, nextId }
layers:   [{ shapes: [{id, kind, points, faces, rot, alpha, binds?, wts?}] }]
poses / motion / rig（预设名，不是文件）
```

- **没有 rig.json**。骨是角色文件里的一个表，和 `layers` 平级。
- 骨的 `x/y` 是**相对父骨的偏移**（根骨 = 世界坐标），`ang` 相对父骨；`reparent` 要重写这一根骨的 `x/y/ang`，其余骨不动（2026-12-12 更正：原先写"静息绝对坐标、reparent 纯改层级"是读错 draw——`rig.js` 的 `solve` 与 `bone.js` 的 `reparentBone` 都按局部偏移算，`test_rig.js` 的 `edit2` 是判据）。
- `shape.binds` 可空（`binds:null` 是常态）；一骨多实例、一实例多骨都靠这个数组。
- 权重 `shape.wts` 逐点——**draw 有，我们主动不做**（`arch-1.6` H1-3：几何实例是"刚体挂骨"，`weight` 字段根本不出现）。`wts` 只在**导入期**用它：单骨且 `w=1` 才折成 `Part`，`multi` 点拒收并报 `shapeId:点索引`。

---

## 语义映射（draw → 我们）

| draw | 我们 | 落点 |
| --- | --- | --- |
| `skeleton.bones` | `proto.json` 的 `bones`（**保留在素材里，位置本来就对**） | `contract/schema/fig.ts` |
| 骨 `{x,y,ang,len}` 父局部 | 原 `{at:[x,y]}` 已是这个语义 → 还原成 `{x,y}`（2026-12-12 更正；B8a 曾改绝对） | `contract/schema/fig.ts` |
| `bones` 可 0 根 | 现在 `min(1)` 强制 → 放开 | 同上 |
| `shape.binds: string[]` | **素材**的 `Part.bone`（单骨刚体，`wts` 的退化形式）；绑 / 解绑是 `figEdit({k:'bone'})`，几何保持 | `contract/schema/fig.ts` + `runtime/interpreters/fig-struct.ts` |
| `shape.wts` | **不进 schema**；导入期判定（单骨 `w=1` 折 `Part`，`multi` 拒收报 `shapeId:点索引`） | 导入器（B8e） |
| 无 `binds` = 基础变换 | 无骨部件（`Part.bone` 空）按实例局部画，不参与骨变形 | `fig-frames.ts` `frameOfPart` |
| `editBone` 按世界方向算 | 拖末端改 `ang/len`（B8d） | `runtime/interpreters/fig.ts` |
| `reparent` 保世界姿态 | 重写这一根骨的 `x/y/ang`（局部偏移），子骨数值一个不动 | 同上 |
| `limit` clamp | 我们 schema 有 `limit` 但**没有消费者** | `solve`/`clampPose` |
| `mirror:'R'` 自动镜像 | 没有 | B8f |
| `ik{chain,target,bend}` | 没有 | B8f |

---

## B8c 前置：选中与绑定入口（2026-12-11 实地核对，还没动代码）

B8b 只做了"数据层能表达 binds"。**绑定交互的前置是"选中"这一层**，所以先把它盘平——不然 B8c 一开工就会撞在"点不到、选了看不见的东西"上。

### 现状（本仓，读 `pointer.ts` / `session.ts` / `commands.ts` 得到）

| 操作 | object | edit | skeleton |
| --- | --- | --- | --- |
| 点部件 | `select` 单选（含拖实例） | 同 object（不隐藏其他） | **`select.bone`**：选中该实例 + 它第一根 `pose:` 骨（`pointer.ts:126`） |
| 点骨 | 骨不画、不命中 | 同 | `hitBone`（只认 `focusOf` 内的骨）→ `select.bone` |
| Shift 点部件 | 加选 `shapes` | 同 | 走 `select additive`：**只加 shapes，不选骨** |
| 框选 | `boxSelect` 选全部相交实例 | 同 | **同上，会选进无骨实例** |
| 点空白 | 清空 | 清空 | 清空 |
| 拖 | 拖实例写 `move` | 同 | 拖骨写 `pose:<骨>` |

### draw 的原文（`tests/studio/test_skeleton.py`）

- `test_instances_are_not_selectable_until_bind_pick:354`
  > 骨架态点实例 → `DRAWLAB.state().shapeId is None`（**什么都不选中**）；然后 `selectBone(bone)` → `#modeObject` → `#objBind` → `bindPick.bones == [bone.id]` → 再点实例 → `shape.binds == [bone]`、`bindPick` 结束、`bound >= 1`。
- `test_bind_pick_shows_crosshair_and_hover:383`
  > pick 中光标 `crosshair`；悬停到实例上 `bindHot == geo_id` 且光标变 `pointer`；点中后 `bindPick`/`bindHot` 都清空。
- `test_bind_pick_on_group_binds_all_members:572`
  > 点组的**任一成员**，整组成员一起拿到 `binds == [bone]`（"组合在绑定里是一个对象"）。
- `test_pose_deforms_bound_instance_and_unbind_restores:448`
  > **删骨自动解绑**：`deleteBone` 返回 `unbound` 列表，shape 的 `binds` 清空、`deform` 回恒等。

### 差异（每条都是"现在这么做，会错在哪"）

1. **顺序反了。** draw 是"选骨 → 对象态点绑定 → 点实例"；我们是"骨架态点实例 = 选它的根骨"。所以"实例可选"在我们的模型里**从来没有过**——用户这句质疑是对的。
2. **没有 `bindPick` 这个子状态。** 我们只有 `mode` 一个枚举；draw 的 `bindPick.bones` 是叠加在对象态上的临时模式，带 `bindHot` 悬停候选。
3. **`Selection.bones` 只能放一根。** `select.bone` 直接 `bones: [{...}]`；draw 的 `bindPick.bones` 是数组（多骨一起绑）。`pointbind_core.py::multi_bone_selection_blocks_brush` 也说明多骨选择是常态。
4. **命中不看作用域。** `island.hitAll` 只查 `alpha > 0.01`，不看 `visibleIn`/`only`。骨架态画面上只有有骨的实例，但**无骨实例仍在命中列表里**——点在空白处会选中一个你看不见的东西。
5. **框选绕过了作用域。** 骨架态框选会选进无骨实例（同一条根因）。
6. **没有"组"——这条是漏做，不是差异。** 已实地核对 draw，组是**持久数据 + 选择展开**，不是"框选一下"的临时概念：
   - 数据：`layer.groups = [{ id:'g…', name:'组合 1', shapeIds:[…] }]`（`objects.js:241`）。成员保留各自渲染与导出，组只是成员集合。
   - 选择：**对象态**下选中组内任一成员即展开为整组（`objsel.js:105 expandGroupRefs`，`if (state.mode !== 'object') return refs`）；**编辑态不展开**，仍按单实例进入。
   - 建组前置：同图层、≥2 个、图层未锁定；建新组时先从旧组摘人，旧组不足 2 人自动解散（`objects.js:233-236`）；名字按"组合 N"取第一个空号。
   - 变换与绑定都吃"已展开的选择集"，所以组移动保相对偏移、组绑全体是同一件事，不需要为组写特例。
   - 验收原文：`test_shape_ops.py::test_group_selects_whole_group_and_ungroup`（选择 2 个 → 建组 → `groups[0].shapeIds` 排序等于两个 id、选择集仍 2 → 单独选成员 `sel().shapes` 仍为 2 → 解组后 `groups == []`）、`test_objsel.py::test_group_move_keeps_relative_offsets`、`test_skeleton.py::test_bind_pick_on_group_binds_all_members`。
   - 我们的缺口：没有 `project.groups`、没有建/解组命令、`select()` 不展开、没有坞按钮。这四样都要补，绑定的"组绑全体"才有落点。

### B8c 重排（前置在前）

| 段 | 交付 | 验收（抄哪条） |
| --- | --- | --- |
| **B8c0 组** | `project.groups: [{id,name,ids≥2}]`；对象态 `select` 展开整组、编辑/骨架态不展开；建组（≥2 选中、从旧组摘人、旧组不足 2 人解散）/ 解组；坞按钮"组合 / 解组"按选择集启停；组移动保相对偏移 | `test_group_selects_whole_group_and_ungroup`（四条断言逐条抄）、`test_group_move_keeps_relative_offsets` |
| **B8c1 选中语义对齐** | 骨架态点实例不产生选中（点部件只清/不动选中）；`hitAll` 认 `only` 作用域（看不见就点不中）；`Selection.bones` 支持多根（Shift 累加、点空白清） | `test_instances_are_not_selectable_until_bind_pick` 的前半（`shapeId is None`）；`multi_bone_selection_blocks_brush` 的"多骨集"前提 |
| **B8c2 bindPick 子状态** | ~~会话加 `bindPick: { bones: string[] } \| null`；对象态点实例时 pick 非空 → 写 `binds` 而不是选中；光标 crosshair / 悬停 pointer + `bindHot`；点完自动退出~~ **（2026-12-12 作废，见 B8 表后的执行更正）** | `test_bind_pick_shows_crosshair_and_hover`、`test_instances_are_not_selectable_until_bind_pick` 的后半 |
| **B8c3 写盘** | ~~绑定/解绑落到 `appear.params.binds`~~ **（作废：绑定落 `proto.json` 的 `Part.bone`，走 `figEdit({k:'bone'})`，见执行更正）** | `test_bind_pick_on_group_binds_all_members`（降级为框选）、`test_pose_deforms_bound_instance_and_unbind_restores` 的语义面 |
| **B8c4 坞与检查器** | ~~骨面板"绑定到…"按钮（带上当前选中骨）、实例检查器"已绑定 N"~~ **（作废：入口在骨架面板的"部件"区，实例面板不出现骨名）** | `test_bound_instance_shows_binding_in_inspector`、`test_rig_dock_bound_row_unbinds_one_shape`、`test_pose_deforms_bound_instance_and_unbind_restores` 的 `unbound` |

### 要拍的一条

**"骨架态点实例 = 选它的根骨"要不要废。** 它是 B7d 的手感（点一下就选中骨，不用先点骨链），但和 draw 相反，且会让"实例被选中"这件事在骨架态变得含糊。倾向：**废掉**，代价是 B7d 的测试要改成"点骨链"；好处是 B8c1 之后"骨架态不选实例"成为铁律，绑定入口只有一条路。

### 对齐口径（用户 2026-12-11 第二次强调）

> "只能比 draw 多，不能比 draw 少。多不是指代码多，是语义级、操作性、契约、分层逻辑。"

- 接不过来的 draw 功能，先查它**在 draw 里怎么被调用**（有没有 UI 入口、有没有测试、是不是废弃分支），再决定吸纳还是提"这条多余"。
- 组已经按这条查过：有 `#selGroupBtn` / `#selUngroupBtn` 两个按钮、4 条测试、绑定依赖它——**不是废弃分支，必须做**。
- 验证一律从 draw 的 `def test_` 里扣断言，不自己发明"差不多"的用例。



| 段 | 交付 | 抄过来的验收 | 不做 |
| --- | --- | --- | --- |
| **B8a 骨坐标与空骨** | 骨改 `{x,y,ang,len}` 绝对；`bones` 允许 0；`part.bone` 可选（缺省＝部件按实例局部画）；`limit` 进 `solve` | `test_rig.js`：`basic`（挂点静止 1.5 / root 转 90 → (0,1.5)）、`limit`（90→30、-90→0、12→12）；`test_skeleton.py`：`empty_rig_stays_empty_until_explicit_root_creation` | 权重 / IK / mirror |
| **B8b 实例 binds** | 实例 `binds:string[]`（可空）；姿态只作用于 binds 内的骨；解绑恢复原样 | `test_pose_deforms_bound_instance_and_unbind_restores`、`test_bound_instance_shows_binding_in_inspector` | 绑定交互 |
| **B8c 绑定交互** | 选实例+选骨→绑定/解绑；组绑全体；骨架态只显示已绑定；树头"已绑定 N" | `test_bind_pick_on_group_binds_all_members`、`test_rig_dock_bound_row_unbinds_one_shape`、`test_instances_are_not_selectable_until_bind_pick` | 权重笔刷 |
| **B8d 骨架结构编辑** | 加/删/改父骨（保世界姿态 + 环检测）、拖末端改 `ang/len`、`limit` 夹取、撤销一次 | `test_reparent_keeps_world_pose_and_follows_parent`、`test_reparent_rejects_cycles_and_dock_select_works`、`test_drag_bone_end_changes_length_and_undo`、`test_added_child_stays_connected_to_parent_end` | IK |
| **B8e 权重判定（原计划"权重逐点"作废）** | `wts` **不进 schema**：导入期把 draw 的 `wts` 折成 `Part`，只接受"每点单骨且 `w=1`"；`multi` 点（`pointStateOf`）拒收并报 `shapeId:点索引`。范围/笔刷/零权/蒙皮变形一概不做——`arch-1.6` H1-3 的取舍 | `test_pointbind_core.py` 里**只剩判定类**能抄：`normalizeWeights` 同骨合并去零、`pointStateOf` 三态、`test_brush_rejects_unbound_bone`、`test_brush_add_outside_binds_reports_reason` 的"报理由"形态 | 蒙皮变形、权重笔刷、`wts` 进 schema |
| **B8f IK + socket + mirror** | `chain/target/bend`、`aim`、超距收最大伸展；socket 拖挂点；镜像骨与镜像限制取反 | `test_rig.js`：`ik`（(1,1) / (0.3,-0.8) / 超距）、`mirror`（armR / 限制取反）、`edit`（moveSocket） | — |

> **2026-12-12 执行更正（干活时以这段为准）**
> B8b 的"实例 binds"、B8c2 的 bindPick 子状态、B8c3 的"写 `appear.params.binds`"、B8c4 的"实例检查器已绑定 N"**全部作废**。
> 绑定落回素材：`Part.bone`（`figEdit` 的 `{k:'bone'}`，写 `proto.json`、几何不动），入口在骨架面板的"部件"区；
> 骨架态可见面 = 用了"有已绑部件"的素材的实例（`boundKindsOf`）。clip 里没有骨名，删骨只剩 `pose:<骨>` 轨道要清（仍扫全段）。

---

## 风险与边界

1. **25 帧基线是 B8a 的主判据**：骨头换字段、部件仍挂同名骨 → 像素必须一字不变。红了就是我搬错了。
2. **数据迁移**：`at:[x,y]`（父局部）→ `x = 父x + at.x, y = 父y + at.y`（绝对，单位 = 原型单位，渲染时乘 `unit`）。`demo` 的 `card/text/badge` 与 `bones/arm` 都要迁。
3. **`part.bone` 保留但可空**：语义是"这个部件刚性跟着这根骨做一次刚体变换"（`arch-1.6` H1-3：刚体挂骨，不做蒙皮）；**空 = 按实例局部坐标画，不吃骨变换**（删骨时部件走这条路，见 `change.log` #067）。
4. **不做跨 rig 混绑**：draw 一个工程一棵骨树；我们也一素材一棵骨树。多个实例绑同一素材的骨 = 一骨多实例，够了。
5. **`mirror` 存声明、算展开**：`export` 去 `mirror`（`test_rig` 明确要求），运行时 `byId` 含镜像骨。
