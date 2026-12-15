// 写盘骨架的纯核心（`host/app/hooks/write-through.ts` 的 `enqueueWrite` / `explainFailure`）
//
// 压三条：
//   1. 第一次 409 → 重读整份 → 第二次拿**新 base** 重试成功；
//   2. 两次都 409 → 失败说人话，不上屏 `/op`、`409`；
//   3. 同文件并发：第二个 task 拿到的 base 是第一条写完之后的 hash（原 bug 的回归钉子：
//      旧实现入队前冻住 base，第二条带旧 hash 就被自己撞 409）。
import { describe, expect, it } from 'vitest';
import { SceneError } from '../../host/store/dispatch.ts';
import { enqueueWrite, explainFailure, type Task } from '../../host/app/hooks/write-through.ts';

const target = { base: 'http://127.0.0.1:5181', root: 'E:/proj' } as const;

/** 假环境：state.hashes 是唯一可变状态，loadScene / applyReload 可注入计数。 */
function envOf(
  state: { hashes: Record<string, string> },
  hooks: {
    readonly loadScene?: () => Promise<{ scene: unknown; hashes: Record<string, string> }>;
    readonly applyReload?: (scene: unknown, hashes: Record<string, string>) => void;
  } = {},
) {
  return {
    getState: () => ({ scene: { clips: [] }, root: 'E:/proj', hashes: state.hashes }),
    findClip: () => ({ clip: {} as never, file: 'clips/intro.json' }),
    loadScene:
      hooks.loadScene ??
      (async () => ({ scene: { clips: [] }, hashes: { 'clips/intro.json': 'fresh' } })),
    applyReload: hooks.applyReload ?? (() => {}),
  };
}

describe('enqueueWrite · 409 重试', () => {
  it('第一次 409：重读一次，第二次拿新 base 写成功', async () => {
    const baseCalls: string[] = [];
    const reloads: string[] = [];
    const state = { hashes: { 'clips/intro.json': 'old' } };
    const env = envOf(state, {
      loadScene: async () => {
        reloads.push('reloaded');
        return { scene: { clips: [] }, hashes: { 'clips/intro.json': 'fresh' } };
      },
      applyReload: (scene, hashes) => {
        state.hashes = { ...state.hashes, ...hashes };
      },
    });
    const task: Task = async ({ base }) => {
      baseCalls.push(base ?? '');
      if (baseCalls.length === 1) {
        throw new SceneError(
          '/op 409',
          [{ path: 'clips/intro.json', message: '乐观锁失败：期望 old，当前 fresh' }],
          409,
        );
      }
      return '第二次成功';
    };

    const message = await enqueueWrite(target, 'intro', task, env);

    expect(message).toBe('第二次成功');
    expect(reloads).toHaveLength(1);
    expect(baseCalls).toHaveLength(2);
    // 关键：第二次拿到的是重读后的新 base，不是入队前那个旧的。
    expect(baseCalls[1]).toBe('fresh');
    expect(state.hashes['clips/intro.json']).toBe('fresh');
  });

  it('两次都 409：抛错，失败文案说人话、不露 `/op` 与 `409`', async () => {
    const env = envOf({ hashes: { 'clips/intro.json': 'old' } });
    const task: Task = async () => {
      throw new SceneError('/op 409', [{ path: 'clips/intro.json', message: '乐观锁失败' }], 409);
    };

    await expect(enqueueWrite(target, 'intro', task, env)).rejects.toBeInstanceOf(SceneError);

    const text = explainFailure(new SceneError('/op 409', [], 409));
    expect(text).toContain('刚被别处改过');
    expect(text).not.toContain('/op');
    expect(text).not.toContain('409');
  });
});

describe('enqueueWrite · 同文件串行', () => {
  it('并发两条：第二个 task 拿到的 base 是第一条写完后的 hash，不是入队前那个', async () => {
    const state = { hashes: { 'clips/intro.json': 'h0' } };
    const env = envOf(state);
    const seen: string[] = [];

    const first: Task = async () => {
      // 第一条写完，模拟 landClip 把新 hash 写回内存。
      state.hashes['clips/intro.json'] = 'h1';
      return 'first';
    };
    const second: Task = async ({ base }) => {
      seen.push(base ?? '');
      return 'second';
    };

    await Promise.all([
      enqueueWrite(target, 'intro', first, env),
      enqueueWrite(target, 'intro', second, env),
    ]);

    expect(seen).toHaveLength(1);
    expect(seen[0]).toBe('h1');
    expect(seen[0]).not.toBe('h0');
  });
});
