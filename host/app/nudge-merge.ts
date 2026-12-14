// 方向键连按的撤销合并（2026-12-15）。
//
// 每按一次方向键就是一次写盘，`commitClip` 会记一步撤销。连按 10 次挪 10 像素，
// 撤销栈里就有 10 步，人按一次 Ctrl+Z 只退 1px，会觉得"撤销坏了"。
// 这里按"一串连按 = 一步"处理：400ms 没有新的按键就把这一串关上。
//
// 为什么放在 history 外面而不是给 `recordStep` 加参数：`recordStep` 只该管"记一步"，
// "哪些步算一步"是交互口径，跟着按键走。
import { beginBatch, endBatch } from './history.ts';

/** 连按的间隔阈值：超过它就算新的一串。 */
const MERGE_MS = 400;

let timer: ReturnType<typeof setTimeout> | null = null;
let open = false;

/** 按一次方向键前调：串里第一次开批，之后只把旧计时器往后推。 */
export function noteNudge(root: string): void {
  if (!open) {
    beginBatch();
    open = true;
  }
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    open = false;
    endBatch(root);
  }, MERGE_MS);
}

/** 测试用：立刻收尾（把还在攒的那一串记成一步）。 */
export function flushNudge(root: string): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  if (open) {
    open = false;
    endBatch(root);
  }
}
