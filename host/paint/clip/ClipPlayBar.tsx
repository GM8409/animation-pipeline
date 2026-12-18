// 剪辑区工具条的「播放 / 暂停」与「撤销」：各自单独一颗按钮（各占一个 tgroup），不显示时钟读数。
//
// 空格 = 播放 / 暂停（输入框里打字不拦）。播放时钟的推进由 `useClipPlayback` 负责，这里只管按钮。
import { useEffect } from 'react';
import { timelineStore } from '../../app/state.ts';
import { dispatchSession } from '../../app/commands.ts';
import { useUndo } from '../../app/hooks/useUndo.ts';
import { useSnap } from '../../store/useSnap.ts';

export function ClipPlayBar() {
  const playing = useSnap(timelineStore, (snapshot) => snapshot.playing);
  const undo = useUndo();
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.code !== 'Space') return;
      const el = event.target as HTMLElement | null;
      if (el !== null && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      event.preventDefault();
      dispatchSession({ k: timelineStore.get().playing ? 'pause' : 'play' });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <div className="tgroup" data-testid="clip-playgroup">
        <button
          type="button"
          className={`brush${playing ? ' on' : ''}`}
          data-testid="clip-play"
          data-on={playing ? '1' : '0'}
          aria-pressed={playing}
          title={playing ? '暂停（空格）' : '播放（空格）'}
          onClick={() => dispatchSession({ k: playing ? 'pause' : 'play' })}
        >
          {playing ? '暂停' : '播放'}
        </button>
      </div>
      <div className="tgroup" data-testid="clip-undogroup">
        <button
          type="button"
          className="brush"
          data-testid="clip-undo"
          disabled={undo.busy}
          title="撤销上一次写盘（剪辑 / 字幕 / 姿态 / 片段时长）"
          onClick={() => {
            void undo.undo();
          }}
        >
          撤销
        </button>
      </div>
    </>
  );
}