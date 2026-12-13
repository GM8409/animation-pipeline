// 层行的拖拽接线（P2 从 `LayerRow.tsx` 切出）：拖层用 `text/plain`，拖实例用 `application/x-paint-part`。
//
// 两者都挂在同一个 `li` 上；实例行自己 `stopPropagation`，所以这里的 `onDrop` 只会收到"拖层"。
import type { DragEvent } from 'react';

type DropSide = 'above' | 'below' | null;

/** 落点在上半还是下半：`above` = 插到这一行前面。 */
export function sideOf(event: DragEvent<HTMLElement>): Exclude<DropSide, undefined> {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY - rect.top < rect.height / 2 ? 'above' : 'below';
}

/** `<li draggable>` 上那四个 handler；`drop` 由外部保存（要参与 className）。 */
export function layerDropProps(args: {
  readonly layerId: string;
  readonly drop: DropSide;
  readonly setDrop: (next: DropSide) => void;
  readonly onClearPartDrop: () => void;
  readonly onDropLayer: (source: string, target: string, above: boolean) => void;
  readonly onDropPart: (part: string, target: string) => void;
}) {
  const { layerId, drop, setDrop, onClearPartDrop, onDropLayer, onDropPart } = args;
  return {
    onDragStart: (event: DragEvent<HTMLLIElement>): void => {
      if ((event.target as HTMLElement).closest('button, input') !== null) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.setData('text/plain', layerId);
      event.dataTransfer.effectAllowed = 'move';
    },
    onDragOver: (event: DragEvent<HTMLLIElement>): void => {
      if (event.dataTransfer.types.includes('text/plain') || event.dataTransfer.types.includes('application/x-paint-part')) event.preventDefault();
      setDrop(sideOf(event));
    },
    onDragLeave: (event: DragEvent<HTMLLIElement>): void => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrop(null);
    },
    onDrop: (event: DragEvent<HTMLLIElement>): void => {
      event.preventDefault();
      const partId = event.dataTransfer.getData('application/x-paint-part');
      if (partId !== '') {
        setDrop(null);
        onClearPartDrop();
        onDropPart(partId, layerId);
        return;
      }
      const source = event.dataTransfer.getData('text/plain');
      const above = drop === 'above';
      setDrop(null);
      if (source !== '' && source !== layerId) onDropLayer(source, layerId, above);
    },
  };
}
