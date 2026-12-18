// 剪辑区主舞台：空白画布 + 顶栏工具 + 底栏时间轴（从 `PaintShell.tsx` 按区块拆出）。
import { ClipCanvas } from '../canvas/ClipCanvas.tsx';
import { ClipPlayBar } from './ClipPlayBar.tsx';
import { ClipTimeline } from './ClipTimeline.tsx';
import { DockMenu } from '../docks/DockMenu.tsx';
import { CLIP_DOCK_MENU } from '../docks/dock-layout.ts';
import { DockGateContext } from '../docks/dock-gate.ts';
import { isPaintPart } from '../canvas/paint-scene.ts';
import type { PaintState } from '../hooks/usePaintState.ts';
import type { PaintClip } from './usePaintClip.ts';

export function ClipArea({ paint, clip }: { readonly paint: PaintState; readonly clip: PaintClip }) {
  const {
    camera, setCamera, camSelected, setCamSelected, camFixed, timelineH, setTimelineH,
    clipDocks, activeClipId, selectedInstanceId, focusTick, pendingAdd, setPendingAdd, clipSelect,
    clipStage, clipCamOn, clipAddOn, pickClip, pickInstanceOnCanvas, transformInstanceOnCanvas,
    toggleClipSelect, pickBBox, commitClipCamera,
  } = clip;
  return (
    <>
      <div className="clip-blank-canvas" data-testid="clip-blank-canvas" aria-label="剪辑区空白画布">
        <ClipCanvas
          show={paint.show}
          stage={clipStage}
          clipId={activeClipId}
          selectedInstanceId={selectedInstanceId}
          focusTick={focusTick}
          cameraOn={clipCamOn}
          camera={camera}
          cameraSelected={camSelected}
          cameraFixed={camFixed}
          onCameraSelect={setCamSelected}
          onCameraChange={setCamera}
          onCameraCommit={(next) => {
            setCamera(next);
            void commitClipCamera(next);
          }}
          bboxMode={pendingAdd !== null}
          onBBoxPick={pickBBox}
          selectMode={clipSelect}
          onPickInstance={pickInstanceOnCanvas}
          onTransformInstance={transformInstanceOnCanvas}
        />
        {pendingAdd === null ? null : (
          <div className="clip-bbox-hint" data-testid="clip-bbox-hint">
            框选添加 {pendingAdd}：在画布左键拖出虚线框，素材 bbox 按比例贴合框内（Esc 取消）
          </div>
        )}
      </div>
      <div className="tools" data-testid="clip-toolbar">
        <ClipPlayBar />
        <div className="tgroup">
          <button
            type="button"
            className={`brush${clipSelect ? ' on' : ''}`}
            data-testid="clip-select"
            data-on={clipSelect ? '1' : '0'}
            aria-pressed={clipSelect}
            title={clipSelect ? '选择：拖实例移动，拖四角等比缩放，拖顶部圆柄旋转（再点切回平移）' : '选择：点选实例，拖 bbox 移动 / 四角缩放 / 顶部圆柄旋转'}
            onClick={toggleClipSelect}
          >
            选择
          </button>
          <button
            type="button"
            className={`brush${clipAddOn || pendingAdd !== null ? ' on' : ''}`}
            data-testid="clip-add"
            data-on={clipAddOn || pendingAdd !== null ? '1' : '0'}
            aria-pressed={clipAddOn}
            title="添加：打开「添加」坞（素材 / 文字）"
            onClick={() => {
              if (clipAddOn && pendingAdd !== null) setPendingAdd(null);
              clipDocks.toggle('add');
            }}
          >
            添加
          </button>
          <button
            type="button"
            className={`brush${clipCamOn ? ' on' : ''}`}
            data-testid="clip-camera"
            data-on={clipCamOn ? '1' : '0'}
            aria-pressed={clipCamOn}
            title="摄像机：打开摄像机属性面板"
            onClick={() => {
              if (!clipCamOn) setCamSelected(true);
              clipDocks.toggle('camera');
            }}
          >
            摄像机
          </button>
          <DockMenu
            layout={clipDocks}
            state={{
              mode: paint.mode,
              editSub: paint.editSub,
              skeletonTab: paint.skeletonTab,
              part: paint.part,
              paintPart: isPaintPart(paint.scene.found, paint.part),
              selParts: paint.selParts.length,
              selBones: paint.selBones.length,
              hasPending: paint.pending !== null,
              clip: true,
            }}
            items={CLIP_DOCK_MENU}
          />
        </div>
      </div>
      {clipDocks.isOpen('timeline') ? (
        <DockGateContext.Provider value={{ isOpen: clipDocks.isOpen, toggle: clipDocks.toggle, close: clipDocks.close }}>
          <ClipTimeline
            height={timelineH}
            onHeight={setTimelineH}
            clipId={activeClipId}
            onPickClip={(id) => {
              pickClip(id);
              if (id !== null) clipDocks.open('clip-info');
            }}
            instanceId={selectedInstanceId}
          />
        </DockGateContext.Provider>
      ) : null}
    </>
  );
}