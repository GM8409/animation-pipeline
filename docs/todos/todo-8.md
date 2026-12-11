# todo-8 · B8：把骨架语义改回 draw（骨不是素材的私产，绑定是实例的字段）

> 依据：`E:\github\anim` 的**测试原文**，不是文档转述。抄的是断言，不是措辞。
> 口径变更（2026-12-11）：`arch-1.6 H2` 的"骨属于 fig 原型、部件必挂骨"作废。旧口径见 `change.log #008`；
> 新口径：**骨是一份声明式的树（存绝对静息坐标），实例用 `binds` 决定自己吃哪几根骨的变形**。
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
- 骨的 `x/y/ang` 是**静息绝对坐标**（不是父局部），`parent` 只是层级；所以 `reparent` 是纯改层级，世界姿态不变。
- `shape.binds` 可空（`binds:null` 是常态）；一骨多实例、一实例多骨都靠这个数组。
- 权重 `shape.wts` 逐点；`part` 级"挂骨"只是"全部顶点权重 1"的特例。

---

## 语义映射（draw → 我们）

| draw | 我们 | 落点 |
| --- | --- | --- |
| `skeleton.bones` | `proto.json` 的 `bones`（**保留在素材里，位置本来就对**） | `contract/schema/fig.ts` |
| 骨 `{x,y,ang,len}` 绝对 | 现在是 `{at:[x,y] 父局部, angle}` → 改绝对 | 同上 + `figSticks` 一处 offset |
| `bones` 可 0 根 | 现在 `min(1)` 强制 → 放开 | 同上 |
| `shape.binds: string[]` | 实例的 `binds`（落 structure 组） | `contract/types.ts` `InstanceView` + `evaluate` |
| `shape.wts` | 实例的 `wts`（B8e） | 同上 |
| 无 `binds` = 基础变换 | 无 `binds` 实例不参与骨变形 | `evaluate` |
| `editBone` 按世界方向算 | 拖末端改 `ang/len`（B8d） | `runtime/interpreters/fig.ts` |
| `reparent` 保世界姿态 | 改父骨只改 `parent`（绝对坐标的推论） | 同上 |
| `limit` clamp | 我们 schema 有 `limit` 但**没有消费者** | `solve`/`clampPose` |
| `mirror:'R'` 自动镜像 | 没有 | B8f |
| `ik{chain,target,bend}` | 没有 | B8f |

---

## 段表（验收＝抄哪条 draw 测试）

| 段 | 交付 | 抄过来的验收 | 不做 |
| --- | --- | --- | --- |
| **B8a 骨坐标与空骨** | 骨改 `{x,y,ang,len}` 绝对；`bones` 允许 0；`part.bone` 可选（缺省＝部件按实例局部画）；`limit` 进 `solve` | `test_rig.js`：`basic`（挂点静止 1.5 / root 转 90 → (0,1.5)）、`limit`（90→30、-90→0、12→12）；`test_skeleton.py`：`empty_rig_stays_empty_until_explicit_root_creation` | 权重 / IK / mirror |
| **B8b 实例 binds** | 实例 `binds:string[]`（可空）；姿态只作用于 binds 内的骨；解绑恢复原样 | `test_pose_deforms_bound_instance_and_unbind_restores`、`test_bound_instance_shows_binding_in_inspector` | 绑定交互 |
| **B8c 绑定交互** | 选实例+选骨→绑定/解绑；组绑全体；骨架态只显示已绑定；树头"已绑定 N" | `test_bind_pick_on_group_binds_all_members`、`test_rig_dock_bound_row_unbinds_one_shape`、`test_instances_are_not_selectable_until_bind_pick` | 权重笔刷 |
| **B8d 骨架结构编辑** | 加/删/改父骨（保世界姿态 + 环检测）、拖末端改 `ang/len`、`limit` 夹取、撤销一次 | `test_reparent_keeps_world_pose_and_follows_parent`、`test_reparent_rejects_cycles_and_dock_select_works`、`test_drag_bone_end_changes_length_and_undo`、`test_added_child_stays_connected_to_parent_end` | IK |
| **B8e 权重** | `wts` 逐点、归一化、范围/手动/笔刷、零权静止、解绑清该骨权重 | `test_pointbind_core.py` 的 19 条里挑（normalize/range/brush/unbind/zero） | 洞顶点特例 |
| **B8f IK + socket + mirror** | `chain/target/bend`、`aim`、超距收最大伸展；socket 拖挂点；镜像骨与镜像限制取反 | `test_rig.js`：`ik`（(1,1) / (0.3,-0.8) / 超距）、`mirror`（armR / 限制取反）、`edit`（moveSocket） | — |

---

## 风险与边界

1. **25 帧基线是 B8a 的主判据**：骨头换字段、部件仍挂同名骨 → 像素必须一字不变。红了就是我搬错了。
2. **数据迁移**：`at:[x,y]`（父局部）→ `x = 父x + at.x, y = 父y + at.y`（绝对，单位 = 原型单位，渲染时乘 `unit`）。`demo` 的 `card/text/badge` 与 `bones/arm` 都要迁。
3. **`part.bone` 保留但可空**：语义写死为"该 part 全部顶点权重 1、绑这一根骨"，是 `wts` 的退化形式；B8e 上权重时它就是全 1 的表。
4. **不做跨 rig 混绑**：draw 一个工程一棵骨树；我们也一素材一棵骨树。多个实例绑同一素材的骨 = 一骨多实例，够了。
5. **`mirror` 存声明、算展开**：`export` 去 `mirror`（`test_rig` 明确要求），运行时 `byId` 含镜像骨。
