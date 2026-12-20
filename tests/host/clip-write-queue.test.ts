// 写盘串行队列：任务按提交顺序逐个执行；前一个失败不阻塞后续任务。
import { describe, expect, it } from 'vitest';
import { enqueueSerial } from '../../host/clip/clip-write-queue.ts';

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe('enqueueSerial', () => {
  it('任务严格按排队顺序串行执行（前一个完成前不启动下一个）', async () => {
    const queue = { current: Promise.resolve() };
    const first = deferred<string>();
    const order: string[] = [];
    const p1 = enqueueSerial(queue, async () => {
      order.push('start-1');
      const value = await first.promise;
      order.push('end-1');
      return value;
    });
    const p2 = enqueueSerial(queue, async () => {
      order.push('start-2');
      return 'two';
    });
    await Promise.resolve();
    expect(order).toEqual(['start-1']);
    first.resolve('one');
    expect(await p1).toBe('one');
    expect(await p2).toBe('two');
    expect(order).toEqual(['start-1', 'end-1', 'start-2']);
  });

  it('前一个任务失败后，后面的任务仍会执行且返回自己的结果', async () => {
    const queue = { current: Promise.resolve() };
    const failed = enqueueSerial(queue, async () => {
      throw new Error('boom');
    });
    const next = enqueueSerial(queue, async () => 'ok');
    await expect(failed).rejects.toThrow('boom');
    expect(await next).toBe('ok');
  });
});