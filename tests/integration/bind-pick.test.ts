// @vitest-environment happy-dom
// B8c2 · 绑定拾取：pick 期间点实例 = 绑，且不进选中（抄 `test_instances_are_not_selectable_until_bind_pick`）
//
// 这一层验的是"指针把点击变成了什么"，写盘在 `bind-to-file.test.ts`，纯函数在 `unit/bind.test.ts`。
// 用真的 `createIsland`（注入记录型 raster）：命中要过的取景链必须是真的，否则点在哪都中。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClipSchema, ProjectSchema, PrototypeSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import type { Raster } from '../../contract/types';
import { buildStage } from '../../runtime/render';
import { createIsland } from '../../host/app/canvas/island';
import { createPointer } from '../../host/app/canvas/pointer';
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

afterEach(() => {
  document.body.innerHTML = '';
  dispatchSession({ k: 'bind.cancel' });
  dispatchSession({ k: 'select.clear' });
});

describe('绑定拾取（B8c2）', () => {
  it('pick 中点实例：bindTo 收到（段 / 这一组 id / 这几根骨），pick 结束，选中不变', async () => {
    const stage = await stageOf();
    const host = document.createElement('div');
    document.body.append(host);
    const island = createIsland({ container: host, width: 1920, height: 1080, stage, raster: recorder() });
    island.render(1.2);

    const bindTo = vi.fn(() => Promise.resolve(true));
    const slot = <T,>(value: T) => ({ current: value });
    const handlers = createPointer({
      island: () => island,
      stage,
      chrome: () => ({ edit: false }),
      view: slot({ scale: 1, ox: 0, oy: 0 }),
      pan: slot(null),
      drag: slot(null),
      bandStart: slot(null),
      band: slot(null),
      pose: slot(null),
      end: slot(null),
      aim: slot(null),
      bindHover: slot(null),
      bindTo,
      commitMove: () => Promise.resolve(),
      commitPose: () => Promise.resolve(),
      commitEnd: () => Promise.resolve(),
    });

    dispatchSession({ k: 'bind.start', bones: ['fore'] });
    expect(timelineStore.get().bindPick).toEqual({ bones: ['fore'] });

    // arm 在世界 (-200,-20)，画布是 1920×1080 的取景（世界 → 画布偏移 +960/+540）。
    handlers.down(pointer(790, 525));

    expect(bindTo).toHaveBeenCalledTimes(1);
    expect(bindTo.mock.calls[0]).toEqual(['pose', ['A'], ['fore']]);
    // 一次点击要么绑上、要么退出：pick 必须结束，否则下一次点击还会绑。
    expect(timelineStore.get().bindPick).toBeNull();
    // 绑不是选：对象态选中集仍空（draw 的 `shapeId is None`）。
    expect(timelineStore.get().selection.shapes).toEqual([]);

    island.destroy();
  });

  it('pick 时点空白 = 退出 pick，不框选也不清空选中', async () => {
    const stage = await stageOf();
    const host = document.createElement('div');
    document.body.append(host);
    const island = createIsland({ container: host, width: 1920, height: 1080, stage, raster: recorder() });
    island.render(1.2);

    const bindTo = vi.fn(() => Promise.resolve(true));
    const slot = <T,>(value: T) => ({ current: value });
    const handlers = createPointer({
      island: () => island,
      stage,
      chrome: () => ({ edit: false }),
      view: slot({ scale: 1, ox: 0, oy: 0 }),
      pan: slot(null),
      drag: slot(null),
      bandStart: slot(null),
      band: slot(null),
      pose: slot(null),
      end: slot(null),
      aim: slot(null),
      bindHover: slot(null),
      bindTo,
      commitMove: () => Promise.resolve(),
      commitPose: () => Promise.resolve(),
      commitEnd: () => Promise.resolve(),
    });

    dispatchSession({ k: 'select', id: 'A' });
    dispatchSession({ k: 'bind.start', bones: ['fore'] });
    handlers.down(pointer(40, 40));

    expect(bindTo).not.toHaveBeenCalled();
    expect(timelineStore.get().bindPick).toBeNull();
    expect(timelineStore.get().selection.shapes).toEqual(['A']);

    island.destroy();
  });
});
