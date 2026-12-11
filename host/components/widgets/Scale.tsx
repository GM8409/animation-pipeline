// B2c · 刻度尺：纯函数出刻度，组件只画
//
// 刻度是**函数**不是状态：`pxPerSec` 一变，刻度重算，没有"上一次的刻度"要同步。
// 拍子（`project.beats`）画成一条竖线 + 意图标签，它不是行为的边界，只是参考线。
import type { Secs } from '../../../contract/types';

export interface Tick {
  readonly at: Secs;
  readonly label: string;
}

export interface BeatMark {
  readonly at: Secs;
  readonly intent?: string;
}

/**
 * 刻度：按整数步进而不是 `for (t = 0; t <= duration; t += step)`——后者累加浮点会漏掉末刻度。
 * 1 秒以内的间隔用小数标（0.5s），否则整数。`step` 由调用方给：密度是显示决定，不靠时长猜。
 */
export function ticksOf(duration: Secs, step: Secs): Tick[] {
  if (!(step > 0)) throw new Error(`刻度间隔必须大于 0，收到 ${step}`);
  const count = Math.floor(duration / step + 1e-9);
  const ticks: Tick[] = [];
  for (let i = 0; i <= count; i += 1) {
    const at = i * step;
    ticks.push({ at, label: step < 1 ? `${Number(at.toFixed(2))}s` : `${at}s` });
  }
  return ticks;
}

export interface ScaleProps {
  readonly duration: Secs;
  /** 每秒多少像素。刻度位置与行为块共用这一个数，两处各算一次就会错位。 */
  readonly pxPerSec: number;
  readonly step?: Secs;
  readonly beats?: readonly BeatMark[];
}

export function Scale({ duration, pxPerSec, step = 1, beats = [] }: ScaleProps) {
  const ticks = ticksOf(duration, step);
  return (
    <div className="scale" data-testid="scale" style={{ position: 'relative', height: 20 }}>
      {ticks.map((tick) => (
        <span
          key={tick.at}
          className="scale-tick"
          data-at={tick.at}
          style={{ position: 'absolute', left: tick.at * pxPerSec, fontSize: 10 }}
        >
          {tick.label}
        </span>
      ))}
      {beats.map((beat) => (
        <span
          key={`beat-${beat.at}-${beat.intent ?? ''}`}
          className="scale-beat"
          data-intent={beat.intent ?? ''}
          style={{
            position: 'absolute',
            left: beat.at * pxPerSec,
            top: 0,
            bottom: 0,
            width: 1,
            background: '#6b7280',
          }}
        />
      ))}
    </div>
  );
}
