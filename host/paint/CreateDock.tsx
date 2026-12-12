// 创建几何坞：draw 的 `dock-create`（线 / 矩形 / 圆形 / 多边形 / 骨）。
//
// 对象态可用；矩形 / 圆形拖框，线 / 多边形逐点点击，回车 / 双击收尾。
// 选项只决定“点集怎么生成”：圆角是创建期切角，不是实例态的平滑算法。
// 骨链创建还没接：运行时 `BoneEdit.add` 只能挂到父骨末端，任意折点需要先扩创建契约。
import { DockFrame } from '../components/dock/DockFrame.tsx';
import { CREATE_LABELS } from './paint-create.ts';
import type { CreateOptions, PaintCreateTool } from './paint-create.ts';

const TOOLS: readonly PaintCreateTool[] = ['line', 'rect', 'circle', 'poly', 'bone'];

const NOTES: Record<PaintCreateTool, string> = {
  line: '线：逐点点击，不自动闭合；回车 / 右键 / 双击结束，Esc 取消。',
  rect: '矩形：在画布上拖框，抬手落四角一面；工具不退出，可接着拖。',
  circle: '圆形：在画布上拖框，按顶点数落一圈；不自动圆滑。',
  poly: '多边形：逐点点击，吸附附近点；首点可吸附闭合，回车 / 右键 / 双击结束。',
  bone: '骨链创建还没接：当前运行时只能把新骨挂到父骨末端。',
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

export function CreateDock({
  createTool,
  createOpts = {},
  onTool,
  onOpt,
  hasPending = false,
  pendingName = null,
  onFinish = () => undefined,
  onCancel = () => undefined,
}: {
  readonly createTool: PaintCreateTool | null;
  readonly createOpts?: CreateOptions;
  readonly onTool: (tool: PaintCreateTool | null) => void;
  readonly onOpt?: (next: CreateOptions) => void;
  readonly hasPending?: boolean;
  readonly pendingName?: string | null;
  readonly onFinish?: () => void;
  readonly onCancel?: () => void;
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
            disabled={tool === 'bone' || hasPending}
            title={NOTES[tool]}
            onClick={() => onTool(createTool === tool ? null : tool)}
          >
            {CREATE_LABELS[tool]}
          </button>
        ))}
      </div>
      {createTool !== null && onOpt !== undefined ? <Options tool={createTool} opts={createOpts} onOpt={onOpt} /> : null}
      {hasPending ? (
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
            已生成「{pendingName ?? '新实例'}」，这里的选项会实时作用于它；点「取消」删除这个实例。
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
