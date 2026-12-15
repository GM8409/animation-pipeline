// 姿态坞：`PoseChannels` 外面那层 `DockFrame`。
//
// 与 PropsDock 同一个理由（尺寸门禁）：三个坞都摊在 `Editor` 的 `Docks` 里时会顶到 80 行硬线。
import type { Clip } from '../../../contract/schema/clip.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { BoneNode } from '../../../runtime/bones.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { PoseChannels } from './PoseChannels.tsx';

export interface PoseDockProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly proto: Prototype | null;
  readonly bones: readonly BoneNode[];
  readonly at: number;
  readonly onPose: (clipId: string, set: { readonly instance: string; readonly bone: string; readonly deg: number; readonly at: number; readonly dur?: number }) => Promise<boolean>;
  readonly onClearPose: (clipId: string) => void;
  readonly onSelectBid: (bid: string | null) => void;
  /** 把播放头挪到本段内的某一时刻（逐帧按钮用）。 */
  readonly onSeekLocal: (local: number) => void;
  readonly status?: string;
}

export function PoseDock(props: PoseDockProps) {
  return (
    <DockFrame id="pose" title="姿态通道" page="clip">
      <PoseChannels {...props} />
    </DockFrame>
  );
}
