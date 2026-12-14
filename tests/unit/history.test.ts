// 撤销栈（`history.ts`）：纯内存逻辑，不进 React 也不碰 writer。
//
// 这一组只钉三件事——后进先出、一次编辑一组、换工程不串。
import { beforeEach, describe, expect, it } from 'vitest';
import { clearHistory, recordStep, stepDepth, takeStep } from '../../host/app/history';

beforeEach(() => clearHistory());

describe('撤销栈', () => {
  it('后进先出：写两步撤两步，第二步撤完就空了', () => {
    recordStep('/p', [{ file: 'a.json', doc: { v: 1 } }]);
    recordStep('/p', [{ file: 'a.json', doc: { v: 2 } }]);
    expect(stepDepth()).toBe(2);
    expect(takeStep('/p')?.[0]?.doc).toEqual({ v: 2 });
    expect(takeStep('/p')?.[0]?.doc).toEqual({ v: 1 });
    expect(takeStep('/p')).toBeNull();
  });

  it('一次编辑写了三份：整组一起取出来（撤销不会只退一半）', () => {
    recordStep('/p', [
      { file: 'clips/a.json', doc: 1 },
      { file: 'clips/b.json', doc: 2 },
      { file: 'prototypes/x/proto.json', doc: 3 },
    ]);
    expect(takeStep('/p')?.map((item) => item.file)).toEqual([
      'clips/a.json',
      'clips/b.json',
      'prototypes/x/proto.json',
    ]);
    expect(stepDepth()).toBe(0);
  });

  it('换工程：旧栈不算（也不被新工程顶掉清理顺序）', () => {
    recordStep('/p1', [{ file: 'a.json', doc: 1 }]);
    expect(takeStep('/p2')).toBeNull();
    recordStep('/p2', [{ file: 'a.json', doc: 2 }]);
    expect(stepDepth()).toBe(1);
    expect(takeStep('/p2')?.[0]?.doc).toBe(2);
  });

  it('空组不记：调用方没给 before 时不该占一格额度', () => {
    recordStep('/p', []);
    expect(stepDepth()).toBe(0);
  });

  it('有上限：记 60 步只留最近 30 步', () => {
    for (let i = 0; i < 60; i += 1) recordStep('/p', [{ file: 'a.json', doc: i }]);
    expect(stepDepth()).toBe(30);
    expect(takeStep('/p')?.[0]?.doc).toBe(59);
  });
});
