// @vitest-environment happy-dom
// M0-02 · 编辑会话栈的纯逻辑：一步一压、深度封顶、重做在产生新改动时清空。
//
// 抄 draw `history.js` 的 `d.undo` / `d.redo` 语义（`test_edit_session.py:357-583`）。
import { describe, expect, it } from 'vitest';
import { UNDO_MAX, isDirty, newDraft, pushStep, replaceStep, stepBack, stepForward } from '../../host/paint/ops/paint-draft-stack.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';

/** 只为测栈：原型内容拿 `kind` 当标签，别的字段一概不填。 */
const proto = (tag: string) => ({ kind: tag }) as unknown as Prototype;
const tagOf = (value: Prototype) => (value as unknown as { kind: string }).kind;

describe('编辑会话栈', () => {
  it('进编辑是干净的；落一步就脏，退回来又干净', () => {
    const base = proto('base');
    let draft = newDraft(base);
    expect(isDirty(draft)).toBe(false);
    draft = pushStep(draft, proto('a'));
    expect(isDirty(draft)).toBe(true);
    const back = stepBack(draft)!;
    expect(back.proto).toBe(base);
    expect(isDirty(back)).toBe(false);
  });

  it('多次退：逐步回到上一步，退到底返回 null', () => {
    let draft = newDraft(proto('base'));
    draft = pushStep(draft, proto('a'));
    draft = pushStep(draft, proto('b'));
    draft = stepBack(draft)!;
    expect(tagOf(draft.proto)).toBe('a');
    draft = stepBack(draft)!;
    expect(tagOf(draft.proto)).toBe('base');
    expect(stepBack(draft)).toBeNull();
  });

  it('重做往前一步，再退可以反复；新改动静默清空重做', () => {
    let draft = newDraft(proto('base'));
    draft = pushStep(draft, proto('a'));
    draft = stepBack(draft)!;
    draft = stepForward(draft)!;
    expect(tagOf(draft.proto)).toBe('a');
    draft = stepBack(draft)!;
    draft = pushStep(draft, proto('c'));
    expect(draft.redo).toEqual([]);
    expect(stepForward(draft)).toBeNull();
  });

  it('同会话替换栈顶：拖滑块十版只算一步，撤销直接回 base', () => {
    let draft = newDraft(proto('base'));
    draft = pushStep(draft, proto('f1'));
    for (let i = 2; i <= 10; i += 1) draft = replaceStep(draft, proto('f' + i));
    expect(draft.undo.length).toBe(1);
    expect(tagOf(draft.proto)).toBe('f10');
    draft = stepBack(draft)!;
    expect(tagOf(draft.proto)).toBe('base');
  });

  it('替换栈顶会清掉重做（和落新一步同口径）', () => {
    let draft = newDraft(proto('base'));
    draft = pushStep(draft, proto('a'));
    draft = stepBack(draft)!;
    draft = replaceStep(draft, proto('a2'));
    expect(stepForward(draft)).toBeNull();
  });

  it('栈深封顶：超过 UNDO_MAX 只保留最近几步', () => {
    let draft = newDraft(proto('p0'));
    for (let i = 1; i <= UNDO_MAX + 10; i += 1) draft = pushStep(draft, proto(`p${i}`));
    expect(draft.undo.length).toBe(UNDO_MAX);
    expect(tagOf(draft.undo[0]!)).toBe('p10');
  });
});

