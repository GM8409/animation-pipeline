// B0b1 · 路径白名单：绝对路径 / '..' / 越界软链三条必须都拒
import { mkdirSync, mkdtempSync, rmdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PathError, resolveInside, toRel } from '../../writer/paths.mjs';

const base = mkdtempSync(path.join(tmpdir(), 'anim-paths-'));
const root = path.join(base, 'proj');
mkdirSync(path.join(root, 'clips'), { recursive: true });
mkdirSync(path.join(base, 'outside'), { recursive: true });

afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('paths · realpath 白名单', () => {
  it('工程内的相对路径照常解析', () => {
    expect(resolveInside(root, 'clips/intro.json')).toBe(path.join(root, 'clips', 'intro.json'));
    expect(toRel(root, path.join(root, 'clips', 'intro.json'))).toBe('clips/intro.json');
  });

  it('拒绝绝对路径', () => {
    expect(() => resolveInside(root, 'C:\\Windows\\win.ini')).toThrow(PathError);
    expect(() => resolveInside(root, '/etc/passwd')).toThrow(PathError);
  });

  it("拒绝 '..' 出工程", () => {
    expect(() => resolveInside(root, '../outside/x.json')).toThrow(PathError);
    expect(() => resolveInside(root, 'clips/../../outside/x.json')).toThrow(PathError);
  });

  it('拒绝经由软链越界（新文件也要判：它会写进那个目录）', () => {
    const link = path.join(root, 'link');
    symlinkSync(path.join(base, 'outside'), link, 'junction');
    try {
      expect(() => resolveInside(root, 'link/x.json')).toThrow(PathError);
    } finally {
      rmdirSync(link);
    }
  });

  it('空串与工程根本身都不算合法文档路径', () => {
    expect(() => resolveInside(root, '')).toThrow(PathError);
    expect(() => resolveInside(root, '.')).toThrow(PathError);
  });
});
