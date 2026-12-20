// check-size 的"函数行数"判据回归：2026-12-14 之前它把"签名里带对象"的函数算成 1 行，全仓假绿。
// 这里钉住三件事：真超线要报、名单内的不报、名单里已修好的要报"该下调"。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkSize } from '../../tools/check-size.mjs';

let tmp: string | null = null;

function fixture(files: Record<string, string>): string {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'anim-size-test-'));
  mkdirSync(path.join(tmp, 'contract'), { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(path.join(tmp, 'contract', name), body);
  return tmp;
}

const pad = Array.from({ length: 81 }, (_, i) => `  const x${i} = ${i};`).join('\n');

afterEach(() => {
  if (tmp !== null) rmSync(tmp, { recursive: true, force: true });
  tmp = null;
});

describe('check-size 函数判据', () => {
  it('返回类型是对象时，也算真函数体（旧版会算成 1 行）', () => {
    const root = fixture({ 'a.ts': `export function typed(): { a: string } {\n${pad}\n}\n` });
    const found = checkSize(root);
    expect(found.map((v) => v.message).join()).toContain('函数 typed 共 83 行');
  });

  it('参数是对象解构时，也算真函数体', () => {
    const root = fixture({ 'b.ts': `export function comp({ a, b }: { a: string; b: number }) {\n${pad}\n}\n` });
    expect(checkSize(root).some((v) => v.message.includes('函数 comp'))).toBe(true);
  });

  it('债表名单里的超线不报', () => {
    const root = fixture({ 'c.ts': `export function legacy() {\n${pad}\n}\n` });
    expect(checkSize(root, new Set(['contract/c.ts::legacy']))).toEqual([]);
  });

  it('名单里已不超线的，报"该下调"', () => {
    const root = fixture({ 'd.ts': 'export function tiny() {\n  return 1;\n}\n' });
    const found = checkSize(root, new Set(['contract/d.ts::tiny']));
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('debt.json');
  });

  it('冻结档记了账上行数：涨一行就红（老口径只认名单不认涨）', () => {
    const root = fixture({ 'f.ts': `export function frozen() {\n${pad}\n}\n` });
    // 账上 81：这个夹具函数实测 83 行，比账上多 2 行
    const found = checkSize(root, new Map([['contract/f.ts::frozen', 81]]));
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('从账上 81 行涨到 83 行');
  });

  it('冻结档没记数（老条目）：照旧只认名单，不误报', () => {
    const root = fixture({ 'g.ts': `export function legacy() {\n${pad}\n}\n` });
    expect(checkSize(root, new Map([['contract/g.ts::legacy', null]]))).toEqual([]);
  });

  it('短函数不误报', () => {
    const root = fixture({ 'e.ts': 'export function brief(): { a: string } {\n  return { a: "x" };\n}\n' });
    expect(checkSize(root)).toEqual([]);
  });
});

describe('check-size 三类超线的 debt.json 冻结账', () => {
  it('文件行数：账上多少就按多少冻结，涨一行红、不涨放行', () => {
    const root = fixture({ 'h.ts': `${'// pad\n'.repeat(401)}export const a = 1;\n` });
    expect(checkSize(root, { files: new Map([['contract/h.ts', 402]]) })).toEqual([]);
    const found = checkSize(root, { files: new Map([['contract/h.ts', 401]]) });
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('文件从账上 401 行涨到 402 行');
  });

  it('导出个数：账上多少就按多少冻结，涨一个就红', () => {
    const decl = Array.from({ length: 9 }, (_, i) => `export const v${i} = ${i};`).join('\n');
    const root = fixture({ 'm.ts': `${decl}\n` });
    expect(checkSize(root, { exports: new Map([['contract/m.ts', 9]]) })).toEqual([]);
    const found = checkSize(root, { exports: new Map([['contract/m.ts', 8]]) });
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain('导出从账上 8 个涨到 9 个');
  });

  it('旧名单里已修回线内的文件 / 导出，报"该下调"', () => {
    const root = fixture({ 's.ts': 'export const ok = 1;\n' });
    const found = checkSize(root, {
      files: new Map([['contract/s.ts', 420]]),
      exports: new Map([['contract/s.ts', 12]]),
    });
    expect(found.map((v) => v.message).join('\n')).toContain('file-over-400 名单里还有它');
    expect(found.map((v) => v.message).join('\n')).toContain('exports-over-8 名单里还有它');
  });
});
