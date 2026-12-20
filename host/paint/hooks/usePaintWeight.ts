// B8m · 归点笔刷的会话状态
//
// 只在绘画台用：管"笔刷开没开 / 这一笔刷到哪些点 / 临时权重表 / 抬手提交"。
// 权重视图与写入规则在 `runtime/weights.ts`；这里不复制点状态判断，也不直接写文件。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneEdit } from '../../../runtime/bones.ts';
import { applyWeightRow, brushIndicesAt, hasResettableWeights, rangeCountOf, rangeWeightPatchesOf, weightViewOf } from '../../../runtime/weights.ts';
import { measureFig } from '../../../runtime/interpreters/fig.ts';
import type { WeightPointView, WeightRows, WeightView } from '../../../runtime/weights.ts';
import type { PaintActionState, PaintMode } from '../ops/paint-policy.ts';
import type { PaintEditSub } from '../canvas/paint-points.ts';

export interface PaintWeightOptions {
  readonly proto: Prototype | null;
  readonly kind: string | null;
  readonly bone: string | null;
  readonly mode: PaintMode;
  readonly editSub: PaintEditSub;
  readonly action: PaintActionState;
  readonly edit: (target: string, change: BoneEdit) => Promise<boolean>;
}

interface WorkingStroke {
  readonly part: string;
  readonly points: readonly WeightPointView[];
  readonly rows: WeightRows;
  readonly changed: boolean;
}

export interface PaintWeightHandle {
  readonly active: boolean;
  readonly canActivate: boolean;
  readonly reason: string;
  /** 归点方法：range 看半径、brush 刷点；由 active 派生，退出笔刷立刻回 range（draw 同）。 */
  readonly method: 'range' | 'brush';
  readonly setMethod: (next: 'range' | 'brush') => void;
  readonly weightMode: 'add' | 'remove';
  /** 屏幕滑杆值：相对素材长边的比例。 */
  readonly radiusRatio: number;
  /** 已换算到原型世界单位的笔刷半径。 */
  readonly radius: number;
  /** 当前骨 wtR 半径内的点数（范围坞的统计）。 */
  readonly rangeCount: number;
  /** 还有没有可重置的权重。 */
  readonly canReset: boolean;
  readonly resetWeights: () => void;
  readonly showBuffer: boolean;
  readonly showPreOutline: boolean;
  readonly sel: { readonly part: string; readonly indices: readonly number[] } | null;
  readonly hover: { readonly part: string; readonly index: number } | null;
  readonly view: WeightView;
  readonly message: string | null;
  readonly toggle: () => void;
  readonly setWeightMode: (mode: 'add' | 'remove') => void;
  readonly setRadius: (radius: number) => void;
  readonly setShowBuffer: (next: boolean) => void;
  readonly setShowPreOutline: (next: boolean) => void;
  readonly press: (point: { readonly x: number; readonly y: number }, alt: boolean) => boolean;
  readonly drag: (point: { readonly x: number; readonly y: number }, alt: boolean) => void;
  readonly release: () => void;
  readonly applyRange: () => void;
}

type Sel = PaintWeightHandle['sel'];
type Hover = PaintWeightHandle['hover'];
const EMPTY_VIEW: WeightView = { parts: [], total: 0, one: 0, multi: 0, off: 0 };
const clampRadius = (value: number): number => Math.min(0.4, Math.max(0.02, value));

function useWeightRadius(proto: Prototype | null): { readonly ratio: number; readonly radius: number; readonly setRatio: (next: number) => void } {
  const [ratio, setRatio] = useState(0.09);
  const span = useMemo(() => {
    if (proto === null || proto.engine !== 'fig') return 1;
    const box = measureFig(proto, {});
    return Math.max(1, box.w, box.h);
  }, [proto]);
  return { ratio, radius: ratio * span, setRatio: (next) => setRatio(clampRadius(next)) };
}

function nearestPart(view: WeightView, x: number, y: number, radius: number): { readonly part: string } | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const part of view.parts) {
    for (const point of part.points) {
      const d = Math.hypot(point.x - x, point.y - y);
      if (d <= radius && d < bestD) {
        bestD = d;
        best = part.id;
      }
    }
  }
  return best === null ? null : { part: best };
}

function effectiveOp(mode: 'add' | 'remove', alt: boolean): 'add' | 'remove' {
  if (alt || mode === 'remove') return 'remove';
  return 'add';
}

function brushRows(rows: WeightRows, indices: readonly number[], bone: string, op: 'add' | 'remove'): { readonly rows: WeightRows; readonly changed: readonly number[] } {
  const next = rows.slice();
  const changed: number[] = [];
  for (const index of indices) {
    const before = rows[index] ?? null;
    const after = applyWeightRow(before, bone, op);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      next[index] = after;
      changed.push(index);
    }
  }
  return { rows: next, changed };
}

function useWeightView(proto: Prototype | null, bone: string | null): {
  readonly view: WeightView;
  readonly workingRef: { current: WorkingStroke | null };
  readonly setWorking: (stroke: WorkingStroke | null) => void;
  readonly sel: Sel;
  readonly setSel: (sel: Sel | ((prev: Sel) => Sel)) => void;
  readonly hover: Hover;
  readonly setHover: (hover: Hover) => void;
  readonly clear: () => void;
} {
  const [working, setWorkingState] = useState<WorkingStroke | null>(null);
  const workingRef = useRef<WorkingStroke | null>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [hover, setHover] = useState<Hover>(null);
  const setWorking = useCallback((stroke: WorkingStroke | null) => {
    workingRef.current = stroke;
    setWorkingState(stroke);
  }, []);
  const view = useMemo(() => {
    if (proto === null || bone === null) return EMPTY_VIEW;
    const replace = working === null ? {} : { [working.part]: working.rows };
    return weightViewOf(proto, bone, replace);
  }, [proto, bone, working]);
  const clear = useCallback(() => {
    setWorking(null);
    setSel(null);
    setHover(null);
  }, [setWorking]);
  return { view, workingRef, setWorking, sel, setSel, hover, setHover, clear };
}

/** 按当前骨影响半径应用权重（范围归点）：写盘与提示。 */
function useWeightRangeAction(
  bone: string | null,
  proto: Prototype | null,
  kind: string | null,
  edit: (target: string, change: BoneEdit) => Promise<boolean>,
  setMessage: (message: string | null) => void,
): () => void {
  return useCallback((): void => {
    if (bone === null || proto === null || kind === null) return;
    const patches = rangeWeightPatchesOf(proto, bone);
    if (patches.length === 0) {
      setMessage('半径内没有可改的权重：单骨点已经是 1，或点都不在半径内');
      return;
    }
    void edit(kind, { k: 'weightsAll', edits: patches }).then((ok) => {
      setMessage(ok ? `已按范围写入 ${patches.length} 个部件` : '范围权重没有写进草稿');
    });
  }, [bone, edit, kind, proto, setMessage]);
}

function useWeightActions(options: {
  readonly proto: Prototype | null;
  readonly bone: string | null;
  readonly kind: string | null;
  readonly edit: (target: string, change: BoneEdit) => Promise<boolean>;
  readonly view: WeightView;
  readonly workingRef: { current: WorkingStroke | null };
  readonly setWorking: (stroke: WorkingStroke | null) => void;
  readonly setSel: (sel: Sel | ((prev: Sel) => Sel)) => void;
  readonly setHover: (hover: Hover) => void;
  readonly clear: () => void;
  readonly setMessage: (message: string | null) => void;
  readonly active: boolean;
  readonly weightMode: 'add' | 'remove';
  readonly radius: number;
}) {
  const { proto, bone, kind, edit, view, workingRef, setWorking, setSel, setHover, clear, setMessage } = options;
  const press = useCallback((point: { readonly x: number; readonly y: number }, alt: boolean): boolean => {
    if (!options.active || bone === null || proto === null || kind === null) return false;
    const hit = nearestPart(view, point.x, point.y, options.radius * 2);
    if (hit === null) {
      setMessage('笔刷半径内没有可改的点：靠近顶点或调大笔刷');
      return false;
    }
    const part = view.parts.find((item) => item.id === hit.part);
    if (part === undefined) return false;
    const indices = brushIndicesAt(part.points, point.x, point.y, options.radius);
    if (indices.length === 0) {
      setMessage('笔刷范围内没有几何顶点：靠近顶点或调大笔刷');
      return false;
    }
    const op = effectiveOp(options.weightMode, alt);
    if (op === 'add' && !part.canAdd) {
      setMessage(`骨 ${bone} 不在「${part.name}」的关系里：先在对象态绑定，再刷权重`);
      return false;
    }
    const result = brushRows(part.rows, indices, bone, op);
    if (result.changed.length === 0) {
      setMessage(op === 'add' ? `这些点的权重本来就有 ${bone}` : `这些点本来就没有 ${bone} 可摘`);
      return false;
    }
    setWorking({ part: part.id, points: part.points, rows: result.rows, changed: true });
    setSel({ part: part.id, indices: result.changed });
    setHover({ part: part.id, index: result.changed[0]! });
    setMessage(null);
    return true;
  }, [bone, kind, options.active, options.radius, options.weightMode, proto, setHover, setMessage, setSel, setWorking, view]);

  const drag = useCallback((point: { readonly x: number; readonly y: number }, alt: boolean): void => {
    const stroke = workingRef.current;
    if (stroke === null || bone === null) return;
    const indices = brushIndicesAt(stroke.points, point.x, point.y, options.radius);
    if (indices.length === 0) return;
    const result = brushRows(stroke.rows, indices, bone, effectiveOp(options.weightMode, alt));
    setHover({ part: stroke.part, index: indices[0]! });
    if (result.changed.length === 0) return;
    setWorking({ ...stroke, rows: result.rows, changed: true });
    setSel((prev) => {
      const kept = prev !== null && prev.part === stroke.part ? prev.indices : [];
      return { part: stroke.part, indices: [...new Set([...kept, ...result.changed])] };
    });
  }, [bone, options.radius, options.weightMode, setHover, setSel, setWorking, workingRef]);

  const release = useCallback((): void => {
    const stroke = workingRef.current;
    clear();
    if (stroke === null || !stroke.changed || kind === null) return;
    void edit(kind, { k: 'weights', part: stroke.part, wts: stroke.rows }).then((ok) => {
      setMessage(ok ? `已写入「${stroke.part}」的逐点权重` : '权重没有写进草稿');
    });
  }, [clear, edit, kind, setMessage, workingRef]);

  const applyRange = useWeightRangeAction(bone, proto, kind, edit, setMessage);

  return { press, drag, release, applyRange };
}

/** 会话开关与提示：只存值，不碰视图或写盘。 */
function useWeightKnobs() {
  const [active, setActive] = useState(false);
  // add = 添加影响（把当前骨顶到 1）；remove = 移除影响（把当前骨从这个点摘掉）。
  const [weightModeState, setWeightModeState] = useState<'add' | 'remove'>('add');
  // 再点一次「移除影响」= 取消，回到默认「添加影响」。
  const setWeightMode = useCallback((next: 'add' | 'remove'): void => {
    setWeightModeState((prev) => (prev === next && next === 'remove' ? 'add' : next));
  }, []);
  const [message, setMessage] = useState<string | null>(null);
  return {
    active,
    setActive,
    weightMode: weightModeState,
    setWeightMode,
    message,
    setMessage,
  };
}

/** 离开可刷面 / 换骨时清场：笔刷关掉，临时表与提示一起清。 */
function useWeightReset(
  canActivate: boolean,
  bone: string | null,
  clear: () => void,
  setActive: (next: boolean) => void,
  setMessage: (next: string | null) => void,
): void {
  useEffect(() => {
    if (!canActivate) {
      setActive(false);
      clear();
    }
  }, [canActivate, clear, setActive]);
  useEffect(() => {
    clear();
    setMessage(null);
  }, [bone, clear, setMessage]);
}

/** 开关与方式：range / brush 只是同一个开关的两面，退出笔刷即回 range。 */
function useWeightToggle(
  active: boolean,
  canActivate: boolean,
  reason: string,
  clear: () => void,
  setActive: (next: boolean) => void,
  setMessage: (next: string | null) => void,
): { toggle: () => void; setMethod: (next: 'range' | 'brush') => void } {
  const toggle = useCallback(() => {
    if (active) {
      setActive(false);
      clear();
      setMessage(null);
      return;
    }
    if (!canActivate) {
      setMessage(reason || '当前骨不可刷');
      return;
    }
    setActive(true);
    setMessage(null);
  }, [active, canActivate, clear, reason, setActive, setMessage]);
  const setMethod = useCallback((next: 'range' | 'brush') => {
    if (next === 'range') {
      if (active) toggle();
      return;
    }
    // 「手动」再点一次 = 取消，退出归点笔刷回范围。
    toggle();
  }, [active, toggle]);
  return { toggle, setMethod };
}

/** 只读的两个事实 + 一个「全打回刚体」入口：半径内点数、是否还有可重置的权重。 */
function useWeightFacts(
  proto: Prototype | null,
  bone: string | null,
  kind: string | null,
  edit: PaintWeightOptions['edit'],
  setMessage: (next: string | null) => void,
): { rangeCount: number; canReset: boolean; resetWeights: () => void } {
  const rangeCount = useMemo(() => (proto === null || bone === null ? 0 : rangeCountOf(proto, bone)), [proto, bone]);
  const canReset = useMemo(() => (proto === null ? false : hasResettableWeights(proto)), [proto]);
  const resetWeights = useCallback(() => {
    if (kind === null) return;
    void edit(kind, { k: 'weightsReset' }).then((ok) => {
      setMessage(ok ? '已重置权重：半径归零，逐点表回全刚体' : '权重没有写进草稿');
    });
  }, [edit, kind, setMessage]);
  return { rangeCount, canReset, resetWeights };
}

export function usePaintWeight(options: PaintWeightOptions): PaintWeightHandle {
  const { proto, kind, bone, mode, editSub, action, edit } = options;
  const canActivate = mode === 'edit' && editSub === 'bone' && action.enabled;
  const { active, setActive, weightMode, setWeightMode, message, setMessage } = useWeightKnobs();
  const [showBuffer, setShowBuffer] = useState(true);
  const [showPreOutline, setShowPreOutline] = useState(true);
  const brush = useWeightRadius(proto);
  const { rangeCount, canReset, resetWeights } = useWeightFacts(proto, bone, kind, edit, setMessage);
  const session = useWeightView(proto, bone);
  const actions = useWeightActions({
    proto,
    bone,
    kind,
    edit,
    view: session.view,
    workingRef: session.workingRef,
    setWorking: session.setWorking,
    setSel: session.setSel,
    setHover: session.setHover,
    clear: session.clear,
    setMessage,
    active,
    weightMode,
    radius: brush.radius,
  });
  useWeightReset(canActivate, bone, session.clear, setActive, setMessage);
  const { toggle, setMethod } = useWeightToggle(active, canActivate, action.reason, session.clear, setActive, setMessage);

  return {
    active,
    canActivate,
    reason: action.reason,
    method: active ? 'brush' : 'range',
    setMethod,
    weightMode,
    radiusRatio: brush.ratio,
    radius: brush.radius,
    rangeCount,
    canReset,
    resetWeights,
    showBuffer,
    showPreOutline,
    sel: session.sel,
    hover: session.hover,
    view: session.view,
    message,
    toggle,
    setWeightMode,
    setRadius: brush.setRatio,
    setShowBuffer,
    setShowPreOutline,
    press: actions.press,
    drag: actions.drag,
    release: actions.release,
    applyRange: actions.applyRange,
  };
}
