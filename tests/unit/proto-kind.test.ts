// P1 ⑨ · 素材名规则只有一份：`ProtoKindSchema`（`prototypes/` 下的一层目录名）。
//
// 判据取自 M4 的真实需求：draw 的副本标签带空格（"arm 副本"）必须过；`a/b` 这种会让
// `prototypes/<kind>/` 变成两层目录的必须不过。`IdSchema` 恰好两条都反着来，所以单立。
import { describe, expect, it } from 'vitest';
import { ProtoKindSchema } from '../../contract/schema/primitives.ts';

describe('ProtoKindSchema', () => {
  it('普通名与带空格的副本名都过', () => {
    for (const kind of ['arm', 'twoquad', 'arm 副本', 'arm 副本 2', 'a-b_c.1']) {
      expect(ProtoKindSchema.safeParse(kind).success).toBe(true);
    }
  });

  it('会变成两层目录或带控制符的不过', () => {
    for (const kind of ['a/b', 'a\\b', 'arm\u0007']) {
      expect(ProtoKindSchema.safeParse(kind).success).toBe(false);
    }
  });

  it('空串 / 首尾空格 / 点目录不过', () => {
    for (const kind of ['', ' arm', 'arm ', '.', '..']) {
      expect(ProtoKindSchema.safeParse(kind).success).toBe(false);
    }
  });

  it('不是字符串不过（writer 路由可能收到数字）', () => {
    expect(ProtoKindSchema.safeParse(42).success).toBe(false);
    expect(ProtoKindSchema.safeParse(undefined).success).toBe(false);
  });
});
