// @vitest-environment happy-dom
// 段表的"接上一段"开关：勾上就交一份**现算的名单**（上一段收尾时在场的人），不是让人手打 id。
//
// 这一层的验收点是回调参数：段表只交 `(clipId, entry)`，写盘在 `useCarry`/`commitCarry`，
// 所以这里不碰网络，只看"勾一下交出去的是谁"。
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClipSchema } from '../../contract/schema/index';
import type { Clip } from '../../contract/schema/clip';
import { validate } from '../../contract/validate';
import { SegmentList } from '../../host/app/docks/SegmentList';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const clipOf = (id: string, behaviors: unknown[], entry: string[] = []): Clip => {
  const raw = {
    id,
    duration: 2,
    entry,
    exit: { kind: 'cut' },
    channels: [{ id: 'cam', channel: 'cam', blocks: [{ bid: 'k0', at: 0, rect: { x: -960, y: -540, w: 1920, h: 1080 } }] }],
    behaviors,
  };
  const result = validate(ClipSchema, raw, `clips/${id}.json`);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.data;
};

const walker = clipOf('c1', [
  { bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } },
  { bid: 'b2', id: 'B', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 10, y: 0 } },
]);
const empty = clipOf('c2', []);
const silent = clipOf('c3', []);

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
});

const box = (id: string): HTMLInputElement => {
  const found = document.querySelector<HTMLInputElement>(`[data-testid="carry-${id}"] input`);
  if (found === null) throw new Error(`没有 carry-${id}`);
  return found;
};

const renderList = async (clips: readonly Clip[], calls: [string, readonly string[]][] = []) => {
  await act(async () => {
    root.render(
      <SegmentList
        clips={clips}
        onJump={() => undefined}
        canRemove={clips.length > 1}
        onCarry={(clipId, entry) => calls.push([clipId, entry])}
      />,
    );
  });
  return calls;
};

describe('段表 · 接上一段', () => {
  it('第一段没有开关（没有上一段可接）', async () => {
    await renderList([walker, empty]);
    expect(document.querySelector('[data-testid="carry-c1"]')).toBeNull();
    expect(document.querySelector('[data-testid="carry-c2"]')).not.toBeNull();
  });

  it('勾上：交出去的是上一段收尾时在场的人', async () => {
    const calls = await renderList([walker, empty]);
    await act(async () => {
      box('c2').click();
    });
    expect(calls).toEqual([['c2', ['A', 'B']]]);
  });

  it('取消：交出空名单', async () => {
    const carried = clipOf('c2', [], ['A', 'B']);
    const calls = await renderList([walker, carried]);
    expect(box('c2').checked).toBe(true);
    await act(async () => {
      box('c2').click();
    });
    expect(calls).toEqual([['c2', []]]);
  });

  it('上一段收尾没人：开关变灰（勾了也没得接）', async () => {
    await renderList([silent, empty]);
    expect(box('c2').disabled).toBe(true);
  });

  it('名单只算上一段，不是全片所有人', async () => {
    const first = clipOf('c1', [{ bid: 'b1', id: 'A', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 0, y: 0 } }]);
    const second = clipOf('c2', [], ['A']);
    const third = clipOf('c3', [{ bid: 'b9', id: 'C', action: 'appear', at: 0, dur: 0.4, params: { proto: 'card', x: 1, y: 1 } }]);
    const calls = await renderList([first, second, third]);
    await act(async () => {
      box('c3').click();
    });
    // 第三段接的是第二段（A 从第一段接过来、一直在场），不是"全片所有人"
    expect(calls).toEqual([['c3', ['A']]]);
  });
});