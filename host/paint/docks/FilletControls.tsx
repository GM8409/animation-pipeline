// 圆角（M1-05 / M1-06）：滑块 / 段数一变就实时改形，同一会话只占一步撤销。
// 对齐 draw `applyLiveFillet`：会话存基准快照 + 上一版结果指纹（见 `fillet-session.ts`），
// 同一块几何 / 同一组目标再次拖动时先还原基准再重算，绝不把弧点越叠越多；
// 别的编辑改了几何或换了目标后，下一次拖动才以当前几何另起一炉。
//
// P2：从 `EditPointDock.tsx` 搬出，并把"三个控件"拆成 `FilletFields`（现只剩两个控件）。
import { useEffect, useMemo, useRef, useState } from 'react';
import { filletEdges, filletFaces } from '../../../runtime/interpreters/fig-fillet.ts';
import { shapeSig } from './edit-point-dock-model.ts';
import { edgeKeyOf, filletKeyOf } from './fillet-session.ts';
import type { FilletEdge, FilletMode, FilletSession, FilletSessions } from './fillet-session.ts';
import type { FilletRun, Shape } from './edit-point-dock-model.ts';

export function FilletControls({ shape, edges, faces, disabled, onRun, onApply, onCancel, sessions, scope = '' }: {
  readonly shape: Shape;
  readonly edges?: readonly (readonly [number, number])[];
  readonly faces?: readonly number[];
  readonly disabled: boolean;
  readonly onRun: FilletRun;
  readonly onApply?: () => void;
  readonly onCancel?: () => void;
  readonly sessions?: FilletSessions;
  readonly scope?: string;
}) {
  const fallback = useRef<FilletSessions>(new Map()).current;
  const store = sessions ?? fallback;
  const mode: FilletMode = faces === undefined ? 'edge' : 'face';
  const key = filletKeyOf(scope, mode);
  const sig = useMemo(() => shapeSig(shape), [shape]);
  const rec0 = store.get(key) ?? null;
  const [pct, setPct] = useState(rec0?.pct ?? 0);
  const [segs, setSegs] = useState(rec0?.segs ?? 4);
  const [, bump] = useState(0);
  const keyRef = useRef(key);
  // 同一编辑坞里换了部件 / 换了边面模式时，滑杆对到那一路会话记住的参数。
  useEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    const rec = store.get(key);
    setPct(rec?.pct ?? 0);
    setSegs(rec?.segs ?? 4);
  }, [key, store]);

  const run = (nextPct: number, nextSegs: number): void => {
    const rec = store.get(key) ?? null;
    let reuse = false;
    if (rec !== null && (rec.resultSig === sig || rec.pending.has(sig))) {
      if (mode === 'face') {
        const cur = faces ?? [];
        reuse = cur.length === 0 || sameNumbers(cur, rec.targets as readonly number[]);
      } else {
        const cur = uniqueEdges(edges ?? []);
        const live = rec.liveEdges.length > 0 ? rec.liveEdges : (rec.targets as readonly FilletEdge[]);
        reuse = cur.length === 0 || isSubset(cur, live);
      }
    }
    const base = reuse && rec !== null ? rec.base : shape;
    const usedFaces = mode === 'face'
      ? (reuse && rec !== null ? rec.targets as readonly number[] : [...new Set(faces ?? [])])
      : [];
    const usedEdges = mode === 'edge'
      ? (reuse && rec !== null ? rec.targets as readonly FilletEdge[] : uniqueEdges(edges ?? []))
      : [];
    let keepLive: readonly FilletEdge[] = reuse && rec !== null ? rec.liveEdges : usedEdges;
    let nextSig = '';
    try {
      if (mode === 'face') {
        nextSig = shapeSig(filletFaces(base, usedFaces, nextPct, nextSegs).paint);
      } else {
        const out = filletEdges(base, usedEdges, nextPct, nextSegs);
        nextSig = shapeSig(out.paint);
        if (out.chainEdges.length > 0) keepLive = out.chainEdges;
      }
    } catch {
      nextSig = '';
    }
    const pending = new Set<string>(reuse && rec !== null ? rec.pending : [sig]);
    pending.add(sig);
    pending.add(nextSig);
    const next: FilletSession = {
      mode,
      base,
      resultSig: nextSig === '' ? sig : nextSig,
      pending,
      targets: mode === 'face' ? usedFaces : usedEdges,
      liveEdges: mode === 'face' ? [] : keepLive,
      pct: nextPct,
      segs: nextSegs,
    };
    store.set(key, next);
    onRun(nextPct, nextSegs, reuse ? base : undefined, mode === 'face' ? { faces: usedFaces } : { edges: usedEdges });
  };

  // 选中被圆角清掉后仍能继续调同一会话（draw 的 `faceRec` / `edgeRec` 口径）。
  const hasSession = store.get(key) !== undefined;
  const enabled = !disabled || hasSession;
  // 「应用」= 结束当前会话并落死：下一次拖动以当前圆角后的几何为新基准，可以手动叠第二刀。
  const apply = (): void => {
    if (!hasSession) return;
    store.delete(key);
    bump((value) => value + 1);
    onApply?.();
  };
  /** 「取消」= 丢掉会话并回滚实时草稿（回滚由上层 `onFilletCancel` 走 `cancelLive`）。 */
  const cancel = (): void => {
    store.delete(key);
    bump((value) => value + 1);
    onCancel?.();
  };
  return (
    <FilletFields
      pct={pct}
      segs={segs}
      disabled={!enabled}
      canApply={hasSession}
      onPct={(next) => {
        setPct(next);
        run(next, segs);
      }}
      onSegs={(next) => {
        setSegs(next);
        if (store.get(key) !== undefined) run(pct, next);
      }}
      onApply={apply}
      onCancel={onCancel === undefined ? undefined : cancel}
    />
  );
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  const sa = [...new Set(a)].sort((x, y) => x - y);
  const sb = [...new Set(b)].sort((x, y) => x - y);
  return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
}

function uniqueEdges(edges: readonly (readonly [number, number])[]): FilletEdge[] {
  const out = new Map<string, FilletEdge>();
  for (const edge of edges) out.set(edgeKeyOf(edge), edge);
  return [...out.values()];
}

function isSubset(selected: readonly FilletEdge[], pool: readonly FilletEdge[]): boolean {
  const keys = new Set(pool.map(edgeKeyOf));
  return selected.every((edge) => keys.has(edgeKeyOf(edge)));
}

/** 控件：幅度滑杆 / 段数输入 / 「应用」——应用会结束本次会话，下一次拖动从当前几何叠加。 */
function FilletFields({ pct, segs, disabled, canApply, onPct, onSegs, onApply, onCancel }: {
  readonly pct: number;
  readonly segs: number;
  readonly disabled: boolean;
  readonly canApply: boolean;
  readonly onPct: (next: number) => void;
  readonly onSegs: (next: number) => void;
  readonly onApply: () => void;
  readonly onCancel?: () => void;
}) {
  return (
    <>
      {/* draw 的两个控件槽：滑杆和数字都进 `.row`（`.row span` 52px 标签 + `.row input` 深底）。 */}
      <label className="row">
        <span>圆角</span>
        <input
          type="range"
          data-testid="paint-fillet-pct"
          aria-label="圆角幅度"
          min={0}
          max={50}
          step={1}
          value={pct}
          disabled={disabled}
          title="拖动即时改点：选中角的点沿邻边内收并真实插点；可来回调、退回 0 还原"
          onChange={(event) => {
            const next = Math.round(Number(event.target.value));
            if (Number.isFinite(next)) onPct(next);
          }}
        />
        <b className="val">{pct}%</b>
      </label>
      <label className="row">
        <span>插值点</span>
        <input
          type="number"
          data-testid="paint-fillet-segs"
          aria-label="圆角插值点数"
          min={0}
          max={32}
          step={1}
          title="每个角插入的弧采样点数；0 = 只保留两个内收点"
          value={segs}
          disabled={disabled}
          onChange={(event) => {
            const next = Math.round(Number(event.target.value));
            if (Number.isFinite(next)) onSegs(Math.min(32, Math.max(0, next)));
          }}
        />
      </label>
      <div className="btns">
        <button
          type="button"
          data-testid="paint-fillet-apply"
          disabled={!canApply}
          title={onCancel === undefined ? '应用本次圆角会话；之后再次拖动会以当前圆角后的几何为基准再倒一次角' : '应用本次圆角并回到线属性面板'}
          onClick={onApply}
        >
          应用
        </button>
        {onCancel === undefined ? null : (
          <button
            type="button"
            data-testid="paint-fillet-cancel"
            title="取消本次圆角并还原到打开圆角面板之前"
            onClick={onCancel}
          >
            取消
          </button>
        )}
      </div>
    </>
  );
}