// 剪辑页 · 姿态行：帧步进 / 角度 / 沿用上一块 / 写入
//
// 从 `PoseChannels` 拆出来（2026-12-14）：坞本身是 83 行的冻结档，逐帧按钮一进就超线；
// 而且这一行的语义独立——它只跟"此刻是哪个姿态块"有关，跟"选哪个通道"无关。
//
// 只写 clip 里的 `pose:<骨>`，不写 proto.json：这是剪辑页唯一能碰到的"骨"。
import { coveringOf, heldDegOf, stepBy } from './pose-frame.ts';
import type { PoseSpan } from './pose-frame.ts';

export interface PoseRowProps {
  readonly spans: readonly PoseSpan[];
  readonly at: number;
  readonly deg: string;
  readonly onDeg: (next: string) => void;
  readonly onSeekLocal: (local: number) => void;
  readonly onWrite: (deg: number) => void;
  readonly onClearPose: () => void;
  readonly status?: string;
}

const num = (value: string): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export function PoseRow({ spans, at, deg, onDeg, onSeekLocal, onWrite, onClearPose, status }: PoseRowProps) {
  const here = coveringOf(spans, at);
  const held = heldDegOf(spans, at);
  const canReuse = held !== null && held.deg !== num(deg);

  return (
    <div data-testid="pose-row">
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }} data-testid="pose-here" data-bid={here?.bid ?? ''} data-held={held?.bid ?? ''}>
        <button type="button" data-testid="pose-prev-frame" title="播放头往前一帧（1/30s）" onClick={() => onSeekLocal(stepBy(at, -1))}>
          ‹ 帧
        </button>
        <span style={{ color: '#6f6f7a' }}>{(at * 1000).toFixed(0)}ms</span>
        <button type="button" data-testid="pose-next-frame" title="播放头往后一帧（1/30s）" onClick={() => onSeekLocal(stepBy(at, 1))}>
          帧 ›
        </button>
        <span style={{ color: '#6f6f7a' }}>{here === null ? '此刻无块：写入会新建' : `此刻覆盖 ${here.bid}`}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
        <input
          type="number"
          aria-label="姿态角"
          data-testid="pose-deg"
          value={deg}
          onChange={(event) => onDeg(event.target.value)}
          style={{ width: 64, background: '#16161c', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 4px' }}
        />
        <button
          type="button"
          data-testid="pose-reuse"
          disabled={!canReuse}
          title={held === null ? '此刻之前没有姿态块，无从沿用' : `沿用 ${held.bid} 的 ${held.deg}°（不改播放头）`}
          onClick={() => {
            if (held !== null) onDeg(String(held.deg));
          }}
        >
          沿用上一块
        </button>
        <button
          type="button"
          data-testid="pose-write"
          onClick={() => {
            const value = num(deg);
            if (value !== null) onWrite(value);
          }}
        >
          {here === null ? '在此时刻写姿态' : `改写 ${here.bid}`}
        </button>
        <button type="button" data-testid="pose-clear" title="删掉本段全部 pose:<骨> 行为块（不只这个实例）" onClick={onClearPose}>
          复位本段姿态
        </button>
      </div>
      {status === undefined ? null : (
        <p style={{ color: '#6f6f7a', margin: '4px 0 0' }} data-testid="pose-status">
          {status}
        </p>
      )}
    </div>
  );
}