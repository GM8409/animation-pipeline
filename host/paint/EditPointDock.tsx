// B8k · 编辑态（点）的右坞：只报"这块有几个点、选了第几个"
//
// 拖点在画布上；点坞不承担画布命中，也不写盘。增删点 / 边 / 面还没接，
// 所以这里只如实显示数量与选中，不放一排点了没反应的按钮。
import type { Prototype } from '../../contract/schema/prototype.ts';
import { DockFrame } from '../components/dock/DockFrame.tsx';

export function EditPointDock({
  found,
  part,
  point,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string };
  readonly part: string | null;
  readonly point: number | null;
}) {
  const target = part === null || found.proto.engine !== 'fig' ? undefined : found.proto.parts.find((item) => item.id === part);
  const count = target?.paint.type === 'shape' ? (target.paint.points?.length ?? 0) : 0;
  const turned = target !== undefined && (target.rot ?? 0) !== 0;
  return (
    <DockFrame id="edit-point" title="点">
      {target === undefined ? (
        <p className="muted">先在对象态选一块部件，再切「编辑（点）」。</p>
      ) : turned ? (
        <p className="muted">这块带自转：点一动盒中心就动，先归零自转再拖点。</p>
      ) : count === 0 ? (
        <p className="muted">这块没有最终点集（紧凑矩形或 path）：先展开成 points 才能拖点。</p>
      ) : (
        <>
          <p className="muted" style={{ margin: '0 0 6px' }}>
            {target.name ?? target.id}：{count} 个点{point === null ? '' : `，已选第 ${point + 1} 个`}
          </p>
          <p className="muted" style={{ margin: 0 }}>
            拖点移动；双击边加中点；Delete 删选中点。边 / 面选择、洞、合并 / 分割还没接。
          </p>
        </>
      )}
    </DockFrame>
  );
}
