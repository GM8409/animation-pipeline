// 绘画台右侧的「侧栏」块（素材 / 图层管理器）：P2 从 `PaintShell.tsx::PaintRight` 切出。
//
// 只负责把 `paint` 那一包按回调拆给 `PaintSide`；收放走外层 `.leftdock.panel-closed`。
import { PaintSide } from './PaintSide.tsx';
import type { PaintState } from '../PaintShell.ts';
import type { PaintClipsProps } from './PaintClips.tsx';

type ClipProps = Pick<
  PaintClipsProps,
  'currentClipId' | 'enteredClipId' | 'onPickClip' | 'onEnterClip' | 'onExitClip' | 'selectedInstanceId' | 'onSelectInstance' | 'onClearInstance'
>;

export function PaintSideBlock({ paint, ...clipProps }: { readonly paint: PaintState } & ClipProps) {
  const { state, kind, view, open, setOpen, part, setPart, layer, setLayer, setKind, setBone, newProto, actions } = paint;
  const { bone, bonesVisible, toggleBones } = paint;
  return (
    <PaintSide
      open={open}
      onCollapse={() => setOpen(false)}
      state={state}
      kind={kind}
      current={paint.scene.current}
      view={view}
      part={part}
      onPickPart={setPart}
      layer={layer}
      onPickLayer={(id) => { setLayer(id); setPart(null); }}
      bone={bone}
      bonesVisible={bonesVisible}
      onPickBone={(id) => { setBone(id); }}
      onToggleBones={toggleBones}
      onLayerAdd={() => { void actions.onLayer({ k: 'layerAdd' }).then((id) => { if (id !== null) setLayer(id); }); }}
      onLayerDup={(id) => { void actions.onLayer({ k: 'layerDup', layer: id }).then((next) => { if (next !== null) setLayer(next); }); }}
      onLayerDelete={(id) => { void actions.onLayer({ k: 'layerDelete', layer: id }).then(() => { setLayer(null); setPart(null); }); }}
      onLayerEdit={(change) => { void actions.onLayer(change); }}
      onLayerPreview={paint.liveEdit.onLayerPreview}
      onLayerCommit={paint.liveEdit.onLayerCommit}
      onFocusLayer={paint.focusLayer}
      mode={paint.mode}
      pull={paint.pull}
      onPull={paint.togglePull}
      onPick={(next) => {
        setKind(next);
        setBone(null);
        setPart(null);
        setLayer(null);
      }}
      onNewProto={newProto}
      onProtoDup={paint.duplicateProto}
      onProtoRename={paint.renameProto}
      onProtoDelete={paint.deleteProto}
      onNewProject={() => paint.setPicker('new')}
      onOpenProject={() => paint.setPicker('open')}
      {...clipProps}
    />
  );
}
