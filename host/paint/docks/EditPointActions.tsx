// 点 / 边 / 面三排动作按钮 + 引力场开关（P2 从 `EditPointDock` 切出）。
//
// 三排只吃"选中了什么 + 回调"，自己不留状态：会话状态（圆角 / 细分）在下游 `FilletControls`、
// `EdgeSubdivide` 里各自管。按钮 testid 与 title 一字不动（UI 脚本按 testid 抓）。
//
// 皮肤：draw 给按钮上色只靠容器 —— part-lab.css 的 `.btns button`（深底 #2c3a52）。
// 所以每个按钮都必须落在 `<div class="btns">` 里；以前它们被塞进 `.row`（那是「标签 + 控件」的行，
// 不是按钮容器），CSS 一条都不命中 → 浏览器默认白底，就是肉眼看到的"按钮看不清"。
import { FilletControls } from './FilletControls.tsx';
import type { FilletSessions } from './fillet-session.ts';
import { EdgeSubdivide } from './EdgeSubdivide.tsx';
import type { PaintField, PaintSubdivide, Shape } from './edit-point-dock-model.ts';
import type { PaintAddMode } from '../canvas/paint-points.ts';

type Edge = readonly [number, number];

export function FieldBlock({ field }: { readonly field: PaintField }) {
  return (
    <div>
      <div className="btns">
        <button type="button" data-testid="paint-field" data-state={field.on ? 'active' : undefined} title="引力场：按住左键拖动，半径内的点跟着走" onClick={field.toggle}>
          引力场{field.on ? '（开）' : ''}
        </button>
      </div>
      {field.on ? (
        <label className="row">
          <span>半径</span>
          <input type="range" className="grow" data-testid="paint-field-r" aria-label="引力场半径" min={2} max={40} step={1} value={field.r} onChange={(event) => field.setR(Number(event.target.value))} />
          <b>{field.r}%</b>
        </label>
      ) : null}
    </div>
  );
}

export function PointActions({ point, point2, points, count, addMode, add, onConnect, onDelete }: {
  readonly point: number | null;
  readonly point2: number | null;
  readonly points?: readonly number[];
  readonly count: number;
  readonly addMode: PaintAddMode | null;
  readonly add: (mode: PaintAddMode) => void;
  readonly onConnect?: (a: number, b: number) => void;
  readonly onDelete?: (indices: readonly number[]) => void;
}) {
  const picked = [...new Set(points ?? [point, point2].filter((item): item is number => item !== null))];
  const enoughLeft = count - picked.length >= 2;
  const canDelete = picked.length > 0 && enoughLeft;
  return (
    <>
      <div className="btns">
        <button type="button" data-testid="paint-add-inside" data-state={addMode === 'inside' ? 'active' : undefined} onClick={() => add('inside')}>
          面内加点
        </button>
        <button type="button" data-testid="paint-connect" disabled={picked.length !== 2} onClick={() => picked.length === 2 && onConnect?.(picked[0]!, picked[1]!)}>
          连接两点
        </button>
      </div>
      <div className="btns">
        <button
          type="button"
          data-testid="paint-delete-point"
          disabled={!canDelete}
          title={picked.length === 0 ? '先点选一个点（Shift 或空处拖框可多选）' : enoughLeft ? '删除选中的点' : '剩余点数不足 2 个，请直接删除整个实例'}
          onClick={() => onDelete?.(picked)}
        >
          删除选中点
        </button>
      </div>
    </>
  );
}

export function EdgeActions({ shape, edges, addMode, add, onSubdivide, onFilletEdges, onFilletEnd, onHoleCut, onDissolveEdges, onDeleteEdge, onEdgePointsDelete, onFillEdges, scope, sessions }: {
  readonly shape?: Shape;
  readonly edges: readonly Edge[];
  readonly addMode: PaintAddMode | null;
  readonly add: (mode: PaintAddMode) => void;
  readonly onSubdivide?: PaintSubdivide;
  readonly onFilletEdges?: (edges: readonly Edge[], pct: number, segs: number, from?: Shape) => void;
  readonly onFilletEnd?: () => void;
  readonly onHoleCut?: () => void;
  readonly onDissolveEdges?: () => void;
  readonly onDeleteEdge?: () => void;
  readonly onEdgePointsDelete?: () => void;
  readonly onFillEdges?: () => void;
  readonly scope?: string;
  readonly sessions?: FilletSessions;
}) {
  return (
    <>
      <div className="btns">
        <button
          type="button"
          data-testid="paint-edge-add"
          data-state={addMode === 'mid' || addMode === 'free' ? 'active' : undefined}
          title="在边上加点（默认中点；下面可切增加中点 / 自由加点）"
          onClick={() => add(addMode === 'mid' || addMode === 'free' ? addMode : 'mid')}
        >
          在边上加点
        </button>
        <button type="button" data-testid="paint-add-mid" data-state={addMode === 'mid' ? 'active' : undefined} onClick={() => add('mid')}>
          增加中点
        </button>
        <button type="button" data-testid="paint-add-free" data-state={addMode === 'free' ? 'active' : undefined} onClick={() => add('free')}>
          自由加点
        </button>
        <button type="button" data-testid="paint-hole-cut" disabled={edges.length < 3} onClick={() => onHoleCut?.()}>
          删除内面
        </button>
      </div>
      {shape === undefined ? null : <EdgeSubdivide shape={shape} edges={edges} onSubdivide={onSubdivide} />}
      {shape === undefined ? null : (
        <FilletControls
          shape={shape}
          edges={edges}
          disabled={edges.length === 0}
          scope={scope}
          sessions={sessions}
          onRun={(pct, segs, from, used) => onFilletEdges?.(used?.edges ?? edges, pct, segs, from)}
          onApply={onFilletEnd}
        />
      )}
      <div className="btns">
        <button type="button" data-testid="paint-dissolve-edges" disabled={edges.length === 0} title="把选中边化掉：两侧面合成一个面；边界边按删边处理" onClick={() => onDissolveEdges?.()}>
          融并边
        </button>
        <button type="button" data-testid="paint-delete-edges" disabled={edges.length === 0} title="删除选中边（不删端点；面会退成 wire）" onClick={() => onDeleteEdge?.()}>
          删除边
        </button>
        <button type="button" data-testid="paint-edge-points-delete" disabled={edges.length === 0} title="选中的边和两端点一起删，不修环；含被删点的面销毁" onClick={() => onEdgePointsDelete?.()}>
          删边端点
        </button>
        <button type="button" data-testid="paint-fill-edges" disabled={edges.length < 3} title="选中的独立边围成闭合环 → 围出一个面（面边不能围面）" onClick={() => onFillEdges?.()}>
          选中边建面
        </button>
      </div>
    </>
  );
}

export function FaceActions({ shape, faces, faceTotal, onDeleteFace, onDeleteFaceClean, onMeltFace, onDissolveFace, onSplitFace, onFilletFaces, onFilletEnd, scope, sessions }: {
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
  readonly scope?: string;
  readonly sessions?: FilletSessions;
}) {
  return (
    <>
      <div className="btns">
        <button type="button" data-testid="paint-face-delete" disabled={faces.length === 0} title="只删面：专属边保留成独立线（draw「删除整面」）" onClick={() => onDeleteFace?.()}>
          删除整面
        </button>
        <button type="button" data-testid="paint-face-delete-clean" disabled={faces.length === 0} title="删面并把只属于它的边一起清掉；公共边与已有独立线保留（draw「删面清边」）" onClick={() => onDeleteFaceClean?.()}>
          删面清边
        </button>
        <button type="button" data-testid="paint-face-melt" disabled={faces.length < 2 || faces.length >= faceTotal} title="删面清边，并把只剩这几个面在用的点也收走；全部面都选中时拒绝（要整件删请删部件）" onClick={() => onMeltFace?.()}>
          消融面
        </button>
      </div>
      <div className="btns">
        <button type="button" data-testid="paint-face-dissolve" disabled={faces.length < 2} title="化掉选中面之间的公共边，把它们合成一个面（Shift 加选相邻面）" onClick={() => onDissolveFace?.()}>
          融并面
        </button>
        <button type="button" data-testid="paint-face-split" disabled={faces.length === 0 || faces.length >= faceTotal} title="把选中面连同它们的点复制成一块新部件；源部件只丢掉这些面（全部面都选中时不给拆）" onClick={() => onSplitFace?.()}>
          拆出选中面
        </button>
      </div>
      {shape === undefined ? null : (
        <FilletControls
          shape={shape}
          faces={faces}
          disabled={faces.length === 0}
          scope={scope}
          sessions={sessions}
          onRun={(pct, segs, from, used) => onFilletFaces?.(used?.faces ?? faces, pct, segs, from)}
          onApply={onFilletEnd}
        />
      )}
    </>
  );
}