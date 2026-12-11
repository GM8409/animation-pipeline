// B8d3 · 拖骨末端（抄 draw 的 `test_drag_bone_end_changes_length_and_undo`）
// @vitest-environment happy-dom
//
// 这一层验的是"指针把点击变成了什么"：骨架态点骨**只选中**、切装配态才拖末端改 `ang/len`。
// 落盘的数学在 `tests/unit/fig-edit.test.ts`，这里只断言 `commitEnd` 收到什么。
// 坐标不写死：关节与末端都从 `jointOf` / `tipOf` 求——写死像素的测试改一次布局就全红。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import type { Raster } from '../../contract/types';
import { buildStage, frameAt } from '../../runtime/render';
import { createIsland } from '../../host/app/canvas/island';
import { createPointer } from '../../host/app/canvas/pointer';
import { hitBone, jointOf, tipOf } from '../../host/app/canvas/bones';
import { IDENTITY } from '../../host/app/canvas/view';
import { dispatchSession } from '../../host/app/commands';
import { timelineStore } from '../../host/app/state';

const load = <T>(rel: string, schema: Parameters<typeof validate<T>>[0], file: string): T => {
  const raw = JSON.parse(readFileSync(path.join(process.cwd(), 'projects/bones', rel), 'utf8')) as unknown;
  const result = validate<T>(schema, raw, file);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const stageOf = async () => {
  const project = load<Project>('project.json', ProjectSchema, 'project.json');
  const clip = load<Clip>('clips/pose.json', ClipSchema, 'pose.json');
  const proto = load<Prototype>('prototypes/arm/proto.json', PrototypeSchema, 'arm.json');
  return await buildStage(project, [clip], [proto]);
};

const recorder = (): Raster => {
  const noop = (): void => {};
  return { save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, alpha: noop, rect: noop, path: noop, text: noop };
};

const pointer = (x: number, y: number): PointerEvent =>
  ({ button: 0, clientX: x, clientY: y, shiftKey: false, pointerId: 1, preventDefault: () => {} }) as unknown as PointerEvent;

type Point = { readonly x: number; readonly y: number };

afterEach(() => {
  document.body.innerHTML = '';
  dispatchSession({ k: 'select.clear' });
  dispatchSession({ k: 'mode', mode: 'object' });
});

describe('拖骨末端（B8d3）', () => {
  /** 起一座真孤岛 + 真指针，返回手势入口、提交记录与"这一帧的几何查询"。 */
  const rig = async () => {
    // store 是模块级单例：别的用例留下的 t / 选中会让"点哪根骨"变成随机数，先归位。
    // `bindPick` 尤其要清：非空时 `onDown` 直接跳过 `grabBone`，整条链一步都不走（全量跑时撞过）。
    dispatchSession({ k: 'bind.cancel' });
    dispatchSession({ k: 'select.clear' });
    dispatchSession({ k: 'mode', mode: 'object' });
    dispatchSession({ k: 'seek', t: 0.2 });
    const stage = await stageOf();
    const host = document.createElement('div');
    document.body.append(host);
    const island = createIsland({ container: host, width: 1920, height: 1080, stage, raster: recorder() });
    const slot = <T,>(value: T) => ({ current: value });
    const calls: unknown[][] = [];
    const handlers = createPointer({
      island: () => island,
      stage,
      chrome: () => ({ edit: true }),
      view: slot({ ...IDENTITY }),
      pan: slot(null),
      drag: slot(null),
      bandStart: slot(null),
      band: slot(null),
      pose: slot(null),
      end: slot(null),
      aim: slot(null),
      bindHover: slot(null),
      bindTo: () => Promise.resolve(true),
      commitMove: () => Promise.resolve(),
      commitPose: () => Promise.resolve(),
      commitEnd: (...args: unknown[]) => {
        calls.push(args);
        return Promise.resolve();
      },
    });
    const frame = frameAt(stage, 0.2, { edit: true });
    // 先按 0.2 画一帧：命中用的是"画面上的那一帧"，没画过就会回落到 t=0 的几何。
    island.render(0.2, { edit: true });
    const ref = (bone: string) => ({ instance: 'A', bone });
    const at = (bone: string) => ({
      joint: jointOf(stage, frame, IDENTITY, ref(bone)),
      tip: tipOf(stage, frame, IDENTITY, ref(bone)),
    });
    const need = (p: Point | null): Point => {
      if (p === null) throw new Error('这一帧上没有这根骨');
      return p;
    };
    /** 走"骨架态点骨 → 切装配态"这两步（与 draw 的改骨流程同款）。 */
    const selectInSkeleton = (bone: string) => {
      const g = at(bone);
      const mid = { x: (need(g.joint).x + need(g.tip).x) / 2, y: (need(g.joint).y + need(g.tip).y) / 2 };
      island.render(0.2, { edit: true });
      dispatchSession({ k: 'mode', mode: 'skeleton' });
      island.render(0.2, { edit: true });
      handlers.down(pointer(mid.x, mid.y));
      handlers.up(pointer(mid.x, mid.y));
      dispatchSession({ k: 'mode', mode: 'edit' });
      island.render(0.2, { edit: true });
    };
    /** 这一点按画面会命中哪根骨：不写死"一定中 upper"，那是把 proto 的数值抄进测试。 */
    const hitAt = (p: Point) => hitBone(stage, frame, IDENTITY, p.x, p.y);
    return { handlers, calls, at, need, selectInSkeleton, hitAt };
  };

  it('骨架态点骨只选中：不改结构、不进拖动', async () => {
    const { handlers, calls, at, need, hitAt } = await rig();
    const g = at('upper');
    const mid = { x: (need(g.joint).x + need(g.tip).x) / 2, y: (need(g.joint).y + need(g.tip).y) / 2 };
    // 点下去命中哪根，就只该选中哪根——`hitAt` 与 `grabBone` 走同一个 `hitBone`。
    const hit = hitAt(mid);
    expect(hit).not.toBeNull();
    dispatchSession({ k: 'mode', mode: 'skeleton' });
    handlers.down(pointer(mid.x, mid.y));
    handlers.up(pointer(mid.x, mid.y));
    expect(timelineStore.get().selection.bones).toEqual([hit]);
    expect(calls).toHaveLength(0);
  });

  it('装配态拖 fore 末端：commitEnd 收到 (原型名, 骨名, 世界角, 新长)', async () => {
    const { handlers, calls, at, need, selectInSkeleton } = await rig();
    selectInSkeleton('fore');
    expect(timelineStore.get().selection.bones).toEqual([{ instance: 'A', bone: 'fore' }]);

    const joint = need(at('fore').joint);
    const tip = need(at('fore').tip);
    // 绕关节拖到正下方 200 像素：世界角 90°、长 200（scale=1 时 1 像素就是 1 单位）。
    handlers.down(pointer(tip.x, tip.y));
    handlers.move(pointer(joint.x, joint.y + 200));
    handlers.up(pointer(joint.x, joint.y + 200));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(calls).toHaveLength(1);
    const [kind, bone, worldAng, len] = calls[0] as [string, string, number, number];
    expect(kind).toBe('arm');
    expect(bone).toBe('fore');
    expect(worldAng).toBeCloseTo(90, 1);
    expect(len).toBeCloseTo(200, 1);
  });

  it('装配态原地点一下末端（没拖）不写盘', async () => {
    const { handlers, calls, at, need, selectInSkeleton } = await rig();
    selectInSkeleton('fore');
    const tip = need(at('fore').tip);
    handlers.down(pointer(tip.x, tip.y));
    handlers.up(pointer(tip.x, tip.y));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toHaveLength(0);
  });
});
