// 剪辑页 · 姿态只读通道（2026-12-13 拍板）
//
// `pose:<骨>` 是剪辑页唯一能碰到的“骨”：它只是这个素材实例的一个行为通道，
// 不是骨架结构编辑。这里不出现骨树、父骨、静息角、骨长、绑定、删骨；那些属于绘画台。
//
// 一个素材 = 一个实例：通道列表从当前选中实例的 proto 派生，写姿态也只写当前 clip 里的
// `pose:<骨>` 行为块，不写 proto.json。
import { useEffect, useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneNode } from '../../../runtime/bones.ts';
import { Empty } from '../../components/atoms/Empty.tsx';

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
  readonly status?: string;
}

export function PoseChannels({ clip, instanceId, proto, bones, at, onPose, onClearPose, onSelectBid, status }: PoseChannelsProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [deg, setDeg] = useState('0');

  // 换实例时把通道选择收回到第一根骨：上一只素材的骨名在这里没有意义。
  const firstBone = bones[0]?.id ?? null;
  useEffect(() => {
    setPicked(firstBone);
  }, [instanceId, firstBone]);

  if (clip === null || instanceId === null) return <Empty>先选一个素材实例。</Empty>;
  if (proto === null || proto.engine !== 'fig') return <Empty>程序化实例没有骨通道；它仍然是一个素材实例。</Empty>;
  if (bones.length === 0) return <Empty>这个素材没有骨：剪辑页只保留实例，姿态通道为空。</Empty>;

  const channel = picked === null ? null : bones.find((bone) => bone.id === picked) ?? null;
  const tracks = channel === null ? [] : clip.behaviors.filter((behavior) => behavior.id === instanceId && behavior.action === `pose:${channel.id}`);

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
            {channel.name ?? channel.id} · 本段 {tracks.length} 块
          </div>
          {tracks.map((behavior) => (
            <button
              key={behavior.bid}
              type="button"
              data-testid={`pose-track-${behavior.bid}`}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', color: 'inherit', border: 0, cursor: 'pointer' }}
              onClick={() => onSelectBid(behavior.bid)}
            >
              {behavior.bid} · {behavior.at}s → {(behavior.at + behavior.dur).toFixed(2)}s
            </button>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
            <input
              type="number"
              aria-label="姿态角"
              data-testid="pose-deg"
              value={deg}
              onChange={(event) => setDeg(event.target.value)}
              style={{ width: 64, background: '#16161c', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '1px 4px' }}
            />
            <button
              type="button"
              data-testid="pose-write"
              onClick={() => {
                const value = Number(deg);
                if (!Number.isFinite(value)) return;
                void onPose(clip.id, { instance: instanceId, bone: channel.id, deg: value, at, dur: 0.3 });
              }}
            >
              在当前时刻写姿态
            </button>
            <button type="button" data-testid="pose-clear" title="删掉本段全部 pose:<骨> 行为块（不只这个实例）" onClick={() => onClearPose(clip.id)}>
              复位本段姿态
            </button>
          </div>
          {status === undefined ? null : (
            <p style={{ color: '#6f6f7a', margin: '4px 0 0' }} data-testid="pose-status">
              {status}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
