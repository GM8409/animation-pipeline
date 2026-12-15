// 点 / 边 / 面三排动作按钮 + 引力场开关（P2 从 `EditPointDock` 切出）。
//
// 三排只吃"选中了什么 + 回调"，自己不留状态：会话状态（圆角 / 细分）在下游 `FilletControls`、
// `EdgeSubdivide` 里各自管。按钮 testid 与 title 一字不动（UI 脚本按 testid 抓）。
import { FilletControls } from './FilletControls.tsx';
import { EdgeSubdivide } from './EdgeSubdivide.tsx';
import type { PaintField, PaintSubdivide, Shape } from './edit-point-dock-model.ts';
import type { PaintAddMode } from '../canvas/paint-points.ts';

type Edge = readonly [number, number];

export function FieldBlock({ field }: { readonly field: PaintField }) {
  return (
    <div className="mb-6">
      <button type="button" className="btn" data-testid="paint-field" data-on={field.on ? '1' : undefined} title="引力场：按住左键拖动，半径内的点跟着走" onClick={field.toggle}>
        引力场{field.on ? '（开）' : ''}
      </button>
      {field.on ? (
        <label className="row mt-4">
          <span className="muted">半径</span>
          <input type="range" className="grow" data-testid="paint-field-r" aria-label="引力场半径" min={2} max={40} step={1} value={field.r} onChange={(event) => field.setR(Number(event.target.value))} />
          <b className="muted val">{field.r}%</b>
        </label>
      ) : null}
    </div>
  );
}

export function PointActions({ point, point2, addMode, add, onConnect }: {
  readonly point: number | null;
  readonly point2: number | null;
  readonly addMode: PaintAddMode | null;
  readonly add: (mode: PaintAddMode) => void;
  readonly onConnect?: (a: number, b: number) => void;
}) {
  return (
    <>
      <button type="button" className="btn" data-testid="paint-add-inside" data-on={addMode === 'inside' ? '1' : undefined} onClick={() => add('inside')}>
        面内加点
      </button>
      <button type="button" className="btn" data-testid="paint-connect" disabled={point === null || point2 === null} onClick={() => point !== null && point2 !== null && onConnect?.(point, point2)}>
        连接两点
      </button>
    </>
  );
}

export function EdgeActions({ shape, edges, addMode, add, onSubdivide, onFilletEdges, onFilletEnd, onHoleCut, onDissolveEdges, onEdgePointsDelete, onFillEdges }: {
  readonly shape?: Shape;
  readonly edges: readonly Edge[];
  readonly addMode: PaintAddMode | null;
  readonly add: (mode: PaintAddMode) => void;
  readonly onSubdivide?: PaintSubdivide;
  readonly onFilletEdges?: (edges: readonly Edge[], pct: number, segs: number, from?: Shape) => void;
  readonly onFilletEnd?: () => void;
  readonly onHoleCut?: () => void;
  readonly onDissolveEdges?: () => void;
  readonly onEdgePointsDelete?: () => void;
  readonly onFillEdges?: () => void;
}) {
  return (
    <>
      <button type="button" className="btn" data-testid="paint-add-mid" data-on={addMode === 'mid' ? '1' : undefined} onClick={() => add('mid')}>
        增加中点
      </button>
      <button type="button" className="btn" data-testid="paint-add-free" data-on={addMode === 'free' ? '1' : undefined} onClick={() => add('free')}>
        自由加点
      </button>
      <button type="button" className="btn" data-testid="paint-hole-cut" disabled={edges.length < 3} onClick={() => onHoleCut?.()}>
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
      <button type="button" className="btn" data-testid="paint-dissolve-edges" disabled={edges.length === 0} title="把选中边化掉：两侧面合成一个面；边界边按删边处理" onClick={() => onDissolveEdges?.()}>
        融并边
      </button>
      <button type="button" className="btn" data-testid="paint-edge-points-delete" disabled={edges.length === 0} title="选中的边和两端点一起删，不修环；含被删点的面销毁" onClick={() => onEdgePointsDelete?.()}>
        删边+端点
      </button>
      <button type="button" className="btn" data-testid="paint-fill-edges" disabled={edges.length < 3} title="选中的独立边围成闭合环 → 围出一个面（面边不能围面）" onClick={() => onFillEdges?.()}>
        从选中边建面
      </button>
    </>
  );
}

export function FaceActions({ shape, faces, faceTotal, onDeleteFace, onDeleteFaceClean, onMeltFace, onDissolveFace, onSplitFace, onFilletFaces, onFilletEnd }: {
  readonly shape?: Shape;
  readonly faces: readonly number[];
  readonly faceTotal: number;
  readonly onDeleteFace?: () => void;
  readonly onDeleteFaceClean?: () => void;
  readonly onMeltFace?: () => void;
  readonly onDissolveFace?: () => void;
  readonly onSplitFace?: () => void;
  readonly onFilletFaces?: (faces: readonly number[], pct: number, segs: number, from?: Shape) => void;
  readonly onFilletEnd?: () => void;
}) {
  return (
    <>
      <button type="button" className="btn" data-testid="paint-face-delete" disabled={faces.length === 0} title="只删面：专属边保留成独立线（draw「删除整面」）" onClick={() => onDeleteFace?.()}>
        删除整面
      </button>
      <button type="button" className="btn" data-testid="paint-face-delete-clean" disabled={faces.length === 0} title="删面并把只属于它的边一起清掉；公共边与已有独立线保留（draw「删面清边」）" onClick={() => onDeleteFaceClean?.()}>
        删面清边
      </button>
      <button type="button" className="btn" data-testid="paint-face-melt" disabled={faces.length === 0} title="删面清边，并把只剩这几个面在用的点也收走；全部面都选中时拒绝（要整件删请删部件）" onClick={() => onMeltFace?.()}>
        消融面
      </button>
      <button type="button" className="btn" data-testid="paint-face-dissolve" disabled={faces.length < 2} title="化掉选中面之间的公共边，把它们合成一个面（Shift 加选相邻面）" onClick={() => onDissolveFace?.()}>
        融并面
      </button>
      <button type="button" className="btn" data-testid="paint-face-split" disabled={faces.length === 0 || faces.length >= faceTotal} title="把选中面连同它们的点复制成一块新部件；源部件只丢掉这些面（全部面都选中时不给拆）" onClick={() => onSplitFace?.()}>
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
  );
}
