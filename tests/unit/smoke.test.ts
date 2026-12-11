import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../../contract/version';

// 脚手架自检：只验工具链通了（tsc / vitest / 路径解析）。
// 真正的契约负例在 B0a 段补，这里故意不放业务断言。
describe('toolchain', () => {
  it('SCHEMA_VERSION 是正整数', () => {
    expect(Number.isInteger(SCHEMA_VERSION)).toBe(true);
    expect(SCHEMA_VERSION).toBeGreaterThan(0);
  });
});
