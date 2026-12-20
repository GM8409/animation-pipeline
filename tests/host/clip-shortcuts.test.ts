// 剪辑区快捷键纯判定：输入框让路、重复键保护、Space 按住/松手与修饰键语义。
import { describe, expect, it } from 'vitest';
import {
  isDeleteKey,
  isTextEntryTarget,
  keyDownDecisionOf,
  spaceKeyUpActionOf,
} from '../../host/clip/clip-shortcuts.ts';
import type { ShortcutKeyEvent } from '../../host/clip/clip-shortcuts.ts';

const base: ShortcutKeyEvent = {
  key: '',
  code: '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  repeat: false,
};

function key(partial: Partial<ShortcutKeyEvent>): ShortcutKeyEvent {
  return { ...base, ...partial };
}

describe('isTextEntryTarget', () => {
  const fake = (tagName: string, props: Record<string, unknown> = {}) =>
    ({ tagName, isContentEditable: false, ...props }) as unknown as EventTarget;

  it('文本类输入框 / textarea / select / contentEditable 让路', () => {
    expect(isTextEntryTarget(null)).toBe(false);
    expect(isTextEntryTarget(fake('DIV'))).toBe(false);
    expect(isTextEntryTarget(fake('DIV', { isContentEditable: true }))).toBe(true);
    expect(isTextEntryTarget(fake('TEXTAREA'))).toBe(true);
    expect(isTextEntryTarget(fake('SELECT'))).toBe(true);
    expect(isTextEntryTarget(fake('INPUT', { type: 'text' }))).toBe(true);
    expect(isTextEntryTarget(fake('INPUT', { type: 'number' }))).toBe(true);
  });

  it('复选框 / 单选 / 按钮 / 滑杆这类非文本控件不让路', () => {
    for (const type of ['checkbox', 'radio', 'button', 'range']) {
      expect(isTextEntryTarget(fake('INPUT', { type }))).toBe(false);
    }
  });
});

describe('isDeleteKey', () => {
  it('识别 Delete / Backspace 的 key 或 code', () => {
    expect(isDeleteKey({ key: 'Delete', code: 'Delete' })).toBe(true);
    expect(isDeleteKey({ key: 'Backspace', code: 'Backspace' })).toBe(true);
    expect(isDeleteKey({ key: '', code: 'Backspace' })).toBe(true);
    expect(isDeleteKey({ key: 'd', code: 'KeyD' })).toBe(false);
  });
});

describe('keyDownDecisionOf', () => {
  it('Delete / Backspace 非输入框触发删除并阻止默认；repeat 只阻止默认不触发', () => {
    expect(keyDownDecisionOf(key({ key: 'Delete', code: 'Delete' }), false)).toEqual({
      command: 'delete',
      preventDefault: true,
    });
    expect(keyDownDecisionOf(key({ key: 'Backspace', code: 'Backspace', repeat: true }), false)).toEqual({
      command: 'none',
      preventDefault: true,
    });
  });

  it('文本输入框里让路：Delete 不阻止默认也不删', () => {
    expect(keyDownDecisionOf(key({ key: 'Backspace', code: 'Backspace' }), true)).toEqual({
      command: 'none',
      preventDefault: false,
    });
  });

  it('Ctrl+Space 逐拍（repeat 保护）；Ctrl+Z / Ctrl+0 不做 repeat 保护', () => {
    expect(keyDownDecisionOf(key({ code: 'Space', ctrlKey: true }), false)).toEqual({
      command: 'step',
      preventDefault: true,
    });
    expect(keyDownDecisionOf(key({ code: 'Space', ctrlKey: true, repeat: true }), false)).toEqual({
      command: 'none',
      preventDefault: true,
    });
    expect(keyDownDecisionOf(key({ key: 'z', code: 'KeyZ', ctrlKey: true, repeat: true }), false)).toEqual({
      command: 'undo',
      preventDefault: true,
    });
    expect(keyDownDecisionOf(key({ key: '0', code: 'Digit0', metaKey: true }), false)).toEqual({
      command: 'frame',
      preventDefault: true,
    });
  });

  it('Space 按下进入按住平移；repeat 只阻止默认', () => {
    expect(keyDownDecisionOf(key({ code: 'Space' }), false)).toEqual({ command: 'space-down', preventDefault: true });
    expect(keyDownDecisionOf(key({ code: 'Space', repeat: true }), false)).toEqual({
      command: 'none',
      preventDefault: true,
    });
  });

  it('F 聚焦选中实例（无选中走适配画幅）；Alt+F 不抢', () => {
    expect(keyDownDecisionOf(key({ key: 'f', code: 'KeyF' }), false)).toEqual({
      command: 'focus-selected',
      preventDefault: true,
    });
    expect(keyDownDecisionOf(key({ key: 'F', code: 'KeyF', altKey: true }), false)).toEqual({
      command: 'none',
      preventDefault: false,
    });
  });

  it('未识别按键不阻止默认', () => {
    expect(keyDownDecisionOf(key({ key: 'a', code: 'KeyA' }), false)).toEqual({
      command: 'none',
      preventDefault: false,
    });
  });
});

describe('spaceKeyUpActionOf', () => {
  it('非 Space 或没按住过 → ignore', () => {
    expect(spaceKeyUpActionOf({ code: 'Enter', spaceDown: true, textEntry: false, spacePanned: false })).toBe('ignore');
    expect(spaceKeyUpActionOf({ code: 'Space', spaceDown: false, textEntry: false, spacePanned: false })).toBe('ignore');
  });

  it('松手未拖动 → 切换播放/暂停', () => {
    expect(spaceKeyUpActionOf({ code: 'Space', spaceDown: true, textEntry: false, spacePanned: false })).toBe('toggle');
  });

  it('拖动过画布或松手时焦点在输入框 → 只复位不复位播放', () => {
    expect(spaceKeyUpActionOf({ code: 'Space', spaceDown: true, textEntry: false, spacePanned: true })).toBe('release');
    expect(spaceKeyUpActionOf({ code: 'Space', spaceDown: true, textEntry: true, spacePanned: false })).toBe('release');
  });
});