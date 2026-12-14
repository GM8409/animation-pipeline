// 时间轴"跟着播放头走"的两条：seek 之后、以及播放当中。
//
// 单拎出来的理由只有尺寸（坞已经是 80 行线边上的常客），但这两条本身也确实是同一件事：
// 一个把静态的播放头拉回视野，一个沿 `live-t` 旁路跟（播放中 React 不重渲染，只能挂在这条旁路上）。
// 长段（px 夹到下限 60）一屏只装 16s，没有这两条，跳到 18s 或播过 16s 时线都在屏幕外。
import { useEffect } from 'react';
import type { RefObject } from 'react';
import { keepInView } from './timeline-geometry.ts';
import { onLiveT } from '../live-t.ts';

export interface TrackFollowArgs {
  readonly boxRef: RefObject<HTMLElement | null>;
  /** 段内时刻（静态位置）。 */
  readonly local: number;
  readonly px: number;
  /** 这一段在全片里的起点：`live-t` 给的是全片时刻。 */
  readonly clipStart: number;
  readonly duration: number;
}

export function useTrackFollow({ boxRef, local, px, clipStart, duration }: TrackFollowArgs): void {
  const localX = local * px;
  useEffect(() => {
    keepInView(boxRef.current, localX);
  }, [boxRef, localX]);

  useEffect(
    () =>
      onLiveT((live) => {
        const localNow = Math.min(Math.max(live - clipStart, 0), duration);
        keepInView(boxRef.current, localNow * px);
      }),
    [boxRef, clipStart, duration, px],
  );
}