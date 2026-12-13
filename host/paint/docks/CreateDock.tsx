// 创建几何坞：draw 的 `dock-create`（线 / 矩形 / 圆形 / 多边形 / 骨）。
//
// 对象态可用；矩形 / 圆形拖框，线 / 多边形逐点点击，骨链逐点画；回车 / 双击收尾。
// 选项只决定“点集怎么生成”：圆角是创建期切角，不是实例态的平滑算法。
import { DockFrame } from '../../components/dock/DockFrame.tsx';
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

function Slider({
  label,
  testId,
  value,
  min,
  max,
  onCommit,
  suffix,
}: {
  readonly label: string;
  readonly testId: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onCommit: (next: number) => void;
  readonly suffix: string;
}) {
  return (
    <label className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
      <span className="muted">{label}</span>
      <input
        type="range"
        data-testid={testId}
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(event) => onCommit(Number(event.target.value))}
        style={{ flex: 1, minWidth: 60 }}
      />
      <span className="muted" style={{ width: 40, textAlign: 'right' }}>
        {value}
        {suffix}
      </span>
    </label>
  );
}

function Options({
  tool,
  opts,
  onOpt,
}: {
  readonly tool: PaintCreateTool;
  readonly opts: CreateOptions;
  readonly onOpt: (next: CreateOptions) => void;
}) {
  if (tool === 'circle') {
    return (
      <label className="row" style={{ justifyContent: 'space-between' }}>
        <span className="muted">顶点数</span>
        <input
          type="number"
          data-testid="paint-opt-verts"
          min={3}
          max={512}
          value={opts.verts ?? 24}
          onChange={(event) => onOpt({ verts: Math.min(512, Math.max(3, Number(event.target.value))) })}
          style={{ width: 64 }}
        />
      </label>
    );
  }
  if (tool === 'bone') return null;
  return (
    <>
      {tool === 'rect' ? (
        <div className="row" style={{ gap: 4 }}>
          <span className="muted">形状</span>
          <button type="button" data-testid="paint-opt-free" data-on={opts.rectShape !== 'square' ? '1' : '0'} onClick={() => onOpt({ rectShape: 'free' })}>
            自由
          </button>
          <button type="button" data-testid="paint-opt-square" data-on={opts.rectShape === 'square' ? '1' : '0'} onClick={() => onOpt({ rectShape: 'square' })}>
            正方形
          </button>
        </div>
      ) : null}
      {tool === 'poly' ? (
        <label className="row" style={{ justifyContent: 'space-between' }}>
          <span className="muted">点吸附</span>
          <input
            type="checkbox"
            data-testid="paint-opt-snap"
            checked={opts.snap !== false}
            onChange={(event) => onOpt({ snap: event.target.checked })}
          />
        </label>
      ) : null}
      <Slider label="圆角" testId="paint-opt-fillet" value={opts.fillet ?? 0} min={0} max={50} suffix="%" onCommit={(fillet) => onOpt({ fillet })} />
      <Slider label="插值点" testId="paint-opt-segs" value={opts.segs ?? 4} min={0} max={32} suffix=" 点" onCommit={(segs) => onOpt({ segs })} />
    </>
  );
}

export interface BrushDock {
  readonly on: boolean;
  readonly eraser: import('../hooks/usePaintBrush.ts').EraseMode;
  readonly color: string;
  readonly width: number;
  readonly alpha: number;
  readonly count: number;
  readonly target: string | null;
  readonly toggle: () => void;
  readonly setEraser: (next: import('../hooks/usePaintBrush.ts').EraseMode) => void;
  readonly setColor: (next: string) => void;
  readonly setWidth: (next: number) => void;
  readonly setAlpha: (next: number) => void;
  readonly clear: () => void;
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
  brush,
  onBrushFinish = () => undefined,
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
  /** 手绘会话（M2-01）：按钮 + 颜色 / 粗细 / 浓度 + 完成 / 清空。 */
  readonly brush?: BrushDock;
  readonly onBrushFinish?: () => void;
}) {
  return (
    <DockFrame id="create" title="创建几何">
      <div className="row" style={{ marginBottom: 6, flexWrap: 'wrap', justifyContent: 'flex-start' }}>
        {TOOLS.map((tool) => (
          <button
            key={tool}
            type="button"
            data-testid={tool === 'rect' ? 'paint-rect' : `paint-create-${tool}`}
            data-on={createTool === tool ? '1' : '0'}
            disabled={hasPending || (tool === 'bone' ? boneAction?.enabled === false : shapeAction?.enabled === false)}
            title={(tool === 'bone' ? boneAction?.reason : shapeAction?.reason) || NOTES[tool]}
            onClick={() => onTool(createTool === tool ? null : tool)}
          >
            {CREATE_LABELS[tool]}
          </button>
        ))}
      </div>
      {createTool !== null && onOpt !== undefined ? <Options tool={createTool} opts={createOpts} onOpt={onOpt} /> : null}
      {brush === undefined ? null : (
        <div style={{ marginTop: 8, borderTop: '1px solid #ffffff14', paddingTop: 6 }}>
          <BrushPanel brush={brush} onFinish={onBrushFinish} />
        </div>
      )}
      {hasPending || bonePending ? (
        <>
          <div className="row" style={{ gap: 6, marginTop: 6, justifyContent: 'flex-start' }}>
            <button type="button" data-testid="paint-create-done" style={{ flex: 1 }} onClick={onFinish}>
              完成
            </button>
            <button type="button" data-testid="paint-create-cancel" style={{ flex: 1 }} onClick={onCancel}>
              取消
            </button>
          </div>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {bonePending
              ? '正在创建骨链：继续点击增加折点；点「完成」整链落盘，点「取消」放弃。'
              : `已生成「${pendingName ?? '新实例'}」，这里的选项会实时作用于它；点「取消」删除这个实例。`}
          </p>
        </>
      ) : (
        <p className="muted" style={{ margin: '4px 0 0' }}>
          {createTool === null ? '选一个类型：矩形 / 圆形拖框，线 / 多边形逐点。' : NOTES[createTool]}
        </p>
      )}
    </DockFrame>
  );
}

/**
 * 画笔区块本体（M2-01/02）：对象态挂在「创建几何」坞，编辑态单独成一坞。
 * 只吃 `BrushDock`，所以两处共用同一套按钮与文案。
 */
export function BrushPanel({ brush, onFinish }: { readonly brush: BrushDock; readonly onFinish: () => void }) {
  return (
    <>
      <button
        type="button"
        data-testid="paint-brush"
        data-on={brush.on ? '1' : '0'}
        style={{ width: '100%' }}
        title="手绘：按住左键作画；完成后生成手绘实例，或清空丢弃本批"
        onClick={brush.toggle}
      >
        {brush.on ? '收笔（关画笔）' : '画笔'}
      </button>
      <div className="row" style={{ gap: 6, marginTop: 6, justifyContent: 'flex-start' }}>
        <button
          type="button"
          data-testid="paint-eraser-whole"
          data-on={brush.eraser === 'whole' ? '1' : '0'}
          title="橡皮 · 整笔：擦到哪一笔就整笔删掉"
          style={{ flex: 1 }}
          onClick={() => brush.setEraser(brush.eraser === 'whole' ? 'off' : 'whole')}
        >
          橡皮 · 整笔
        </button>
        <button
          type="button"
          data-testid="paint-eraser-fine"
          data-on={brush.eraser === 'fine' ? '1' : '0'}
          title="橡皮 · 精细：按半径把笔迹切开，断口宽度 = 粗细值"
          style={{ flex: 1 }}
          onClick={() => brush.setEraser(brush.eraser === 'fine' ? 'off' : 'fine')}
        >
          橡皮 · 精细
        </button>
      </div>
      {brush.eraser === 'off' ? null : (
        <p className="muted" data-testid="paint-eraser-note" style={{ margin: '4px 0 0' }}>
          按住左键在笔迹上擦：{brush.eraser === 'fine' ? '按半径切开' : '整笔删除'}（半径 = 粗细 {brush.width}）。
        </p>
      )}
      {brush.on ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
          <span style={{ width: 40, color: '#8a8a96' }}>颜色</span>
          <input
            type="color"
            data-testid="paint-brush-color"
            aria-label="画笔颜色"
            value={brush.color}
            onChange={(event) => brush.setColor(event.target.value)}
            style={{ width: 40, height: 24, padding: 0 }}
          />
          <span style={{ width: 40, color: '#8a8a96' }}>粗细</span>
          <input
            type="range"
            data-testid="paint-brush-width"
            aria-label="画笔粗细"
            min={1}
            max={40}
            value={brush.width}
            onChange={(event) => brush.setWidth(Number(event.target.value))}
            style={{ flex: 1 }}
          />
          <span className="muted" style={{ width: 28, textAlign: 'right' }}>{brush.width}</span>
        </div>
      ) : null}
      {brush.on || brush.eraser !== 'off' ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <span style={{ width: 40, color: '#8a8a96' }}>{brush.on ? '浓度' : '半径'}</span>
          <input
            type="range"
            data-testid={brush.on ? 'paint-brush-alpha' : 'paint-eraser-radius'}
            aria-label={brush.on ? '画笔浓度' : '橡皮半径'}
            min={5}
            max={100}
            value={brush.on ? Math.round(brush.alpha * 100) : brush.width}
            onChange={(event) => (brush.on ? brush.setAlpha(Number(event.target.value) / 100) : brush.setWidth(Number(event.target.value)))}
            style={{ flex: 1 }}
          />
          <span className="muted" style={{ width: 28, textAlign: 'right' }}>{brush.on ? `${Math.round(brush.alpha * 100)}%` : brush.width}</span>
        </div>
      ) : null}
      {brush.on || brush.eraser !== 'off' || brush.count > 0 ? (
        <>
          <div className="row" style={{ gap: 6, marginTop: 6, justifyContent: 'flex-start' }}>
            <button type="button" data-testid="paint-brush-done" style={{ flex: 1 }} disabled={brush.count === 0} onClick={onFinish}>
              完成
            </button>
            <button type="button" data-testid="paint-brush-clear" style={{ flex: 1 }} disabled={brush.count === 0} onClick={brush.clear}>
              清空
            </button>
          </div>
          <p className="muted" data-testid="paint-brush-note" style={{ margin: '4px 0 0' }}>
            {brush.count === 0
              ? '按住左键作画；完成后生成手绘实例，或清空丢弃本批'
              : `${brush.count} 笔待处理 · ${brush.target === null ? '完成后生成手绘实例' : `完成后追加到「${brush.target}」`}`}
          </p>
        </>
      ) : null}
    </>
  );
}
