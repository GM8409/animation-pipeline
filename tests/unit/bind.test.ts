// B8c2 · 绑定落点：`appear.params.binds`（抄 `test_skeleton.py` 的绑定三条）
//
// 守的三条：
//   1. 绑定是**实例属性**（born 那一刻写），不是一条动作——`test_instances_are_not_selectable_until_bind_pick`；
//   2. 一组 id 一起绑（组的成员要同步），`test_bind_pick_on_group_binds_all_members`；
//   3. 解绑 = 空列表，不是删字段（draw 的 `binds: null` 与 `[]` 在我们这里同义）。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { BindError, bindInstances, bindsOf, dropBind, dropBoneRefs } from '../../host/app/patch-bind';

const clipOf = (ids: readonly string[], binds?: readonly string[]): Clip =>
  ClipSchema.parse({
    id: 'c',
    duration: 2,
    entry: [],
    exit: { kind: 'cut' },
    cam: { keys: [{ at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] },
    behaviors: ids.map((id, i) => ({
      bid: `b${i + 1}`,
      id,
      action: 'appear',
      at: i * 0.1,
      dur: 0.1,
      params: { proto: 'arm', x: i * 100, y: 0, ...(binds === undefined ? {} : { binds }) },
    })),
  });

const bindOf = (clip: Clip, id: string): readonly string[] | undefined =>
  (clip.behaviors.find((behavior) => behavior.id === id)?.params as { binds?: string[] } | undefined)?.binds;

describe('绑定：一组 id 一次写完', () => {
  it('绑一根骨：每个实例的 appear.params.binds 都变成它', () => {
    const next = bindInstances(clipOf(['A', 'B']), ['A', 'B'], ['root']);
    expect(bindOf(next, 'A')).toEqual(['root']);
    expect(bindOf(next, 'B')).toEqual(['root']);
  });

  it('只绑一个，不碰另一个（组是按需展开的，不是自动全绑）', () => {
    const next = bindInstances(clipOf(['A', 'B']), ['A'], ['root', 'fore']);
    expect(bindOf(next, 'A')).toEqual(['root', 'fore']);
    expect(bindOf(next, 'B')).toBeUndefined();
  });

  it('解绑 = 空列表（不是删键）：`bindsOf` 读出来是空', () => {
    const bound = bindInstances(clipOf(['A']), ['A'], ['root']);
    const free = bindInstances(bound, ['A'], []);
    expect(bindOf(free, 'A')).toEqual([]);
    expect(bindsOf(free, 'A')).toEqual([]);
  });

  it('没有 appear 的实例报错：绑定无处可挂，静默跳过会让人以为已经绑上', () => {
    expect(() => bindInstances(clipOf(['A']), ['A', 'ghost'], ['root'])).toThrow(BindError);
  });

  it('内容没变就返回同一份（调用方据此跳过写盘，连点不该刷出一串同内容的 /op）', () => {
    const clip = bindInstances(clipOf(['A']), ['A'], ['root']);
    expect(bindInstances(clip, ['A'], ['root'])).toBe(clip);
  });

  it('ids 为空报错：没有目标的绑定是调用方的 bug', () => {
    expect(() => bindInstances(clipOf(['A']), [], ['root'])).toThrow(BindError);
  });
});

describe('bindsOf / dropBind（逐行解绑与删骨自动解绑共用）', () => {
  it('没绑过读出空数组，不是 undefined', () => {
    expect(bindsOf(clipOf(['A']), 'A')).toEqual([]);
  });

  it('摘一根：剩下的顺序不动', () => {
    const clip = bindInstances(clipOf(['A']), ['A'], ['root', 'upper', 'fore']);
    expect(bindsOf(dropBind(clip, ['A'], 'upper'), 'A')).toEqual(['root', 'fore']);
  });

  it('摘不存在的骨：原样返回同一份', () => {
    const clip = bindInstances(clipOf(['A']), ['A'], ['root']);
    expect(dropBind(clip, ['A'], 'fore')).toBe(clip);
  });

  it('多实例一起摘（组里删一根骨）', () => {
    const clip = bindInstances(clipOf(['A', 'B']), ['A', 'B'], ['root', 'fore']);
    const next = dropBind(clip, ['A', 'B'], 'fore');
    expect(bindsOf(next, 'A')).toEqual(['root']);
    expect(bindsOf(next, 'B')).toEqual(['root']);
  });
});

// 抄 draw 的 `deleteBone` 返回 `unbound`：删骨自动解绑，而且要**报出是谁**被解了。
// 调用方不知道有哪些实例绑过（绑定散在各条 appear 里），只能全段扫。
describe('dropBoneRefs（删骨自动解绑 + 清姿态轨道）', () => {
  const withPose = (clip: Clip, bone: string): Clip =>
    ClipSchema.parse({
      ...clip,
      behaviors: [
        ...clip.behaviors,
        { bid: 'p1', id: 'A', action: `pose:${bone}`, at: 0.6, dur: 0.8, params: { deg: -45 } },
      ],
    });

  it('全段扫：绑了的都要摘，并列出被解绑的实例', () => {
    const clip = bindInstances(clipOf(['A', 'B']), ['A', 'B'], ['root', 'fore']);
    const out = dropBoneRefs(clip, 'fore');
    expect(out.unbound).toEqual(['A', 'B']);
    expect(bindsOf(out.clip, 'A')).toEqual(['root']);
    expect(bindsOf(out.clip, 'B')).toEqual(['root']);
  });

  it('只有一部分实例绑过这根骨：unbound 只列它们', () => {
    const clip = bindInstances(clipOf(['A', 'B']), ['A'], ['fore']);
    const out = dropBoneRefs(clip, 'fore');
    expect(out.unbound).toEqual(['A']);
    expect(bindsOf(out.clip, 'B')).toEqual([]);
  });

  it('`pose:<骨>` 的轨道一起清掉并报数：留下它整帧都不出（手测第一次就撞上了）', () => {
    const clip = withPose(bindInstances(clipOf(['A']), ['A'], ['fore']), 'fore');
    const out = dropBoneRefs(clip, 'fore');
    expect(out.tracks).toBe(1);
    expect(out.clip.behaviors.some((behavior) => behavior.action === 'pose:fore')).toBe(false);
    // 别的轨道不许误伤
    const other = withPose(bindInstances(clipOf(['A']), ['A'], ['root']), 'upper');
    expect(dropBoneRefs(other, 'fore').tracks).toBe(0);
  });

  it('没人绑、也没有轨道指着这根骨：原样返回同一份（调用方据此跳过写盘）', () => {
    const clip = bindInstances(clipOf(['A']), ['A'], ['root']);
    const out = dropBoneRefs(clip, 'fore');
    expect(out.clip).toBe(clip);
    expect(out.unbound).toEqual([]);
    expect(out.tracks).toBe(0);
  });
});
