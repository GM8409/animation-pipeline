// check-debt 的判据回归：涨红、降红、一致绿；`project.output` 按行算。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { audit, outputReads } from '../../tools/check-debt.mjs';

let tmp: string | null = null;

function fixture(files: Record<string, string>, debt: unknown): string {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'anim-debt-test-'));
  mkdirSync(path.join(tmp, 'runtime'), { recursive: true });
  mkdirSync(path.join(tmp, 'host'), { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    const abs = path.join(tmp, name);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, body);
  }
  writeFileSync(path.join(tmp, 'debt.json'), JSON.stringify({ items: debt }));
  return tmp;
}

const RENDER = 'export const a = 1;\nexport const b = 2;\n';

afterEach(() => {
  if (tmp !== null) rmSync(tmp, { recursive: true, force: true });
  tmp = null;
});

describe('check-debt', () => {
  it('project.output 按行算：同一行读 w 和 h 只算一处', () => {
    const root = fixture(
      {
        'runtime/render.ts': `${RENDER}const s = { w: project.output.w, h: project.output.h };\nconst t = project.output.w;\n`,
      },
      [],
    );
    expect(outputReads(root).count).toBe(2);
  });

  it('与债表一致时无问题', () => {
    const root = fixture({ 'runtime/render.ts': RENDER }, [
      { id: 'render-exports', count: 2 },
      { id: 'output-reads', count: 0 },
      { id: 'dead-exports', count: 0 },
    ]);
    expect(audit(root).problems).toEqual([]);
  });

  it('涨了报"新增"，降了报"该下调"', () => {
    const root = fixture({ 'runtime/render.ts': RENDER }, [
      { id: 'render-exports', count: 1 },
      { id: 'output-reads', count: 3 },
      { id: 'dead-exports', count: 0 },
    ]);
    const { problems } = audit(root);
    expect(problems.join()).toContain('render-exports：实测 2');
    expect(problems.join()).toContain('output-reads：实测 0');
  });

  it('债表缺项也报', () => {
    const root = fixture({ 'runtime/render.ts': RENDER }, []);
    expect(audit(root).problems).toHaveLength(3);
  });
});
