// B8k · 编辑态（点 / 边 / 面）的右坞：报"这块有几个点、选了哪个"，并切子态 / 加点方式。
//
// 拖点在画布上；点坞不承担画布命中，也不写盘。边 / 面同样在画布上点选；
// 加点方式照 draw 的 dock：点态「面内加点」，边态「增加中点 / 自由加点」。
import { useMemo, useRef, useState } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { shapeEdges, subdivideEdges } from '../../../runtime/interpreters/fig-topo.ts';
import { filletEdges, filletFaces } from '../../../runtime/interpreters/fig-fillet.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import type { PaintAddMode, PaintEditSub } from '../canvas/paint-points.ts';

export function EditPointDock({
  found,
  part,
  point,
  point2 = null,
  editSub,
  edges = [],
  faces = [],
  addMode,
  onAddMode,
  onConnect,
  onHoleCut,
  onSubdivide,
  onFillEdges,
  onDissolveEdges,
  onEdgePointsDelete,
  onFilletEdges,
  onFilletFaces,
  onFilletEnd,
  onDeleteFace,
  onDeleteFaceClean,
  onMeltFace,
  onDissolveFace,
  onSplitFace,
  field = null,
}: {
  /** 引力场（M2-04）：开关与半径（2–40%）；只在点态、几何实例时给。 */
  readonly field?: { readonly on: boolean; readonly r: number; readonly toggle: () => void; readonly setR: (next: number) => void } | null;
  readonly found: { readonly proto: Prototype; readonly path: string };
  readonly part: string | null;
  readonly point: number | null;
  readonly point2?: number | null;
  readonly editSub: PaintEditSub;
  readonly edges?: readonly (readonly [number, number])[];
  readonly faces?: readonly number[];
  readonly addMode: PaintAddMode | null;
  readonly onAddMode: (next: PaintAddMode | null) => void;
  readonly onConnect?: (a: number, b: number) => void;
  /** 选中边围成闭合环 → 从面上减掉（挖洞 / 切缺口）。 */
  readonly onHoleCut?: () => void;
  /** 边细分（M1-01）：给 from 表示先还原这份基准快照，再按新段数重刷。 */
  readonly onSubdivide?: PaintSubdivide;
  /** 从选中独立边围面（M1-02）：只吃 wire 边。 */
  readonly onFillEdges?: () => void;
  /** 融并选中边（M1-03）：两侧面沿边合并；边界边按删边。 */
  readonly onDissolveEdges?: () => void;
  /** 删边 + 两端点（M1-04）：一起硬删、不修环。 */
  readonly onEdgePointsDelete?: () => void;
  /** 边圆角（M1-05）：`from` 是本次会话的基准快照，滑块每变一次从它重算。 */
  readonly onFilletEdges?: (edges: readonly (readonly [number, number])[], pct: number, segs: number, from?: Shape) => void;
  /** 面圆角（M1-06）：对选中面的外环 + 洞环内收插点。 */
  readonly onFilletFaces?: (faces: readonly number[], pct: number, segs: number, from?: Shape) => void;
  /** 「应用」：结束本次实时会话，下一次改动另起一步（可以接着加第二刀）。 */
  readonly onFilletEnd?: () => void;
  /** 删面（draw「删除整面」）：只删面，边全留成 wire。 */
  readonly onDeleteFace?: () => void;
  /** 删面清边（draw「删面清边」）：面 + 专属边一起清，公共边与已有 wire 保留。 */
  readonly onDeleteFaceClean?: () => void;
  /** 消融面（draw「消融面」）：删面清边 + 收走只剩它用的点。 */
  readonly onMeltFace?: () => void;
  /** 融并面（draw「融并面」）：选中面之间的公共边化掉，合成一个面。 */
  readonly onDissolveFace?: () => void;
  /** 拆出选中面（draw「拆出选中面」）：面连同点复制成新部件，源部件消融这几面。 */
  readonly onSplitFace?: () => void;
}) {
  const target = part === null || found.proto.engine !== 'fig' ? undefined : found.proto.parts.find((item) => item.id === part);
  const shape = target?.paint.type === 'shape' ? target.paint : undefined;
  const count = shape?.points?.length ?? 0;
  const faceTotal = shape?.faces?.length ?? 0;
  const turned = target !== undefined && (target.rot ?? 0) !== 0;
  const add = (mode: PaintAddMode): void => onAddMode(addMode === mode ? null : mode);
  const title = editSub === 'point' ? '点属性' : editSub === 'edge' ? '线属性' : '面属性';
  // 已选 / 总数（draw 的「已选 n / m」）：多选时不给这条就成了盲选。
  const edgeTotal = shape === undefined ? 0 : shapeEdges(shape).length;
  const picked = editSub === 'point' ? (point === null ? 0 : 1) + (point2 === null ? 0 : 1)
    : editSub === 'edge' ? edges.length
      : faces.length;
  const total = editSub === 'point' ? count : editSub === 'edge' ? edgeTotal : faceTotal;
  const unit = editSub === 'point' ? '点' : editSub === 'edge' ? '边' : '面';
  return (
    <DockFrame id={`edit-${editSub}`} title={title}>
      {target === undefined ? (
        <p className="muted">先在对象态选一块部件，再切「编辑」。</p>
      ) : turned ? (
        <p className="muted">这块带自转：点一动盒中心就动，先归零自转再拖点。</p>
      ) : count === 0 ? (
        <p className="muted">这块没有最终点集（紧凑矩形或 path）：先展开成 points 才能编辑。</p>
      ) : (
        <>
          <p className="muted" data-testid="edit-selected-count" style={{ margin: '0 0 2px' }}>
            已选 {picked} / {total} {unit}
          </p>
          <p className="muted" style={{ margin: '0 0 6px' }}>
            {target.name ?? target.id}：{count} 个点 · {faceTotal} 个面
            {editSub === 'point' && point !== null ? `，第 ${point + 1} 个点` : ''}
            {editSub === 'point' && point2 !== null ? ` + 第 ${point2 + 1} 个点（Shift）` : ''}
            {editSub === 'edge' && edges.length > 0 ? `（${edges.map(([a, b]) => `${a}-${b}`).join(' / ')}）` : ''}
            {editSub === 'face' && faces.length > 0 ? `，第 ${faces.map((i) => i + 1).join(' / ')} 个面` : ''}
          </p>
          {editSub === 'point' && field !== null ? (
            <div style={{ margin: '0 0 6px' }}>
              <button type="button" data-testid="paint-field" data-on={field.on ? '1' : '0'} title="引力场：按住左键拖动，半径内的点跟着走" onClick={field.toggle}>
                引力场{field.on ? '（开）' : ''}
              </button>
              {field.on ? (
                <label className="row" style={{ gap: 6, marginTop: 4 }}>
                  <span style={{ color: '#8a8a96' }}>半径</span>
                  <input type="range" data-testid="paint-field-r" aria-label="引力场半径" min={2} max={40} step={1} value={field.r} onChange={(event) => field.setR(Number(event.target.value))} style={{ flex: 1 }} />
                  <b className="muted" style={{ width: 32 }}>{field.r}%</b>
                </label>
              ) : null}
            </div>
          ) : null}
          <div className="row" style={{ marginBottom: 6, flexWrap: 'wrap', rowGap: 4 }}>
            {editSub === 'point' ? (
              <>
                <button type="button" data-testid="paint-add-inside" data-on={addMode === 'inside' ? '1' : '0'} onClick={() => add('inside')}>
                  面内加点
                </button>
                <button type="button" data-testid="paint-connect" disabled={point === null || point2 === null} onClick={() => point !== null && point2 !== null && onConnect?.(point, point2)}>
                  连接两点
                </button>
              </>
            ) : editSub === 'edge' ? (
              <>
                <button type="button" data-testid="paint-add-mid" data-on={addMode === 'mid' ? '1' : '0'} onClick={() => add('mid')}>
                  增加中点
                </button>
                <button type="button" data-testid="paint-add-free" data-on={addMode === 'free' ? '1' : '0'} onClick={() => add('free')}>
                  自由加点
                </button>
                <button type="button" data-testid="paint-hole-cut" disabled={edges.length < 3} onClick={() => onHoleCut?.()}>
                  删除内面
                </button>
                {shape === undefined ? null : <EdgeSubdivide shape={shape} edges={edges} onSubdivide={onSubdivide} />}
                {shape === undefined ? null : (
                  <FilletControls
                    shape={shape}
                    edges={edges}
                    disabled={edges.length === 0}
                    onRun={(pct, segs, from, used) => onFilletEdges?.(used?.edges ?? edges, pct, segs, from)}
                    onApply={onFilletEnd}
                  />
                )}
                <button type="button" data-testid="paint-dissolve-edges" disabled={edges.length === 0} title="把选中边化掉：两侧面合成一个面；边界边按删边处理" onClick={() => onDissolveEdges?.()}>
                  融并边
                </button>
                <button type="button" data-testid="paint-edge-points-delete" disabled={edges.length === 0} title="选中的边和两端点一起删，不修环；含被删点的面销毁" onClick={() => onEdgePointsDelete?.()}>
                  删边+端点
                </button>
                <button type="button" data-testid="paint-fill-edges" disabled={edges.length < 3} title="选中的独立边围成闭合环 → 围出一个面（面边不能围面）" onClick={() => onFillEdges?.()}>
                  从选中边建面
                </button>
              </>
            ) : (
              <>
                <button type="button" data-testid="paint-face-delete" disabled={faces.length === 0} title="只删面：专属边保留成独立线（draw「删除整面」）" onClick={() => onDeleteFace?.()}>
                  删除整面
                </button>
                <button type="button" data-testid="paint-face-delete-clean" disabled={faces.length === 0} title="删面并把只属于它的边一起清掉；公共边与已有独立线保留（draw「删面清边」）" onClick={() => onDeleteFaceClean?.()}>
                  删面清边
                </button>
                <button type="button" data-testid="paint-face-melt" disabled={faces.length === 0} title="删面清边，并把只剩这几个面在用的点也收走；全部面都选中时拒绝（要整件删请删部件）" onClick={() => onMeltFace?.()}>
                  消融面
                </button>
                <button type="button" data-testid="paint-face-dissolve" disabled={faces.length < 2} title="化掉选中面之间的公共边，把它们合成一个面（Shift 加选相邻面）" onClick={() => onDissolveFace?.()}>
                  融并面
                </button>
                <button type="button" data-testid="paint-face-split" disabled={faces.length === 0 || faces.length >= faceTotal} title="把选中面连同它们的点复制成一块新部件；源部件只丢掉这些面（全部面都选中时不给拆）" onClick={() => onSplitFace?.()}>
                  拆出选中面
                </button>
                {shape === undefined ? null : (
                  <FilletControls
                    shape={shape}
                    faces={faces}
                    disabled={faces.length === 0}
                    onRun={(pct, segs, from, used) => onFilletFaces?.(used?.faces ?? faces, pct, segs, from)}
                    onApply={onFilletEnd}
                  />
                )}
              </>
            )}
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {addMode !== null
              ? addMode === 'inside'
                ? '面内加点：在面内部（洞外）点一下，落一个孤立点；再切「点」拖它。'
                : addMode === 'mid'
                  ? '增加中点：靠近边点一下，在两端中点加一个点。'
                  : '自由加点：靠近边点一下，在点击处加一个点。'
              : editSub === 'point'
                ? '拖点移动；Shift 点第二个点后可「连接两点」；双击边加中点；Delete 删选中点。'
                : editSub === 'edge'
                  ? '点边选中，Shift 加减选；选中边可「细分边」均分 2–32 段（改段数再点一次从原边重刷）；独立边围成环后可「从选中边建面」；「融并边」把选中边化掉（两侧面合并，边界边=删边）；「删边+端点」连点一起删；围成闭合环后可「删除内面」挖洞；Delete 删边（面退成 wire）。'
                  : '点面内选中；Delete 只删面，边界留成 wire。'}
          </p>
        </>
      )}
    </DockFrame>
  );
}

export type Shape = Extract<Extract<Prototype, { engine: 'fig' }>['parts'][number]['paint'], { type: 'shape' }>;

/** 圆角（M1-05 / M1-06）：滑块 / 段数一变就实时改形，同一会话只占一步撤销。
 *  「应用」只结束会话（不写盘、不压新步）：之后接着拖就是从圆角后的几何再倒一刀。 */
function FilletControls({ shape, edges, faces, disabled, onRun, onApply }: {
  readonly shape: Shape;
  readonly edges?: readonly (readonly [number, number])[];
  readonly faces?: readonly number[];
  readonly disabled: boolean;
  readonly onRun: (pct: number, segs: number, from?: Shape, used?: { edges?: readonly (readonly [number, number])[]; faces?: readonly number[] }) => void;
  readonly onApply?: () => void;
}) {
  const [pct, setPct] = useState(20);
  const [segs, setSegs] = useState(4);
  const last = useRef<{ key: string; base: Shape; sig: string; edges: readonly (readonly [number, number])[] | null; faces: readonly number[] | null } | null>(null);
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
  const apply = (): void => {
    last.current = null;
    onApply?.();
  };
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
          if (!Number.isFinite(next)) return;
          setPct(next);
          run(next, segs);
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
          if (!Number.isFinite(next)) return;
          const clamped = Math.min(32, Math.max(1, next));
          setSegs(clamped);
          // 段数只改参数：没有已开的圆角会话时不动几何（draw 同口径）。
          if (last.current !== null) run(pct, clamped);
        }}
        style={{ width: 52 }}
      />
      <button type="button" data-testid="paint-fillet-apply" disabled={last.current === null} onClick={apply}>
        应用
      </button>
    </>
  );
}

/** 边细分动作：from 非空 = 先还原基准快照再按 n 重刷。 */
export type PaintSubdivide = (edges: readonly (readonly [number, number])[], n: number, from?: Shape) => void;

/** 点集指纹（坐标收到 4 位）：写回时也会 round，按它判会话是否还在同一份几何上。 */
const shapeSig = (shape: Shape): string => JSON.stringify((shape.points ?? []).map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]));

/** 边细分（M1-01）：记住上一次的基准快照与结果指纹，改段数时从基准重刷，不在细分结果上层层再分。 */
function EdgeSubdivide({ shape, edges, onSubdivide }: {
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


