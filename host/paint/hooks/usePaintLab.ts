// 实测控制面（dev only）：把 window.PAINTLAB 的会话胶水从 PaintShell 拆出来。
// 每次渲染重挂一遍——里面的闭包必须拿到最新的 setPart / pending，不能是首帧那份。
import { useEffect } from 'react';
import { IDENTITY_FRAME, cornersOf } from '../../../runtime/interpreters/fig-frames.ts';
import { boneSticksOf } from '../../../runtime/bones.ts';
import type { PaintDockLayout } from '../docks/dock-layout.ts';
import type { PaintState } from './usePaintState.ts';
import { exposePaintLab } from '../paint-lab.ts';
import type { PaintLabBone, PaintLabPart } from '../paint-lab.ts';
import { readEditView } from '../canvas/paint-test-hook.ts';
import { partFromDrag, partFromPoints } from '../ops/paint-create.ts';

export function usePaintLab(paint: PaintState, docks: PaintDockLayout): void {
  const { scene, mode, editSub, part, selParts, bone, layer, pending, boneChain, setMode } = paint;
  // 实测控制面（dev only）：`window.PAINTLAB`。脚本按 id 选中、按规格创建，不点 UI、不算像素。
  // 每次渲染重挂一遍——里面的闭包必须拿到最新的 setPart / pending，不能是首帧那份。
  useEffect(() => {
    const found = scene.found;
    const partsOf = (): readonly PaintLabPart[] => {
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
          bound: bindList.length > 0,
          bone: item.bone ?? null,
          binds: bindList,
          selected: item.id === part,
        };
      });
    };
    const bonesOf = (): readonly PaintLabBone[] => {
      if (found === null || found.proto.engine !== 'fig') return [];
      const figProto = found.proto;
      const sticks = boneSticksOf(figProto, {});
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
    };
    /** 按规格造一个待定实例并挂上创建会话（`create` 与 `spawn` 共用；与 UI 拖框同一条 `partFrom*`）。 */
    const makePending = (kind: 'rect' | 'circle' | 'line' | 'poly', pts: readonly (readonly [number, number])[]): string | null => {
      const opts = paint.createOpts[kind] ?? {};
      const made = kind === 'rect' || kind === 'circle'
        ? partFromDrag(kind, pts[0] ?? [0, 0], pts[1] ?? [0, 0], opts)
        : partFromPoints(kind, pts, opts);
      if (made === null) return null;
      const source = kind === 'rect' || kind === 'circle'
        ? { tool: kind, a: pts[0] ?? [0, 0], b: pts[1] ?? [0, 0] } as const
        : { tool: kind, points: pts } as const;
      // 走 UI 同一条口径：选了类型（创建开着）+ 待定件挂上，坞里的选项 / 完成 / 取消才是对的
      paint.chooseCreateTool(kind);
      return paint.beginPending(made, null, source);
    };
    exposePaintLab({
      state: () => ({
        proto: scene.current,
        kind: scene.found?.proto.kind ?? null,
        mode,
        editSub,
        part,
        selParts,
        bone,
        bonesVisible: paint.bonesVisible,
        createOpen: paint.createOpen,
        createTool: paint.createTool,
        pending: pending === null ? null : pending.id,
        boneChain: boneChain.count,
        solid: paint.show.solid,
        docks: [...docks.openIds],
        layer,
        point: paint.point,
        weightActive: paint.weight.active,
      }),
      editView: () => readEditView(),
      parts: partsOf,
      select: (partId) => {
        if (partId === null) {
          paint.clearSelection();
          return true;
        }
        const exists = partsOf().some((item) => item.id === partId);
        if (!exists) return false;
        paint.setPart(partId);
        return true;
      },
      selectBone: (boneId) => {
        if (boneId === null) {
          paint.clearSelection();
          return true;
        }
        paint.setBone(boneId);
        return true;
      },
      mode: (next) => {
        setMode(next);
        return next;
      },
      create: (kind, pts) => makePending(kind, pts),
      commit: () => paint.finishCreate(),
      newProto: () => paint.newProto(),
      open: (kind) => {
        if (!(paint.state.scene?.prototypes ?? []).some((item) => item.kind === kind)) return false;
        paint.setKind(kind);
        paint.clearSelection();
        paint.setMode('object');
        return true;
      },
      bones: bonesOf,
      editBone: async (change) => {
        if (scene.current === null) return { ok: false, bone: null };
        const result = await paint.bones.editResult(scene.current, change);
        return { ok: result.ok, bone: result.bone ?? null };
      },
      addRoot: async () => {
        if (scene.current === null) return null;
        const result = await paint.bones.editResult(scene.current, { k: 'root' });
        return result.ok ? result.bone : null;
      },
      addChild: async (parentId, len) => {
        if (scene.current === null) return null;
        const result = await paint.bones.editResult(scene.current, { k: 'add', parent: parentId, ...(len === undefined ? {} : { len }) });
        return result.ok ? result.bone : null;
      },
      createToggle: () => { paint.toggleCreate(); },
      createPick: (kind) => { paint.chooseCreateTool(kind); },
      cancel: () => paint.cancelPending(),
      remove: (partId) => paint.actions.onDeletePart(partId).then((ok) => { if (ok && part === partId) paint.setPart(null); return ok; }),
      options: (kind, next) => paint.setCreateOpt(kind, next),
      dock: (id, open) => { if (open) docks.open(id); else docks.close(id); },
      fitView: () => paint.fit(),
      solid: (on) => paint.setShow((prev) => ({ ...prev, solid: on })),
      sub: (next) => {
        paint.setEditSub(next);
        return next;
      },
      edges: (list) => { paint.setEdges(list ?? []); },
      subdivide: (n = 4) => {
        if (paint.part === null || paint.edges.length === 0) return;
        paint.actions.onSubdivide(paint.part, paint.edges, n);
      },
      setPoints: (partId, points) => { paint.actions.onPoints(partId, points); },
      setBox: (partId, box) => paint.actions.onBoxes([{ id: partId, box }]),
      // dev-only 透传：实例属性坞的字段动作，与坞里的回调同一条链，不加旁路、不改业务行为。
      rename: (partId, name) => { paint.actions.onRename(partId, name); },
      style: (partId, style) => { paint.actions.onStyle(partId, style); },
      alphaPreview: (partId, alpha) => { paint.liveEdit.onPartAlpha(partId, alpha); },
      alphaCommit: (partId, alpha) => { paint.liveEdit.onPartAlphaCommit(partId, alpha); },
      tensionPreview: (partId, tension) => { paint.liveEdit.onStylePreview(partId, { tension }); },
      tensionCommit: (partId, tension) => { paint.liveEdit.onStyleCommit(partId, { tension }); },
      bind: async (partId, boneId) => {
        if (scene.current === null) return false;
        const result = await paint.bones.editResult(scene.current, { k: 'bone', part: partId, bone: boneId });
        return result.ok;
      },
      unbind: async (partId) => {
        if (scene.current === null) return false;
        const result = await paint.bones.editResult(scene.current, { k: 'bone', part: partId, bone: null });
        return result.ok;
      },
      undo: () => paint.undo(),
      redo: () => paint.redo(),
      commitEdit: () => paint.commitDraft(),
      cancelEdit: () => paint.cancelDraft(),
      weightToggle: () => paint.weight.toggle(),
    });
  });
}
