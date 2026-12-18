// B2 前置 · 出生初值的字段表：schema 与求值共用一份定义
//
// 这条文件的用处只有一个：**表与 shape 不许漂**。B1 里 `x/y` 成对、`w/h` 成对
// 在 schema 与 evaluate 各判了一次，加字段忘一处就是"校验过了但没生效"。
import { describe, expect, it } from 'vitest';
import { AppearParamsSchema, SEED_PAIRS } from '../../contract/schema/verbs';

const shapeKeys = (): string[] => Object.keys((AppearParamsSchema as unknown as { shape: object }).shape);

describe('SEED_PAIRS · 一份定义两处用', () => {
  it('表里的每个字段都在 schema 的 shape 里（加字段只改一处会红）', () => {
    for (const pair of SEED_PAIRS) {
      expect(shapeKeys()).toContain(pair.a);
      expect(shapeKeys()).toContain(pair.b);
    }
  });

  it('schema 没有表外的数值字段（否则求值永远读不到它）', () => {
    // `depth` 是**单值**字段（R5 视差层），不成对，所以不在 SEED_PAIRS 里；
    // 但它由 `applyAppear` 直接读 `params.depth` 写进 `InstanceState.depth`，不是漏读的字段。
    // `binds` 已不在表里（2026-12-12 落回素材侧 `part.bone`）：出生参数不该出现骨名。
    const known = new Set<string>(['proto', 'opacity', 'depth', 'scale', 'rot', ...SEED_PAIRS.flatMap((p) => [p.a, p.b])]);
    for (const key of shapeKeys()) expect(known.has(key)).toBe(true);
    expect(shapeKeys()).not.toContain('binds');
  });

  it('成对缺失会报到缺的那一个上，不是整份对象', () => {
    const onlyX = AppearParamsSchema.safeParse({ proto: 'card', x: 1 });
    expect(onlyX.success).toBe(false);
    const issue = onlyX.error?.issues[0];
    expect(issue?.path).toEqual(['y']);

    const onlyH = AppearParamsSchema.safeParse({ proto: 'card', h: 10 });
    const hIssue = onlyH.error?.issues[0];
    expect(hIssue?.path).toEqual(['w']);
  });

  it('成对给齐才通过；单独给 proto 也通过（落在原点）', () => {
    expect(AppearParamsSchema.safeParse({ proto: 'card', x: 1, y: 2, w: 8, h: 9 }).success).toBe(true);
    expect(AppearParamsSchema.safeParse({ proto: 'card' }).success).toBe(true);
  });
});
