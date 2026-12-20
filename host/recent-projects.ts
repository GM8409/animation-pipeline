// 最近打开过的工程：只有工程选择 modal 的「最近」区读它，写入口唯一是 `saveRoot`。
//
// 存 localStorage（跨会话记得住），最多 8 条；路径按 Windows 口径大小写不敏感去重。
// 隐私模式 / 存储被禁时静默降级成空列表，不影响打开工程。
export interface RecentProject {
  readonly root: string;
  readonly name: string;
  readonly at: number;
}

const KEY = 'anim:recent-projects';
const MAX = 8;

const normalize = (root: string): string => root.replace(/[\\/]+$/, '').toLowerCase();

export function projectNameOf(root: string): string {
  const parts = root.split(/[\\/]+/).filter((part) => part !== '');
  return parts[parts.length - 1] ?? root;
}

export function readRecentProjects(): RecentProject[] {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw == null || raw === '') return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: RecentProject[] = [];
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue;
      const root = (item as { root?: unknown }).root;
      if (typeof root !== 'string' || root.trim() === '') continue;
      const at = (item as { at?: unknown }).at;
      out.push({
        root,
        name: projectNameOf(root),
        at: typeof at === 'number' && Number.isFinite(at) ? at : 0,
      });
      if (out.length >= MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function rememberRecentProject(root: string): void {
  const trimmed = root.trim();
  if (trimmed === '') return;
  const entry: RecentProject = { root: trimmed, name: projectNameOf(trimmed), at: Date.now() };
  const next = [entry, ...readRecentProjects().filter((item) => normalize(item.root) !== normalize(trimmed))].slice(0, MAX);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
  } catch {
    // 记不住不影响本次打开
  }
}