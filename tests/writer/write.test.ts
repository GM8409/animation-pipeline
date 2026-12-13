// B0b1 · 写：往返幂等 / 校验失败不落盘 / base 乐观锁 / undo 只有一级
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readProject } from '../../writer/read.mjs';
import { undo, writeDoc } from '../../writer/write.mjs';
import { copyDemo } from './fixture';

const proj = copyDemo();
afterAll(() => proj.dispose());

const CLIP = 'clips/intro.json';
const clipAbs = path.join(proj.root, CLIP);
const readClipText = (): string => readFileSync(clipAbs, 'utf8');

async function firstClip() {
  const scene = await readProject(proj.root);
  const clip = scene.clips[0];
  if (clip === undefined) throw new Error('demo 里没有 clip，夹具坏了');
  return clip;
}

describe('write · op 往返', () => {
  it('同一份 doc 写两次：hash 相同，磁盘内容就是 doc', async () => {
    const clip = await firstClip();
    const next = { ...clip, duration: 4 };

    const first = await writeDoc(proj.root, CLIP, next);
    const second = await writeDoc(proj.root, CLIP, next);

    expect(second.hash).toBe(first.hash);
    expect(JSON.parse(readClipText())).toEqual(next);
    expect((await firstClip()).duration).toBe(4);
  });

  it('写 project.json 也走同一套：改 title 后 GET /scene 读得到', async () => {
    const scene = await readProject(proj.root);
    const next = { ...scene.project, title: 'demo · 改过的标题' };
    await writeDoc(proj.root, 'project.json', next);
    expect((await readProject(proj.root)).project.title).toBe('demo · 改过的标题');
  });

  it('校验失败：报字段路径，文件一个字节都不动', async () => {
    const clip = await firstClip();
    const before = readClipText();

    await expect(
      writeDoc(proj.root, CLIP, { ...clip, duration: -1 }),
    ).rejects.toMatchObject({
      name: 'WriteError',
      // 段长非法会连带报“取景块超出段长”：这里只要求 duration 那条在（顺序与条数不是契约）。
      issues: expect.arrayContaining([expect.objectContaining({ path: `${CLIP} → duration` })]),
    });
    expect(readClipText()).toBe(before);
  });

  it('base 不匹配 → 409；匹配 → 放行', async () => {
    const clip = await firstClip();
    const { hash } = await writeDoc(proj.root, CLIP, { ...clip, duration: 2.5 });

    await expect(
      writeDoc(proj.root, CLIP, { ...clip, duration: 2 }, { base: '0'.repeat(64) }),
    ).rejects.toMatchObject({ status: 409 });

    const matched = await writeDoc(proj.root, CLIP, { ...clip, duration: 2 }, { base: hash });
    expect(matched.ok).toBe(true);
    expect((await firstClip()).duration).toBe(2);
  });

  it('不认识的文档路径直接拒（op 不是任意文件下载器）', async () => {
    await expect(writeDoc(proj.root, 'notes.txt', {})).rejects.toMatchObject({ name: 'WriteError' });
  });
});

describe('write · undo', () => {
  it('撤销回到写之前，且 .bak 只有一份、连续两次 undo 回到同一状态', async () => {
    const before = readClipText();
    const clip = await firstClip();

    await writeDoc(proj.root, CLIP, { ...clip, duration: 2.75 });
    expect(readClipText()).not.toBe(before);

    await undo(proj.root, CLIP);
    expect(readClipText()).toBe(before);

    // 第二次 undo：不报错、状态不变（.bak 每次写覆盖，撤销只有一级）
    await undo(proj.root, CLIP);
    expect(readClipText()).toBe(before);

    const baks = readdirSync(path.dirname(clipAbs)).filter((name) => name.endsWith('.bak'));
    expect(baks).toEqual(['intro.json.bak']);
    expect(existsSync(path.join(path.dirname(clipAbs), 'intro.json.tmp'))).toBe(false);
  });

  it('没写过就没有 .bak，undo 要说清楚而不是静默成功', async () => {
    const target = 'prototypes/text/proto.json';
    await expect(undo(proj.root, target)).rejects.toMatchObject({ name: 'WriteError' });
  });
});
