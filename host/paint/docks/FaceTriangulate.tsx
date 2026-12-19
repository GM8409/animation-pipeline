// 面属性坞 · 三角化子面板：当前面状态 / 密度参数 / 应用取消。
// 三角化结果直接写回部件的点 / 边 / 面，之后按普通多面几何编辑；密度只作为这次操作的参数。
import { isTriangleMeshOf } from '../../../runtime/interpreters/fig-mesh.ts';
import type { Shape } from './edit-point-dock-model.ts';

export function FaceTriangulate({ shape, density, onDensity, onApply, onCancel }: {
  readonly shape: Shape;
  readonly density: number;
  readonly onDensity: (next: number) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}) {
  const faces = shape.faces ?? [];
  const isMesh = isTriangleMeshOf(shape.faces);
  const pointCount = shape.points?.length ?? 0;
  const status = faces.length === 0
    ? '当前没有可三角化的面：先围出至少一个面。'
    : isMesh
      ? `当前 ${faces.length} 个面 · ${pointCount} 点。改密度会按当前边界重新三角化，旧内部点被替换、洞保留。`
      : `当前 ${faces.length} 个面 · ${pointCount} 点。点「应用」或拖动密度可按当前边界生成三角形面。`;
  return (
    <>
      <p className="note" data-testid="paint-tri-status">{status}</p>
      <label className="row" title="密度是三角化操作的参数：越高内部点越多、三角面越细；按当前外边框 / 洞边重建内部面">
        <span>密度</span>
        <input
          type="range"
          min={1}
          max={6}
          step={1}
          value={density}
          data-testid="paint-tri-density"
          onChange={(event) => onDensity(Number(event.currentTarget.value))}
        />
        <span data-testid="paint-tri-density-value">{density}</span>
      </label>
      <p className="note">三角化结果直接写进部件的点 / 边 / 面：之后就是普通多面几何，内部点、内部边、三角面都能按点 / 线 / 面态选中编辑；挖掉面内某个三角会留下真实的洞。调密度会丢掉旧内部点，按当前边界重新生成。</p>
      <div className="btns">
        <button type="button" data-testid="paint-tri-apply" onClick={onApply}>应用</button>
        <button type="button" data-testid="paint-tri-cancel" onClick={onCancel}>取消</button>
      </div>
    </>
  );
}