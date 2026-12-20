// 全片各段的时间跨度（累计起点 / 总时长）：主轴总览与全局时间轨共用一份纯计算。
import type { CoreTransition } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';

/** 算跨度只需要每段的时长与入口转场（`ClipMeta` 结构兼容）。 */
export interface ClipSpanMeta {
  readonly duration: number;
  readonly transitionIn?: CoreTransition;
}

export interface ClipSpan {
  readonly file: string;
  readonly clipId: string;
  readonly start: number;
  readonly duration: number;
  readonly transition: CoreTransition | undefined;
}

export interface ClipSpans {
  readonly spans: readonly ClipSpan[];
  /** 各段起点（与 project.clips 同序），总览块 / 跳转按索引取。 */
  readonly starts: readonly number[];
  readonly total: number;
}

/** 按 project.clips 顺序累计各段起点与全片总时长；meta 缺项（加载中）按 0 秒算。 */
export function clipSpansOf(project: Project, meta: Readonly<Record<string, ClipSpanMeta>>): ClipSpans {
  const spans: ClipSpan[] = [];
  let total = 0;
  for (const entry of project.clips) {
    const info = meta[entry.file];
    const duration = info?.duration ?? 0;
    spans.push({ file: entry.file, clipId: entry.clip, start: total, duration, transition: info?.transitionIn });
    total += duration;
  }
  return { spans, starts: spans.map((span) => span.start), total };
}