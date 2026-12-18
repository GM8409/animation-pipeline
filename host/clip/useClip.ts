// 剪辑区的会话：当前这份 `ClipCore`、磁盘版本（hash）、回执与失败横幅。
//
// 写入策略：**乐观更新 + 串行合并**。
//   - 拖拽过程中 `preview()` 只改内存（不写盘，不闪烁）；
//   - 松手 / 输入提交时 `commit()` 把"最新一份"挂到队列上；
//   - 队列一次只写一份，写盘期间又来的编辑合并成"最后一次"，不会写出中间态的一串垃圾版本。
// 写失败（409 乐观锁 / schema 不合法）时回读磁盘真值，不让界面挂着一份没进文件的状态。
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import { SceneError } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { readClipDoc, undoClipDoc, writeClipDoc } from './clip-doc.ts';

export interface ClipSession {
  readonly clip: ClipCore | null;
  readonly status: string;
  readonly error: string | null;
  readonly loading: boolean;
  /** 只改内存（拖拽中每帧调）。 */
  preview(next: ClipCore): void;
  /** 提交：内存立即跟上，磁盘排队写。 */
  commit(next: ClipCore, note: string): void;
  undo(): void;
  reload(): void;
}

const messageOf = (error: unknown): string => {
  if (error instanceof SceneError) {
    if (error.issues.length === 0) return error.message;
    return `${error.message}：${error.issues.map((issue) => `${issue.path} ${issue.message}`).join('；')}`;
  }
  return error instanceof Error ? error.message : String(error);
};

export function useClip(target: WriterTarget | null, file: string | null): ClipSession {
  const [clip, setClip] = useState<ClipCore | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const clipRef = useRef<ClipCore | null>(null);
  const hashRef = useRef('');
  const pendingRef = useRef<ClipCore | null>(null);
  const flushingRef = useRef(false);
  const targetRef = useRef<WriterTarget | null>(target);
  const fileRef = useRef<string | null>(file);
  targetRef.current = target;
  fileRef.current = file;

  const apply = useCallback((next: ClipCore | null) => {
    clipRef.current = next;
    setClip(next);
  }, []);

  const base = target?.base ?? '';
  const root = target?.root ?? '';

  useEffect(() => {
    pendingRef.current = null;
    hashRef.current = '';
    if (base === '' || root === '' || file === null) {
      apply(null);
      setStatus('');
      setError(null);
      return;
    }
    const here: WriterTarget = { base, root };
    let alive = true;
    // 换片段 / 重读：先把旧片段的画面清掉，免得新片段还在读时界面挂着上一段、编辑落到错文件上。
    apply(null);
    setStatus('');
    setLoading(true);
    setError(null);
    readClipDoc(here, file)
      .then((loaded) => {
        if (!alive) return;
        hashRef.current = loaded.hash;
        apply(loaded.clip);
        setStatus(`已读 ${file}`);
      })
      .catch((problem: unknown) => {
        if (!alive) return;
        apply(null);
        setError(messageOf(problem));
        setStatus('');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [base, root, file, reloadKey, apply]);

  /** 把队列里的"最新一份"写下去；写的时候又来的编辑会覆盖 pending，最后只落最新。 */
  const flush = useCallback(async () => {
    if (flushingRef.current) return;
    const here = targetRef.current;
    const name = fileRef.current;
    if (here === null || name === null) {
      pendingRef.current = null;
      return;
    }
    flushingRef.current = true;
    try {
      while (pendingRef.current !== null) {
        const doc = pendingRef.current;
        pendingRef.current = null;
        try {
          const written = await writeClipDoc(here, name, doc, hashRef.current);
          hashRef.current = written.hash;
          // 后面还有编辑在排队时，界面保持那份更新的预览，不用服务端回的旧版本盖回去。
          if (pendingRef.current === null) apply(written.clip);
          setStatus(`已写入 ${name}（${written.ms} ms）`);
          setError(null);
        } catch (problem) {
          setError(messageOf(problem));
          pendingRef.current = null;
          try {
            const back = await readClipDoc(here, name);
            hashRef.current = back.hash;
            apply(back.clip);
          } catch {
            /* 回读也失败：保持现状，错误横幅已经说清 */
          }
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [apply]);

  const preview = useCallback(
    (next: ClipCore) => {
      apply(next);
    },
    [apply],
  );

  const commit = useCallback(
    (next: ClipCore, note: string) => {
      apply(next);
      pendingRef.current = next;
      setStatus(`${note} …`);
      void flush();
    },
    [apply, flush],
  );

  const undo = useCallback(() => {
    const here = targetRef.current;
    const name = fileRef.current;
    if (here === null || name === null) return;
    pendingRef.current = null;
    undoClipDoc(here, name)
      .then((loaded) => {
        hashRef.current = loaded.hash;
        apply(loaded.clip);
        setStatus(`已撤销到上一版 ${name}`);
        setError(null);
      })
      .catch((problem: unknown) => {
        setError(messageOf(problem));
      });
  }, [apply]);

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1);
  }, []);

  return { clip, status, error, loading, preview, commit, undo, reload };
}