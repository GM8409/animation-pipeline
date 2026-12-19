// B8e / B8g · 绘画台的画布：只画**一份素材的静息态**，没有时间轴、没有实例、没有入场
//
// 与 `app/CanvasArea.tsx` 的边界：那边编排，这边只画一份 proto + 一根骨；共用 runtime 口径，不共壳。
// P1 ⑦ 拆成三块：`useCanvasPointer`（指针与拖动状态）、`usePaintScene`（每帧画什么）、本文件（refs + JSX）。
import { useEffect, useRef } from 'react';
import type { Box } from '../../../contract/types.ts';
import type { Stick } from '../../../runtime/bones.ts';
import type { Viewport } from '../../viewport.ts';
import type { Fit } from './paint-geom.ts';
import { canvasDoubleClick } from './paint-canvas-draw.ts';
import { CanvasViewport } from './CanvasViewport.tsx';
import { useCanvasFocus } from './paint-canvas-focus.ts';
import { useCanvasFitOnModeSwitch } from './paint-canvas-fit-switch.ts';
import { useCanvasVersion } from './paint-canvas-size.ts';
import { useSpacePan } from '../hooks/useSpacePan.ts';
import { useCanvasPointer } from './useCanvasPointer.ts';
import { usePaintScene } from './usePaintScene.ts';
import { usePaintTextures } from '../hooks/usePaintTextures.ts';
import type { PaintCanvasProps } from './paint-canvas-props.ts';

export function PaintCanvas(props: PaintCanvasProps) {
  const { proto, width, height, bone, part, pose = {}, edit = false, editSub = 'point', createTool,
    fitKey = 0, focus = null, superPick = false, bindPickMode = null, weight = null, onInsertPoint, sceneKey = '', draftHeld = false } = props;
  const ref = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<Viewport | null>(null); // null = 用「适配素材」那份；缩放/平移过就换自己的
  const fitRef = useRef<Fit | null>(null);
  const sticksRef = useRef<readonly Stick[]>([]);
  const partsRef = useRef<readonly { readonly id: string; readonly box: Box }[]>([]);
  const [version, repaint] = useCanvasVersion(ref, fitKey, () => {
    viewRef.current = null;
    fitRef.current = null; // 顶层「适配」必须重算：fitRef 缓存旧范围会导致点了没反应 / 不居中
  });
  useCanvasFitOnModeSwitch(viewRef, fitRef, { edit, editSub, part, key: sceneKey, draftHeld }, repaint);
  const { spaceRef, space } = useSpacePan();
  useCanvasFocus(ref, viewRef, focus, repaint);
  const io = { canvasRef: ref, viewRef, fitRef, sticksRef, partsRef, spaceRef, repaint };
  const pointer = useCanvasPointer(props, io);
  const { create, setCursor, superHotRef, weightAtRef } = pointer;
  const textures = usePaintTextures(proto);
  usePaintScene({ ...props, version, io, pointer, textureOf: textures.resolve, textureVersion: textures.version });

  useEffect(() => {
    // 十字丝只留给超级选择与绑定拾取；空格 / 平移 = grab；其余一律正常箭头。
    setCursor(superPick || bindPickMode !== null ? 'crosshair' : space ? 'grab' : 'default');
    if (!superPick) superHotRef.current = null;
  }, [space, superPick, bindPickMode, setCursor, superHotRef]);

  return (
    <CanvasViewport
      testId="paint-canvas"
      canvasRef={ref}
      viewRef={viewRef}
      fitRef={fitRef}
      repaint={repaint}
      spaceRef={spaceRef}
      cursor={pointer.cursor}
      resetOnDoubleClick={!edit}
      onDown={pointer.down}
      onMove={pointer.move}
      onUp={() => pointer.up()}
      onLeave={() => {
        if (weight?.active) { weightAtRef.current = null; repaint(); }
        if (superPick) { superHotRef.current = null; repaint(); }
        // 橡皮光标圈离开画布就收掉；下次 pointermove 回画布再出现。
        const hadEraseCursor = pointer.eraseCursorRef.current !== null;
        pointer.eraseCursorRef.current = null;
        if (hadEraseCursor && props.eraseActive) repaint();
      }}
      onDoubleClick={(event) =>
        canvasDoubleClick(event, { createTool, finishCreate: () => create.finish(), edit, editSub, part, proto, cam: viewRef.current ?? fitRef.current, localOf: pointer.localOf, onInsertPoint })
      }
      onContextMenu={(event) => {
        if (createTool === 'line' || createTool === 'poly') {
          event.preventDefault();
          create.finish();
        }
      }}
    />
  );
}
