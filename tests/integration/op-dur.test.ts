// B2 验收第 1 条：落盘生效。拖右端改 `dur` 最终要走 `POST /op`——这一条把那段路真的走一遍。
//
// 为什么不在单元测试里"改个对象再渲染"：那样只能证明传参是对的，证明不了
// "写进文件 → 重新读 → 校验 → 重建 stage → 画面变"这一整条链。中间任何一段断掉
// （比如 schema 不认新值、读回来没重建、hash 只算指令不算值），单元测试都仍然是绿的。
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startWriterServer } from '../../writer/server.mjs';
import { buildStage, frameAt } from '../../runtime/render';
import type { Clip } from '../../contract/schema/clip';
import type { Project } from '../../contract/schema/project';
import type { Prototype } from '../../contract/schema/prototype';
import type { MaterialDeps } from '../../runtime/interpreters/registry';

const demoRoot = new URL('../../projects/demo/', import.meta.url);

let work: string;
let base: string;
let close: () => Promise<void>;
let scene: { project: Project; clips: Clip[]; prototypes: { path: string; proto: Prototype }[] };

/** demo 里有 `engine:'code'` 的 spark：dev 期由宿主 import 文件，这里等价地 import 一次。 */
const codeLoader: NonNullable<MaterialDeps['loadCode']> = async (file) => {
  const abs = path.join(work, file);
  const module = (await import(/* @vite-ignore */ pathToFileURL(abs).href)) as { default: unknown };
  return { source: readFileSync(abs, 'utf8'), module: module.default };
};

const stageOfScene = async () =>
  await buildStage(
    scene.project,
    scene.clips,
    scene.prototypes.map((entry) => entry.proto),
    { loadCode: codeLoader },
  );

const hashAt = async (t: number): Promise<string> => frameAt(await stageOfScene(), t).callHash;

const readScene = async (): Promise<void> => {
  const response = await fetch(`${base}/scene`);
  const body = await response.json();
  if (!body.ok) throw new Error(JSON.stringify(body.errors));
  scene = body;
};

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'anim-op-'));
  cpSync(demoRoot, work, { recursive: true });
  const started = await startWriterServer({ root: work, fsRoot: work });
  base = started.url;
  close = started.close;
  await readScene();
});

afterAll(async () => {
  await close?.();
  rmSync(work, { recursive: true, force: true });
});

describe('POST /op 改 dur → 落盘 → 重读 → 画面变', () => {
  it('t=1.0 在 move 的中段：dur 一改，那一帧的位置与 hash 都得变', async () => {
    const before = await hashAt(1.0);
    // 写盘之前先记下位置：smoothstep(0.75) = 0.84375 → x = -360 + 200*0.84375 = -191.25
    const beforeX = frameAt(await stageOfScene(), 1.0).instances.find((view) => view.id === 'A')!.at.x;
    expect(Math.round(beforeX)).toBe(-191);

    const intro = scene.clips.find((clip) => clip.id === 'intro');
    expect(intro).toBeDefined();
    const move = intro!.behaviors.find((behavior) => behavior.bid === 'b2');
    expect(move).toBeDefined();
    expect(move!.dur).toBe(0.8);

    const doc = structuredClone(intro);
    const target = doc!.behaviors.find((behavior) => behavior.bid === 'b2')!;
    target.dur = 1.5;

    const response = await fetch(`${base}/op`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file: 'clips/intro.json', doc }),
    });
    const result = await response.json();
    expect(result.ok, JSON.stringify(result.errors)).toBe(true);

    await readScene();
    const moveAfter = scene.clips.find((clip) => clip.id === 'intro')!.behaviors.find((b) => b.bid === 'b2')!;
    expect(moveAfter.dur).toBe(1.5);

    const after = await hashAt(1.0);
    expect(after).not.toBe(before);
  });

  it('同一帧的盒子里能看出差：改后 x≈-290（写盘前是 -191），不是只 hash 变了', async () => {
    const stage = await stageOfScene();
    const frame = frameAt(stage, 1.0);
    const a = frame.instances.find((view) => view.id === 'A');
    expect(a).toBeDefined();
    // move 从 (-360,-100) 到 (-160,-100)；`ease:"inOut"` 是 smoothstep（3p²−2p³）。
    // dur 1.5、t=1.0 → p=0.4 → 0.352 → x = -360 + 200*0.352 ≈ -289.6
    expect(Math.round(a!.at.x)).toBe(-290);
  });

  it('改完之后收到的仍是同一段时长，别的地方没被动（一次只改一处）', async () => {
    const intro = scene.clips.find((clip) => clip.id === 'intro')!;
    expect(intro.duration).toBe(3);
    expect(intro.exit).toEqual({ kind: 'fade', dur: 0.3 });
    expect(intro.behaviors).toHaveLength(5);
  });

  it('base 不匹配时拒绝写，且文件没变（乐观锁不是装饰）', async () => {
    const intro = scene.clips.find((clip) => clip.id === 'intro')!;
    const doc = structuredClone(intro);
    const response = await fetch(`${base}/op`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file: 'clips/intro.json', doc, base: 'deadbeef' }),
    });
    const result = await response.json();
    expect(response.status).toBe(409);
    expect(JSON.stringify(result.errors)).toContain('乐观锁失败');

    await readScene();
    expect(scene.clips.find((clip) => clip.id === 'intro')!.behaviors.find((b) => b.bid === 'b2')!.dur).toBe(1.5);
  });
});
