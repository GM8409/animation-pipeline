// 台面的取数：当前素材、它的骨树、选中的骨与画布尺寸。
//
// `PaintShell` 只把这份数据交给四个块；这里不碰交互状态，也不写盘。
import type { SceneState } from '../../scene-store.ts';
import { findProto } from '../../lookup.ts';
import { boneTreeOf } from '../../../runtime/bones.ts';
import { defaultPaintLayerIdOf } from '../../../runtime/interpreters/layer-kinds.ts';
import { partAbilitiesOf } from '../../../runtime/interpreters/part-kind.ts';
import type { RuntimeAbilities } from '../../../runtime/interpreters/part-kinds/types.ts';

/** 取数：当前素材、它的骨树、选中的骨、画布尺寸。 */
export function paintScene(state: SceneState, kind: string | null, bone: string | null) {
  const scene = state.scene;
  const first = scene?.prototypes.find((proto) => proto.engine === 'fig')?.kind ?? scene?.prototypes[0]?.kind ?? null;
  const current = kind ?? first;
  const found = scene === null || current === null ? null : findProto(scene, current);
  const tree = found === null ? [] : boneTreeOf(found.proto);
  return {
    current,
    found,
    tree,
    node: tree.find((item) => item.id === bone) ?? null,
    total: scene?.prototypes.length ?? 0,
    width: scene?.project.output.w ?? 1280,
    height: scene?.project.output.h ?? 720,
  };
}

/** 部件所属的层；非 fig 或没找到时退回第一层 / null。 */
export function layerOfPart(scene: ReturnType<typeof paintScene>, id: string | null): string | null {
  if (id === null || scene.found?.proto.engine !== 'fig') return null;
  const proto = scene.found.proto;
  return proto.parts.find((item) => item.id === id)?.layer ?? defaultPaintLayerIdOf(proto);
}

/** 选中部件的运行时能力（按实例细化，如 shape 的 path / 无点集差异）；没选中 / 不在原型里 = null。 */
function abilitiesOf(found: ReturnType<typeof paintScene>['found'], part: string | null): RuntimeAbilities | null {
  if (found === null || part === null || found.proto.engine !== 'fig') return null;
  const target = found.proto.parts.find((item) => item.id === part);
  return target === undefined ? null : partAbilitiesOf(target);
}

/** 选中的是不是几何实例（有点 / 线 / 面编辑能力；手绘、文字、图片都不是）。 */
export function hasPartGeometry(found: ReturnType<typeof paintScene>['found'], part: string | null): boolean {
  return abilitiesOf(found, part)?.geometry === true;
}

/** 选中部件能不能在编辑态续画笔迹（几何挂笔 / 手绘追加）。 */
export function hasPartBrushEdit(found: ReturnType<typeof paintScene>['found'], part: string | null): boolean {
  return abilitiesOf(found, part)?.brushEdit === true;
}
