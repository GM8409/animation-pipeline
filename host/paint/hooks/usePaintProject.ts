// 绘画台的素材动作：新建 / 复制 / 重命名 / 删除 / 换工程根。
//
// 从 `PaintShell.tsx` 切出来只为把 `usePaintState` 压回 80 行硬线；这里只管
// "做完选中它 / 换根后关掉选择框"，取数与画布仍归 `PaintShell`。
//
// M4-01～03 的命名对齐 draw 的**行为**：draw 的"工程"是一个角色，所以它的
// duplicate/delete/rename project 到这里是**素材**的复制/删除/重命名（目录 + 登记表），
// 不是 `project.json` 那一层。写完一律整份重读 `/scene`：登记表与素材目录必须同源。
import { sceneStore } from '../../scene-store.ts';
import { sceneCommand } from '../ops/paint-command.ts';

interface ProtoMaker {
  readonly create: () => Promise<string | null>;
}

export function usePaintProject(
  protoCreate: ProtoMaker,
  setKind: (kind: string | null) => void,
  setBone: (bone: string | null) => void,
  pickPart: (part: string | null) => void,
  setMode: (mode: 'object') => void,
  setPicker: (picker: 'open' | 'new' | null) => void,
  notify: (text: string) => void,
) {
  /** 换素材后把"骨 / 选中 / 模式"一起归零（与点列表同一套）。 */
  const pick = (kind: string | null): void => {
    setKind(kind);
    setBone(null);
    pickPart(null);
    setMode('object');
  };
  /** 新建素材并选中它；返回新素材 kind（失败 / 取消为 null）。按钮与 PAINTLAB.newProto 共用。 */
  const newProto = (): Promise<string | null> =>
    protoCreate.create().then((made) => {
      if (made !== null) pick(made);
      return made;
    });
  const openProject = (next: string): void => {
    sceneStore.set((prev) => ({ ...prev, root: next }));
    setPicker(null);
  };

  /** 一条素材命令 + 整份重读；返回给人看的一句话（失败也返回）。取数在 `sceneCommand`。 */
  const run = async (route: string, body: Record<string, unknown>, what: string): Promise<{ readonly kind: string | null; readonly text: string }> => {
    const out = await sceneCommand(route, body);
    if (!out.ok) return { kind: null, text: `${what}失败：${out.error}` };
    return { kind: out.kind, text: out.kind === null ? `${what}完成` : `${what}完成：${out.kind}` };
  };

  const duplicateProto = (kind: string | null): void => {
    if (kind === null) return;
    void run('/proto/duplicate', { kind }, '复制素材').then((result) => {
      notify(result.text);
      if (result.kind !== null) pick(result.kind);
    });
  };
  const renameProto = (kind: string | null): void => {
    if (kind === null) return;
    const next = window.prompt(`重命名素材「${kind}」`, kind);
    if (next === null) return;
    const trimmed = next.trim();
    if (trimmed === '' || trimmed === kind) return;
    void run('/proto/rename', { kind, next: trimmed }, '重命名素材').then((result) => {
      notify(result.text);
      if (result.kind !== null) pick(result.kind);
    });
  };
  const deleteProto = (kind: string | null): void => {
    if (kind === null) return;
    if (!window.confirm(`删除素材「${kind}」？它的目录会一起删除（不可撤销）。`)) return;
    void run('/proto/delete', { kind }, '删除素材').then((result) => {
      notify(result.text);
      if (result.kind === null) return;
      const left = sceneStore.get().scene?.prototypes.map((item) => item.kind) ?? [];
      // 按钮只挂在当前选中的素材上，所以删完落到第一份剩下的（一份不剩就是空台面）。
      pick(left[0] ?? null);
    });
  };
  return { newProto, openProject, duplicateProto, renameProto, deleteProto };
}
