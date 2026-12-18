// M4-05 · 工具链 `--fs-root`：命令行原名是 kebab，别按 camel 读。
//
// 背景：`parseArgs` 把 `--fs-root <dir>` 存成 `flags['fs-root']`，而 `resolveProject`
// 只读 `flags.fsRoot`——flag 被静默忽略，边界悄悄退回"工程根的父目录"。后果是
// `node writer/server.mjs --project projects/_m0check --fs-root E:\github` 看起来起了，
// 实际只能开 `projects/` 下的工程。这里把"两种写法都认"和"边界真的生效"一起钉住。
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveProject } from '../../tools/project.mjs';
import { startWriterServer } from '../../writer/server.mjs';
import { createDemoFixture } from '../support/fixtures.ts';

const argv = (...args: string[]): string[] => ['node', 'writer/server.mjs', ...args];

let a: ReturnType<typeof createDemoFixture>;
let b: ReturnType<typeof createDemoFixture>;
let base = '';
let close: () => Promise<void>;

beforeAll(() => {
  a = createDemoFixture();
  b = createDemoFixture();
});

afterAll(() => {
  a?.dispose();
  b?.dispose();
  rmSync(base, { recursive: true, force: true });
});

describe('resolveProject 的 fsRoot', () => {
  it('--fs-root 生效（kebab，命令行原名）', () => {
    const got = resolveProject(argv('--project', a.root, '--fs-root', tmpdir()));
    expect(got.fsRoot).toBe(path.resolve(tmpdir()));
    expect(got.root).toBe(path.resolve(a.root));
  });

  it('--fsRoot 也认（camel，老脚本写法）', () => {
    expect(resolveProject(argv('--project', a.root, '--fsRoot', tmpdir())).fsRoot).toBe(path.resolve(tmpdir()));
  });

  it('不带 flag 时缺省是工程根的父目录', () => {
    const got = resolveProject(argv('--project', a.root));
    expect(got.fsRoot).toBe(path.dirname(path.resolve(a.root)));
  });

  it('--fs-root 不影响工程根 / 输出目录', () => {
    const plain = resolveProject(argv('--project', a.root));
    const wide = resolveProject(argv('--project', a.root, '--fs-root', tmpdir()));
    expect(wide.root).toBe(plain.root);
    expect(wide.out).toBe(plain.out);
  });
});

describe('边界生效：一个 writer 开两个目录下的工程', () => {
  it('默认根是 a、fsRoot 放宽到临时区 → 带 b 的 x-project-root 也能读', async () => {
    base = mkdtempSync(path.join(tmpdir(), 'anim-fsroot-'));
    const started = await startWriterServer({ root: a.root, fsRoot: path.dirname(a.base) });
    close = started.close;

    const inside = await fetch(`${started.url}/scene`, { headers: { 'x-project-root': b.root } });
    expect(inside.status).toBe(200);
    const body = (await inside.json()) as { project: { id: string } };
    expect(body.project.id).toBe('demo');

    // 工程根自己在边界外 → 还是拒（`PathError` 一律 400，与其它路径错误同一口径）
    const outside = await fetch(`${started.url}/scene`, { headers: { 'x-project-root': path.parse(base).root } });
    expect(outside.status).toBe(400);
  });
});
