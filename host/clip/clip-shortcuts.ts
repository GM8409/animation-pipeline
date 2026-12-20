// 剪辑区全局快捷键判定纯函数：输入框让路、重复键保护与 Space 按住平移/松手播放的状态规则。
export interface ShortcutKeyEvent {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly repeat: boolean;
}

export type KeyDownCommand = 'none' | 'delete' | 'step' | 'space-down' | 'undo' | 'frame' | 'focus-selected';

export interface KeyDownDecision {
  readonly command: KeyDownCommand;
  readonly preventDefault: boolean;
}

/** 正在往文本/数字控件里输入时，Delete/Backspace 归输入框自己；复选框这类非文本控件不拦。 */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (element === null) return false;
  if (element.isContentEditable) return true;
  const tag = element.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (element as HTMLInputElement).type;
  return type !== 'checkbox' && type !== 'radio' && type !== 'button' && type !== 'range';
}

export function isDeleteKey(event: { readonly key: string; readonly code: string }): boolean {
  return event.key === 'Delete' || event.key === 'Backspace' || event.code === 'Delete' || event.code === 'Backspace';
}

/**
 * 一次 keydown 的动作判定（保留旧监听里的 preventDefault 时机）：
 * - 文本输入框里除 Space 松手外的快捷键全部让路；
 * - Delete / Space / Ctrl+Space 的自动重复只 preventDefault、不执行动作；
 * - Ctrl+Z / Ctrl+0 / F 不做 repeat 保护（旧行为）。
 */
export function keyDownDecisionOf(event: ShortcutKeyEvent, textEntry: boolean): KeyDownDecision {
  const mod = event.ctrlKey || event.metaKey;
  if (!mod && !event.altKey && !textEntry && isDeleteKey(event)) {
    return { command: event.repeat ? 'none' : 'delete', preventDefault: true };
  }
  if (textEntry) return { command: 'none', preventDefault: false };
  if (mod && event.code === 'Space') {
    return { command: event.repeat ? 'none' : 'step', preventDefault: true };
  }
  if (event.code === 'Space') {
    return { command: event.repeat ? 'none' : 'space-down', preventDefault: true };
  }
  if (mod && event.key.toLowerCase() === 'z') return { command: 'undo', preventDefault: true };
  if (mod && event.key === '0') return { command: 'frame', preventDefault: true };
  if (!mod && !event.altKey && (event.key === 'f' || event.key === 'F')) {
    return { command: 'focus-selected', preventDefault: true };
  }
  return { command: 'none', preventDefault: false };
}

export type SpaceKeyUpAction = 'ignore' | 'release' | 'toggle';

export interface SpaceKeyUpInput {
  readonly code: string;
  readonly spaceDown: boolean;
  readonly textEntry: boolean;
  readonly spacePanned: boolean;
}

/** Space 松手：未按住过 → ignore；输入框内或已拖动画布 → 只复位不切播放；否则切换播放/暂停。 */
export function spaceKeyUpActionOf(input: SpaceKeyUpInput): SpaceKeyUpAction {
  const { code, spaceDown, textEntry, spacePanned } = input;
  if (code !== 'Space' || !spaceDown) return 'ignore';
  if (textEntry || spacePanned) return 'release';
  return 'toggle';
}