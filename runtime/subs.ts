// 字幕的求值与落笔（2026-12-15）
//
// 字幕是 channel 的一条（`channel: 'text'`），**不是实例**：它不参与 `evaluateAt`、没有原型、
// 不写账本。它只跟播放头：某个 `at..at+dur` 区间里，那句文字就画在画面上。
//
// 为什么走屏幕坐标而不是世界坐标：字幕是"片子的话"，不是"场景里的东西"。推镜、视差都
// 不该把字幕吹大或带着跑（同 player 的旧口径）。所以这一层收 `out`（输出尺寸）而不是 cam。
//
// 排版仍走 `text-layout`（换行 / 居中 / 行高），与文字实例同一套——两处各写一份一定会漂。
import type { Raster } from '../contract/types.ts';
import type { TextBlock } from '../contract/schema/channel.ts';
import { layoutText } from './interpreters/text-layout.ts';

/** 缺省字号占输出高度的比例：1080 高 ≈ 59px，与常见字幕条一致。 */
const DEFAULT_SIZE = 0.055;
/** 字幕区宽度占输出宽度的比例：留边，别贴着画面左右。 */
const MAX_W = 0.86;
/** 离底边的距离（占输出高度）。 */
const BOTTOM_GAP = 0.06;
/** 底衬留白（占字号的倍数）。 */
const PAD = 0.35;

const EPS = 1e-9;

/**
 * 此刻要显示的字幕块（按文件顺序 = 渲染顺序，重叠时后面的盖在上面）。
 *
 * 区间取 `[at, at+dur)`：块尾那一刻不算。若两个块首尾相接，交界帧只显示后一块——
 * 否则同一帧会同时亮两句、叠成一坨。
 */
export function subsAt(blocks: readonly TextBlock[], local: number): readonly TextBlock[] {
  return blocks.filter((block) => local >= block.at - EPS && local < block.at + block.dur - EPS);
}

export interface SubsBox {
  readonly w: number;
  readonly h: number;
}

/**
 * 画这一刻的字幕。没有块就什么都不做（不画空底衬）。
 *
 * 画法：先按 `layoutText` 排好行，再给整块文字背后垫一条半透明圆角黑带。
 * 不垫底衬的话，白字落在浅色卡片上直接读不出来——demo 里那张白卡就在字幕区上方。
 */
export function drawSubs(
  raster: Raster,
  blocks: readonly TextBlock[],
  out: SubsBox,
  local: number,
  opts: { readonly alpha?: number } = {},
): void {
  const alpha = opts.alpha ?? 1;
  if (alpha <= 0) return;
  for (const block of subsAt(blocks, local)) {
    if (block.text.trim() === '') continue;
    const fontSize = Math.max(1, out.h * (block.size ?? DEFAULT_SIZE));
    const font = `${fontSize}px sans-serif`;
    const measure = (line: string, size: number): number =>
      raster.measureText?.(line, `${size}px sans-serif`) ?? approxWidth(line, size);
    const maxW = out.w * MAX_W;
    const layout = layoutText({
      text: block.text,
      box: { w: maxW, h: fontSize * 4 },
      fontSize,
      measure,
      align: 'center',
      vertical: 'top',
      wrap: 'box',
      overflow: 'autoHeight',
    });

    const color = block.color ?? '#ffffff';
    const blockH = layout.contentHeight;
    const widest = Math.max(0.0001, ...layout.lines.map((line) => line.width));
    // 竖向锚点：底 / 中 / 顶（整块文字，不是单行）。
    const top = block.place === 'top'
      ? out.h * BOTTOM_GAP
      : block.place === 'middle'
        ? (out.h - blockH) / 2
        : out.h - out.h * BOTTOM_GAP - blockH;

    // 底衬：整块文字一个圆角条，宽度按最宽那行 + 两侧留白（最短也要能包住一行字）。
    raster.save();
    raster.alpha(alpha);
    const padX = fontSize * PAD * 2;
    const padY = fontSize * PAD;
    raster.rect(out.w / 2 - widest / 2 - padX, top - padY, widest + padX * 2, blockH + padY * 2, 'rgba(0,0,0,0.55)', fontSize * 0.25);
    for (const line of layout.lines) {
      // `raster.text` 的 y 是字母中线：行盒顶 + 半行高。
      raster.text(line.text, out.w / 2, top + line.y + layout.lineHeight / 2, { align: 'center', font, color });
    }
    raster.restore();
  }
}

/** 没有 `measureText` 的记录器/离屏环境：宽字符 1em、窄字符 0.5em（与 fig-paint 同一口径）。 */
function approxWidth(text: string, fontSize: number): number {
  let sum = 0;
  for (const ch of Array.from(text)) {
    const code = ch.codePointAt(0) ?? 0;
    const wide = (code >= 0x2e80 && code <= 0x9fff) || (code >= 0xff00 && code <= 0xffef);
    sum += wide ? fontSize : fontSize * 0.5;
  }
  return sum;
}