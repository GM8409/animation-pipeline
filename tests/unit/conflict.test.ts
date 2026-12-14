// B2b · 同刻冲突（B9 / D7）与命名落点（R12）
//
// 这一组用例的写法有讲究：**必须有一条"相邻但不冲突"的反例**。
// 只造"必冲突"的夹具，等于只验了检测器会叫，没验它不会乱叫——而乱叫会把
// 最常见的自然衔接（appear 结束 → move 开始）全部拒掉。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { validate } from '../../contract/validate';
import { ConflictError, assertNoConflicts, conflictsOf, unjudgedActions, writesOf } from '../../runtime/conflict';
import { DEFAULT_MARKS } from '../../contract/schema/project';
import { buildLedger } from '../../runtime/ledger';
import { evaluateAt } from '../../runtime/evaluate';
import { assertMarks, marksOf, resolveTo } from '../../runtime/marks';

const clipOf = (behaviors: unknown[]): Clip => {
  const raw = {
    id: 'c1',
    duration: 5,
    entry: [],
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors,
  };
  const result = validate(ClipSchema, raw, 'clips/c1.json');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const birth = (at = 0, dur = 0.4, bid = 'b1') => ({
  bid,
  id: 'A',
  action: 'appear',
  at,
  dur,
  params: { proto: 'card', x: 0, y: 0 },
});

const moveTo = (to: Record<string, unknown>, at = 0, dur = 1, bid = 'b2') => ({
  bid,
  id: 'A',
  action: 'move',
  at,
  dur,
  params: { to },
});

describe('writes 解析', () => {
  it('通用动词查 D7 的表', () => {
    expect(writesOf('move').keys).toEqual(['position']);
    expect(writesOf('type').keys).toEqual(['content']);
    expect(writesOf('appear').keys).toEqual(['position', 'opacity']);
  });

  it('pose:<骨> 细到骨，不是整组 structure', () => {
    expect(writesOf('pose:root')).toEqual({ keys: ['structure:root'], judged: true });
    expect(writesOf('pose:lhand').keys).not.toEqual(writesOf('pose:rhand').keys);
  });

  it('素材自定义能力判不了，明确标 judged:false（不假装检查过）', () => {
    expect(writesOf('pulse')).toEqual({ keys: [], judged: false });
    expect(unjudgedActions(clipOf([birth(), { ...moveTo({ x: 1, y: 1 }), action: 'pulse' }]))).toEqual([
      'pulse',
    ]);
  });
});

describe('冲突 · 该报的', () => {
  it('同一实例同一刻两条 move：报两条 bid 与 position', () => {
    const conflicts = conflictsOf(
      clipOf([birth(), moveTo({ x: 10, y: 0 }, 1, 1, 'b2'), moveTo({ x: 90, y: 0 }, 1.5, 1, 'b3')]),
    );
    expect(conflicts).toEqual([{ a: 'b2', b: 'b3', group: 'position' }]);
  });

  it('appear 与 move 重叠：position 相交就报（appear 也写 position）', () => {
    const conflicts = conflictsOf(clipOf([birth(0, 1, 'b1'), moveTo({ x: 10, y: 0 }, 0.5, 0.2, 'b2')]));
    expect(conflicts).toEqual([{ a: 'b1', b: 'b2', group: 'position' }]);
  });

  it('同一根骨同刻两条 pose：细到 structure:root', () => {
    const pose = (bid: string, at: number, deg: number) => ({
      bid,
      id: 'A',
      action: 'pose:root',
      at,
      dur: 1,
      params: { deg },
    });
    const conflicts = conflictsOf(clipOf([birth(), pose('b2', 0.5, 10), pose('b3', 0.8, 20)]));
    expect(conflicts).toEqual([{ a: 'b2', b: 'b3', group: 'structure:root' }]);
  });

  it('抛出的错带 conflicts，能逐条跳到块', () => {
    const clip = clipOf([birth(), moveTo({ x: 10, y: 0 }, 1, 1, 'b2'), moveTo({ x: 90, y: 0 }, 1.5, 1, 'b3')]);
    try {
      // buildStage 里用的就是这个入口；这里直接调一次以验错体
      assertNoConflicts(clip);
      throw new Error('没有抛');
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).conflicts).toHaveLength(1);
      expect((error as Error).message).toContain('b2 与 b3 都写 position');
    }
  });

  it('三块同刻写同一组：两两各报一次，不重复也不漏', () => {
    const clip = clipOf([
      birth(),
      moveTo({ x: 1, y: 0 }, 0.5, 1, 'b2'),
      moveTo({ x: 2, y: 0 }, 0.6, 1, 'b3'),
      moveTo({ x: 3, y: 0 }, 0.7, 1, 'b4'),
    ]);
    // 扫描是 i→j 全配对：三块产生 3 对，不是 1 对也不是 6 对（无序对）。
    expect(conflictsOf(clip).map((c) => `${c.a}-${c.b}`)).toEqual(['b2-b3', 'b2-b4', 'b3-b4']);
  });
});

describe('冲突 · 不该报的（乱叫会拒掉最常见的衔接）', () => {
  it('同组但时间窗完全隔开：0–1 与 2–3 不冲突', () => {
    const clip = clipOf([birth(4, 0.4, 'b1'), moveTo({ x: 1, y: 0 }, 0, 1, 'b2'), moveTo({ x: 2, y: 0 }, 2, 1, 'b3')]);
    expect(conflictsOf(clip)).toEqual([]);
  });

  it('端点相接不算冲突：appear 在 0.4 结束、move 从 0.4 开始', () => {
    expect(conflictsOf(clipOf([birth(0, 0.4, 'b1'), moveTo({ x: 10, y: 0 }, 0.4, 1, 'b2')]))).toEqual([]);
  });

  it('浮点尘下的端点相接也不报：0.4+0.8 结束、下一块从 1.2 开始', () => {
    // 这条是从真事里长出来的：`0.4 + 0.8 === 1.2000000000000002`，"在 1.2 接上"被判成相交，
    // 剪辑页"加一块"顺延到 1.2 之后仍然报冲突（b2 与新块都写 position）。判据留 1e-9 的容差。
    expect(conflictsOf(clipOf([birth(0, 0.4, 'b1'), moveTo({ x: 10, y: 0 }, 0.4, 0.8, 'b2'), moveTo({ x: 20, y: 0 }, 1.2, 0.6, 'b3')]))).toEqual([]);
  });

  it('不同属性组同刻并行：move 与 type 不冲突', () => {
    const typed = { bid: 'b3', id: 'A', action: 'type', at: 0.5, dur: 1, params: { text: 'ab' } };
    expect(conflictsOf(clipOf([birth(), moveTo({ x: 10, y: 0 }, 0.5, 1, 'b2'), typed]))).toEqual([]);
  });

  it('两只手同刻各转各的：不同骨不冲突', () => {
    const pose = (bid: string, bone: string) => ({
      bid,
      id: 'A',
      action: `pose:${bone}`,
      at: 0.5,
      dur: 1,
      params: { deg: 30 },
    });
    const clip = clipOf([birth(), pose('b2', 'lhand'), pose('b3', 'rhand')]);
    expect(conflictsOf(clip)).toEqual([]);
  });

  it('不同实例互不相干（冲突只判同轨）', () => {
    const other = { ...moveTo({ x: 10, y: 0 }, 0.5, 1, 'b2'), id: 'B' };
    const alsoOther = { ...moveTo({ x: 90, y: 0 }, 0.6, 1, 'b3'), id: 'B' };
    expect(conflictsOf(clipOf([birth(), moveTo({ x: 1, y: 1 }, 0.5, 1, 'b4'), other, alsoOther]))).toEqual([
      { a: 'b2', b: 'b3', group: 'position' },
    ]);
  });
});

describe('落点 · 命名落点与偏移', () => {
  it('缺省 32 个，A1 在左上、H4 在右下', () => {
    expect(DEFAULT_MARKS).toHaveLength(32);
    expect(DEFAULT_MARKS[0]).toEqual({ id: 'A1', x: -840, y: -405 });
    expect(DEFAULT_MARKS.at(-1)).toEqual({ id: 'H4', x: 840, y: 405 });
  });

  it('解析 mark + 偏移', () => {
    expect(resolveTo({ to: { mark: 'C4' } }, DEFAULT_MARKS, { clip: 'c1', bid: 'b2' })).toEqual({
      x: -360,
      y: 405,
    });
    expect(
      resolveTo({ to: { mark: 'C4', dx: 20, dy: -30 } }, DEFAULT_MARKS, { clip: 'c1', bid: 'b2' }),
    ).toEqual({ x: -340, y: 375 });
  });

  it('落点不存在时点名 bid 与落点名', () => {
    expect(() => resolveTo({ to: { mark: 'Z9' } }, DEFAULT_MARKS, { clip: 'c1', bid: 'b7' })).toThrow(
      /b7.*Z9/,
    );
  });

  it('加载期就查落点名：assertMarks 报 bid，不等到求值', () => {
    expect(() => assertMarks(clipOf([birth(), moveTo({ mark: 'Z9' }, 0.5, 1, 'b2')]), DEFAULT_MARKS)).toThrow(
      /b2.*Z9/,
    );
  });

  it('求值用落点：到点后位置等于落点坐标', () => {
    const ledger = buildLedger(clipOf([birth(), moveTo({ mark: 'C4' }, 0.4, 1, 'b2')]));
    expect(evaluateAt(ledger, 5, { marks: DEFAULT_MARKS })[0]?.at).toEqual({ x: -360, y: 405 });
  });

  it('换一份 marks，同一份 clip 跟着变（落点是常量表，不是缓存）', () => {
    const clip = clipOf([birth(), moveTo({ mark: 'C4' }, 0.4, 1, 'b2')]);
    const moved = [{ id: 'C4', x: 999, y: 111 }];
    expect(evaluateAt(buildLedger(clip), 5, { marks: moved })[0]?.at).toEqual({ x: 999, y: 111 });
  });

  it('工程写了自己的 marks 就用它，否则缺省 32 个', () => {
    expect(marksOf({})).toHaveLength(32);
    expect(marksOf({ marks: [{ id: 'X1', x: 0, y: 0 }] })).toEqual([{ id: 'X1', x: 0, y: 0 }]);
  });
});
