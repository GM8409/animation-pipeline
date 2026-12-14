// 播放时的"活的 t"：只推送、不写 store。这里只验旁路本身（订阅/退订/空转）。
import { describe, expect, it } from 'vitest';
import { liveTListenerCount, onLiveT, publishLiveT } from '../../host/app/live-t.ts';

describe('live-t · 播放旁路', () => {
  it('订阅者按推送顺序收到每一帧', () => {
    const seen: number[] = [];
    const off = onLiveT((t) => seen.push(t));
    publishLiveT(0.02);
    publishLiveT(0.04);
    off();
    publishLiveT(9);
    expect(seen).toEqual([0.02, 0.04]);
    expect(liveTListenerCount()).toBe(0);
  });

  it('没有订阅者时推送是空转（不抛）', () => {
    expect(() => publishLiveT(1)).not.toThrow();
  });

  it('多个订阅者都收到；退一个不影响另一个', () => {
    const a: number[] = [];
    const b: number[] = [];
    const offA = onLiveT((t) => a.push(t));
    const offB = onLiveT((t) => b.push(t));
    publishLiveT(0.5);
    offA();
    publishLiveT(0.6);
    offB();
    expect(a).toEqual([0.5]);
    expect(b).toEqual([0.5, 0.6]);
  });
});
