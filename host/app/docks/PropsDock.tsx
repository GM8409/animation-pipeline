// 属性坞：`Inspector` 外面那层 `DockFrame`（标题 / 折叠）。
//
// 单独一个文件的理由只有尺寸：`Editor` 的 `Docks` 把三个坞都摊在函数里时会顶到 80 行硬线。
// 顺带把"属性坞永远是 props 这一个 id"钉在这儿——将来要动标题或默认折叠，改一处。
import type { Clip } from '../../../contract/schema/clip.ts';
import { DockFrame } from '../../components/dock/DockFrame.tsx';
import { Inspector } from './Inspector.tsx';
import type { AddableVerb } from '../add-block.ts';
import type { BehaviorPatch } from '../patch.ts';
import type { SubPatch } from '../patch-subs.ts';

export interface PropsDockProps {
  readonly clip: Clip | null;
  readonly instanceId: string | null;
  readonly bid: string | null;
  readonly onSelectBid: (bid: string | null) => void;
  readonly onEdit: (clipId: string, bid: string, patch: BehaviorPatch) => void;
  readonly onAdd: (action: AddableVerb) => void;
  readonly onRemove?: (bid: string) => void;
  readonly onDelete: (id: string) => void;
  readonly status?: string;
  /** 字幕的那两句（第四态）：不给就永远只显示实例面板。 */
  readonly onSubPatch?: (bid: string, patch: SubPatch) => void;
  readonly onSubRemove?: (bid: string) => void;
  /** 播放头（段内时刻）：字幕面板据此显示"在播"。 */
  readonly at?: number;
}

export function PropsDock({ clip, instanceId, bid, onSelectBid, onEdit, onAdd, onRemove, onDelete, status, onSubPatch, onSubRemove, at }: PropsDockProps) {
  return (
    <DockFrame id="props" title="属性" page="clip">
      <Inspector
        clip={clip}
        instanceId={instanceId}
        bid={bid}
        onSelectBid={onSelectBid}
        onEdit={onEdit}
        onAdd={onAdd}
        onRemove={onRemove}
        status={status}
        onDelete={onDelete}
        onSubPatch={onSubPatch}
        onSubRemove={onSubRemove}
        at={at}
      />
    </DockFrame>
  );
}