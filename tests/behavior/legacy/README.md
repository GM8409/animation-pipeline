# 废弃行为测试（legacy）

2026-12-17 迁入。原因统一是：**依赖被手测写脏的 `projects/_m5check` 夹具或旧 UI 结构**，不再作为正式回归。

| 文件 | 原来锁的行为 | 现状 |
|---|---|---|
| `test_paint_bind_pick.py` | 绑定拾取悬停橙粉虚线 + 点骨绑定 | 旧 `text` 夹具；悬停线采样本来就 WIP |
| `test_paint_bind_position.py` | 绑定 / 换骨保持世界位置 | 旧 `bind` 夹具；核心几何保持已由 `test_paint_bone_relations.py` 锁 |
| `test_paint_bone_render.py` | 编辑骨 / 骨架渲染像素 | 旧 `scope` 夹具；像素级用例待按新 fixture 重写 |
| `test_paint_bone_select.py` | 对象态点骨 / 右键删骨 / 点骨进编辑 | 旧 `card` 脏夹具 + 旧 `__paintBone` 探针口径 |
| `test_paint_edit.py` | 编辑会话 / 边细分 / 点选 / 引力场 | 依赖 `card` 的 `part1`；会话与细分仍被新版流程测试间接覆盖 |
| `test_paint_layers_skeleton.py` | 图层树骨架行 | 读旧夹具 `card` 骨表 |
| `test_paint_object_bones.py` | 对象态显示骨 | 旧 `text` 夹具 |
| `test_paint_object_rig.py` | 对象态真实拖子骨 | 旧 `card` 脏夹具 |
| `test_paint_props.py` | 实例属性面板（透明度 / 描边 / 绑定等） | 旧 `card` 的 28% 透明度等预置值 |
| `test_paint_shell.py` | 旧素材栏文案 / 坞贴顶 / 视图菜单 | 旧竖条结构（`paint-rail`）已改版 |

现行正式套件只用 `tests/behavior/paint_scene.py` 的 `PAINTLAB` 辅助函数现场造场景；
根目录 `pytest.ini` 的 `norecursedirs = legacy ...` 保证这里不会被 `pytest tests/behavior` / `pytest` 收集。