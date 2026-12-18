// 创建几何的指针会话：拖框（矩形 / 圆形）与逐点（线 / 多边形 / 骨链）。
//
// 这里只做"状态机 + 调纯函数"：草稿迁移与落件判定在 `paint-create-draft.ts`，
// 预览在 `paint-create-preview.ts`，键盘四条监听在 `paint-create-keys.ts`。
// 创建状态（已点下的点）与选择 / 拖点 / 拖骨分开，换工具时能整块丢掉。
import { useRef } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Viewport } from '../../viewport.ts';
import type { CreateOptions, NewShapePart, PaintCreateTool } from '../ops/paint-create.ts';
import type { CreateSource } from '../ops/paint-pending.ts';
import { appendPointOf, commitDraftOf, hoverOf, rectDownOf, rectMoveOf, rectPartOf } from './paint-create-draft.ts';
import type { PolyDraft, RectDraft } from './paint-create-draft.ts';
import { drawCreatePreview } from './paint-create-preview.ts';
import { useCreateKeys } from './paint-create-keys.ts';

interface CreateHookOptions {
  readonly proto: Extract<Prototype, { engine: 'fig' }>;
  readonly bone: string | null;
  readonly createTool: PaintCreateTool | null;
  readonly createOpts: CreateOptions;
  readonly onDraftPart: (part: NewShapePart, bone: string | null, source: CreateSource) => void;
  /** 骨链完成：一次交出原型局部折点，由宿主走 `BoneEdit.chain`。 */
  readonly onDraftBone?: (points: readonly (readonly [number, number])[]) => void;
  /** 骨链待定点数（0 = 没有待定链），给创建坞亮「完成 / 取消」。 */
  readonly onBoneDraft?: (count: number) => void;
  /** 骨链收尾成功：宿主退掉创建（形状不调这条——待定件的选项还要可调）。 */
  readonly onCreateDone?: () => void;
  /** 拖框太小被丢弃：工具保留，宿主给一句状态栏提示。 */
  readonly onCreateDiscard?: () => void;
  /** 加一 = 让创建坞的「完成 / 取消」落链；放在这里，画布不必再挂两条 effect。 */
  readonly finishKey?: number;
  readonly cancelKey?: number;
  readonly repaint: () => void;
}

const isPolyTool = (tool: PaintCreateTool | null): tool is 'bone' | 'line' | 'poly' =>
  tool === 'bone' || tool === 'line' || tool === 'poly';

export function usePaintCreate({ proto, bone, createTool, createOpts, onDraftPart, onDraftBone, onBoneDraft, onCreateDone, onCreateDiscard, finishKey = 0, cancelKey = 0, repaint }: CreateHookOptions) {
  const rectRef = useRef<RectDraft | null>(null);
  const polyRef = useRef<PolyDraft | null>(null);
  const snapping = createOpts.snap !== false;

  const finish = (): void => {
    const done = commitDraftOf(createTool, polyRef.current, createOpts);
    if (done === null) return;
    polyRef.current = null;
    if (done.kind === 'bone') {
      onBoneDraft?.(0);
      onDraftBone?.(done.points);
      // 骨链没有待定件可继续调：整链落完就退创建
      onCreateDone?.();
    } else {
      // 形状落成待定件：留在创建里——坞里的选项（圆角…）还能接着调，点「完成」才定稿
      onDraftPart(done.part, bone, done.source);
    }
    repaint();
  };
  const cancel = (): void => {
    polyRef.current = null;
    rectRef.current = null;
    onBoneDraft?.(0);
    repaint();
  };
  /** 指针按下：拖框类开框，逐点类追加一个点；返回 true 表示这指针归创建工具。 */
  const down = (point: { x: number; y: number }, tol: number): boolean => {
    if (createTool === 'rect' || createTool === 'circle') {
      rectRef.current = rectDownOf(point);
      return true;
    }
    if (!isPolyTool(createTool)) return false;
    const step = appendPointOf({ proto, bone, tool: createTool, point, pending: polyRef.current, tol, snapOn: snapping });
    if (step.close) {
      // 点在首点吸附圈里：够 3 点就闭合收尾，不够就只当一次空点（不追加、不重画）。
      if ((polyRef.current?.points.length ?? 0) >= 3) finish();
      return true;
    }
    polyRef.current = step.draft;
    if (createTool === 'bone') onBoneDraft?.(step.draft.points.length);
    repaint();
    return true;
  };
  /** 指针移动：拖框更尺寸 / 逐点更悬停预览；返回 true 时不走平移与命中。 */
  const move = (point: { x: number; y: number }, tol: number): boolean => {
    const rect = rectRef.current;
    if (rect !== null) {
      rectRef.current = rectMoveOf(rect, point);
      repaint();
      return true;
    }
    if (polyRef.current === null || !isPolyTool(createTool)) return false;
    polyRef.current = hoverOf({ proto, bone, tool: createTool, point, pending: polyRef.current, tol, snapOn: snapping });
    repaint();
    return true;
  };
  /** 指针抬起：拖框类落一次部件；逐点类只等回车 / 双击，不在抬手时收尾。 */
  const up = (): boolean => {
    const rect = rectRef.current;
    if (rect !== null) {
      const made = rectPartOf({ proto, bone, tool: createTool, rect, opts: createOpts });
      if (made !== null) {
        onDraftPart(made.part, bone, made.source);
      } else {
        onCreateDiscard?.();
      }
      rectRef.current = null;
      repaint();
      return true;
    }
    return isPolyTool(createTool);
  };
  /** 逐点创建时 Backspace / Ctrl+Z 回退最后一个待定点（含骨链）。 */
  const popPoint = (): boolean => {
    if (!isPolyTool(createTool)) return false;
    const draft = polyRef.current;
    if (draft === null || draft.points.length === 0) return false;
    const points = draft.points.slice(0, -1);
    polyRef.current = points.length === 0 ? null : { ...draft, points };
    if (createTool === 'bone') onBoneDraft?.(points.length);
    repaint();
    return true;
  };
  const preview = (ctx: CanvasRenderingContext2D, cam: Viewport): void => {
    drawCreatePreview(ctx, cam, createTool, rectRef.current, polyRef.current, createOpts);
  };

  useCreateKeys({ proto, bone, createTool, createOpts, finishKey, cancelKey, finish, cancel, onBackspace: popPoint });

  return { down, move, up, finish, cancel, preview };
}
