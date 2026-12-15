// 图层面板的类型与纯计算（P2：从 `PaintLayers.tsx` 搬出）。
//
// 两个"算出 to 下标"的函数是拖拽排序的全部逻辑：列表在 UI 上是反着列的（顶层在上），
// 但 `layerMove` / `partMove` 收的是数据里的正序下标，所以这里统一先剔源、再找目标位。
import { partsOfLayer } from '../../../runtime/interpreters/layers.ts';
import type { SceneState } from '../../scene-store.ts';
import type { LayerEdit } from '../../../runtime/interpreters/layers.ts';

export type Layer = { readonly id: string; readonly name?: string; readonly visible?: boolean; readonly locked?: boolean; readonly opacity?: number };

export interface PartRow {
  readonly id: string;
  readonly name?: string;
  readonly visible?: boolean;
}

export type PaintLayersProps = {
  readonly state: SceneState;
  readonly kind: string | null;
  /** 画布认到的素材（kind 未回填时兜底，不让面板说「未选素材」）。 */
  readonly current?: string | null;
  readonly part: string | null;
  readonly layer: string | null;
  readonly onPickPart: (part: string) => void;
  readonly onPickLayer: (layer: string) => void;
  readonly onLayerAdd: () => void;
  readonly onLayerDup: (layer: string) => void;
  readonly onLayerDelete: (layer: string) => void;
  readonly onLayerEdit: (edit: LayerEdit) => void;
  /** M3-03：整层不透明度的实时改动（同一层一次拖动只占一步撤销）。 */
  readonly onLayerPreview: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  readonly onLayerCommit: (edit: LayerEdit & { readonly k: 'layerOpacity' }) => void;
  /** M3-01：视角锚定到这一层（空层按钮禁用）。 */
  readonly onFocusLayer: (layer: string) => void;
  /** M3-04 迁入实例：只在对象模式 + 当前层未锁 + 图层数 > 1 时可用。 */
  readonly mode: string;
  readonly pull: string | null;
  readonly onPull: (layer: string) => void;
};

export type LayerRowProps = {
  readonly layer: Layer;
  readonly members: readonly PartRow[];
  readonly binds: ReadonlyMap<string, string | null>;
  readonly currentLayer: string | null;
  readonly part: string | null;
  readonly showParts: boolean;
  readonly onPickPart: (part: string) => void;
  readonly onPickLayer: (layer: string) => void;
  readonly onLayerEdit: (edit: LayerEdit) => void;
  readonly onFocusLayer: (layer: string) => void;
  /** M3-05：实例行拖动（同层换序 / 跨层换层）；`above` 是相对目标行的上 / 下。 */
  readonly onMovePart: (part: string, dstLayer: string, target: string, above: boolean) => void;
  readonly onDropLayer: (source: string, target: string, above: boolean) => void;
};

/** 层拖拽落点 → `layerMove` 的 to 下标；`null` = 源与目标同一层，不提交。 */
export function layerMoveTo(layers: readonly Layer[], source: string, target: string, above: boolean): LayerEdit | null {
  if (source === target) return null;
  const without = layers.map((item) => item.id).filter((id) => id !== source);
  const at = without.indexOf(target);
  if (at < 0) return null;
  return { k: 'layerMove', layer: source, to: at + (above ? 1 : 0) };
}

/** 实例拖拽落点 → `partMove` 的 to 下标（`target` 为空 = 落到目标层末尾）。 */
export function partMoveTo(proto: Parameters<typeof partsOfLayer>[0], partId: string, dstLayer: string, targetId: string, above: boolean): LayerEdit {
  const ids = partsOfLayer(proto, dstLayer).map((item) => item.id).filter((id) => id !== partId);
  const j = ids.indexOf(targetId);
  return { k: 'partMove', part: partId, layer: dstLayer, at: j < 0 ? ids.length : j + (above ? 1 : 0) };
}

/** 「迁入」不可用的原因（空串 = 可用）。 */
export function pullReasonOf(mode: string, layers: readonly Layer[], active: Layer | null): string {
  if (mode !== 'object') return '迁入实例只在对象模式可用（先回对象）';
  if (layers.length <= 1) return '只有一层：没有可迁入的目标';
  if (active === null) return '先选一层';
  if ((active.locked ?? false) === true) return '当前图层已锁定，先解锁';
  return '';
}
