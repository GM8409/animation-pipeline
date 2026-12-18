// 摄像机属性坞：长宽输入 + 固定（fit 到当前摄像机区域，并钉在视口中心）。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import type { ClipCamera } from '../canvas/clip-camera.ts';

export function CameraDock({
  camera,
  fixed,
  onWidth,
  onHeight,
  onToggleFixed,
}: {
  readonly camera: ClipCamera;
  readonly fixed: boolean;
  readonly onWidth: (value: number) => void;
  readonly onHeight: (value: number) => void;
  readonly onToggleFixed: () => void;
}) {
  const parse = (raw: string): number => {
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : 1;
  };
  return (
    <DockFrame id="camera" title="摄像机">
      <label className="row">
        <span>宽</span>
        <input
          type="number"
          data-testid="clip-camera-w"
          min={1}
          step={1}
          value={Math.round(camera.w)}
          onChange={(event) => onWidth(parse(event.target.value))}
        />
      </label>
      <label className="row">
        <span>高</span>
        <input
          type="number"
          data-testid="clip-camera-h"
          min={1}
          step={1}
          value={Math.round(camera.h)}
          onChange={(event) => onHeight(parse(event.target.value))}
        />
      </label>
      <div className="btns">
        <button
          type="button"
          className={`brush${fixed ? ' on' : ''}`}
          data-testid="clip-camera-fix"
          data-on={fixed ? '1' : '0'}
          aria-pressed={fixed}
          title={fixed ? '取消固定' : '固定到视口中心，并 fit 到当前摄像机区域'}
          onClick={onToggleFixed}
        >
          固定
        </button>
      </div>
      <p className="note">
        {fixed
          ? '已固定：摄像机停在视口中心，拖动画布只移动世界。'
          : '未固定：点虚线框选中摄像机，拖框内移动、拖四角改大小。'}
      </p>
    </DockFrame>
  );
}