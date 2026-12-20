// 剪辑区的会话：当前这份 `ClipCore`、磁盘版本（hash）、回执与失败横幅。
//
// 写入策略：**乐观更新 + 串行合并**。
//   - 拖拽过程中 `preview()` 只改内存（不写盘，不闪烁）；
//   - 松手 / 输入提交时 `commit()` 把"最新一份"挂到队列上，并返回一个等真正落盘回执的 Promise；
//   - 队列一次只写一份，写盘期间又来的编辑合并成"最后一次"，不会写出中间态的一串垃圾版本；
//   - 一次 `commit()` 的 Promise 在它所属批次写完后 resolve（`{ ok, ms, clip }`），供 agent 工具等回执再用。
// 写失败（409 乐观锁 / schema 不合法）时回读磁盘真值，不让界面挂着一份没进文件的状态。
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import { SceneError } from '../store/dispatch.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { readClipDoc, undoClipDoc, writeClipDoc } from './clip-doc.ts';

export interface ClipWriteResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly ms?: number;
  readonly clip?: ClipCore;
}

export interface ClipSession {
  /** 当前 `clip` 实际属于哪个文件；换片段首帧里 `clip` 还是旧段时为旧文件，调用方据此避开错配。 */
  readonly file: string | null;
  readonly clip: ClipCore | null;
  readonly status: string;
  readonly error: string | null;
  readonly loading: boolean;
  /** 只改内存（拖拽中每帧调）。 */
  preview(next: ClipCore): void;
  /** 提交：内存立即跟上，磁盘排队写；返回批次落盘结果。 */
  commit(next: ClipCore, note: string): Promise<ClipWriteResult>;
  /** 撤销一级（writer 的 .bak），读回磁盘真值；返回等待完成后的结果。 */
  undo(): Promise<ClipWriteResult>;
  /** 同步读取最新逻辑 clip（含排队中尚未写完的提交），给脚本 / agent 工具连续操作时用。 */
  current(): ClipCore | null;
  reload(): void;
}

const messageOf = (error: unknown): string => {
  if (error instanceof SceneError) {
    if (error.issues.length === 0) return error.message;
    return `${error.message}：${error.issues.map((issue) => `${issue.path} ${issue.message}`).join('；')}`;
  }
  return error instanceof Error ? error.message : String(error);
};

type CommitWaiter = (result: ClipWriteResult) => void;

export function useClip(
  target: WriterTarget | null,
  file: string | null,
  onWritten?: (file: string) => void,
): ClipSession {
  const [clip, setClip] = useState<ClipCore | null>(null);
  const [loadedFile, setLoadedFile] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const clipRef = useRef<ClipCore | null>(null);
  const hashRef = useRef('');
  const pendingRef = useRef<ClipCore | null>(null);
  /** 跟着 pendingRef 的等待者：这一批真正写完后一起 resolve。 */
  const waitersRef = useRef<CommitWaiter[]>([]);
  const flushingRef = useRef(false);
  const targetRef = useRef<WriterTarget | null>(target);
  const fileRef = useRef<string | null>(file);
  const onWrittenRef = useRef(onWritten);
  targetRef.current = target;
  fileRef.current = file;
  onWrittenRef.current = onWritten;

  const apply = useCallback((next: ClipCore | null) => {
    clipRef.current = next;
    setClip(next);
  }, []);

  const settleWaiters = useCallback((waiters: CommitWaiter[], result: ClipWriteResult) => {
    for (const resolve of waiters) resolve(result);
  }, []);

  const base = target?.base ?? '';
  const root = target?.root ?? '';

  useEffect(() => {
    pendingRef.current = null;
    const dropped = waitersRef.current;
    waitersRef.current = [];
    if (dropped.length > 0) settleWaiters(dropped, { ok: false, error: '片段已切换，原提交被取消' });
    hashRef.current = '';
    if (base === '' || root === '' || file === null) {
      apply(null);
      setLoadedFile(null);
      setStatus('');
      setError(null);
      return;
    }
    const here: WriterTarget = { base, root };
    let alive = true;
    // 换片段 / 重读：先把旧片段的画面清掉，免得新片段还在读时界面挂着上一段、编辑落到错文件上。
    apply(null);
    setLoadedFile(null);
    setStatus('');
    setLoading(true);
    setError(null);
    readClipDoc(here, file)
      .then((loaded) => {
        if (!alive) return;
        hashRef.current = loaded.hash;
        apply(loaded.clip);
        setLoadedFile(file);
        setStatus(`已读 ${file}`);
      })
      .catch((problem: unknown) => {
        if (!alive) return;
        apply(null);
        setLoadedFile(null);
        setError(messageOf(problem));
        setStatus('');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [base, root, file, reloadKey, apply, settleWaiters]);

  /** 把队列里的"最新一份"写下去；写的时候又来的编辑会覆盖 pending，最后只落最新。 */
  const flush = useCallback(async () => {
    if (flushingRef.current) return;
    const here = targetRef.current;
    const name = fileRef.current;
    if (here === null || name === null) {
      pendingRef.current = null;
      const dropped = waitersRef.current;
      waitersRef.current = [];
      settleWaiters(dropped, { ok: false, error: '没有连上 writer 或还没打开片段' });
      return;
    }
    flushingRef.current = true;
    try {
      while (pendingRef.current !== null) {
        const doc = pendingRef.current;
        const waiters = waitersRef.current;
        pendingRef.current = null;
        waitersRef.current = [];
        try {
          const written = await writeClipDoc(here, name, doc, hashRef.current);
          hashRef.current = written.hash;
          // 后面还有编辑在排队时，界面保持那份更新的预览，不用服务端回的旧版本盖回去。
          if (pendingRef.current === null) apply(written.clip);
          setStatus(`已写入 ${name}（${written.ms} ms）`);
          setError(null);
          onWrittenRef.current?.(name);
          settleWaiters(waiters, { ok: true, ms: written.ms, clip: written.clip });
        } catch (problem) {
          const message = messageOf(problem);
          setError(message);
          pendingRef.current = null;
          const queued = waitersRef.current;
          waitersRef.current = [];
          try {
            const back = await readClipDoc(here, name);
            hashRef.current = back.hash;
            apply(back.clip);
          } catch {
            /* 回读也失败：保持现状，错误横幅已经说清 */
          }
          settleWaiters([...waiters, ...queued], { ok: false, error: message });
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [apply, settleWaiters]);

  const preview = useCallback(
    (next: ClipCore) => {
      apply(next);
    },
    [apply],
  );

  const commit = useCallback(
    (next: ClipCore, note: string): Promise<ClipWriteResult> => {
      apply(next);
      pendingRef.current = next;
      setStatus(`${note} …`);
      const promise = new Promise<ClipWriteResult>((resolve) => {
        waitersRef.current.push(resolve);
      });
      void flush();
      return promise;
    },
    [apply, flush],
  );

  const undo = useCallback((): Promise<ClipWriteResult> => {
    const here = targetRef.current;
    const name = fileRef.current;
    if (here === null || name === null) return Promise.resolve({ ok: false, error: '没有连上 writer 或还没打开片段' });
    pendingRef.current = null;
    const dropped = waitersRef.current;
    waitersRef.current = [];
    settleWaiters(dropped, { ok: false, error: '本次提交被撤销取消' });
    return undoClipDoc(here, name)
      .then((loaded) => {
        hashRef.current = loaded.hash;
        apply(loaded.clip);
        setStatus(`已撤销到上一版 ${name}`);
        setError(null);
        return { ok: true, clip: loaded.clip };
      })
      .catch((problem: unknown) => {
        const message = messageOf(problem);
        setError(message);
        return { ok: false, error: message };
      });
  }, [apply, settleWaiters]);

  const reload = useCallback(() => {
    setReloadKey((n) => n + 1);
  }, []);

  const current = useCallback((): ClipCore | null => clipRef.current, []);

  return { file: loadedFile, clip, status, error, loading, preview, commit, undo, current, reload };
}