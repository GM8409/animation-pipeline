// 圆角（M1-05 / M1-06）：滑块 / 段数一变就实时改形，同一会话只占一步撤销。
// 「应用」只结束会话（不写盘、不压新步）：之后接着拖就是从圆角后的几何再倒一刀。
//
// P2：本文件从 `EditPointDock.tsx` 搬出，并把"三个控件"再拆成 `FilletFields`——
// 会话状态（基准快照 + 结果指纹）留在这里，控件只负责报数。
import { useMemo, useRef, useState } from 'react';
import { filletEdges, filletFaces } from '../../../runtime/interpreters/fig-fillet.ts';
import { shapeSig } from './edit-point-dock-model.ts';
import type { FilletRun, Shape } from './edit-point-dock-model.ts';

type Session = {
  key: string;
  base: Shape;
  sig: string;
  edges: readonly (readonly [number, number])[] | null;
  faces: readonly number[] | null;
};

export function FilletControls({ shape, edges, faces, disabled, onRun, onApply }: {
  readonly shape: Shape;
  readonly edges?: readonly (readonly [number, number])[];
  readonly faces?: readonly number[];
  readonly disabled: boolean;
  readonly onRun: FilletRun;
  readonly onApply?: () => void;
}) {
  const [pct, setPct] = useState(20);
  const [segs, setSegs] = useState(4);
  const last = useRef<Session | null>(null);
  const sig = useMemo(() => shapeSig(shape), [shape]);
  const key = faces === undefined
    ? `e:${(edges ?? []).map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)).sort().join(',')}`
    : `f:${[...faces].sort((a, b) => a - b).join(',')}`;
  // 第一次成功后会清掉选中（索引变了），所以选中为空时视为"同一会话继续"；
  // 只有选了另一组边 / 面（key 变了）或几何被别处改过（sig 变了）才另起会话。
  const emptySel = (edges?.length ?? 0) === 0 && (faces?.length ?? 0) === 0;
  const cont = last.current !== null && last.current.sig === sig && (emptySel || key === last.current.key);
  const run = (nextPct: number, nextSegs: number): void => {
    const base = cont && last.current !== null ? last.current.base : shape;
    const usedEdges = cont && last.current !== null ? last.current.edges : edges ?? null;
    const usedFaces = cont && last.current !== null ? last.current.faces : faces ?? null;
    let next = '';
    try {
      next = shapeSig(usedFaces !== null
        ? filletFaces(base, usedFaces, nextPct, nextSegs).paint
        : filletEdges(base, usedEdges ?? [], nextPct, nextSegs).paint);
    } catch {
      next = '';
    }
    last.current = { key: emptySel && last.current !== null ? last.current.key : key, base, sig: next, edges: usedEdges, faces: usedFaces };
    onRun(nextPct, nextSegs, cont ? base : undefined, { ...(usedEdges === null ? {} : { edges: usedEdges }), ...(usedFaces === null ? {} : { faces: usedFaces }) });
  };
  // 段数只改参数：没有已开的圆角会话时不动几何（draw 同口径）。
  const setSegsLive = (next: number): void => {
    setSegs(next);
    if (last.current !== null) run(pct, next);
  };
  const apply = (): void => {
    last.current = null;
    onApply?.();
  };
  return (
    <FilletFields
      pct={pct}
      segs={segs}
      disabled={disabled}
      canApply={last.current !== null}
      onPct={(next) => {
        setPct(next);
        run(next, segs);
      }}
      onSegs={setSegsLive}
      onApply={apply}
    />
  );
}

/** 三个控件：幅度滑杆 / 段数输入 / 「应用」。 */
function FilletFields({ pct, segs, disabled, canApply, onPct, onSegs, onApply }: {
  readonly pct: number;
  readonly segs: number;
  readonly disabled: boolean;
  readonly canApply: boolean;
  readonly onPct: (next: number) => void;
  readonly onSegs: (next: number) => void;
  readonly onApply: () => void;
}) {
  return (
    <>
      <span className="muted" style={{ marginLeft: 4, whiteSpace: 'nowrap' }}>
        圆角
      </span>
      <input
        type="range"
        data-testid="paint-fillet-pct"
        aria-label="圆角幅度"
        min={1}
        max={50}
        step={1}
        value={pct}
        disabled={disabled}
        onChange={(event) => {
          const next = Math.round(Number(event.target.value));
          if (Number.isFinite(next)) onPct(next);
        }}
        style={{ width: 84 }}
      />
      <span className="muted">{pct}%</span>
      <input
        type="number"
        data-testid="paint-fillet-segs"
        aria-label="圆角段数"
        min={1}
        max={32}
        step={1}
        value={segs}
        disabled={disabled}
        onChange={(event) => {
          const next = Math.round(Number(event.target.value));
          if (Number.isFinite(next)) onSegs(Math.min(32, Math.max(1, next)));
        }}
        style={{ width: 52 }}
      />
      <button type="button" data-testid="paint-fillet-apply" disabled={!canApply} onClick={onApply}>
        应用
      </button>
    </>
  );
}
