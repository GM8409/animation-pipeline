// 左栏「片段」清单：默认折叠到前 N 段 + 显示更多 / 收起 + 搜索框。
// 搜索直接复用 host/clip/clip-search.ts（与 CLIPLAB.searchClips 同一核心）：按字符匹配片段名、
// 片段 id、实例 id、原型 kind 与实例文字；结果展示命中来源与命中附近摘要。
import { useMemo, useRef, useState } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import {
  CLIP_LIST_COLLAPSED_COUNT,
  CLIP_SEARCH_MATCH_LABEL,
  clipMatchSnippet,
  clipSearchContextOf,
  searchClips,
  splitClipMatch,
} from './clip-search.ts';
import type { ClipSearchResult } from './clip-search.ts';

interface ClipClipListProps {
  readonly entries: Project['clips'];
  /** 全片 clip 文档缓存（未读到的片段仍可按片段名命中）。 */
  readonly docs: Readonly<Record<string, ClipCore>>;
  /** 当前高亮片段文件（主轴视图下传 null，不高亮）。 */
  readonly activeFile: string | null;
  readonly onOpen: (file: string) => void;
}

function Highlighted({ text, query }: { readonly text: string; readonly query: string }) {
  const segments = splitClipMatch(text, query);
  return (
    <>
      {segments.map((segment, index) =>
        segment.hit ? <mark key={index}>{segment.text}</mark> : <span key={index}>{segment.text}</span>,
      )}
    </>
  );
}

export function ClipClipList({ entries, docs, activeFile, onOpen }: ClipClipListProps) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const trimmed = query.trim();
  const searching = trimmed !== '';

  const items = useMemo<readonly ClipSearchResult[]>(
    () => searchClips(query, entries, docs),
    [query, entries, docs],
  );
  const collapsed = !searching && !expanded && items.length > CLIP_LIST_COLLAPSED_COUNT;
  const visible = collapsed ? items.slice(0, CLIP_LIST_COLLAPSED_COUNT) : items;
  const hiddenCount = items.length - visible.length;

  return (
    <>
      <div className="clip-clip-search">
        <input
          ref={inputRef}
          type="text"
          role="searchbox"
          data-testid="clip-search"
          aria-label="搜索片段"
          placeholder="搜片段 / 实例 / 文本…"
          title="按字符搜索：片段名、实例 id、原型名、片段里的文字（大小写不敏感）"
          value={query}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && query !== '') {
              event.stopPropagation();
              setQuery('');
            }
          }}
        />
        {searching ? (
          <button
            type="button"
            className="clip-search-clear"
            data-testid="clip-search-clear"
            title="清除搜索"
            aria-label="清除搜索"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        ) : null}
      </div>
      {searching ? (
        <p className="clip-search-stat" data-testid="clip-search-stat" role="status">
          {items.length === 0 ? '没有匹配' : `匹配 ${items.length} / ${entries.length} 段`}
        </p>
      ) : null}
      {items.length === 0 ? (
        searching ? (
          <p className="clip-left-empty clip-search-empty">
            没有匹配「{trimmed}」的片段。
            <br />
            可搜片段名、实例名、原型名和片段里的文字。
          </p>
        ) : (
          <p className="clip-left-empty">这个工程还没有剪辑片段，点「新建」开一段。</p>
        )
      ) : (
        <ul className="clip-clip-list" data-testid="clip-clip-list">
          {visible.map((item) => {
            const context = searching ? clipSearchContextOf(item) : null;
            const contextText =
              context === null ? '' : context.kind === 'text' ? clipMatchSnippet(context, trimmed) : context.value;
            const titleParts = item.matches.map((match) => {
              const excerpt = match.kind === 'text' ? clipMatchSnippet(match, trimmed, 20) : match.value;
              const suffix =
                match.instanceId !== undefined && match.kind !== 'instance' ? `（${match.instanceId}）` : '';
              return `${CLIP_SEARCH_MATCH_LABEL[match.kind]}：${excerpt}${suffix}`;
            });
            return (
              <li key={item.file}>
                <button
                  type="button"
                  className={`${item.file === activeFile ? 'on' : ''}${context === null ? '' : ' has-hit'}`}
                  data-clip-file={item.file}
                  title={searching ? `命中 ${titleParts.join('；')}` : `打开片段 ${item.clip}`}
                  onClick={() => onOpen(item.file)}
                >
                  <span className="clip-clip-name">
                    <Highlighted text={item.clip} query={trimmed} />
                  </span>
                  {context === null ? null : (
                    <span className="clip-clip-hit" data-match-kind={context.kind}>
                      <span className="clip-hit-kind">{CLIP_SEARCH_MATCH_LABEL[context.kind]}</span>
                      <span className="clip-hit-text">
                        <Highlighted text={contextText} query={trimmed} />
                      </span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!searching && items.length > CLIP_LIST_COLLAPSED_COUNT ? (
        <button
          type="button"
          className="clip-list-more"
          data-testid="clip-list-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? '收起列表' : `显示更多（还有 ${hiddenCount} 段）`}
        </button>
      ) : null}
    </>
  );
}