// 剪辑区片段搜索核心（纯函数）：左栏搜索框与 CLIPLAB.searchClips / openClip 共用这一份。
//
// 口径（2026-12-20 用户要求「按字符匹配」）：
//   - 大小写不敏感的连续字符子串匹配（trim 首尾空白；query 为空 = 全部片段、原顺序）；
//   - 搜索范围：project.clips[].clip（片段显示名）→ clip.id（片段文档 id）→
//     每个实例的 id → 实例原型 kind（proto）→ 实例文字内容 text.content（含字幕 / LaTeX 原文）；
//   - 不依赖当前打开片段：传入全部 clip 文档（useClipFilm 的全片读取缓存 / CLIPLAB 同一索引）；
//     clip 文档尚未读到时至少还能按片段名 / 片段 id 命中，读到后实例名与文本自动进入索引；
//   - 排序：按命中来源加权（片段名 > 片段 id > 实例 id > 原型 > 文本；从头命中 / 完全相等加分），
//     同分保持 project.clips 顺序；返回全部命中，不在核心截断（折叠 / 显示更多由 UI 决定）。
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';

export type ClipEntry = Project['clips'][number];

export type ClipSearchMatchKind = 'clip' | 'clipId' | 'instance' | 'proto' | 'text';

export interface ClipSearchMatch {
  readonly kind: ClipSearchMatchKind;
  /** 命中的原始字符串（text 为完整 content；UI 只展示命中附近的摘要）。 */
  readonly value: string;
  /** 实例级命中（instance / proto / text）对应的实例 id；片段级命中为 undefined。 */
  readonly instanceId?: string;
}

export interface ClipSearchResult {
  /** 在 project.clips 里的下标（0 起；与主轴 / 成片顺序一致）。 */
  readonly index: number;
  readonly file: string;
  /** project.clips[].clip 显示名。 */
  readonly clip: string;
  /** 片段文档里的 clip.id；文档尚未加载时回落为显示名。 */
  readonly clipId: string;
  readonly matches: readonly ClipSearchMatch[];
}

/** 左栏片段清单默认折叠后显示的条数（「显示更多」展开全部）。 */
export const CLIP_LIST_COLLAPSED_COUNT = 8;

export const CLIP_SEARCH_MATCH_LABEL: Readonly<Record<ClipSearchMatchKind, string>> = {
  clip: '片段名',
  clipId: '片段 id',
  instance: '实例',
  proto: '原型',
  text: '文本',
};

const KIND_TIER: Readonly<Record<ClipSearchMatchKind, number>> = {
  clip: 5,
  clipId: 4,
  instance: 3,
  proto: 2,
  text: 1,
};

const normalizeQuery = (query: string): string => query.trim().toLowerCase();

/**
 * 在给定片段表与 clip 文档缓存里按字符检索片段。
 * `query` 为空返回全部片段（matches=[]，保持 project 顺序）；`docs[file]` 缺省时只匹配片段名 / id。
 */
export function searchClips(
  query: string,
  entries: readonly ClipEntry[],
  docs: Readonly<Record<string, ClipCore>>,
): readonly ClipSearchResult[] {
  const needle = normalizeQuery(query);
  if (needle === '') {
    return entries.map((entry, index) => ({
      index,
      file: entry.file,
      clip: entry.clip,
      clipId: docs[entry.file]?.id ?? entry.clip,
      matches: [],
    }));
  }
  const ranked: { readonly result: ClipSearchResult; readonly score: number }[] = [];
  entries.forEach((entry, index) => {
    const doc = docs[entry.file];
    const clipId = doc?.id ?? entry.clip;
    const matches: ClipSearchMatch[] = [];
    let best = 0;
    const check = (kind: ClipSearchMatchKind, value: string, instanceId?: string): void => {
      if (value === '') return;
      const hay = value.toLowerCase();
      const at = hay.indexOf(needle);
      if (at < 0) return;
      matches.push(instanceId === undefined ? { kind, value } : { kind, value, instanceId });
      // 主排序按最好的命中来源分档（片段名 > 片段 id > 实例 id > 原型 > 文本），同档再看是否从头 / 完全命中；
      // 多字段命中只做小分 tie-breaker，不让低档来源叠加反超高档来源。
      const weight = KIND_TIER[kind] * 1000 + (at === 0 ? 200 : 0) + (hay.length === needle.length ? 100 : 0);
      if (weight > best) best = weight;
    };
    check('clip', entry.clip);
    if (clipId !== entry.clip) check('clipId', clipId);
    if (doc !== undefined) {
      for (const instance of doc.instances) {
        check('instance', instance.id, instance.id);
        if (instance.proto !== '') check('proto', instance.proto, instance.id);
        if (instance.text !== undefined) check('text', instance.text.content, instance.id);
      }
    }
    if (matches.length > 0) {
      const score = best + Math.min(matches.length - 1, 3);
      ranked.push({
        result: { index, file: entry.file, clip: entry.clip, clipId, matches },
        score,
      });
    }
  });
  ranked.sort((a, b) => b.score - a.score || a.result.index - b.result.index);
  return ranked.map((item) => item.result);
}

/** 多字符折成单行（摘要用）。 */
const foldSpace = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** 命中附近摘要：文本很长时只截命中前后一段并加省略号（先折成单行）。 */
export function clipMatchSnippet(match: ClipSearchMatch, query: string, radius = 14): string {
  const text = foldSpace(match.value);
  const needle = normalizeQuery(query);
  if (needle === '' || text.length <= radius * 2 + needle.length) return text;
  const at = text.toLowerCase().indexOf(needle);
  if (at < 0) return text;
  const start = Math.max(0, at - radius);
  const end = Math.min(text.length, at + needle.length + radius);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

export interface ClipMatchSegment {
  readonly text: string;
  readonly hit: boolean;
}

/** 把文本按 query 切成普通 / 命中片段（大小写不敏感；空 query 返回整段普通文本）；供 UI 高亮。 */
export function splitClipMatch(text: string, query: string): readonly ClipMatchSegment[] {
  const needle = normalizeQuery(query);
  if (needle === '' || text === '') return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const out: ClipMatchSegment[] = [];
  let pos = 0;
  while (pos < text.length) {
    const at = lower.indexOf(needle, pos);
    if (at < 0) {
      out.push({ text: text.slice(pos), hit: false });
      break;
    }
    if (at > pos) out.push({ text: text.slice(pos, at), hit: false });
    out.push({ text: text.slice(at, at + needle.length), hit: true });
    pos = at + needle.length;
  }
  return out.length === 0 ? [{ text, hit: false }] : out;
}

/** 一行搜索命中上下文：优先实例 / 原型 / 文本，其次片段文档 id；只有片段名命中时返回 null。 */
export function clipSearchContextOf(result: ClipSearchResult): ClipSearchMatch | null {
  const contextual = result.matches.find(
    (match) => match.kind === 'instance' || match.kind === 'proto' || match.kind === 'text',
  );
  return contextual ?? result.matches.find((match) => match.kind === 'clipId') ?? null;
}