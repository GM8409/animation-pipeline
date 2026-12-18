// P1 ⑩ · import-draw 的 CLI 走 `tools/project.mjs` 的 `parseArgs`：`--kind` 带空格也必须原样收到。
//
// 这条用真进程跑：参数解析的坑只在 argv 这一层能看见（在进程内调函数等于自己喂自己）。
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDemoFixture, type TempProject } from '../support/fixtures.ts';

const run = promisify(execFile);
const TOOL = fileURLToPath(new URL('../../tools/import-draw.mjs', import.meta.url));

let project: TempProject;
let drawFile = '';

beforeAll(() => {
  project = createDemoFixture();
  const base = mkdtempSync(path.join(tmpdir(), 'anim-draw-'));
  drawFile = path.join(base, 'rig.json');
  writeFileSync(
    drawFile,
    JSON.stringify({
      kind: 'mirror',
      bones: [
        { id: 'root', parent: null, x: 0, y: 0, ang: 0, len: 0 },
        { id: 'armL', parent: 'root', x: 0, y: -0.5, ang: 30, len: 1, mirror: 'R' },
      ],
    }),
    'utf8',
  );
});

afterAll(() => {
  project?.dispose();
});

describe('node tools/import-draw.mjs', () => {
  it('--kind 的值带空格：落成同名目录，不让它变成位置参数', async () => {
    const { stdout } = await run(process.execPath, [TOOL, drawFile, '--project', project.root, '--kind', 'arm 副本']);
    expect(stdout).toContain('arm 副本');
    expect(existsSync(path.join(project.root, 'prototypes', 'arm 副本', 'proto.json'))).toBe(true);
  }, 20000);
});
