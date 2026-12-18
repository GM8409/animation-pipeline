// 剪辑区右坞列：摄像机属性、日志、「显示 / 视图」都走同一套坞显隐注册表。
import { CameraDock } from '../docks/CameraDock.tsx';
import { PaintLogDock } from '../docks/PaintLogDock.tsx';
import { ViewDock } from '../docks/ViewDock.tsx';
import { DockGateContext } from '../docks/dock-gate.ts';
import type { DockGate } from '../docks/dock-gate.ts';
import type { PaintState } from '../hooks/usePaintState.ts';
import { ClipAddDock } from './ClipAddDock.tsx';
import { ClipInfoDock } from './ClipInfoDock.tsx';
import { ClipInstanceDock } from './ClipInstanceDock.tsx';
import { ClipPoseDock } from './ClipPoseDock.tsx';
import type { PaintClip } from './usePaintClip.ts';

export function ClipRight({ paint, clip }: { readonly paint: PaintState; readonly clip: PaintClip }) {
  const {
    clipDocks: docks, camera, camFixed, setCameraWidth, setCameraHeight, toggleCameraFixed,
    activeClip, clipStage: stage, selectedInstanceId: instanceId, clearInstance: onClearInstance,
    clipAssetKinds: assets, instances, pendingAdd, setPendingAdd, addAtCenter, addTextAtPlayhead,
  } = clip;
  const show = paint.show;
  const gate: DockGate = {
    isOpen: docks.isOpen,
    toggle: docks.toggle,
    close: docks.close,
  };
  return (
    <DockGateContext.Provider value={gate}>
      <aside className="docks" data-testid="clip-dock" data-open-count={docks.openIds.length}>
        <ClipAddDock
          key={activeClip?.id ?? 'none'}
          assets={assets}
          busy={instances.busy}
          armed={pendingAdd !== null}
          onAddCenter={addAtCenter}
          onArmBBox={setPendingAdd}
          onAddText={addTextAtPlayhead}
        />
        <ClipInfoDock clip={activeClip} />
        <ClipInstanceDock clip={activeClip} stage={stage} instanceId={instanceId} onClearInstance={onClearInstance} />
        <ClipPoseDock clip={activeClip} instanceId={instanceId} stage={stage} />
        <CameraDock
          camera={camera}
          fixed={camFixed}
          onWidth={setCameraWidth}
          onHeight={setCameraHeight}
          onToggleFixed={toggleCameraFixed}
        />
        <PaintLogDock entries={paint.log.entries} />
        <ViewDock show={show} onShow={paint.setShow} edit={false} camera />
      </aside>
    </DockGateContext.Provider>
  );
}