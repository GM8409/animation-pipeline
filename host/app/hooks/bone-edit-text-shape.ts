// 编辑拓扑类（点 / 边 / 面）的落盘提示：从 `useBoneEdit.ts` 的 `describe` 切出来压 80 行硬线。
// 返回 `null` = 不是这一类，交回 `describe` 继续分派。
import type { BoneEdit } from '../../../runtime/bones.ts';

type ShapeEdit = Extract<BoneEdit, { k: 'points' | 'weights' | 'weightsAll' | 'pointAdd' | 'pointConnect' | 'holeCut' | 'pointInsert' | 'pointDelete' | 'edgeDelete' | 'edgeSubdivide' | 'faceDelete' | 'faceFill' | 'edgeDissolve' | 'edgePointsDelete' }>;

export function describeShapeEdit(change: ShapeEdit, ms: number): string {
  switch (change.k) {
    case 'points':
      return `已改部件 ${change.part} 的 ${change.points.length} 个点（${ms} ms）`;
    case 'weights':
      return `已改部件 ${change.part} 的逐点权重（${ms} ms）`;
    case 'weightsAll':
      return `已按范围写入 ${change.edits.length} 个部件的逐点权重（${ms} ms）`;
    case 'pointAdd':
      return `已在部件 ${change.part} 内加一个点（${ms} ms）`;
    case 'pointConnect':
      return `已连接部件 ${change.part} 的点 ${change.a + 1} 与 ${change.b + 1}（${ms} ms）`;
    case 'holeCut':
      return `已把部件 ${change.part} 的闭合环从面上减掉（${ms} ms）`;
    case 'pointInsert':
      return `已在边 ${change.a}-${change.b} 上加点（${ms} ms）`;
    case 'pointDelete':
      return `已删部件 ${change.part} 的第 ${change.index + 1} 个点（${ms} ms）`;
    case 'edgeDelete':
      return `已删部件 ${change.part} 的 ${change.edges.length} 条边（${ms} ms）`;
    case 'edgeSubdivide':
      return `已把部件 ${change.part} 的 ${change.edges.length} 条边各分 ${change.n} 段（${ms} ms）`;
    case 'faceDelete':
      return `已删部件 ${change.part} 的 ${change.faces.length} 个面（${ms} ms）`;
    case 'faceFill':
      return `已用部件 ${change.part} 的 ${change.edges.length} 条独立边围成一个面（${ms} ms）`;
    case 'edgeDissolve':
      return `已融并部件 ${change.part} 的 ${change.edges.length} 条边（两侧面合并，${ms} ms）`;
    case 'edgePointsDelete':
      return `已删部件 ${change.part} 的 ${change.edges.length} 条边和两端点（${ms} ms）`;
  }
}


