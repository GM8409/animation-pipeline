// 画布区：只有一份素材的静息态（从 `PaintChrome.tsx` 切出来，压 400 行硬线）。
//
// 三句话都拦在这一层：code 素材不画（没有部件与骨）；没有 fig 素材不放空画布的白；
// fig 素材才建 `PaintCanvas`（它的 `key` 是 kind——换素材 = 重建，不沿用上一份的视图）。
import type { Box } from '../../contract/types.ts';
import type { Prototype } from '../../contract/schema/prototype.ts';
import { PaintCanvas } from './PaintCanvas.tsx';
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from './paint-create.ts';
import type { CreateSource } from './paint-pending.ts';
import type { BoneNode } from '../../runtime/bones.ts';
import type { PaintWeightHandle } from './usePaintWeight.ts';
import type { RotateEdit } from './paint-canvas-rotate.ts';
import type { ScaleEdit } from './paint-canvas-scale.ts';
import type { RigSim } from '../../runtime/interpreters/fig-rig.ts';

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
  addMode = null,
  point = null,
  point2 = null,
  edges = null,
  face = null,
  createTool,
  createOpts = {},
  showGrid = true,
  showAxes = true,
  fitKey = 0,
  finishKey = 0,
  cancelKey = 0,
  onPick,
  onBindPart,
  onPickPart,
  onAng,
  onPose,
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
  readonly addMode?: PaintAddMode | null;
  readonly point?: number | null;
  readonly point2?: number | null;
  readonly edges?: readonly (readonly [number, number])[] | null;
  readonly face?: number | null;
  readonly createTool: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  readonly showGrid?: boolean;
  readonly showAxes?: boolean;
  readonly fitKey?: number;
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
  readonly onDraftPart: (part: NewShapePart, bone: string | null, source: CreateSource) => void;
  readonly onDraftBone?: (points: readonly (readonly [number, number])[]) => void;
  readonly onBoneDraft?: (count: number) => void;
  readonly onPickPoint?: (point: number | null) => void;
  readonly onPickSecond?: (point: number | null) => void;
  readonly onAddPoint?: (part: string, point: readonly [number, number]) => void;
  readonly onPoints?: (part: string, points: readonly (readonly [number, number])[]) => void;
  readonly onInsertPoint?: (part: string, a: number, b: number, point: readonly [number, number]) => void;
  readonly onPickEdge?: (edge: [number, number] | null, additive: boolean) => void;
  readonly onPickFace?: (face: number | null) => void;
}) {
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
    <main className="stage" data-testid="paint-stage" data-blank={blank ? '1' : undefined} style={blank ? { position: 'relative' } : undefined}>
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
        onBindPart={onBindPart}
        edit={edit}
        editSub={editSub}
        addMode={addMode}
        point={point}
        point2={point2}
        edges={edges}
        face={face}
        createTool={createTool}
        createOpts={createOpts}
        showGrid={showGrid}
        showAxes={showAxes}
        fitKey={fitKey}
        finishKey={finishKey}
        cancelKey={cancelKey}
        onPick={onPick}
        onAng={onAng}
        onPose={onPose}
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
      />
    </main>
  );
}

