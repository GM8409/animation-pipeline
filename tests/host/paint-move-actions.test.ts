// 对象态拖动落盘：整组平移必须一次 `boxAll` 原子提交，不能逐块写盘 / 逐块撤销。
import { describe, expect, it, vi } from 'vitest';
import { paintActions } from '../../host/paint/ops/paint-mutations';

const fakeBones = () => ({
  edit: vi.fn(async (..._args: unknown[]) => true),
  editLive: vi.fn(async (..._args: unknown[]) => true),
  endLive: vi.fn(),
  editResult: vi.fn(async () => ({ ok: true, bone: null })),
  write: vi.fn(async () => true),
  status: undefined,
  busy: false,
});

const moved = [
  { id: 'a', box: { x: 11, y: 21, w: 10, h: 20 } },
  { id: 'b', box: { x: 31, y: 41, w: 30, h: 40 } },
] as const;

describe('paintActions · 整组平移', () => {
  it('一组盒一次性走 boxAll，不是逐块写', async () => {
    const bones = fakeBones();
    const actions = paintActions('card', bones as never);
    expect(await actions.onBoxes(moved)).toBe(true);
    expect(bones.edit).toHaveBeenCalledTimes(1);
    expect(bones.edit).toHaveBeenCalledWith('card', {
      k: 'boxAll',
      edits: [
        { part: 'a', box: { x: 11, y: 21, w: 10, h: 20 } },
        { part: 'b', box: { x: 31, y: 41, w: 30, h: 40 } },
      ],
    });
  });

  it('写失败只尝试一次并返回 false', async () => {
    const bones = fakeBones();
    bones.edit.mockResolvedValueOnce(false);
    const actions = paintActions('card', bones as never);
    expect(await actions.onBoxes(moved)).toBe(false);
    expect(bones.edit).toHaveBeenCalledTimes(1);
  });

  it('空表不写盘', async () => {
    const bones = fakeBones();
    const actions = paintActions('card', bones as never);
    expect(await actions.onBoxes([])).toBe(true);
    expect(bones.edit).not.toHaveBeenCalled();
  });
});