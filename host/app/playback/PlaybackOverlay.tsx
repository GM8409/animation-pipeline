// 就地放映的外壳：遮罩铺满全屏、盖住坞与侧栏；渲染链走 `host/play/playback.ts`，
// 这里不起第二个渲染器，只负责挂挂载点、Esc / 点一下退出、出错说一句话。
//
// 时钟启动 / 停钟由 `startPlayback` 的 handle 管；画布"随播放头刷新"不在这一层。
import { useEffect, useRef, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { readWriter } from '../../open-project.ts';
import { createCodeLoader } from '../../store/codeLoader.ts';
import { startPlayback, type PlaybackHandle } from '../../play/playback.ts';

export function PlaybackOverlay({ onExit }: { readonly onExit: () => void }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<PlaybackHandle | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    const root = sceneStore.get().root;
    if (root === null || root === '') {
      setError('没有打开工程：先在侧栏打开一份工程再放映。');
      return;
    }
    let alive = true;
    let handle: PlaybackHandle | undefined;
    handleRef.current = undefined;
    startPlayback({
      writer: readWriter(),
      mount: mountRef.current as HTMLElement,
      loadCode: createCodeLoader(root),
      hooks: {
        onError: (message) => {
          if (alive) setError(message);
        },
      },
    })
      .then((h) => {
        if (!alive) return;
        handle = h;
        handleRef.current = h;
      })
      .catch((reason: unknown) => {
        if (alive) setError((reason as Error).message);
      });
    const onKey = (event: KeyboardEvent): void => {
      if (event.code === 'Escape') {
        onExit();
        return;
      }
      // 空格暂停 / 继续：就地放映最常做的就是停在某帧看一眼。
      if (event.code === 'Space') {
        event.preventDefault();
        const h = handleRef.current;
        if (h === undefined) return;
        if (h.running()) h.pause();
        else h.resume();
      }
    };
    addEventListener('keydown', onKey);
    return () => {
      alive = false;
      removeEventListener('keydown', onKey);
      handle?.stop();
    };
    // 工程与 writer 在会话内不变；退出即卸载，不随重渲染重启时钟。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="playback-mask" data-testid="playback-mask" onClick={onExit}>
      <div ref={mountRef} className="playback-stage" data-testid="playback-stage" onClick={(event) => event.stopPropagation()} />
      {error === undefined ? null : <p className="playback-error">{error}</p>}
      <p className="playback-hint">空格 暂停/继续 · Esc / 点一下退出</p>
    </div>
  );
}
