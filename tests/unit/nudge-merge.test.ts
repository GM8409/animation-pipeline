// 方向键连按 = 一步撤销（`nudge-merge.ts`）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginBatch, clearHistory, endBatch, recordStep, takeStep } from '../../host/app/history.ts';
import { flushNudge, noteNudge } from '../../host/app/nudge-merge.ts';

const root = 'E:/proj';

const snap = (n: number) => ({ file: 'clips/a.json', doc: { n } as unknown });

const nums = (items: readonly { doc: unknown }[] | null) => items?.map((item) => (item.doc as { n: number }).n) ?? null;

describe('方向键连按合并成一步撤销', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearHistory();
  });
  afterEach(() => {
    flushNudge(root);
    vi.useRealTimers();
    clearHistory();
  });

  it('400ms 内的三次写盘只记一步，撤销一次全退', () => {
    noteNudge(root);
    recordStep(root, [snap(1)]);
    recordStep(root, [snap(2)]);
    recordStep(root, [snap(3)]);
    vi.advanceTimersByTime(500);
    expect(nums(takeStep(root))).toEqual([1, 2, 3]);
    expect(takeStep(root)).toBeNull();
  });

  it('中间停够 400ms：两串就是两层', () => {
    noteNudge(root);
    recordStep(root, [snap(1)]);
    vi.advanceTimersByTime(500);
    noteNudge(root);
    recordStep(root, [snap(2)]);
    vi.advanceTimersByTime(500);
    expect(nums(takeStep(root))).toEqual([2]);
    expect(nums(takeStep(root))).toEqual([1]);
    expect(takeStep(root)).toBeNull();
  });

  it('flush 立刻收尾，不等计时器也记成一步', () => {
    noteNudge(root);
    recordStep(root, [snap(1)]);
    flushNudge(root);
    expect(nums(takeStep(root))).toEqual([1]);
  });

  it('没开串时 flush 什么都不做（不会凭空多一步）', () => {
    flushNudge(root);
    expect(takeStep(root)).toBeNull();
  });
});

describe('history 的批与步照旧', () => {
  beforeEach(() => clearHistory());
  afterEach(() => clearHistory());

  it('beginBatch/endBatch 把多次记录合成一条', () => {
    beginBatch();
    recordStep(root, [snap(1)]);
    recordStep(root, [snap(2)]);
    endBatch(root);
    expect(nums(takeStep(root))).toEqual([1, 2]);
    expect(takeStep(root)).toBeNull();
  });
});
