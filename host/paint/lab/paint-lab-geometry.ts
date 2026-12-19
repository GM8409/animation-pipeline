// PAINTLAB 几何 / 样式工具操作：全部走 `bones.editResult`（编辑态 = 草稿一步，对象态 = 写盘），
// 不另开写盘通道；点坐标沿用素材局部坐标系（与 `setPoints` / `__paintPoints` / 画布 onAddPoint 同口径）。
import type { BoneEdit } from '../../../runtime/bones.ts';
import type { PaintState } from '../hooks/usePaintState.ts';
import type { PaintLab } from '../paint-lab.ts';
import { figProtoOf } from './paint-lab-snapshot.ts';
import { partAbilitiesOf, partPointsOf } from '../../../runtime/interpreters/part-kind.ts';

type StyleInput = { readonly fill?: string | null; readonly stroke?: string | null; readonly lineWidth?: number | null };

export function geometryOps(paint: PaintState): Pick<
  PaintLab,
  | 'edges' | 'faces' | 'selectPoints' | 'subdivide' | 'setPoints'
  | 'addPoint' | 'connectPoints' | 'insertPoint' | 'movePoint' | 'deletePoint'
  | 'deleteEdge' | 'fillEdges' | 'cutHole' | 'styleMany'
> {
  const apply = async (change: BoneEdit): Promise<boolean> => {
    if (paint.scene.current === null) return false;
    const out = await paint.bones.editResult(paint.scene.current, change);
    return out.ok;
  };
  const rawPointsOf = (partId: string): readonly (readonly [number, number])[] | null => {
    const proto = figProtoOf(paint);
    const target = proto?.parts.find((item) => item.id === partId);
    if (target === undefined || !partAbilitiesOf(target).geometry) return null;
    return partPointsOf(target) ?? [];
  };
  return {
    edges: (list) => { paint.setEdges(list ?? []); },
    faces: (list) => { paint.setFaces(list ?? []); },
    selectPoints: (indices, additive = false) => { paint.pickPoints(indices, additive); },
    subdivide: async (n = 4) => {
      if (paint.part === null || paint.edges.length === 0) return false;
      return apply({ k: 'edgeSubdivide', part: paint.part, edges: paint.edges, n });
    },
    setPoints: (partId, points) => apply({ k: 'points', part: partId, points }),
    addPoint: (partId, point) => apply({ k: 'pointAdd', part: partId, point }),
    connectPoints: (partId, a, b) => apply({ k: 'pointConnect', part: partId, a, b }),
    insertPoint: (partId, a, b, point) => apply({ k: 'pointInsert', part: partId, a, b, point }),
    movePoint: async (partId, index, point) => {
      const points = rawPointsOf(partId);
      if (points === null || index < 0 || index >= points.length) return false;
      const next = points.map((item, i): readonly [number, number] => (i === index ? [point[0], point[1]] : [item[0], item[1]]));
      return apply({ k: 'points', part: partId, points: next });
    },
    deletePoint: (partId, index) => apply({ k: 'pointDelete', part: partId, index }),
    deleteEdge: (partId, edges) => apply({ k: 'edgeDelete', part: partId, edges }),
    fillEdges: (partId, edges) => apply({ k: 'faceFill', part: partId, edges }),
    cutHole: (partId, edges) => apply({ k: 'holeCut', part: partId, edges }),
    styleMany: async (partIds, style: StyleInput) => {
      for (const part of partIds) {
        if (!(await apply({ k: 'style', part, ...style }))) return false;
      }
      return true;
    },
  };
}