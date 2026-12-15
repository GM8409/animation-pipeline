// 行为块长什么样（从 `BehaviorTrack` 抽出来的，2026-12-15：加了底色之后组件顶破 80 行硬线）。
//
// 抽出来还有别的好处：摄像区复用行为轨时不用再抄一份配色，块的样子只在这里定义一次。
import type { CSSProperties } from 'react';

/** 块高：18 时鼠标得瞄着，手测拖动会"抓空"；22 起来刚好按住不误点轨道空白。 */
export const BLOCK_H = 22;

/** 按动作给块上色：一眼分出"哪一段在动、哪一段在打字"。 */
const TINT: Readonly<Record<string, string>> = {
  appear: '#3b3b4b',
  move: '#2b4468',
  morph: '#4a3b68',
  type: '#3d5340',
  emphasize: '#5a4a2f',
  /** 字幕块：青灰，与"在动的实例"那一族区分开（它不是实例）。 */
  text: '#2c4a4a',
};

/**
 * 一个块的内联样式。
 *
 * 一定要有底色：只画文字时整条轨道像散落的标签，人看不出块从哪到哪、也不敢按下去拖。
 */
export function blockStyle(at: number, dur: number, pxPerSec: number, action: string, selected: boolean, lane = 0): CSSProperties {
  return {
    position: 'absolute',
    left: at * pxPerSec,
    top: lane * BLOCK_H,
    width: dur * pxPerSec,
    height: BLOCK_H,
    cursor: 'grab',
    background: TINT[action] ?? '#33333f',
    borderRadius: 6,
    color: '#e6e6ef',
    fontSize: 11,
    lineHeight: `${BLOCK_H}px`,
    paddingLeft: 5,
    boxSizing: 'border-box',
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    outline: selected ? '2px solid var(--accent)' : '1px solid var(--line-strong)',
    outlineOffset: 1,
    userSelect: 'none',
  };
}
