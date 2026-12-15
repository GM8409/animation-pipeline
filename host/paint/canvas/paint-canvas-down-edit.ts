// 编辑态按下的子态分支（从 `paint-canvas-down.ts` 的 `downNoBones` 切出，压 80 行函数硬线）：
// 加点工具 / 拖边 / 拖面 / 拖点。只做命中判定与 pointDragRef 落点，写盘在抬手。
import { partHandlesOf } from './paint-geom.ts';
import { addHitOf } from '../ops/paint-add.ts';
import { hitEdge, hitFace, hitPoint } from './paint-points.ts';
import type { CanvasDownOptions } from './paint-canvas-down.ts';

/**
 * 编辑态子态按下。返回 true = 这一下已被消费（选中或起拖）；false = 没压上可动件，保持原状。
 * ⑪ 拖边 = 两端点一起平移；拖面 = 整面顶点（环 + 洞环）一起平移；Shift 只加减选，不拖。
 */
export function downEditSub(options: CanvasDownOptions): boolean {
  const { event, point, cam, proto, part, editSub, addMode, pointDragRef } = options;
  const handles = part === null ? null : partHandlesOf(proto, part);
  if (handles === null) return false;
  if (addMode !== null) {
    if (handles.local === null) return false;
    const hit = addHitOf(handles, point, 8 / cam.scale, addMode);
    if (hit === null) return false;
    if (hit.kind === 'inside') options.onAddPoint?.(part!, hit.point);
    else options.onInsertPoint?.(part!, hit.a, hit.b, hit.point);
    return true;
  }
  if (handles.points === null || handles.local === null) return false;
  if (editSub === 'edge') {
    const hit = handles.edges === null ? null : hitEdge(handles.local, handles.edges, point, 8 / cam.scale);
    options.onPickEdge?.(hit === null ? null : [hit.a, hit.b], event.shiftKey);
    if (hit !== null && !event.shiftKey) {
      pointDragRef.current = { part: part!, index: hit.a, indices: [hit.a, hit.b], start: point, points0: handles.local, changed: false };
      options.capture();
    }
    return true;
  }
  if (editSub === 'face') {
    const hit = handles.faces === null ? -1 : hitFace(handles.local, handles.faces, point);
    options.onPickFace?.(hit < 0 ? null : hit, event.shiftKey);
    if (hit >= 0 && !event.shiftKey) {
      const face = handles.faces![hit]!;
      const indices = [...face.loop, ...(face.holes ?? []).flat()];
      pointDragRef.current = { part: part!, index: face.loop[0]!, indices, start: point, points0: handles.local, changed: false };
      options.capture();
    }
    return true;
  }
  const index = hitPoint(handles.points, point, 9 / cam.scale);
  if (index >= 0 && event.shiftKey) {
    options.onPickSecond?.(index);
    return true;
  }
  options.onPickPoint?.(index < 0 ? null : index);
  if (index >= 0) {
    pointDragRef.current = { part: part!, index, start: point, points0: handles.local, changed: false };
    options.capture();
  }
  return true;
}
