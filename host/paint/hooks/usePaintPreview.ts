// 对象态的"实时预览层"（M3-07 引出）：拖动滑块时只改这份本地副本，松手才写一次盘。
//
// 为什么需要它：对象态"完成即写盘"，没有编辑态那样的草稿。若每次 input 都 POST，
// 一次拖动会写出几十个版本、撤销只能回到上一帧（`.bak` 只有一级），也违背
// `todo-draw-completion §6`「拖动期间只改浮层，松手落盘；不每帧 POST」。
// 这里只存"当前素材 + 预览后的整份 proto"，显示层拿它替身；不做撤销、不碰磁盘。
import { useCallback, useState } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';

export interface PaintPreviewHandle {
  /** 预览的是哪份素材（kind）；没有预览时 `null`。 */
  readonly kind: string | null;
  readonly proto: Prototype | null;
  readonly show: (kind: string, proto: Prototype) => void;
  readonly clear: () => void;
}

export function usePaintPreview(): PaintPreviewHandle {
  const [held, setHeld] = useState<{ readonly kind: string; readonly proto: Prototype } | null>(null);
  const show = useCallback((kind: string, proto: Prototype): void => setHeld({ kind, proto }), []);
  const clear = useCallback((): void => setHeld(null), []);
  return { kind: held?.kind ?? null, proto: held?.proto ?? null, show, clear };
}
