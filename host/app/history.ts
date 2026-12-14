// 撤销栈（客户端的文档快照）——补 writer `.bak` 只有一级的那口气。
//
// writer 的 `/undo` 是"把 .bak 盖回去"，只有一级：按第二次 Ctrl+Z 会拿到同一个状态，
// 人看到的是"撤销坏了"。改 writer 去堆 .bak 链要动磁盘格式；而屏幕上的历史本来就在
// 客户端手里——每次落盘之前那份文档就是"上一版"，存下来即可，撤销时把它当一次普通 `/op` 写回去。
//
// 三条纪律：
//   1. **一次编辑一组**：删骨会写若干 clip + proto，撤销必须整体回，不能只退一半；
//   2. **撤销自己不进栈**：`undoLast` 走 `postDoc` 而不走 commit，所以不会把"撤销"记成新的一步；
//   3. **换工程就清空**：快照里的路径只对那个 root 有意义，混用会把 A 的文档写进 B。
const MAX_STEPS = 30;

export interface Snapshot {
  /** 项目根相对路径（`clips/intro.json` 这种），与 `postDoc` 的 file 同一个口径。 */
  readonly file: string;
  /** 写盘之前那份文档（原样，不深拷贝也不校验——它就是刚从磁盘读来的那份）。 */
  readonly doc: unknown;
}

interface Step {
  readonly root: string;
  readonly items: readonly Snapshot[];
}

let steps: Step[] = [];
/** 打开中的批次：一次编辑写多份时先攒着，最后当**一步**记（撤销一次整体回）。 */
let batch: Snapshot[] | null = null;

/** 开批：`commitDropBone` 这种"一次编辑写若干份"的入口用。 */
export function beginBatch(): void {
  batch = [];
}

/** 关批并记一步。**出错也要调**：已经写下去的那几份同样要能整体回退。 */
export function endBatch(root: string): void {
  const items = batch;
  batch = null;
  if (items !== null && items.length > 0) recordStep(root, items);
}

/** 记一步：写盘**成功之后**调（失败时什么都不该记）。批开着就先攒进批里。 */
export function recordStep(root: string, items: readonly Snapshot[]): void {
  if (items.length === 0) return;
  if (batch !== null) {
    batch.push(...items);
    return;
  }
  const last = steps.at(-1);
  if (last !== undefined && last.root !== root) steps = [];
  steps.push({ root, items });
  while (steps.length > MAX_STEPS) steps.shift();
}

/** 取一步（后进先出）。别的工程的快照一律不算——宁可报"没有可撤销"，也不跨工程回滚。 */
export function takeStep(root: string): readonly Snapshot[] | null {
  const last = steps.at(-1);
  if (last === undefined || last.root !== root) return null;
  steps.pop();
  return last.items;
}

/** 还有几步可撤（坞上显示"可撤 N 步"用；也是测试的读数口）。 */
export const stepDepth = (): number => steps.length;

export const clearHistory = (): void => {
  steps = [];
};
