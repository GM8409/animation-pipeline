// 创建几何的指针会话：拖框（矩形 / 圆形）与逐点（线 / 多边形）。
//
// 从 `PaintCanvas.tsx` 切出来只为两件事：文件不顶 400 行；创建状态（已点下的点）
// 与选择 / 拖点 / 拖骨这些编辑状态分开，换工具时能整块丢掉。
import { useEffect, useRef } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Viewport } from '../../app/canvas/view.ts';
import { boneLocalPointOf } from './paint-geom.ts';
import { nearestSnap, snapPointsOf } from './paint-snap.ts';
import type { SnapPoint } from './paint-snap.ts';
import { partFromDrag, partFromPoints } from '../ops/paint-create.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from '../ops/paint-create.ts';
import type { CreateSource } from '../ops/paint-pending.ts';
import { drawRectPreview } from './paint-overlay.ts';
import { drawBonePreview, drawEllipsePreview, drawPolyPreview, drawSnapMark } from './paint-create-overlay.ts';

interface CreateHookOptions {
  readonly proto: Extract<Prototype, { engine: 'fig' }>;
  readonly bone: string | null;
  readonly createTool: PaintCreateTool | null;
  readonly createOpts: CreateOptions;
  readonly onDraftPart: (part: NewShapePart, bone: string | null, source: CreateSource) => void;
  /** 骨链完成：一次交出原型局部折点，由宿主走 `BoneEdit.chain`。 */
  readonly onDraftBone?: (points: readonly (readonly [number, number])[]) => void;
  /** 骨链待定点数（0 = 没有待定链），给创建坞亮「完成 / 取消」。 */
  readonly onBoneDraft?: (count: number) => void;
  /** 加一 = 让创建坞的「完成 / 取消」落链；放在这里，画布不必再挂两条 effect。 */
  readonly finishKey?: number;
  readonly cancelKey?: number;
  readonly repaint: () => void;
}

export function usePaintCreate({ proto, bone, createTool, createOpts, onDraftPart, onDraftBone, onBoneDraft, finishKey = 0, cancelKey = 0, repaint }: CreateHookOptions) {
  const rectRef = useRef<{ a: { x: number; y: number }; b: { x: number; y: number }; moved: boolean } | null>(null);
  const polyRef = useRef<{
    points: { x: number; y: number }[];
    hover: { x: number; y: number } | null;
    snap: { x: number; y: number } | null;
  } | null>(null);

  /** 当前多边形能吸的骨局部候选：已有实例的点 + 本次首点（首点用于闭合）。 */
  const snapTargets = (first: SnapPoint | null): SnapPoint[] => {
    const out = snapPointsOf(proto).map((point) => boneLocalPointOf(proto, bone, point));
    if (first !== null) out.push(first);
    return out;
  };

  /** 吸到最近点；`snap` 关或没有候选时返回原位。 */
  const snapLocal = (
    point: SnapPoint,
    first: SnapPoint | null,
    tol: number,
  ): { point: SnapPoint; first: boolean } | null => {
    if (createOpts.snap === false) return null;
    const targets = snapTargets(first);
    const hit = nearestSnap(targets, point, tol);
    if (hit === null) return null;
    return { point: hit, first: first !== null && hit === first };
  };


  const finish = (): void => {
    if (createTool === 'bone') {
      const pending = polyRef.current;
      if (pending === null || pending.points.length < 2) return;
      const points = pending.points.map(({ x, y }) => [x, y] as const);
      polyRef.current = null;
      onBoneDraft?.(0);
      onDraftBone?.(points);
      repaint();
      return;
    }
    if (createTool !== 'line' && createTool !== 'poly') return;
    const pending = polyRef.current;
    if (pending === null) return;
    const source = { tool: createTool, points: pending.points.map(({ x, y }) => [x, y] as const) } as const;
    const made = partFromPoints(createTool, source.points, createOpts);
    if (made === null) return;
    polyRef.current = null;
    onDraftPart(made, bone, source);
    repaint();
  };
  const cancel = (): void => {
    polyRef.current = null;
    rectRef.current = null;
    onBoneDraft?.(0);
    repaint();
  };
  /** 指针按下：拖框类开框，逐点类追加一个点；返回 true 表示这指针归创建工具。 */
  const down = (point: { x: number; y: number }, tol: number): boolean => {
    if (createTool === 'rect' || createTool === 'circle') {
      rectRef.current = { a: point, b: point, moved: false };
      return true;
    }
    if (createTool === 'bone') {
      // 新骨链是骨架级操作：点落**原型局部**，不跟着当前选中的骨走。
      const local = boneLocalPointOf(proto, null, point);
      const pending = polyRef.current;
      const points = pending === null ? [local] : [...pending.points, local];
      polyRef.current = { points, hover: local, snap: null };
      onBoneDraft?.(points.length);
      repaint();
      return true;
    }
    if (createTool === 'line' || createTool === 'poly') {
      const local = boneLocalPointOf(proto, bone, point);
      const pending = polyRef.current;
      const first = pending?.points[0] ?? null;
      const hit = createTool === 'poly' ? snapLocal(local, first, tol) : null;
      if (hit !== null && hit.first) {
        if (pending !== null && pending.points.length >= 3) finish();
        return true;
      }
      const q = hit?.point ?? local;
      if (pending === null) polyRef.current = { points: [q], hover: q, snap: hit?.point ?? null };
      else polyRef.current = { points: [...pending.points, q], hover: q, snap: hit?.point ?? null };
      repaint();
      return true;
    }
    return false;
  };
  /** 指针移动：拖框更尺寸 / 逐点更悬停预览；返回 true 时不走平移与命中。 */
  const move = (point: { x: number; y: number }, tol: number): boolean => {
    const rect = rectRef.current;
    if (rect !== null) {
      rectRef.current = { ...rect, b: point, moved: rect.moved || Math.hypot(point.x - rect.a.x, point.y - rect.a.y) > 2 };
      repaint();
      return true;
    }
    const pending = polyRef.current;
    if ((createTool === 'bone' || createTool === 'line' || createTool === 'poly') && pending !== null) {
      const local = boneLocalPointOf(proto, createTool === 'bone' ? null : bone, point);
      const hit = createTool === 'poly' ? snapLocal(local, pending.points[0] ?? null, tol) : null;
      polyRef.current = { ...pending, hover: hit?.point ?? local, snap: hit?.point ?? null };
      repaint();
      return true;
    }
    return false;
  };
  /** 指针抬起：拖框类落一次部件；逐点类只等回车 / 双击，不在抬手时收尾。 */
  const up = (): boolean => {
    const rect = rectRef.current;
    if (rect !== null) {
      if (rect.moved && (createTool === 'rect' || createTool === 'circle')) {
        const a = boneLocalPointOf(proto, bone, rect.a);
        const b = boneLocalPointOf(proto, bone, rect.b);
        const made = partFromDrag(createTool, [a.x, a.y], [b.x, b.y], createOpts);
        if (made !== null) onDraftPart(made, bone, { tool: createTool, a: [a.x, a.y], b: [b.x, b.y] });
      }
      rectRef.current = null;
      repaint();
      return true;
    }
    if (createTool === 'bone' || createTool === 'line' || createTool === 'poly') return true;
    return false;
  };
  const preview = (ctx: CanvasRenderingContext2D, cam: Viewport): void => {
    const rect = rectRef.current;
    if (rect !== null) {
      if (createTool === 'circle') drawEllipsePreview(ctx, rect.a, rect.b, cam);
      else drawRectPreview(ctx, rect.a, rect.b, cam);
    }
    const poly = polyRef.current;
    if (poly !== null && poly.points.length > 0) {
      if (createTool === 'bone') {
        drawBonePreview(ctx, [...poly.points, ...(poly.hover === null ? [] : [poly.hover])], cam);
      } else {
        drawPolyPreview(ctx, [...poly.points, ...(poly.hover === null ? [] : [poly.hover])], createTool === 'poly', cam);
      }
      if (poly.snap !== null) drawSnapMark(ctx, poly.snap, cam);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (createTool !== 'bone' && createTool !== 'line' && createTool !== 'poly') return;
      if (event.key === 'Enter') {
        event.preventDefault();
        finish();
      } else if (event.key === 'Escape') {
        cancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [createTool, bone, proto, createOpts]);
  useEffect(() => {
    if (finishKey > 0) finish();
  }, [finishKey]);
  useEffect(() => {
    if (cancelKey > 0) cancel();
  }, [cancelKey]);
  useEffect(() => {
    polyRef.current = null;
    rectRef.current = null;
    onBoneDraft?.(0);
    repaint();
  }, [createTool]);

  return { down, move, up, finish, cancel, preview };
}
