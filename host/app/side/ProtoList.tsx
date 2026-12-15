// 素材清单：工程里的每份原型一行，显示 kind / engine / 规模 / 本段已用几个实例。
//
// 点一行 = 在本段造一个实例（`onCreate`，与旧 ＋ 按钮同一条落盘口）；
// 「改」跳绘画台带这份素材过去（`gotoPaint`）。
//
// 诚实口径：目前原型只有 fig / code / host 三类，契约里没有位图 / 视频类型，
// 所以这里不放假的"导入图片"按钮——唯一真入口是"从绘画台新建素材"。
import { clipAt } from '../../../runtime/render.ts';
import type { Stage } from '../../../runtime/render.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { measureFig } from '../../../runtime/interpreters/fig.ts';
import { gotoPaint } from '../../nav.ts';

export interface ProtoListProps {
  readonly prototypes: readonly Prototype[];
  readonly disabled: boolean;
  readonly onCreate: (proto: string) => void;
  readonly stage: Stage | null;
  readonly t: number;
  readonly selectedId: string | null;
}

/** 每份素材一行的副信息：fig 量部件 / 骨 / 静息盒尺寸；code 是脚本文件；host 是外部合成器。 */
function metaOf(proto: Prototype): string {
  if (proto.engine === 'fig') {
    const box = measureFig(proto, {});
    const size = box.w > 0 ? ` · ${Math.round(box.w)}×${Math.round(box.h)}` : '';
    return `${proto.parts.length} 部件 · ${proto.bones.length} 骨${size}`;
  }
  if (proto.engine === 'code') return `脚本 ${proto.file}`;
  return '外部合成器';
}

export function ProtoList({ prototypes, disabled, onCreate, stage, t, selectedId }: ProtoListProps) {
  const clip = stage === null ? null : clipAt(stage, t).clip;
  /**
   * 本段已用了几个这份素材：按实例 id 去重——同一个实例即使有多个 appear 块也只算 1。
   * 这个数字是给人判断"这份素材用了几次"的，按块数会重复计，就是错数。
   */
  const usedOf = (kind: string): number => {
    const ids = new Set<string>();
    for (const b of clip?.behaviors ?? []) {
      if (b.action !== 'appear') continue;
      if ((b.params as { proto?: string }).proto !== kind) continue;
      if (typeof b.id === 'string') ids.add(b.id);
    }
    return ids.size;
  };

  return (
    <>
      <h2>素材（点一行 = 在本段造一个实例）</h2>
      <div data-testid="proto-list" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {prototypes.map((proto) => (
          <div key={proto.kind} data-testid={`proto-row-${proto.kind}`} style={{ display: 'flex', gap: 4, alignItems: 'stretch' }}>
            <button
              type="button"
              data-testid={`create-${proto.kind}`}
              disabled={disabled}
              onClick={() => onCreate(proto.kind)}
              style={{ flex: 1, textAlign: 'left', background: 'transparent', border: '1px solid #2c2c36', borderRadius: 4, color: 'inherit', padding: '4px 8px', cursor: disabled ? 'default' : 'pointer' }}
            >
              <span style={{ fontWeight: 600 }}>{proto.kind}</span> <span className="muted">{proto.engine}</span>
              <div className="muted" style={{ fontSize: 11 }}>
                {metaOf(proto)} · 本段 {usedOf(proto.kind)} 个实例
              </div>
            </button>
            <button
              type="button"
              data-testid={`paint-${proto.kind}`}
              title="去绘画台改这份素材（骨 / 部件 / 绑定都在那边）"
              onClick={() => gotoPaint(t, selectedId, proto.kind)}
            >
              改
            </button>
          </div>
        ))}
      </div>
      <h2>素材入口</h2>
      <button type="button" data-testid="new-proto" onClick={() => gotoPaint(t, null, null)}>
        从绘画台新建素材
      </button>
      <p className="muted" style={{ fontSize: 11, margin: '4px 0 0' }}>
        位图 / 视频素材要等原型契约（schema）扩出对应类型才能导入；现在素材都在绘画台里做。
      </p>
    </>
  );
}
