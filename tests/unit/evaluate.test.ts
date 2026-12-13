// B2a · 四个动词的求值：appear / move / type / emphasize
//
// 与 `ledger.test.ts` 的分工：那边验"账本与加载期校验"，这边只验"给定行为，t 时刻算什么"。
// `type` 的断言按**码点**写，因为实现也按码点切——用 `length` 断言会把 emoji 的错误一起绿掉。
import { describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import { VERB_WRITES } from '../../contract/types';
import { IMPLEMENTED_VERBS } from '../../contract/schema/verbs';
import { validate } from '../../contract/validate';
import { buildLedger } from '../../runtime/ledger';
import { evaluateAt } from '../../runtime/evaluate';
import type { Clip } from '../../contract/schema/clip';

const clipOf = (behaviors: unknown[], entry: string[] = []): Clip => {
  const raw = {
    id: 'c1',
    duration: 3,
    entry,
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors,
  };
  const result = validate(ClipSchema, raw, 'clips/c1.json');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const birth = (at = 0, bid = 'b1') => ({
  bid,
  id: 'T',
  action: 'appear',
  at,
  dur: 0.3,
  params: { proto: 'text', x: 0, y: 0 },
});

const typed = (text: string, at = 0, dur = 1, bid = 'b2') => ({
  bid,
  id: 'T',
  action: 'type',
  at,
  dur,
  params: { text },
});

const textAt = (behaviors: unknown[], t: number): string | undefined => {
  const ledger = buildLedger(clipOf(behaviors));
  return evaluateAt(ledger, t)[0]?.content.text;
};

describe('type · 逐字揭示', () => {
  it('at 之前不覆盖（content 为空，画原型自己的文案）', () => {
    expect(textAt([birth(), typed('abcd', 1, 1)], 0.5)).toBeUndefined();
  });

  it('进度按码点切：1/4、2/4、整句', () => {
    const behaviors = [birth(), typed('abcd', 0, 1)];
    expect(textAt(behaviors, 0.25)).toBe('a');
    expect(textAt(behaviors, 0.5)).toBe('ab');
    expect(textAt(behaviors, 1)).toBe('abcd');
    expect(textAt(behaviors, 2)).toBe('abcd');
  });

  it('中文按字切，不按字节', () => {
    const behaviors = [birth(), typed('一条片子', 0, 1)];
    expect(textAt(behaviors, 0.5)).toBe('一条');
  });

  it('emoji 不切半个代理对（按码点，不按 UTF-16 码元）', () => {
    const behaviors = [birth(), typed('😀😀', 0, 1)];
    // 每个 emoji 是 2 个码元；按码元切会在 1/2 处露出半个代理对（'\ud83d'）
    expect(textAt(behaviors, 0.5)).toBe('😀');
    expect([...String(textAt(behaviors, 0.25) ?? '')].length).toBe(1);
  });

  it('edit:true 是完成态（编辑时不看半句话）', () => {
    const ledger = buildLedger(clipOf([birth(), typed('abcd', 1, 1)]));
    expect(evaluateAt(ledger, 0, { edit: true })[0]?.content.text).toBe('abcd');
  });

  it('两条 type 串起来：后一条从自己的 at 从 0 字重新打', () => {
    const behaviors = [birth(), typed('ab', 0, 1, 'b2'), typed('xyz', 1.5, 1, 'b3')];
    // 1.0–1.5 之间停在前一条的末值；1.5 那一刻是 0 字（还没开始打）
    expect(textAt(behaviors, 1.2)).toBe('ab');
    expect(textAt(behaviors, 1.5)).toBe('');
    expect(textAt(behaviors, 1.75)).toBe('x');
    expect(textAt(behaviors, 2.5)).toBe('xyz');
  });

  it('不收 speed：速度是 dur 的派生量，参数里再给一份就是两个时间来源', () => {
    expect(IMPLEMENTED_VERBS.type.safeParse({ text: 'a', speed: 10 }).success).toBe(false);
  });
});

describe('emphasize · 注意力强度', () => {
  const em = (level: number | undefined, at = 0, dur = 1, bid = 'b2') => ({
    bid,
    id: 'T',
    action: 'emphasize',
    at,
    dur,
    params: level === undefined ? {} : { level },
  });

  const focusAt = (behaviors: unknown[], t: number): number | undefined => {
    const ledger = buildLedger(clipOf(behaviors));
    return evaluateAt(ledger, t)[0]?.focus;
  };

  it('从当前值插到 level：t=0.5 时是 0.6（1 → 0.2 的一半）', () => {
    expect(focusAt([birth(), em(0.2)], 0.5)).toBe(0.6);
    expect(focusAt([birth(), em(0.2)], 1)).toBe(0.2);
  });

  it('不写 level 就是 1（已经最强，没有变化）', () => {
    expect(focusAt([birth(), em(undefined)], 0.5)).toBe(1);
  });

  it('连续两条能累进：第二条从第一条的末值起步', () => {
    const behaviors = [
      birth(),
      em(0.2, 0, 1, 'b2'),
      em(1, 1, 1, 'b3'),
    ];
    expect(focusAt(behaviors, 1)).toBe(0.2);
    expect(focusAt(behaviors, 1.5)).toBe(0.6);
  });

  it('edit:true 直接到 level', () => {
    const ledger = buildLedger(clipOf([birth(), em(0.2, 1, 1)]));
    expect(evaluateAt(ledger, 0, { edit: true })[0]?.focus).toBe(0.2);
  });

  it('level 只收 0..1', () => {
    expect(IMPLEMENTED_VERBS.emphasize.safeParse({ level: 2 }).success).toBe(false);
    expect(IMPLEMENTED_VERBS.emphasize.safeParse({ level: -0.1 }).success).toBe(false);
  });
});

describe('writes 表 · 已实现的动词必须两处都有', () => {
  it('IMPLEMENTED_VERBS 的每个名字在 VERB_WRITES 里都有组', () => {
    for (const action of Object.keys(IMPLEMENTED_VERBS)) {
      expect(VERB_WRITES[action], `${action} 在 D7 的表里没有 writes`).toBeDefined();
    }
  });
});
