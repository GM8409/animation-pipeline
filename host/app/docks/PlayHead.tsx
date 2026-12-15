// 播放头那条竖线（从 `TimelineDock` 抽出来的，2026-12-15：坞函数 87 行顶破 80 硬线）。
//
// 抽它而不是别处，因为它是坞里**唯一一个不进 store 的东西**：播放中每帧只改 DOM 的 `left`，
// 走 store 的话整棵树每帧重渲染（60 帧/秒的 React 渲染比画布本身贵得多）。
// 这套"时钟 → DOM"的旁路留着 `live-t.ts` 一个入口，坞那边就不用再管它。
import { useEffect, useRef } from 'react';
import { onLiveT } from '../live-t.ts';

export interface PlayHeadProps {
  /** 段内时刻（静态位置：不播的时候就是它）。 */
  readonly local: number;
  readonly pxPerSec: number;
  /** 这一段在全片里的起点：`live-t` 给的是全片时刻，减掉它才是段内位置。 */
  readonly clipStart: number;
  readonly duration: number;
}

export function PlayHead({ local, pxPerSec, clipStart, duration }: PlayHeadProps) {
  const headRef = useRef<HTMLDivElement | null>(null);
  useEffect(
    () =>
      onLiveT((live) => {
        const el = headRef.current;
        if (el === null) return;
        // 走出这一段就停在段尾：坞显示的是"当前段"，线不该跑到下一段的像素坐标上。
        const localNow = Math.min(Math.max(live - clipStart, 0), duration);
        el.style.left = `${localNow * pxPerSec}px`;
        el.dataset.at = String(localNow);
      }),
    [clipStart, duration, pxPerSec],
  );
  return (
    <div
      ref={headRef}
      data-testid="playhead"
      data-at={local}
      style={{ position: 'absolute', left: local * pxPerSec, top: 0, bottom: 0, width: 1, background: 'var(--danger)', pointerEvents: 'none' }}
    >
      {/* 顶部 9×6 把手：播放头的抓手，静态时也看得见 */}
      <span
        style={{
          position: 'absolute',
          top: 0,
          left: -4,
          width: 9,
          height: 6,
          borderRadius: 2,
          background: 'var(--danger)',
        }}
      />
    </div>
  );
}