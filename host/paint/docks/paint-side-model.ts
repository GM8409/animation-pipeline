// 侧栏的入参形状与两路分派：`PaintSide` 只决定"给素材面板还是给图层管理器"。
//
// 侧栏的字段本来就是"图层管理器那一组 + 素材 / 工程视图自己的几项"，
// 所以 `PaintSideProps` 直接复用 `PaintLayersProps`，两边不会各写一份同名字段。
import type { SceneState } from '../../scene-store.ts';
import type { PaintView } from '../PaintChrome.tsx';
import type { PaintLayersProps } from './layers-model.ts';

export type PaintSideProps = PaintLayersProps & {
  readonly view: PaintView;
  /** 素材树是否展开（Ctrl+B / 底栏「收起」）。收起时整栏做成已收态（draw 的 `.panel-closed`）。 */
  readonly open: boolean;
  /** 底栏「收起 ‹」：与 Ctrl+B、竖条上的入口同一条动作。 */
  readonly onCollapse: () => void;
  /** 画布认到的素材（兜底 kind 未回填）。 */
  readonly current?: string | null;
  readonly onPick: (kind: string) => void;
  /** 素材面板里的"＋"：与竖条同一个动作（一处是"我在看素材"，一处是"我要加一份"）。 */
  readonly onNewProto: () => void;
  /** 工程动作归「选择素材」视图（draw 的工程视图有 新建 / 打开）。 */
  readonly onNewProject: () => void;
  readonly onOpenProject: () => void;
  /** M4-01～03：draw 对「工程」的复制 / 重命名 / 删除，在本工程是**素材**。 */
  readonly onProtoDup: (kind: string | null) => void;
  readonly onProtoRename: (kind: string | null) => void;
  readonly onProtoDelete: (kind: string | null) => void;
  /** 剪辑区「片段」副栏：当前片段（时间轴同步）、已进入的片段与进入/返回回调。 */
  readonly currentClipId: string | null;
  readonly enteredClipId: string | null;
  readonly onPickClip: (id: string | null) => void;
  readonly onEnterClip: (id: string) => void;
  readonly onExitClip: () => void;
  /** 当前片段素材列表里选中的实例（画布 fit / 实例属性面板同一条状态）。 */
  readonly selectedInstanceId: string | null;
  readonly onSelectInstance: (id: string) => void;
  readonly onClearInstance: () => void;
};

export type AssetsProps = {
  readonly state: SceneState;
  readonly kind: string | null;
  readonly onPick: (kind: string) => void;
  readonly onNewProto: () => void;
  readonly onNewProject: () => void;
  readonly onOpenProject: () => void;
  readonly onProtoDup: (kind: string | null) => void;
  readonly onProtoRename: (kind: string | null) => void;
  readonly onProtoDelete: (kind: string | null) => void;
};

/** 显式列出，`PaintSide` 里不再解 30 个名；少给一个 tsc 会报。 */
export const assetsOf = (p: PaintSideProps): AssetsProps => ({
  state: p.state,
  kind: p.kind,
  onPick: p.onPick,
  onNewProto: p.onNewProto,
  onNewProject: p.onNewProject,
  onOpenProject: p.onOpenProject,
  onProtoDup: p.onProtoDup,
  onProtoRename: p.onProtoRename,
  onProtoDelete: p.onProtoDelete,
});

export const layersOf = (p: PaintSideProps): PaintLayersProps => ({
  state: p.state,
  kind: p.kind,
  current: p.current,
  part: p.part,
  layer: p.layer,
  bone: p.bone,
  bonesVisible: p.bonesVisible,
  onPickPart: p.onPickPart,
  onPickLayer: p.onPickLayer,
  onPickBone: p.onPickBone,
  onToggleBones: p.onToggleBones,
  onLayerAdd: p.onLayerAdd,
  onLayerDup: p.onLayerDup,
  onLayerDelete: p.onLayerDelete,
  onLayerEdit: p.onLayerEdit,
  onLayerPreview: p.onLayerPreview,
  onLayerCommit: p.onLayerCommit,
  onFocusLayer: p.onFocusLayer,
  mode: p.mode,
  pull: p.pull,
  onPull: p.onPull,
});
