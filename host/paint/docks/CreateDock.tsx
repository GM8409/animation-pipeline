// 创建几何坞：draw 的 `dock-create`（线 / 矩形 / 圆形 / 多边形 / 骨）。
//
// 对象态可用；矩形 / 圆形拖框，线 / 多边形逐点点击，骨链逐点画；回车 / 双击收尾。
// 选项只决定“点集怎么生成”：圆角是创建期切角，不是实例态的平滑算法。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { Check } from '../../components/ui/Check.tsx';
import { Slider } from '../../components/ui/Slider.tsx';
import { BRUSH_WIDTH_MAX, BRUSH_WIDTH_MIN, BRUSH_WIDTH_STEP } from '../ops/paint-brush-metrics.ts';
import { CREATE_LABELS } from '../ops/paint-create.ts';
import type { CreateOptions, PaintCreateTool } from '../ops/paint-create.ts';

const TOOLS: readonly PaintCreateTool[] = ['line', 'rect', 'circle', 'poly', 'bone'];

const NOTES: Record<PaintCreateTool, string> = {
  line: '线：逐点点击，不自动闭合；回车 / 右键 / 双击结束，Esc 取消。',
  rect: '矩形：在画布上拖框，抬手落四角一面；工具不退出，可接着拖。',
  circle: '圆形：在画布上拖框，按顶点数落一圈；不自动圆滑。',
  poly: '多边形：逐点点击，吸附附近点；首点可吸附闭合，回车 / 右键 / 双击结束。',
  bone: '骨：连续点击画骨链，第一点设起点，之后每击增加一个折点；完成 / 回车整链创建，取消 / Esc 放弃。',
};

function Options({
  tool,
  opts,
  onOpt,
  refReady,
}: {
  readonly tool: PaintCreateTool;
  readonly opts: CreateOptions;
  readonly onOpt: (next: CreateOptions) => void;
  readonly refReady: boolean;
}) {
  if (tool === 'bone') return null;
  const closed = tool === 'rect' || tool === 'circle' || tool === 'poly';
  return (
    <>
      {tool === 'circle' ? (
        <label className="row">
          <span className="note">顶点数</span>
          <input
            type="number"
            data-testid="paint-opt-verts"
            min={3}
            max={512}
            value={opts.verts ?? 24}
            onChange={(event) => onOpt({ verts: Math.min(512, Math.max(3, Number(event.target.value))) })}
          />
        </label>
      ) : null}
      {tool === 'rect' ? (
        <div className="row">
          <span>形状</span>
          <div className="seg">
            <button type="button" className={opts.rectShape !== 'square' ? 'on' : undefined} data-testid="paint-opt-free" data-on={opts.rectShape !== 'square' ? '1' : undefined} onClick={() => onOpt({ rectShape: 'free' })}>
              自由
            </button>
            <button type="button" className={opts.rectShape === 'square' ? 'on' : undefined} data-testid="paint-opt-square" data-on={opts.rectShape === 'square' ? '1' : undefined} onClick={() => onOpt({ rectShape: 'square' })}>
              正方形
            </button>
          </div>
        </div>
      ) : null}
      {tool === 'poly' ? (
        <Check label="点吸附" testId="paint-opt-snap" checked={opts.snap !== false} onChange={(next) => onOpt({ snap: next })} />
      ) : null}
      {closed ? (
        <label className="row" title={refReady ? '落件时按图形轮廓从当前参考图抠出纹理；之后蒙皮 / 手绘会随网格一起变形' : '先在「参考图」坞选择一张参考图'}>
          <span>提取纹理</span>
          <input
            type="checkbox"
            data-testid="paint-opt-ref-texture"
            checked={refReady && opts.fromRef === true}
            disabled={!refReady}
            aria-label="从参考图提取纹理"
            onChange={(event) => onOpt({ fromRef: event.currentTarget.checked })}
          />
        </label>
      ) : null}
      <Slider label="圆角" showLabel testId="paint-opt-fillet" value={opts.fillet ?? 0} min={0} max={50} format={(v) => `${v}%`} onInput={(fillet) => onOpt({ fillet })} />
      <Slider label="插值点" showLabel testId="paint-opt-segs" value={opts.segs ?? 4} min={0} max={32} format={(v) => `${v} 点`} onInput={(segs) => onOpt({ segs })} />
    </>
  );
}

export interface BrushDock {
  readonly on: boolean;
  readonly eraser: import('../ops/paint-brush-metrics.ts').EraseMode;
  readonly color: string;
  readonly width: number;
  readonly alpha: number;
  readonly count: number;
  readonly target: string | null;
  readonly toggle: () => void;
  readonly setEraser: (next: import('../ops/paint-brush-metrics.ts').EraseMode) => void;
  readonly setColor: (next: string) => void;
  readonly setWidth: (next: number) => void;
  readonly setAlpha: (next: number) => void;
  readonly clear: () => void;
}

function CreateFooter({
  createTool,
  hasPending,
  bonePending,
  pendingName,
  onFinish,
  onCancel,
}: {
  readonly createTool: PaintCreateTool;
  readonly hasPending: boolean;
  readonly bonePending: boolean;
  readonly pendingName: string | null;
  readonly onFinish: () => void;
  readonly onCancel: () => void;
}) {
  const canAct = hasPending || bonePending;
  return (
    <>
      <div className="btns">
        <button type="button" data-testid="paint-create-done" disabled={!canAct} onClick={onFinish}>
          完成
        </button>
        <button type="button" data-testid="paint-create-cancel" disabled={!canAct} onClick={onCancel}>
          取消
        </button>
      </div>
      <p className="note">
        {bonePending
          ? '正在创建骨链：继续点击增加折点；点「完成」整链落盘，点「取消」放弃。'
          : hasPending
            ? `已生成「${pendingName ?? '新实例'}」，这里的选项会实时作用于它；点「取消」删除这个实例。`
            : NOTES[createTool]}
      </p>
    </>
  );
}

export function CreateDock({
  createTool,
  createOpts = {},
  onTool,
  onOpt,
  hasPending = false,
  bonePending = false,
  pendingName = null,
  onFinish = () => undefined,
  onCancel = () => undefined,
  shapeAction,
  boneAction,
  refReady = false,
}: {
  readonly createTool: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  readonly onTool: (tool: PaintCreateTool | null) => void;
  readonly onOpt?: (next: CreateOptions) => void;
  readonly hasPending?: boolean;
  /** 骨链已经点了至少一个点：亮「完成 / 取消」，但没有实例可删除。 */
  readonly bonePending?: boolean;
  readonly pendingName?: string | null;
  readonly onFinish?: () => void;
  readonly onCancel?: () => void;
  readonly shapeAction?: { readonly enabled: boolean; readonly reason: string };
  readonly boneAction?: { readonly enabled: boolean; readonly reason: string };
  /** 当前工程参考图已加载：决定「从参考图提取纹理」是否能勾。 */
  readonly refReady?: boolean;
}) {
  // 2026-12-17 定的口径（用户手测）：
  //   1) 点「创建」不预选类型，坞里先只有「类型」一格；
  //   2) 选中类别 → 级联选项 + 完成 / 取消一起出来，但还没创建实例，两颗按钮是灰的；
  //   3) 画布上落了待定件 → 完成 / 取消可点，级联选项仍能改（改一下实时重建待定件）。
  return (
    <DockFrame id="create" title="创建几何">
      {/* draw `#dock-create` 原文：类型是一组 `.seg` 分段按钮（不是一个一个按钮），
          完成/取消才是 `.btns`。 */}
      <div className="row">
        <span>类型</span>
        <div className="seg">
          {TOOLS.map((tool) => (
            <button
              key={tool}
              type="button"
              className={createTool === tool ? 'on' : undefined}
              aria-label={CREATE_LABELS[tool]}
              data-testid={tool === 'rect' ? 'paint-rect' : `paint-create-${tool}`}
              data-on={createTool === tool ? '1' : undefined}
              disabled={hasPending || (tool === 'bone' ? boneAction?.enabled === false : shapeAction?.enabled === false)}
              title={(tool === 'bone' ? boneAction?.reason : shapeAction?.reason) || NOTES[tool]}
              onClick={() => onTool(createTool === tool ? null : tool)}
            >
              {CREATE_LABELS[tool]}
            </button>
          ))}
        </div>
      </div>
      {/* 手绘不再塞这张卡：draw 里 `#dock-brush` 是**另一张卡**，只在画笔 / 橡皮开着时出现。
          两块内容挤一张卡会出现两对「完成」和第三段说明（2026-12-17 截图）。 */}
      {createTool === null ? (
        <p className="note">选一个类型：矩形 / 圆形拖框，线 / 多边形逐点。</p>
      ) : (
        <>
          {onOpt !== undefined ? <Options tool={createTool} opts={createOpts} onOpt={onOpt} refReady={refReady} /> : null}
          <CreateFooter
            createTool={createTool}
            hasPending={hasPending}
            bonePending={bonePending}
            pendingName={pendingName}
            onFinish={onFinish}
            onCancel={onCancel}
          />
        </>
      )}
    </DockFrame>
  );
}

/**
 * 画笔区块本体（M2-01/02）：对象态挂在「创建几何」坞，编辑态单独成一坞。
 * 只吃 `BrushDock`，所以两处共用同一套按钮与文案。
 *
 * 形态照 draw 的 `#dock-brush`：工具 / 擦除都是 `.seg` 分段（一个整体，不是一排散按钮），
 * 颜色粗细浓度是 `.row`，收尾是 `.btns`。
 */
export function BrushPanel({ brush, onFinish }: { readonly brush: BrushDock; readonly onFinish: () => void }) {
  const erasing = brush.eraser !== 'off';
  const widthText = brush.width.toFixed(3);
  return (
    <>
      <div className="row">
        <span>工具</span>
        <div className="seg">
          <button
            type="button"
            className={!erasing ? 'on' : undefined}
            data-testid="paint-brush"
            data-on={brush.on ? '1' : undefined}
            aria-label={brush.on ? '收笔（关画笔）' : '画笔'}
            title={brush.on ? '收笔：结束这批笔迹（切到选择会自动保存）' : '手绘：按住左键作画；切到选择会自动保存本批笔迹'}
            onClick={() => {
              if (erasing) brush.setEraser('off');
              if (!brush.on) brush.toggle();
            }}
          >
            笔刷
          </button>
          <button
            type="button"
            className={erasing ? 'on' : undefined}
            data-testid="paint-eraser"
            data-on={erasing ? '1' : undefined}
            aria-label="橡皮"
            title="橡皮：擦掉已画的笔迹（擦除方式在下一行选）"
            onClick={() => brush.setEraser(brush.eraser === 'off' ? 'fine' : 'off')}
          >
            橡皮
          </button>
        </div>
      </div>
      {erasing ? (
        <div className="row">
          <span>擦除</span>
          <div className="seg">
            <button
              type="button"
              className={brush.eraser === 'fine' ? 'on' : undefined}
              data-testid="paint-eraser-fine"
              data-on={brush.eraser === 'fine' ? '1' : undefined}
              aria-label="橡皮 · 精细"
              title="橡皮 · 精细：按半径把笔迹切开，断口宽度随粗细变化"
              onClick={() => brush.setEraser('fine')}
            >
              精细
            </button>
            <button
              type="button"
              className={brush.eraser === 'whole' ? 'on' : undefined}
              data-testid="paint-eraser-whole"
              data-on={brush.eraser === 'whole' ? '1' : undefined}
              aria-label="橡皮 · 整笔"
              title="橡皮 · 整笔：擦到哪一笔就整笔删掉"
              onClick={() => brush.setEraser('whole')}
            >
              整笔
            </button>
          </div>
        </div>
      ) : null}
      {erasing ? (
        <p className="note" data-testid="paint-eraser-note">
          按住左键在笔迹上擦：{brush.eraser === 'fine' ? '按光标圈挖洞 / 啃缺口' : '整笔删除'}（半径随粗细）。
        </p>
      ) : null}
      {brush.on ? (
        <label className="row">
          <span>颜色</span>
          <input
            type="color"
            data-testid="paint-brush-color"
            aria-label="画笔颜色"
            value={brush.color}
            onChange={(event) => brush.setColor(event.target.value)}
          />
        </label>
      ) : null}
      {brush.on || erasing ? (
        <label className="row">
          <span>粗细</span>
          <input
            type="range"
            data-testid={erasing ? 'paint-eraser-radius' : 'paint-brush-width'}
            aria-label={erasing ? '橡皮粗细' : '画笔粗细'}
            min={BRUSH_WIDTH_MIN}
            max={BRUSH_WIDTH_MAX}
            step={BRUSH_WIDTH_STEP}
            value={brush.width}
            onChange={(event) => brush.setWidth(Number(event.target.value))}
          />
          <b className="val">{widthText}</b>
        </label>
      ) : null}
      {brush.on ? (
        <label className="row">
          <span>浓度</span>
          <input
            type="range"
            data-testid="paint-brush-alpha"
            aria-label="画笔浓度"
            min={10}
            max={100}
            step={5}
            value={Math.round(brush.alpha * 100)}
            onChange={(event) => brush.setAlpha(Number(event.target.value) / 100)}
          />
          <b className="val">{Math.round(brush.alpha * 100)}%</b>
        </label>
      ) : null}
      {brush.on || erasing || brush.count > 0 ? (
        <>
          <div className="btns">
            <button type="button" data-testid="paint-brush-done" disabled={brush.count === 0} onClick={onFinish}>
              完成
            </button>
            <button type="button" data-testid="paint-brush-clear" disabled={brush.count === 0} onClick={brush.clear}>
              清空
            </button>
          </div>
          <p className="note" data-testid="paint-brush-note">
            {brush.count === 0
              ? '按住左键作画；完成后生成手绘实例，切到选择会自动保存本批，或清空丢弃'
              : `${brush.count} 笔待处理 · ${brush.target === null ? '完成后生成手绘实例' : `完成后追加到「${brush.target}」`}`}
          </p>
        </>
      ) : null}
    </>
  );
}
