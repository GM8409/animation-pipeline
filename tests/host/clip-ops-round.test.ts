// 剪辑区本地 round4 与 runtime/round4 的边界差异锁定：前者对 -微小值产生 -0，后者归一 0。
// 统一会改数值语义（Object.is / 深比较 / 序列化都不同），所以保留本地实现、不合并。
import { describe, expect, it } from 'vitest';
import runtimeRound4 from '../../runtime/round.ts';
import { round4 } from '../../host/clip/clip-ops.ts';

describe('clip-ops round4 与 runtime round4', () => {
  it('常规值 / 四舍五入一致', () => {
    expect(round4(1.23456)).toBe(1.2346);
    expect(round4(-1.23456)).toBe(-1.2346);
    expect(round4(0.00005)).toBe(runtimeRound4(0.00005));
  });

  it('-0 边界不同：clip-ops 产生 -0，runtime 归一成 0', () => {
    expect(Object.is(round4(-0.00001), -0)).toBe(true);
    expect(Object.is(runtimeRound4(-0.00001), 0)).toBe(true);
    expect(Object.is(round4(-0.00004), -0)).toBe(true);
  });
});