// 边细分（M1-01）：记住上一次的基准快照与结果指纹，改段数时从基准重刷，不在细分结果上层层再分。
// P2 从 `EditPointDock.tsx` 搬出。
import { useMemo, useRef, useState } from 'react';
import { subdivideEdges } from '../../../runtime/interpreters/fig-topo.ts';
import { shapeSig } from './edit-point-dock-model.ts';
import type { PaintSubdivide, Shape } from './edit-point-dock-model.ts';

export function EdgeSubdivide({ shape, edges, onSubdivide }: {
  readonly shape: Shape;
  readonly edges: readonly (readonly [number, number])[];
  readonly onSubdivide?: PaintSubdivide;
}) {
  const [n, setN] = useState(4);
  const last = useRef<{ base: Shape; edges: [number, number][]; sig: string } | null>(null);
  const sig = useMemo(() => shapeSig(shape), [shape]);
  const live = last.current !== null && last.current.sig === sig;
  const run = (): void => {
    const base = live && last.current !== null ? last.current.base : shape;
    const used = live && last.current !== null ? last.current.edges : edges.map(([a, b]) => [a, b] as [number, number]);
    let next = '';
    try { next = shapeSig(subdivideEdges(base, used, n)); } catch { next = ''; }
    last.current = { base, edges: used, sig: next };
    onSubdivide?.(used, n, live ? base : undefined);
  };
  return (
    <>
      <span className="muted" style={{ marginLeft: 4 }}>
        段数
      </span>
      <input
        type="number"
        data-testid="paint-sub-n"
        aria-label="细分段数"
        min={2}
        max={32}
        step={1}
        value={n}
        onChange={(event) => {
          const next = Math.round(Number(event.target.value));
          if (Number.isFinite(next)) setN(Math.min(32, Math.max(2, next)));
        }}
        style={{ width: 52 }}
      />
      <button type="button" data-testid="paint-subdivide" disabled={!live && edges.length === 0} onClick={run}>
        细分边
      </button>
    </>
  );
}
