// 一条"命令 + 整份重读"的收口（P0 ②③）。
//
// 收敛前同一段逻辑有三份：`useProtoCreate.create`（建素材）、`usePaintProject.run`（复制/改名/删除）、
// 以及参考图写 `project.json` 的 `commitProject` 路径。三份的差别只在"成功之后选中谁、状态栏说什么"，
// 前面"取工程根 → 发命令 → 判失败 → 整份重读 → 换 store"一字不差。
//
// 为什么必须**整份重读**而不是把回包拼进内存：登记表（`project.json.prototypes`）与素材目录是一起变的，
// 只补一半就是第二个真理（`useProtoCreate` 的老注释写的就是这条）。
import { sceneStore } from '../../scene-store.ts';
import { targetOf } from '../../app/openProject.ts';
import { SceneError, loadScene, postJson } from '../../store/dispatch.ts';

export type CommandOutcome =
  | { readonly ok: true; /** 命令回包里的 `kind`（建/复制/改名有，删除是删掉的那个名）。 */ readonly kind: string | null }
  | { readonly ok: false; readonly error: string };

/**
 * 失败原因的人话：`SceneError.issues` **全带上**。
 *
 * 以前两处各有一套——一处全 join、一处只取第一条（`lastText`），同一个 schema 报 3 个字段，
 * 两个按钮说的话不一样。现在只有这一份。
 */
export function reasonOf(error: unknown): string {
  if (error instanceof SceneError) {
    return error.issues.length === 0
      ? error.message
      : `${error.message}：${error.issues.map((issue) => `${issue.path} ${issue.message}`).join('；')}`;
  }
  return error instanceof Error ? error.message : String(error);
}

/** 发一条命令并整份重读；成功只给 `kind`，失败给人话。调用方负责"选中谁 / 说什么"。 */
export async function sceneCommand(route: string, body: Record<string, unknown>): Promise<CommandOutcome> {
  const state = sceneStore.get();
  if (state.root === null) return { ok: false, error: '还没打开工程：先"新建…"或"打开…"' };
  const target = targetOf(state.root);
  if (target === null) return { ok: false, error: '没配 writer：地址栏要带 ?writer=http://127.0.0.1:5180' };
  try {
    const answer = await postJson(target, route, body);
    const loaded = await loadScene(target);
    sceneStore.set((prev) => ({ ...prev, scene: loaded.scene, hashes: loaded.hashes }));
    return { ok: true, kind: typeof answer.kind === 'string' ? answer.kind : null };
  } catch (error) {
    return { ok: false, error: reasonOf(error) };
  }
}
