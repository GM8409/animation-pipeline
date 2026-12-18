// 绘画台的「显示 / 视图」与会话适配：只活在这一页，不进 proto。
import { useState } from 'react';
import type { PaintShow } from '../docks/ViewDock.tsx';

const DEFAULT_SHOW: PaintShow = { grid: true, axes: true, others: true, solid: false, cameraMask: true };

export function usePaintDisplay() {
  const [show, setShow] = useState<PaintShow>(DEFAULT_SHOW);
  const [fitKey, setFitKey] = useState(0);
  return {
    show,
    setShow,
    fitKey,
    fit: (): void => setFitKey((value) => value + 1),
  };
}
