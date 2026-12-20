// 片段搜索核心（左栏搜索框与 CLIPLAB.searchClips 共用）：字符子串匹配各字段、相关度排序、摘要与高亮。
import { describe, expect, it } from 'vitest';
import { ClipCoreSchema } from '../../contract/schema/clip-core.ts';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import {
  CLIP_LIST_COLLAPSED_COUNT,
  clipMatchSnippet,
  clipSearchContextOf,
  searchClips,
  splitClipMatch,
} from '../../host/clip/clip-search.ts';
import type { ClipEntry } from '../../host/clip/clip-search.ts';

const textInstance = (id: string, content: string, extra: Record<string, unknown> = {}) => ({
  id,
  proto: '',
  text: {
    content,
    fontSize: 24,
    color: '#ffffff',
    weight: 'normal',
    lineHeight: 1.2,
    align: 'left',
    vertical: 'top',
    width: 300,
    minHeight: 40,
    ...extra,
  },
  existence: { at: 0, dur: 3 },
  placement: { x: 100, y: 100, rot: 0, scale: 1 },
});

const protoInstance = (id: string, proto: string) => ({
  id,
  proto,
  existence: { at: 0, dur: 3 },
  placement: { x: 100, y: 100, rot: 0, scale: 1 },
});

const clipOf = (id: string, instances: unknown[]): ClipCore =>
  ClipCoreSchema.parse({ id, duration: 3, exit: { kind: 'cut' }, instances });

const entryOf = (clip: string, file?: string): ClipEntry => ({ clip, file: file ?? `clips/${clip}.json` });

describe('clip-search · 片段搜索核心', () => {
  it('query 为空 / 纯空白：返回全部片段，保持 project 顺序且 matches 为空', () => {
    const entries = [entryOf('single'), entryOf('many'), entryOf('outro')];
    const docs = { 'clips/single.json': clipOf('single', [protoInstance('scene', 'hookscene')]) };
    for (const query of ['', '   ']) {
      const hits = searchClips(query, entries, docs);
      expect(hits.map((hit) => [hit.index, hit.file, hit.clip, hit.clipId, hit.matches])).toEqual([
        [0, 'clips/single.json', 'single', 'single', []],
        [1, 'clips/many.json', 'many', 'many', []],
        [2, 'clips/outro.json', 'outro', 'outro', []],
      ]);
    }
    expect(CLIP_LIST_COLLAPSED_COUNT).toBeLessThan(55);
  });

  it('按字符匹配片段名 / 片段 id / 实例 id / 原型 kind / 文本内容，大小写不敏感', () => {
    const entries = [entryOf('astar-city'), entryOf('formula')];
    const docs = {
      'clips/astar-city.json': clipOf('astar-city', [
        protoInstance('sceneCity', 'hookScene'),
        textInstance('Headline', '给一架无人机找路，难吗？'),
        textInstance('subtitle', '低空物流路径规划', { subtitle: true }),
      ]),
      // 片段文档 id 与 project.clips[].clip 不同（搜索片段 id 也要命中）
      'clips/formula.json': clipOf('formula-doc', [
        textInstance('proofEq', 'F(n)=G(n)+H(n)', { formula: true }),
      ]),
    };

    // 片段名
    let hits = searchClips('ASTAR', entries, docs);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.file).toBe('clips/astar-city.json');
    expect(hits[0]!.matches).toContainEqual({ kind: 'clip', value: 'astar-city' });

    // 实例 id
    hits = searchClips('HEADLINE', entries, docs);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.matches).toEqual([{ kind: 'instance', value: 'Headline', instanceId: 'Headline' }]);

    // 原型 kind
    hits = searchClips('hookscene', entries, docs);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.matches).toEqual([{ kind: 'proto', value: 'hookScene', instanceId: 'sceneCity' }]);

    // 文本（中文子串、字幕文本、LaTeX 公式原文）
    hits = searchClips('无人机', entries, docs);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.matches).toEqual([
      { kind: 'text', value: '给一架无人机找路，难吗？', instanceId: 'Headline' },
    ]);
    expect(searchClips('路径规划', entries, docs)[0]!.matches[0]!.instanceId).toBe('subtitle');
    hits = searchClips('g(n)+h', entries, docs);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.file).toBe('clips/formula.json');
    expect(hits[0]!.matches).toEqual([{ kind: 'text', value: 'F(n)=G(n)+H(n)', instanceId: 'proofEq' }]);

    // 片段文档 id（entry.clip 叫 formula，文档 id 叫 formula-doc；两者都命中）
    hits = searchClips('formula', entries, docs);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.matches.map((match) => match.kind)).toEqual(['clip', 'clipId']);
    expect(hits[0]!.clipId).toBe('formula-doc');

    // 无匹配
    expect(searchClips('不存在的词', entries, docs)).toEqual([]);
  });

  it('排序：片段名 > 片段 id > 实例 id > 原型 > 文本；同分保持 project 顺序', () => {
    const entries = [
      entryOf('alpha'),
      entryOf('beta'),
      entryOf('needle-clip'),
      entryOf('gamma'),
      entryOf('delta'),
      entryOf('epsilon'),
    ];
    const docs = {
      'clips/alpha.json': clipOf('alpha', [textInstance('t', '这里提到 needle 文本')]),
      'clips/beta.json': clipOf('beta', [protoInstance('needleBox', 'card')]),
      'clips/needle-clip.json': clipOf('needle-clip', []),
      'clips/gamma.json': clipOf('gamma', [protoInstance('needleProto', 'needle-proto')]),
      'clips/delta.json': clipOf('needle-doc', []),
      'clips/epsilon.json': clipOf('epsilon', [textInstance('t2', '另一个 needle 文本')]),
    };
    const hits = searchClips('NEEDLE', entries, docs);
    expect(hits.map((hit) => hit.clip)).toEqual(['needle-clip', 'delta', 'gamma', 'beta', 'alpha', 'epsilon']);
    // alpha / epsilon 同为文本命中，保持 project 顺序（alpha 在前）
    expect(hits.slice(4).map((hit) => hit.clip)).toEqual(['alpha', 'epsilon']);
  });

  it('clip 文档未加载 / 缺失时仍按片段名命中（clipId 回落显示名），不抛错', () => {
    const entries = [entryOf('lone-clip'), entryOf('other')];
    const hits = searchClips('lone', entries, {});
    expect(hits).toHaveLength(1);
    expect(hits[0]!).toMatchObject({
      index: 0,
      file: 'clips/lone-clip.json',
      clip: 'lone-clip',
      clipId: 'lone-clip',
      matches: [{ kind: 'clip', value: 'lone-clip' }],
    });
  });

  it('clipSearchContextOf：优先实例/原型/文本摘要，其次片段文档 id；仅片段名命中返回 null', () => {
    const clipOnly = searchClips('astar', [entryOf('astar')], {})[0]!;
    expect(clipSearchContextOf(clipOnly)).toBeNull();

    const entries = [entryOf('formula'), entryOf('astar')];
    const docs = {
      'clips/formula.json': clipOf('formula-doc', [textInstance('Eq', 'f(n)=g(n)+h(n)')]),
      'clips/astar.json': clipOf('astar', [textInstance('Headline', '给一架无人机找路')]),
    };
    const docId = searchClips('formula', entries, docs)[0]!;
    expect(clipSearchContextOf(docId)).toEqual({ kind: 'clipId', value: 'formula-doc' });

    const both = searchClips('无人机', [entryOf('无人机-clip')], {
      'clips/无人机-clip.json': clipOf('无人机-clip', [textInstance('Headline', '给一架无人机找路')]),
    })[0]!;
    expect(both.matches.map((match) => match.kind)).toEqual(['clip', 'text']);
    expect(clipSearchContextOf(both)).toEqual({
      kind: 'text',
      value: '给一架无人机找路',
      instanceId: 'Headline',
    });
  });

  it('clipMatchSnippet：长文本截命中前后并折成单行；短文本原样返回', () => {
    const long = textInstance('t', '前面很长的一段背景文字，\n关键无人机在这里，后面还有很多很多字');
    const match = { kind: 'text' as const, value: long.text!.content, instanceId: 't' };
    const snippet = clipMatchSnippet(match, '无人机', 6);
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    expect(snippet).toContain('无人机');
    expect(snippet).not.toContain('\n');
    expect(clipMatchSnippet(match, '没有')).toBe('前面很长的一段背景文字， 关键无人机在这里，后面还有很多很多字');
    expect(clipMatchSnippet({ kind: 'text', value: '短句无人机', instanceId: 't' }, '无人机', 10)).toBe('短句无人机');
    expect(clipMatchSnippet({ kind: 'text', value: '  空  格\n文本 ', instanceId: 't' }, '空')).toBe('空 格 文本');
  });

  it('splitClipMatch：大小写不敏感多次命中切段；空 query / 未命中返回整段普通文本', () => {
    expect(splitClipMatch('A a A', 'a')).toEqual([
      { text: 'A', hit: true },
      { text: ' ', hit: false },
      { text: 'a', hit: true },
      { text: ' ', hit: false },
      { text: 'A', hit: true },
    ]);
    expect(splitClipMatch('ASTAR city', 'astar')).toEqual([
      { text: 'ASTAR', hit: true },
      { text: ' city', hit: false },
    ]);
    expect(splitClipMatch('片段名', '')).toEqual([{ text: '片段名', hit: false }]);
    expect(splitClipMatch('片段名', '   ')).toEqual([{ text: '片段名', hit: false }]);
    expect(splitClipMatch('片段名', '不存在')).toEqual([{ text: '片段名', hit: false }]);
  });
});
