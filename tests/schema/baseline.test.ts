// B5c · 基线表的形状（内容由 tools/check-baseline.mjs 负责，这里只守"表本身没被改坏"）
//
// 为什么不是"跑一遍存下来当下限"：基线红不红由脚本判；这里判的是表的结构——
// t 递增、clip 名与文件名一致、hash 是 16 位十六进制。手改表想让它绿，先撞这几条。
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BaselineSchema } from '../../contract/schema/index';
import { validate } from '../../contract/validate';

const dir = new URL('../../tests/baseline/', import.meta.url);

const files = readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .sort();

describe('tests/baseline/*.json', () => {
  it('至少一张表（三段连放的基线网从这里开始）', () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
  });

  it.each(files)('%s 过 Baseline：clip 与文件名一致、t 严格递增、hash 是 16 位 hex', (name) => {
    const raw = JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as unknown;
    const result = validate(BaselineSchema, raw, name);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const baseline = result.data;
    expect(`${baseline.clip}.json`).toBe(name);
    expect(baseline.frames.length).toBeGreaterThan(0);
    for (let i = 1; i < baseline.frames.length; i += 1) {
      expect(baseline.frames[i]!.t).toBeGreaterThan(baseline.frames[i - 1]!.t);
    }
    for (const frame of baseline.frames) {
      expect(frame.callHash).toMatch(/^[0-9a-f]{16}$/);
    }
  });
});
