// 全片 clips 加载（主轴成片预览用）：按 project.clips 顺序读每段文档，当前正在编辑的段用内存里的最新一份覆盖。
import { useEffect, useMemo, useState } from 'react';
import type { ClipCore } from '../../../contract/schema/clip-core.ts';
import type { Project } from '../../../contract/schema/project.ts';
import type { WriterTarget } from '../../store/dispatch.ts';
import { readClipDoc } from '../clip-doc.ts';

export interface ClipFilmState {
  /** 全部片段都到齐时按 project.clips 顺序返回；加载中或读失败返回 null。 */
  readonly clips: readonly ClipCore[] | null;
  /** 已读到的各片段文档缓存（key = project.clips[].file）：加载中 / 个别缺失时也保留已读部分，供左栏搜索与预览共用。 */
  readonly docs: Readonly<Record<string, ClipCore>>;
  readonly error: string | null;
}

export function useClipFilm(
  target: WriterTarget | null,
  project: Project,
  liveFile: string | null,
  liveClip: ClipCore | null,
): ClipFilmState {
  const [docs, setDocs] = useState<Record<string, ClipCore>>({});
  const [error, setError] = useState<string | null>(null);
  const base = target?.base ?? '';
  const root = target?.root ?? '';
  const filesKey = project.clips.map((entry) => entry.file).join('\n');

  useEffect(() => {
    if (base === '' || root === '' || project.clips.length === 0) {
      setDocs({});
      setError(null);
      return;
    }
    const here: WriterTarget = { base, root };
    let alive = true;
    void Promise.all(
      project.clips.map(async (entry) => {
        try {
          const loaded = await readClipDoc(here, entry.file);
          return { file: entry.file, clip: loaded.clip };
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (!alive) return;
      const next: Record<string, ClipCore> = {};
      let missing = 0;
      for (const item of results) {
        if (item === null) missing += 1;
        else next[item.file] = item.clip;
      }
      setDocs(next);
      setError(missing > 0 ? `全片预览：有 ${missing} 段读取失败` : null);
    });
    return () => {
      alive = false;
    };
  }, [base, root, project.id, filesKey, project.clips]);

  // 正在编辑的段提交 / 撤销 / 预览后，覆盖磁盘缓存，主轴换段列表立刻看到最新版本。
  useEffect(() => {
    if (liveFile === null || liveClip === null) return;
    setDocs((prev) => (prev[liveFile] === liveClip ? prev : { ...prev, [liveFile]: liveClip }));
  }, [liveFile, liveClip]);

  const clips = useMemo(() => {
    if (project.clips.length === 0) return [];
    const out: ClipCore[] = [];
    for (const entry of project.clips) {
      const clip = docs[entry.file];
      if (clip === undefined) return null;
      out.push(clip);
    }
    return out;
  }, [project.clips, docs]);

  return { clips, docs, error };
}