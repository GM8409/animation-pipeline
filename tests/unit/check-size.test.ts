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

  it('短函数不误报', () => {
    const root = fixture({ 'e.ts': 'export function brief(): { a: string } {\n  return { a: "x" };\n}\n' });
    expect(checkSize(root)).toEqual([]);
  });
});
