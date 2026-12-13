// P1 ⑩ · `parseArgs` 一份：额外的"带值 flag"由调用方声明（import-draw 的 `--kind`）。
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../../tools/project.mjs';

describe('parseArgs', () => {
  it('声明的带值 flag：值即使带空格也不拆成位置参数', () => {
    const { flags, positionals } = parseArgs(['node', 'x.mjs', 'a.json', '--kind', 'arm 副本'], ['--kind']);
    expect(flags.kind).toBe('arm 副本');
    expect(positionals).toEqual(['a.json']);
  });

  it('没声明的 flag 仍是布尔（原行为不变），后面的值照旧算位置参数', () => {
    const { flags, positionals } = parseArgs(['node', 'x.mjs', '--kind', 'arm'], []);
    expect(flags.kind).toBe(true);
    expect(positionals).toEqual(['arm']);
  });

  it('内建的那几个带值 flag 不依赖调用方声明', () => {
    const { flags } = parseArgs(['node', 'x.mjs', '--project', 'projects/demo'], []);
    expect(flags.project).toBe('projects/demo');
  });
});
