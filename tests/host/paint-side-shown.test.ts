// 侧栏读哪份场景：编辑草稿优先（与画布同源），否则显隐按钮会按已提交旧值发同一个编辑。
import { describe, expect, it } from 'vitest';
import { sideStateOf } from '../../host/paint/docks/paint-side-model.ts';
import type { SceneState } from '../../host/scene-store.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

const proto = (kind: string) => ({ kind }) as unknown as Prototype;

function stateWith(list: readonly Prototype[]): SceneState {
  return {
    scene: { prototypes: list, project: { prototypes: list.map((item) => `${item.kind}.json`) } },
  } as unknown as SceneState;
}

describe('绘画侧栏 · 场景取数', () => {
  it('当前素材有草稿时，侧栏拿草稿 proto，并把其它素材原样保留', () => {
    const committed = proto('a');
    const other = proto('b');
    const state = stateWith([committed, other]);
    const drafted = proto('a');
    const out = sideStateOf(state, { current: 'a', found: { proto: drafted } });
    expect(out.scene?.prototypes[0]).toBe(drafted);
    expect(out.scene?.prototypes[1]).toBe(other);
    expect(out.scene?.project).toBe(state.scene?.project);
  });

  it('草稿与已提交是同一份（对象态 / 无改动）时原样返回', () => {
    const committed = proto('a');
    const state = stateWith([committed]);
    expect(sideStateOf(state, { current: 'a', found: { proto: committed } })).toBe(state);
  });

  it('没有场景 / 当前素材 / 原型时原样返回', () => {
    const state = stateWith([proto('a')]);
    const empty = stateWith([]);
    expect(sideStateOf(state, { current: null, found: { proto: proto('a') } })).toBe(state);
    expect(sideStateOf(state, { current: 'a', found: null })).toBe(state);
    expect(sideStateOf(empty, { current: 'missing', found: { proto: proto('missing') } })).toBe(empty);
  });
});