// 画布指针 · 参考图层：待定虚线框放置（最高优先）+ 对象态解锁参考层的拖框 / 拖角缩放。
// 锁定的参考层（默认）完全穿透：不消费指针，点击照常落到部件 / 编辑上。
import type { CanvasPointerEv as Ev, PointerCtx } from './canvas-pointer-ctx.ts';
import type { Box } from '../../../contract/types.ts';
import type { PaintCanvasProps } from './paint-canvas-props.ts';
import type { RefDragState } from './paint-ref-types.ts';
import { inRefBox, moveRefBox, refBoxFromPoints, refCornerAt, resizeRefBox } from './paint-ref.ts';

function canAdjustRef(props: PaintCanvasProps, io: PointerCtx['io']): boolean {
  return props.objectMode === true && props.edit !== true && props.boneEdit !== true && props.poseMode !== true
    && props.superPick !== true && props.pullMode !== true && (props.bindPickMode ?? null) === null
    && !props.brushActive && !props.eraseActive && !props.fieldOn && (props.createTool ?? null) === null
    && !(props.weight?.active ?? false) && !io.spaceRef.current;
}

function nearestUnlockedRef(ctx: PointerCtx, point: { readonly x: number; readonly y: number }, tol: number) {
  const view = ctx.props.refView;
  if (view === null || view === undefined) return null;
  for (const item of [...view.layers].reverse()) {
    const layer = item.layer;
    if (layer.visible === false || layer.locked === true) continue;
    const box = layer.ref.box;
    const corner = refCornerAt(box, point, tol);
    if (corner !== null || inRefBox(box, point, tol)) return { id: layer.id, box, corner, inside: inRefBox(box, point, 0) };
  }
  return null;
}

function beginMove(ctx: PointerCtx, event: Ev, layerId: string, box: Box, point: { x: number; y: number }): void {
  ctx.refs.refDragRef.current = { kind: 'move', layerId, start: point, box0: box, box, changed: false };
  event.currentTarget.setPointerCapture(event.pointerId);
}

function beginResize(ctx: PointerCtx, event: Ev, layerId: string, box: Box, corner: 'nw' | 'ne' | 'se' | 'sw'): void {
  ctx.refs.refDragRef.current = { kind: 'resize', layerId, corner, box0: box, box, changed: false };
  event.currentTarget.setPointerCapture(event.pointerId);
}

/** 按下：待定图先占左键拖框；否则对象态（无工具）下解锁参考层可拖动 / 缩放 / 点选。 */
export function refPointerDown(ctx: PointerCtx, event: Ev, point: { readonly x: number; readonly y: number }): boolean {
  const view = ctx.props.refView;
  if (view === null || view === undefined || event.button !== 0) return false;
  if (view.pending !== null) {
    ctx.refs.refDragRef.current = { kind: 'place', start: point, box: { x: point.x, y: point.y, w: 0, h: 0 } };
    event.currentTarget.setPointerCapture(event.pointerId);
    ctx.io.repaint();
    return true;
  }
  const cam = ctx.io.viewRef.current ?? ctx.io.fitRef.current;
  if (cam === null || !canAdjustRef(ctx.props, ctx.io)) return false;
  const tol = 9 / cam.scale;
  const activeId = view.activeLayerId;
  const active = activeId === null ? undefined : view.layers.find((item) => item.layer.id === activeId);
  if (active !== undefined && active.layer.visible !== false && active.layer.locked !== true) {
    const box = active.layer.ref.box;
    const corner = refCornerAt(box, point, tol);
    if (corner !== null) { beginResize(ctx, event, active.layer.id, box, corner); return true; }
    if (inRefBox(box, point, 0)) { beginMove(ctx, event, active.layer.id, box, point); return true; }
  }
  const hit = nearestUnlockedRef(ctx, point, tol);
  if (hit === null) return false;
  ctx.props.onPickRefLayer?.(hit.id);
  if (hit.corner !== null) { beginResize(ctx, event, hit.id, hit.box, hit.corner); return true; }
  if (hit.inside) { beginMove(ctx, event, hit.id, hit.box, point); return true; }
  return true; // 点到框边缘：只切换选中层，不启动拖动
}

/** 移动：只改本地预览 + 重绘；抬手才把框写回 proto。 */
export function refPointerMove(ctx: PointerCtx, event: Ev): boolean {
  const drag = ctx.refs.refDragRef.current;
  if (drag === null) return false;
  const point = ctx.localOf(event);
  if (point === null) return true;
  let next: RefDragState = drag;
  if (drag.kind === 'place') {
    next = { ...drag, box: refBoxFromPoints(drag.start, point) };
  } else if (drag.kind === 'move') {
    const box = moveRefBox(drag.box0, point.x - drag.start.x, point.y - drag.start.y);
    next = { ...drag, box, changed: box.x !== drag.box0.x || box.y !== drag.box0.y };
  } else {
    const cam = ctx.io.viewRef.current ?? ctx.io.fitRef.current;
    if (cam === null) return true;
    const box = resizeRefBox(drag.box0, drag.corner, point, 4 / cam.scale);
    next = { ...drag, box, changed: box.x !== drag.box0.x || box.y !== drag.box0.y || box.w !== drag.box0.w || box.h !== drag.box0.h };
  }
  ctx.refs.refDragRef.current = next;
  ctx.io.repaint();
  return true;
}

/** 抬手：待定框够大才交出世界框；解锁层有位移 / 尺寸变化才写 refBox。 */
export function refPointerUp(ctx: PointerCtx): boolean {
  const drag = ctx.refs.refDragRef.current;
  if (drag === null) return false;
  ctx.refs.refDragRef.current = null;
  const cam = ctx.io.viewRef.current ?? ctx.io.fitRef.current;
  if (drag.kind === 'place') {
    const minWorld = 6 / (cam?.scale ?? 1);
    if (drag.box.w >= minWorld && drag.box.h >= minWorld) ctx.props.onRefPlace?.(drag.box);
    else ctx.io.repaint();
    return true;
  }
  if (drag.changed) ctx.props.onRefBox?.(drag.layerId, drag.box);
  ctx.io.repaint();
  return true;
}