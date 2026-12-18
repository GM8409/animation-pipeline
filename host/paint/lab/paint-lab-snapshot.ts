// PAINTLAB 快照：部件 / 骨段 / 选区投影。只读，不改状态、不算第二套坐标。
import { IDENTITY_FRAME, cornersOf } from '../../../runtime/interpreters/fig-frames.ts';
import { boneSticksOf } from '../../../runtime/bones.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { PaintState } from '../hooks/usePaintState.ts';
import type { PaintLabBone, PaintLabPart } from '../paint-lab.ts';

export type FigProto = Extract<Prototype, { engine: 'fig' }>;

export function figProtoOf(paint: PaintState): FigProto | null {
  const proto = paint.scene.found?.proto;
  return proto !== undefined && proto.engine === 'fig' ? proto : null;
}

export function partsSnapshot(found: { readonly proto: Prototype } | null, selected: string | null): readonly PaintLabPart[] {
  if (found === null || found.proto.engine !== 'fig') return [];
  const figProto = found.proto;
  return figProto.parts.map((item) => {
    // 点 / 面 / 线在 `paint` 里（shape 的几何面：points / faces / wires），不在部件的静态类型上
    const geo = item.paint as unknown as {
      readonly points?: readonly unknown[];
      readonly faces?: readonly unknown[];
      readonly wires?: readonly unknown[];
    };
    const corners = cornersOf(item, IDENTITY_FRAME, figProto.unit ?? 1);
    const worldCorners = corners.map(([x, y]) => ({ x, y }));
    const worldCenter = worldCorners.length === 0
      ? { x: item.box.x + item.box.w / 2, y: item.box.y + item.box.h / 2 }
      : {
          x: worldCorners.reduce((sum, point) => sum + point.x, 0) / worldCorners.length,
          y: worldCorners.reduce((sum, point) => sum + point.y, 0) / worldCorners.length,
        };
    const worldBox = worldCorners.length === 0
      ? { x: item.box.x, y: item.box.y, w: item.box.w, h: item.box.h }
      : {
          x: Math.min(...worldCorners.map((point) => point.x)),
          y: Math.min(...worldCorners.map((point) => point.y)),
          w: Math.max(...worldCorners.map((point) => point.x)) - Math.min(...worldCorners.map((point) => point.x)),
          h: Math.max(...worldCorners.map((point) => point.y)) - Math.min(...worldCorners.map((point) => point.y)),
        };
    const bindList: string[] = [];
    if (item.bone !== undefined) bindList.push(item.bone);
    for (const id of item.binds ?? []) {
      if (!bindList.includes(id)) bindList.push(id);
    }
    return {
      id: item.id,
      name: item.name ?? null,
      type: item.paint.type,
      box: item.box,
      worldCenter,
      worldBox,
      worldCorners,
      points: geo.points?.length ?? 0,
      faces: geo.faces?.length ?? 0,
      wires: geo.wires?.length ?? 0,
      strokes: item.paint.type === 'paint'
        ? item.paint.strokes.length
        : item.paint.type === 'shape' ? (item.paint.strokes?.length ?? 0) : 0,
      bound: bindList.length > 0,
      bone: item.bone ?? null,
      binds: bindList,
      selected: item.id === selected,
    };
  });
}

/** 骨结构 + 指定姿态下的世界骨段（`pose={}` = 静息态）。 */
export function bonesSnapshot(
  found: { readonly proto: Prototype } | null,
  pose: Readonly<Record<string, number>>,
): readonly PaintLabBone[] {
  if (found === null || found.proto.engine !== 'fig') return [];
  const figProto = found.proto;
  const sticks = boneSticksOf(figProto, pose);
  const byId = new Map(sticks.map((stick) => [stick.id, stick]));
  return figProto.bones.map((item) => {
    const stick = byId.get(item.id);
    return {
      id: item.id,
      parent: item.parent ?? null,
      x: item.x,
      y: item.y,
      ang: item.ang,
      len: item.len,
      x1: stick?.x1 ?? 0,
      y1: stick?.y1 ?? 0,
      x2: stick?.x2 ?? 0,
      y2: stick?.y2 ?? 0,
    };
  });
}