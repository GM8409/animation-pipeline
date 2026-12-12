// B8k · 编辑态（点 / 边 / 面）的右坞：报"这块有几个点、选了哪个"，并切子态。
//
// 拖点在画布上；点坞不承担画布命中，也不写盘。边 / 面同样在画布上点选，
// 这里的按钮只负责切子态（点 / 边 / 面），Delete 的语义随子态走。
import type { Prototype } from '../../contract/schema/prototype.ts';
import { DockFrame } from '../components/dock/DockFrame.tsx';
import type { PaintEditSub } from './paint-points.ts';

export function EditPointDock({
  found,
  part,
  point,
  editSub,
  edge,
  face,
  onSub,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string };
  readonly part: string | null;
  readonly point: number | null;
  readonly editSub: PaintEditSub;
  readonly edge: readonly [number, number] | null;
  readonly face: number | null;
  readonly onSub: (next: PaintEditSub) => void;
}) {
  const target = part === null || found.proto.engine !== 'fig' ? undefined : found.proto.parts.find((item) => item.id === part);
  const shape = target?.paint.type === 'shape' ? target.paint : undefined;
  const count = shape?.points?.length ?? 0;
  const faces = shape?.faces?.length ?? 0;
  const turned = target !== undefined && (target.rot ?? 0) !== 0;
  return (
    <DockFrame id="edit-point" title="编辑">
      <div className="row" style={{ marginBottom: 6 }}>
        {(['point', 'edge', 'face'] as const).map((sub) => (
          <button key={sub} type="button" data-testid={`paint-sub-${sub}`} data-on={editSub === sub ? '1' : '0'} onClick={() => onSub(sub)}>
            {sub === 'point' ? '点' : sub === 'edge' ? '边' : '面'}
          </button>
        ))}
      </div>
      {target === undefined ? (
        <p className="muted">先在对象态选一块部件，再切「编辑」。</p>
      ) : turned ? (
        <p className="muted">这块带自转：点一动盒中心就动，先归零自转再拖点。</p>
      ) : count === 0 ? (
        <p className="muted">这块没有最终点集（紧凑矩形或 path）：先展开成 points 才能编辑。</p>
      ) : (
        <>
          <p className="muted" style={{ margin: '0 0 6px' }}>
            {target.name ?? target.id}：{count} 个点 · {faces} 个面
            {editSub === 'point' && point !== null ? `，已选第 ${point + 1} 个点` : ''}
            {editSub === 'edge' && edge !== null ? `，已选边 ${edge[0]}-${edge[1]}` : ''}
            {editSub === 'face' && face !== null ? `，已选第 ${face + 1} 个面` : ''}
          </p>
          <p className="muted" style={{ margin: 0 }}>
            {editSub === 'point'
              ? '拖点移动；双击边加中点；Delete 删选中点。'
              : editSub === 'edge'
                ? '点边选中；Delete 删边（面退成 wire，点保留）。'
                : '点面内选中；Delete 只删面，边界留成 wire。'}
          </p>
        </>
      )}
    </DockFrame>
  );
}
