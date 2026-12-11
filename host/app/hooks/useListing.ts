// B3d · 列目录（一个 effect：路径变了就重新列）
//
// 列目录失败**不当成致命**：面板还要显示"上一级"和模式切换，把整个面板换成一行红字
// 会让人连试都试不了。所以错误单独一格，列表退化成"空"。
import { useEffect, useState } from 'react';
import { listDir } from '../../store/fsClient.ts';
import type { Listing } from '../../store/fsClient.ts';

export interface ListingState {
  readonly listing: Listing | null;
  readonly error: string | null;
  readonly loading: boolean;
}

export function useListing(at: string | null, base: string): ListingState {
  const [state, setState] = useState<ListingState>({ listing: null, error: null, loading: true });

  useEffect(() => {
    let alive = true;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    listDir(at, base)
      .then((listing) => {
        if (alive) setState({ listing, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (alive) setState((prev) => ({ ...prev, error: error instanceof Error ? error.message : String(error), loading: false }));
      });
    return () => {
      alive = false;
    };
  }, [at, base]);

  return state;
}

/** 服务器上的绝对路径拼接。`/` 与 `\` 都认：writer 可能跑在 Windows，也可能在 Linux。 */
export function joinPath(dir: string, name: string): string {
  if (dir.endsWith('/') || dir.endsWith('\\')) return dir + name;
  return `${dir}${dir.includes('\\') && !dir.includes('/') ? '\\' : '/'}${name}`;
}
