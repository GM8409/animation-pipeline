// 加段 / 删段的**纯逻辑**（不碰磁盘、不碰 store）。
//
// 段就是 `clips/<id>.json` 一份文档 + `project.json` 里的一条登记（arch-2 E12.2 单片多段）。
// 两处必须一起变：只写文件不登记 = 文件在磁盘上但播不到；只登记不写文件 = `/scene` 直接读不到，
// 整个工程打不开（`readProject` 会抛）。所以"加一段"是两个写，顺序固定：**先落文件、再登记**。
//
// 新段的默认值刻意贫瘠：空 behaviors、一个满画幅取景块、`cut` 出口。它不是"模板"，
// 是"能播的空段"——先有段，再往里放东西。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Project } from '../../contract/schema/project.ts';

/** 新段默认多长。3s 是老 demo 里 intro / body 的长度，手测时"加一段"= "加一个差不多的段"。 */
export const NEW_SEGMENT_DURATION = 3;

/** 一段都没有时不能删（`clips: []` 仍合法，但播不出任何东西，等于把工程弄坏）。 */
export const MIN_SEGMENTS = 1;

const SEGMENT_ID = /^seg(\d+)$/;

/** 新段 id：`seg1` / `seg2`…取已有 seg 号最大值 +1，再避开撞名。 */
export function nextSegmentId(clips: readonly Clip[]): string {
  const taken = new Set(clips.map((clip) => clip.id));
  let max = 0;
  for (const id of taken) {
    const hit = SEGMENT_ID.exec(id);
    if (hit !== null) max = Math.max(max, Number(hit[1]));
  }
  let n = max + 1;
  while (taken.has(`seg${n}`)) n += 1;
  return `seg${n}`;
}

/** 段 id → 文件（与 `schemaForFile` 认的 `clips/*.json` 同一口径）。 */
export const segmentFile = (id: string): string => `clips/${id}.json`;

/**
 * 一个能播的空段。
 *
 * 取景块给满画幅：`output` 是世界像素，所以中心在原点、宽高就是出画尺寸——
 * 新建段立刻就是"全景"，人不会一进来看到一块黑。入口写 `cut` 而非 `fade`：
 * 新段接在哪还没定，淡入淡出是接缝的语义，不该替人先选。
 */
export function makeSegment(id: string, output: { readonly w: number; readonly h: number }, duration = NEW_SEGMENT_DURATION): Clip {
  return {
    id,
    duration,
    entry: [],
    exit: { kind: 'cut' },
    channels: [
      {
        id: 'cam',
        channel: 'cam',
        blocks: [{ bid: 'k0', at: 0, rect: { x: -output.w / 2, y: -output.h / 2, w: output.w, h: output.h } }],
      },
    ],
    behaviors: [],
  };
}

/** 登记到 `clips` 末尾（顺序即播放顺序，新段接在最后）。 */
export function appendSegment(project: Project, id: string): Project {
  return { ...project, clips: [...project.clips, { clip: id, file: segmentFile(id) }] };
}

/**
 * 从登记表里摘掉一段。**只摘登记，不删文件**：删文件没有回退路径
 * （撤销栈只写文档，不认"把文件重新变出来"），摘登记之后那个文件就是孤儿，
 * 谁也读不到它，重名再加一段会被覆盖——代价是一个没人看的 json。
 *
 * 少于 `MIN_SEGMENTS` 时抛：这是**调用方**该提前挡的（按钮该灰），
 * 抛错误只是"别让工程变成放不出来的样子"的最后一道。
 */
export function dropSegment(project: Project, id: string): Project {
  const rest = project.clips.filter((entry) => entry.clip !== id);
  if (rest.length === project.clips.length) throw new Error(`没有这一段：${id}`);
  if (rest.length < MIN_SEGMENTS) throw new Error('至少得留一段：再删就没有片子了');
  return { ...project, clips: rest };
}

/** 某一段在全片里的起点（秒）：前面各段时长累加。段不在表里返回 0。 */
export function startOf(clips: readonly Clip[], id: string): number {
  let start = 0;
  for (const clip of clips) {
    if (clip.id === id) return start;
    start += clip.duration;
  }
  return 0;
}