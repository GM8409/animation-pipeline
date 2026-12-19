// M3-01 · 视角锚定到图层：算一层的世界包围盒（对象态 / 编辑态同一套帧解算）。
//
// 只做"层 → 盒"，视图 fit 交给画布（`PaintCanvas` 的 `focus`）：
// 画布才知道自己的像素宽高与缩放。
import type { Box } from '../../../contract/types.ts';
import type { FigProto } from '../../../contract/fig-types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { figPartBoxes } from '../../../runtime/interpreters/fig.ts';
import type { Pose } from '../../../runtime/interpreters/fig-frames.ts';
import { partsOfLayer } from '../../../runtime/interpreters/layers.ts';
import { refLayerOf } from '../../../runtime/interpreters/layer-kinds.ts';

/** 一层里所有可见部件的世界盒并集；参考层取它的世界框；空层 / 层不存在 → null。 */
export function layerBoxOf(proto: FigProto, layerId: string, pose: Pose): Box | null {
  const refLayer = refLayerOf(proto, layerId);
  if (refLayer !== null) return { ...refLayer.ref.box };
  const ids = new Set(partsOfLayer(proto, layerId).filter((part) => part.visible !== false).map((part) => part.id));
  if (ids.size === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const item of figPartBoxes(proto, pose)) {
    if (!ids.has(item.id)) continue;
    x0 = Math.min(x0, item.box.x);
    y0 = Math.min(y0, item.box.y);
    x1 = Math.max(x1, item.box.x + item.box.w);
    y1 = Math.max(y1, item.box.y + item.box.h);
  }
  if (!Number.isFinite(x0)) return null;
  return { x: x0, y: y0, w: Math.max(x1 - x0, 0.0001), h: Math.max(y1 - y0, 0.0001) };
}

/** 图层行准星：把视图锚定到这一层（空层 / 非 fig 素材不动）。 */
export function focusLayerOf(
  scene: { readonly found?: { readonly proto?: Prototype | null } | null },
  pose: Pose,
  setFocus: (focus: { readonly box: Box; readonly key: number }) => void,
  layerId: string,
): void {
  const proto = scene.found?.proto;
  if (proto === undefined || proto === null || proto.engine !== 'fig') return;
  const box = layerBoxOf(proto, layerId, pose);
  if (box !== null) setFocus({ box, key: Date.now() });
}
