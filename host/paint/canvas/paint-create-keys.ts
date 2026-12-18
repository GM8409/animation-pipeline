// 创建会话的键盘：回车收尾、Esc 取消、坞上「完成 / 取消」的加一计数、换工具清空草稿。
//
// 单独一件是为了让 `usePaintCreate` 只剩"指针三段 + 落件"；四条监听都只挂一次，
// 依赖数组与原实现逐字一致（`finish` / `cancel` 是每次渲染的新闭包，靠外层这几个值兜住）。
import { useEffect } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { CreateOptions, PaintCreateTool } from '../ops/paint-create.ts';

interface CreateKeysOptions {
  readonly proto: Extract<Prototype, { engine: 'fig' }>;
  readonly bone: string | null;
  readonly createTool: PaintCreateTool | null;
  readonly createOpts: CreateOptions;
  readonly finishKey: number;
  readonly cancelKey: number;
  readonly finish: () => void;
  readonly cancel: () => void;
  /** 回退最后一个待定点；true = 已消费，避免再触发全局撤销。 */
  readonly onBackspace: () => boolean;
}

export function useCreateKeys(options: CreateKeysOptions): void {
  const { proto, bone, createTool, createOpts, finishKey, cancelKey, finish, cancel, onBackspace } = options;

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (createTool !== 'bone' && createTool !== 'line' && createTool !== 'poly') return;
      const target = event.target as HTMLElement | null;
      if (target !== null && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.key === 'Backspace' || (event.ctrlKey && event.key.toLowerCase() === 'z')) {
        if (onBackspace()) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        finish();
      } else if (event.key === 'Escape') {
        cancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // `finish` / `cancel` / `onBackspace` 每次渲染都是新闭包；重挂监听只会丢一次按键，不必进依赖。
  }, [createTool, bone, proto, createOpts]);

  useEffect(() => {
    if (finishKey > 0) finish();
  }, [finishKey]);

  useEffect(() => {
    if (cancelKey > 0) cancel();
  }, [cancelKey]);

  // 换工具 = 丢掉半截草稿；`cancel` 本来就做这三件事（清两个 ref、复位待定链、重画）。
  useEffect(() => {
    cancel();
  }, [createTool]);
}
