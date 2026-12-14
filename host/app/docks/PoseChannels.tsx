// 剪辑页 · 姿态通道（2026-12-13 拍板；2026-12-14 加逐帧）
//
// `pose:<骨>` 是剪辑页唯一能碰到的“骨”：它只是这个素材实例的一个行为通道，
// 不是骨架结构编辑。这里不出现骨树、父骨、静息角、骨长、绑定、删骨；那些属于绘画台。
//
// 一个素材 = 一个实例：通道列表从当前选中实例的 proto 派生，写姿态也只写当前 clip 里的
// `pose:<骨>` 行为块，不写 proto.json。
//
// 2026-12-14：逐帧那一行搬 `PoseRow.tsx`（坞本身是 83 行冻结档），纯算术搬 `pose-frame.ts`。
import { useEffect, useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneNode } from '../../../runtime/bones.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { PoseRow } from './PoseRow.tsx';
import { heldDegOf, spansOf } from './pose-frame.ts';

export interface PoseChannelsProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly proto: Prototype | null;
  readonly bones: readonly BoneNode[];
  /** 当前播放头在本段内的时刻（`pose:<骨>` 的 `at` 用的是局部时刻）。 */
  readonly at: number;
  readonly onPose: (clipId: string, set: { readonly instance: string; readonly bone: string; readonly deg: number; readonly at: number; readonly dur?: number }) => Promise<boolean>;
  readonly onClearPose: (clipId: string) => void;
  readonly onSelectBid: (bid: string | null) => void;
  /** 把播放头挪到本段内的某一时刻（逐帧与“跳到这块”都走它）。 */
  readonly onSeekLocal: (local: number) => void;
  readonly status?: string;
}

export function PoseChannels({ clip, instanceId, proto, bones, at, onPose, onClearPose, onSelectBid, onSeekLocal, status }: PoseChannelsProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [deg, setDeg] = useState('0');

  // 换实例时把通道选择收回到第一根骨：上一只素材的骨名在这里没有意义。
  const firstBone = bones[0]?.id ?? null;
  useEffect(() => {
    setPicked(firstBone);
  }, [instanceId, firstBone]);

  const alive = clip !== null && instanceId !== null && proto !== null && proto.engine === 'fig';
  const channel = picked === null ? null : bones.find((bone) => bone.id === picked) ?? null;
  const spans = alive && channel !== null ? spansOf(clip.behaviors, instanceId, channel.id) : [];
  const key = spans.map((span) => `${span.bid}:${span.at}:${span.deg}`).join('|');

  // 播放头一动就把“此刻的角度”带进输入框：逐帧调动作的前提是框里显示的是这帧的值，
  // 否则每帧都要手输一遍，且很容易在没看清现值时就改写掉。
  useEffect(() => {
    const held = heldDegOf(spans, at);
    if (held !== null) setDeg(String(held.deg));
  }, [at, key, picked]);

  if (clip === null || instanceId === null) return <Empty>先选一个素材实例。</Empty>;
  if (proto === null || proto.engine !== 'fig') return <Empty>程序化实例没有骨通道；它仍然是一个素材实例。</Empty>;
  if (bones.length === 0) return <Empty>这个素材没有骨：剪辑页只保留实例，姿态通道为空。</Empty>;

  return (
    <div data-testid="pose-channels" data-instance={instanceId}>
      <p style={{ color: '#6f6f7a', margin: '0 0 4px' }}>只读通道：写的是本段行为，不是素材结构。</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} data-testid="pose-channel-list">
        {bones.map((bone) => (
          <button
            key={bone.id}
            type="button"
            data-testid={`pose-channel-${bone.id}`}
            data-on={bone.id === picked ? '1' : '0'}
            onClick={() => setPicked(bone.id)}
          >
            {bone.name ?? bone.id}
          </button>
        ))}
      </div>
      {channel === null ? null : (
        <div style={{ marginTop: 6 }} data-testid="pose-channel-body" data-bone={channel.id}>
          <div style={{ color: '#6f6f7a' }}>
            {channel.name ?? channel.id} · 本段 {spans.length} 块
          </div>
          {spans.map((span) => (
            <button
              key={span.bid}
              type="button"
              data-testid={`pose-track-${span.bid}`}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', color: 'inherit', border: 0, cursor: 'pointer' }}
              onClick={() => {
                onSelectBid(span.bid);
                onSeekLocal(span.at);
              }}
            >
              {span.bid} · {span.at}s → {(span.at + span.dur).toFixed(2)}s · {span.deg}°
            </button>
          ))}
          <PoseRow
            spans={spans}
            at={at}
            deg={deg}
            onDeg={setDeg}
            onSeekLocal={onSeekLocal}
            onWrite={(value) => {
              void onPose(clip.id, { instance: instanceId, bone: channel.id, deg: value, at, dur: 0.3 });
            }}
            onClearPose={() => onClearPose(clip.id)}
            status={status}
          />
        </div>
      )}
    </div>
  );
}