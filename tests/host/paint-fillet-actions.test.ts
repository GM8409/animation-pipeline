// M1-05 · 丸角动作接线：同一组边 / 面的连续改动必须落进同一个会话（撤销只一步）。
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

describe('paintActions · 圆角会话', () => {
  it('边圆角走 editLive，边序无关的会话签名保证连续改动只占一步', () => {
    const bones = fakeBones();
    const actions = paintActions('card', bones as never);
    actions.onFilletEdges('p', [[1, 0], [1, 2]], 20, 2);
    actions.onFilletEdges('p', [[2, 1], [0, 1]], 30, 2);
    const sessions = bones.editLive.mock.calls.map((call) => call[2]);
    expect(sessions[0]).toBe('edge:p:0-1,1-2');
    expect(sessions[1]).toBe(sessions[0]);
    expect(bones.editLive.mock.calls[0]?.[1]).toMatchObject({ k: 'edgeFillet', part: 'p', pct: 20, segs: 2 });
    expect(bones.edit).not.toHaveBeenCalled();
  });

  it('面圆角用另一套会话前缀，避免与边会话混在一起', () => {
    const bones = fakeBones();
    const actions = paintActions('card', bones as never);
    actions.onFilletFaces('p', [2, 0], 20, 2);
    expect(bones.editLive.mock.calls[0]?.[2]).toBe('face:p:0,2');
  });

  it('「应用」结束会话，下次改动另起一步', () => {
    const bones = fakeBones();
    const actions = paintActions('card', bones as never);
    actions.onFilletEnd();
    expect(bones.endLive).toHaveBeenCalledTimes(1);
  });
});
