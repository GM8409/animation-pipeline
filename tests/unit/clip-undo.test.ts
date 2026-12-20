import { describe, expect, it } from 'vitest';
import type { Project } from '../../contract/schema/project.ts';
import { SCHEMA_VERSION } from '../../contract/version.ts';
import {
  CLIP_UNDO_MAX,
  cloneProject,
  dropUndoStep,
  projectEditLabel,
  pushUndoStep,
  sameProject,
  topUndoStep,
} from '../../host/clip/clip-undo.ts';
import type { ClipUndoStep } from '../../host/clip/clip-undo.ts';

const project = (beats: readonly number[]): Project => ({
  version: SCHEMA_VERSION,
  id: 'demo',
  title: 'Demo',
  clips: [{ clip: 'single', file: 'clips/single.json' }],
  output: { w: 1280, h: 720 },
  fps: 30,
  framing: { aspect: 16 / 9, lock: true },
  beats: {
    beats: beats.map((at) => ({ at, intent: 'gap' as const })),
  },
  prototypes: [],
});

describe('clip-undo · 片段 + 工程统一撤销栈', () => {
  it('push / top / drop 按后进先出，drop 按对象身份移除', () => {
    const a: ClipUndoStep = { kind: 'clip', file: 'clips/a.json' };
    const b: ClipUndoStep = { kind: 'project', label: '拍点', before: project([1, 2]) };
    const c: ClipUndoStep = { kind: 'clip', file: 'clips/a.json' };
    let stack = pushUndoStep([], a);
    stack = pushUndoStep(stack, b);
    stack = pushUndoStep(stack, c);
    expect(topUndoStep(stack)).toBe(c);
    // 撤销异步写盘期间又压入新步，仍按身份删掉自己那步，不误删栈顶。
    const dropped = dropUndoStep(stack, b);
    expect(dropped).toEqual([a, c]);
    expect(topUndoStep(dropped)).toBe(c);
    expect(topUndoStep([])).toBeNull();
    expect(dropUndoStep(stack, b)).toEqual(dropped);
  });

  it('超过上限丢最旧的步', () => {
    let stack: ClipUndoStep[] = [];
    for (let i = 0; i < CLIP_UNDO_MAX + 5; i += 1) {
      stack = pushUndoStep(stack, { kind: 'project', label: `步 ${i}`, before: project([i]) });
    }
    expect(stack).toHaveLength(CLIP_UNDO_MAX);
    expect(stack[0]?.kind === 'project' ? stack[0].label : '').toBe('步 5');
  });

  it('cloneProject 与快照来源脱离引用', () => {
    const source = project([1.5]);
    const snapshot = cloneProject(source);
    source.beats!.beats.push({ at: 3 });
    expect(snapshot.beats?.beats).toEqual([{ at: 1.5, intent: 'gap' }]);
    expect(snapshot).not.toBe(source);
  });

  it('sameProject 忽略键顺序；projectEditLabel 优先识别拍点', () => {
    const base = project([1.5]);
    const reordered = JSON.parse(
      JSON.stringify({
        prototypes: base.prototypes,
        beats: { beats: [{ intent: 'gap', at: 1.5 }] },
        clips: base.clips,
        framing: { lock: true, aspect: 16 / 9 },
        fps: 30,
        output: { h: 720, w: 1280 },
        title: base.title,
        id: base.id,
        version: base.version,
      }),
    ) as Project;
    expect(sameProject(base, reordered)).toBe(true);

    const moved = project([1.6]);
    expect(sameProject(base, moved)).toBe(false);
    expect(projectEditLabel(base, moved)).toBe('拍点');

    const fps: Project = { ...base, fps: 60 };
    expect(projectEditLabel(base, fps)).toBe('工程属性');

    const clips: Project = { ...base, clips: [...base.clips, { clip: 'b', file: 'clips/b.json' }] };
    expect(projectEditLabel(base, clips)).toBe('片段列表');
  });
});