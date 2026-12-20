// 剪辑区全局快捷键监听：键盘事件绑定与 Space 按住平移 / 松手播放状态收在这里。
import { useCallback, useEffect, useRef, useState } from 'react';
import { isTextEntryTarget, keyDownDecisionOf, spaceKeyUpActionOf } from './clip-shortcuts.ts';

export interface ClipShortcutActions {
  readonly selectedId: string | null;
  readonly undo: () => void;
  readonly stepPlay: () => void;
  readonly requestFocus: (kind: 'frame' | 'instance', id?: string) => void;
  readonly togglePlay: () => void;
  readonly deleteSelection: () => void;
}

export interface ClipShortcutState {
  readonly spaceHeld: boolean;
  readonly markSpacePanned: () => void;
}

export function useClipShortcuts(actions: ClipShortcutActions): ClipShortcutState {
  const [spaceHeld, setSpaceHeld] = useState(false);
  const spaceDownRef = useRef(false);
  const spacePannedRef = useRef(false);
  const liveRef = useRef(actions);
  liveRef.current = actions;
  const markSpacePanned = useCallback((): void => {
    spacePannedRef.current = true;
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const decision = keyDownDecisionOf(event, isTextEntryTarget(event.target));
      if (decision.preventDefault) event.preventDefault();
      switch (decision.command) {
        case 'delete':
          liveRef.current.deleteSelection();
          break;
        case 'step':
          liveRef.current.stepPlay();
          break;
        case 'space-down':
          spaceDownRef.current = true;
          spacePannedRef.current = false;
          setSpaceHeld(true);
          break;
        case 'undo':
          liveRef.current.undo();
          break;
        case 'frame':
          liveRef.current.requestFocus('frame');
          break;
        case 'focus-selected': {
          const id = liveRef.current.selectedId;
          if (id === null) liveRef.current.requestFocus('frame');
          else liveRef.current.requestFocus('instance', id);
          break;
        }
        default:
          break;
      }
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      const action = spaceKeyUpActionOf({
        code: event.code,
        spaceDown: spaceDownRef.current,
        textEntry: isTextEntryTarget(event.target),
        spacePanned: spacePannedRef.current,
      });
      if (action === 'ignore') return;
      spaceDownRef.current = false;
      setSpaceHeld(false);
      if (action === 'toggle') liveRef.current.togglePlay();
    };
    const onBlur = (): void => {
      spaceDownRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return { spaceHeld, markSpacePanned };
}