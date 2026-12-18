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
  const run = (nextN: number = n): void => {
    const base = live && last.current !== null ? last.current.base : shape;
    const used = live && last.current !== null ? last.current.edges : edges.map(([a, b]) => [a, b] as [number, number]);
    let next = '';
    try { next = shapeSig(subdivideEdges(base, used, nextN)); } catch { next = ''; }
    last.current = { base, edges: used, sig: next };
    onSubdivide?.(used, nextN, live ? base : undefined);
  };
  return (
    <>
      {/* draw 的写法：数字进 `.row`（`.row span` 是 52px 定宽标签，`.row input[type=number]` 有深底样式），
          动作进 `.btns`。散着摆的话两样都拿不到皮肤。 */}
      <label className="row">
        <span>细分数</span>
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
            if (!Number.isFinite(next)) return;
            const clamped = Math.min(32, Math.max(2, next));
            setN(clamped);
            // 已有细分会话时改数字立即按基准重刷（draw 的 subLive 同口径），不用再点一次细分。
            if (live) run(clamped);
          }}
        />
      </label>
      <div className="btns">
        <button type="button" data-testid="paint-subdivide" disabled={!live && edges.length === 0} onClick={() => run()}>
          细分边
        </button>
      </div>
    </>
  );
}
