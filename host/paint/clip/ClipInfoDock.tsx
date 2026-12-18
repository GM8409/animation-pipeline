// 剪辑区右坞 · 片段属性：目前只留片段名（2026-12-17）。
//
// 之前还挂着「当前时长 / 增加时长」两行，但段长拖时间轴尾部就能改，摆在这里只是占高度
// （原本还想在这里加入场 / 出场转场，先不做）。保留 data-testid="clip-info" / "clip-info-id"。
import type { Clip } from '../../../contract/schema/clip.ts';
import { Empty } from '../../components/atoms/Empty.tsx';
import { DockFrame } from '../../components/dock/DockFrame.tsx';

export function ClipInfoDock({ clip }: { readonly clip: Clip | null }) {
  return (
    <DockFrame id="clip-info" title="片段属性" page="clip">
      {clip === null ? (
        <Empty>还没有选中片段。</Empty>
      ) : (
        <div className="clip-info" data-testid="clip-info" data-clip={clip.id}>
          <label className="row clip-info-row">
            <span>名称</span>
            <input data-testid="clip-info-id" type="text" readOnly value={clip.id} />
          </label>
        </div>
      )}
    </DockFrame>
  );
}