// 测试夹具：把 projects/demo 整份拷到临时目录，别在仓库里写（会污染 git 与 .bak）
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEMO_DIR = fileURLToPath(new URL('../../projects/demo', import.meta.url));

export interface TempProject {
  /** 工程根（demo 的副本） */
  root: string;
  /** 临时目录（工程根的父目录，通常就是 fsRoot） */
  base: string;
  dispose: () => void;
}

export function copyDemo(): TempProject {
  const base = mkdtempSync(path.join(tmpdir(), 'anim-proj-'));
  const root = path.join(base, 'demo');
  cpSync(DEMO_DIR, root, { recursive: true });
  return { root, base, dispose: () => rmSync(base, { recursive: true, force: true }) };
}
