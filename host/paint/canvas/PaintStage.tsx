// 画布区：只有一份素材的静息态（从 `PaintChrome.tsx` 切出来，压 400 行硬线）。
//
// 三句话都拦在这一层：code 素材不画（没有部件与骨）；没有 fig 素材不放空画布的白；
// fig 素材才建 `PaintCanvas`（它的 `key` 是 kind——换素材 = 重建，不沿用上一份的视图）。
import type { Box } from '../../../contract/types.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { useEffect, useState } from 'react';
import { PaintCanvas } from './PaintCanvas.tsx';
import { PaintOpsMenu } from '../docks/PaintOpsMenu.tsx';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from '../ops/paint-create.ts';
import type { CreateSource } from '../ops/paint-pending.ts';
import type { BoneNode } from '../../../runtime/bones.ts';
import type { PaintWeightHandle } from '../hooks/usePaintWeight.ts';
import type { RotateEdit } from './paint-canvas-rotate.ts';
import type { ScaleEdit } from './paint-canvas-scale.ts';
import type { RigSim } from '../../../runtime/interpreters/fig-rig.ts';
import type { PaintRefHandle } from '../hooks/usePaintRef.ts';

export function PaintStage({
  found,
  width,
  height,
  bone,
  selBones = [],
  part,
  parts = [],
  onPickParts,
  skeleton,
  edit = false,
  editSub = 'point',
  skeletonTab = 'pose',
  pose = {},
  weight = null,
  tree = [],
  ik = null,
  ikOn = true,
  bindPick = false,
  superPick = false,
  onSuperPick = () => undefined,
  pullMode = false,
  onPullPart = () => undefined,
  addMode = null,
  point = null,
  point2 = null,
  edges = null,
  faces = [],
  createTool,
  createOpts = {},
  showGrid = true,
  showAxes = true,
  fitKey = 0,
  focus = null,
  finishKey = 0,
  cancelKey = 0,
  onPick,
  onBindPart,
  onPickPart,
  onAng,
  onPose,
  onPoseBegin,
  onBox,
  onBoxes = () => undefined,
  onRotates = () => undefined,
  onScales = () => undefined,
  onRigs = () => undefined,
  onDraftPart,
  onDraftBone,
  onBoneDraft,
  onPickPoint,
  onPickSecond,
  onAddPoint,
  onPoints,
  onInsertPoint,
  onPickEdge,
  onPickFace,
  facePick = null,
  onPickFaceSplit,
  brushActive = false,
  onBrushStroke,
  eraseActive = false,
  onErase,
  fieldOn = false,
  fieldR = 14,
  onFieldPoints,
  previewPart = null,
  step = 1,
  scaleRef,
  onStep = () => undefined,
  onReorder = () => Promise.resolve(false),
  onDuplicate = () => Promise.resolve([]),
  onDeleteSelected = () => undefined,
  refs = null,
}: {
  readonly found: { readonly proto: Prototype; readonly path: string } | null;
  readonly width: number;
  readonly height: number;
  readonly bone: string | null;
  readonly selBones?: readonly string[];
  readonly part: string | null;
  readonly parts?: readonly string[];
  readonly skeleton: boolean;
  readonly edit?: boolean;
  readonly editSub?: PaintEditSub;
  readonly skeletonTab?: 'tree' | 'pose';
  readonly pose?: Readonly<Record<string, number>>;
  readonly weight?: PaintWeightHandle | null;
  readonly tree?: readonly BoneNode[];
  readonly ik?: readonly string[] | null;
  readonly ikOn?: boolean;
  readonly bindPick?: boolean;
  readonly superPick?: boolean;
  readonly onSuperPick?: (on: boolean) => void;
  /** M3-04 迁入实例：拾取态（点画布上的一件搬进 `pull` 那层）。 */
  readonly pullMode?: boolean;
  readonly onPullPart?: (part: string) => void;
  readonly addMode?: PaintAddMode | null;
  readonly point?: number | null;
  readonly point2?: number | null;
  readonly edges?: readonly (readonly [number, number])[] | null;
  readonly faces?: readonly number[];
  readonly createTool: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  readonly showGrid?: boolean;
  readonly showAxes?: boolean;
  readonly fitKey?: number;
  readonly focus?: { readonly box: import('../../../contract/types.ts').Box; readonly key: number } | null;
  readonly finishKey?: number;
  readonly cancelKey?: number;
  readonly onPick: (bone: string | null, additive?: boolean) => void;
  readonly onBindPart?: (bone: string) => void;
  readonly onPickPart: (part: string | null, additive?: boolean) => void;
  readonly onPickParts?: (parts: readonly string[], additive: boolean) => void;
  readonly onBox: (part: string, box: Box) => void;
  readonly onBoxes?: (boxes: readonly { readonly id: string; readonly box: Box }[]) => void;
  readonly onRotates?: (edits: readonly RotateEdit[]) => void;
  readonly onScales?: (edits: readonly ScaleEdit[]) => void;
  readonly onRigs?: (bones: readonly string[], sim: RigSim) => void;
  readonly onAng: (bone: string, ang: number) => void;
  readonly onPose: (bone: string, pose: Record<string, number>) => void;
  /** 姿态拖拽按下：一次拖拽记一步撤销（M0-02）。 */
  readonly onPoseBegin?: () => void;
  readonly onDraftPart: (part: NewShapePart, bone: string | null, source: CreateSource) => void;
  readonly onDraftBone?: (points: readonly (readonly [number, number])[]) => void;
  readonly onBoneDraft?: (count: number) => void;
  readonly onPickPoint?: (point: number | null) => void;
  readonly onPickSecond?: (point: number | null) => void;
  readonly onAddPoint?: (part: string, point: readonly [number, number]) => void;
  readonly onPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  readonly onInsertPoint?: (part: string, a: number, b: number, point: readonly [number, number]) => void;
  readonly onPickEdge?: (edge: [number, number] | null, additive: boolean) => void;
  readonly onPickFace?: (face: number | null, additive: boolean) => void;
  readonly facePick?: string | null;
  readonly onPickFaceSplit?: (part: string, face: number) => void;
  readonly brushActive?: boolean;
  readonly onBrushStroke?: (points: readonly (readonly [number, number])[], done: boolean) => void;
  readonly eraseActive?: boolean;
  readonly onErase?: (point: { readonly x: number; readonly y: number }, done: boolean) => void;
  readonly fieldOn?: boolean;
  readonly fieldR?: number;
  readonly onFieldPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  readonly previewPart?: import('../../../contract/fig-types.ts').Part | null;
  /** 方向键步长（M3-08）：右键面板里改，键位读的是这份。 */
  readonly step?: number;
  /** 画布把当前视图缩放回填到这里（屏幕 px → 素材单位）。 */
  readonly scaleRef?: { current: number };
  readonly onStep?: (next: number) => void;
  readonly onReorder?: (parts: readonly string[], where: 'top' | 'bottom') => Promise<boolean>;
  readonly onDuplicate?: (parts: readonly string[], mirror: boolean) => Promise<readonly string[]>;
  readonly onDeleteSelected?: () => void;
  /** 参考图（M3-09）：画布底图 + 定标点击。 */
  readonly refs?: PaintRefHandle | null;
}) {
  const [ops, setOps] = useState<{ readonly x: number; readonly y: number } | null>(null);
  const objectMode = !skeleton && !edit;
  useEffect(() => {
    if (!objectMode) setOps(null);
  }, [objectMode]);
  useEffect(() => {
    if (!objectMode) onSuperPick(false);
  }, [objectMode, onSuperPick]);
  useEffect(() => {
    if (bindPick) onSuperPick(false);
  }, [bindPick, onSuperPick]);
  useEffect(() => {
    if (!superPick) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onSuperPick(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [superPick, onSuperPick]);
  if (found === null) {
    return (
      <main className="stage" data-testid="paint-stage">
        <p className="empty">
          这个工程还没有 fig 素材：竖条「＋ 新建素材」建一份（空白），再在对象态往里加部件。
        </p>
      </main>
    );
  }
  if (found.proto.engine !== 'fig') {
    return (
      <main className="stage" data-testid="paint-stage">
        <p className="empty">「{found.proto.kind}」是 code 素材：这一页只画 fig 素材。</p>
      </main>
    );
  }
  const blank = found.proto.parts.length === 0;
  return (
    <main
      className="stage"
      data-testid="paint-stage"
      data-blank={blank ? '1' : undefined}
      style={{ position: 'relative' }}
      onContextMenu={(event) => {
        if (!objectMode) return;
        event.preventDefault();
        if (superPick) {
          onSuperPick(false);
          return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        setOps({
          x: Math.max(4, Math.min(event.clientX - rect.left, width - 180)),
          y: Math.max(4, Math.min(event.clientY - rect.top, height - 230)),
        });
      }}
    >
      {blank ? (
        <p className="empty" style={{ position: 'absolute', left: 12, top: 12, pointerEvents: 'none' }}>
          「{found.proto.kind}」是空白素材：对象态在右坞「创建几何」里选矩形，在画布上拖一个框；骨在骨架姿态「进入骨架编辑」里加。
        </p>
      ) : null}
      <PaintCanvas
        key={found.proto.kind}
        proto={found.proto}
        width={width}
        height={height}
        scaleRef={scaleRef}
        bone={bone}
        selBones={selBones}
        part={part}
        parts={parts}
        showBones={skeleton || (edit && editSub === 'bone') || bindPick || (!skeleton && !edit)}
        boneEdit={edit && editSub === 'bone'}
        weight={weight}
        tree={tree}
        poseMode={skeleton && skeletonTab === 'pose'}
        pose={pose}
        ik={ik}
        ikOn={ikOn}
        bindPick={bindPick}
        superPick={superPick}
        onSuperPick={onSuperPick}
        pullMode={pullMode}
        onPullPart={onPullPart}
        onBindPart={onBindPart}
        edit={edit}
        editSub={editSub}
        addMode={addMode}
        point={point}
        point2={point2}
        edges={edges}
        faces={faces}
        createTool={createTool}
        createOpts={createOpts}
        showGrid={showGrid}
        showAxes={showAxes}
        fitKey={fitKey}
        focus={focus}
        finishKey={finishKey}
        cancelKey={cancelKey}
        onPick={onPick}
        onAng={onAng}
        onPose={onPose}
          onPoseBegin={onPoseBegin}
        onPickPart={onPickPart}
        onPickParts={onPickParts}
        onBox={onBox}
        onBoxes={onBoxes}
        onRotates={onRotates}
        onScales={onScales}
        onRigs={onRigs}
        objectMode={!skeleton && !edit}
        onDraftPart={onDraftPart}
        onDraftBone={onDraftBone}
        onBoneDraft={onBoneDraft}
        onPickPoint={onPickPoint}
        onPickSecond={onPickSecond}
        onAddPoint={onAddPoint}
        onPoints={onPoints}
        onInsertPoint={onInsertPoint}
        onPickEdge={onPickEdge}
        onPickFace={onPickFace}
        facePick={facePick}
        onPickFaceSplit={onPickFaceSplit}
        brushActive={brushActive}
        onBrushStroke={onBrushStroke}
        eraseActive={eraseActive}
        onErase={onErase}
        fieldOn={fieldOn}
        fieldR={fieldR}
        onFieldPoints={onFieldPoints}
        previewPart={previewPart}
        refView={refs === null ? null : { ref: refs.ref, img: refs.img, w: refs.natural.w, h: refs.natural.h, show: refs.show, alpha: refs.alpha, cal: refs.cal, onCalAt: refs.calAt }}
      />
      {ops !== null && objectMode ? (
        <PaintOpsMenu
          x={ops.x}
          y={ops.y}
          count={parts.length}
          step={step}
          targetName={parts.length === 0 ? '' : (found.proto.parts.find((item) => item.id === parts[0])?.name ?? String(parts[0]))}
          onStep={onStep}
          mirrorReason={selBones.length > 0 ? '骨镜像暂不支持：先只选实例再镜像' : ''}
          onClose={() => setOps(null)}
          onSuperPick={() => {
            setOps(null);
            onSuperPick(true);
          }}
          onTop={() => {
            void onReorder(parts, 'top').then((ok) => {
              if (ok) setOps(null);
            });
          }}
          onBottom={() => {
            void onReorder(parts, 'bottom').then((ok) => {
              if (ok) setOps(null);
            });
          }}
          onDuplicate={() => {
            void onDuplicate(parts, false).then((ids) => {
              if (ids.length > 0) onPickParts?.(ids, false);
              setOps(null);
            });
          }}
          onMirror={() => {
            if (selBones.length > 0) return;
            void onDuplicate(parts, true).then((ids) => {
              if (ids.length > 0) onPickParts?.(ids, false);
              setOps(null);
            });
          }}
          onDelete={() => {
            onDeleteSelected();
            setOps(null);
          }}
        />
      ) : null}
    </main>
  );
}


