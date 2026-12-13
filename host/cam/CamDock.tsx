// B4b · 摄像数值面板：关键帧列表 + 四个数 + 加/删
//
// 只回调，不写盘：`onPatch / onAdd / onDel` 由壳交给 `useEditCam`。
// 面板读的是"选中关键帧"的矩形，不是当前插值——编辑单位是 key（见 `keyAtOf`）。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Box } from '../../contract/types.ts';
import { Empty } from '../components/atoms/Empty.tsx';
import { NumberInput } from '../components/atoms/NumberInput.tsx';
import { camBlocksOf } from '../../runtime/channels.ts';

export interface CamDockProps {
  readonly clip: Clip;
  readonly keyAt: number | null;
  readonly onSelect: (at: number) => void;
  readonly onPatch: (rect: Box) => void;
  readonly onAdd: () => void;
  readonly onDel: () => void;
  readonly status: string | undefined;
  readonly busy: boolean;
}

const FIELDS = [
  { key: 'x', label: 'x' },
  { key: 'y', label: 'y' },
  { key: 'w', label: 'w', min: 1 },
  { key: 'h', label: 'h', min: 1 },
] as const;

export function CamDock({ clip, keyAt, onSelect, onPatch, onAdd, onDel, status, busy }: CamDockProps) {
  const blocks = camBlocksOf(clip);
  const key = keyAt === null ? undefined : blocks.find((item) => item.at === keyAt);

  return (
    <section className="cam-dock" data-testid="cam-dock">
      <h2>取景关键帧</h2>
      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 8px' }}>
        {blocks.map((item) => (
          <li key={item.at}>
            <button
              type="button"
              data-testid="cam-key"
              data-at={item.at}
              onClick={() => onSelect(item.at)}
              style={{
                background: item.at === keyAt ? '#1d3a4a' : '#1e1e26',
                color: 'inherit',
                border: '1px solid #2c2c36',
                borderRadius: 4,
                padding: '1px 6px',
                marginRight: 4,
                cursor: 'pointer',
              }}
            >
              {item.at}s
            </button>
          </li>
        ))}
      </ul>

      {key === undefined ? (
        <Empty>左边选一个关键帧，或点"在当前时刻加一个"</Empty>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {FIELDS.map((field) => (
              <label key={field.key} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                {field.label}
                <NumberInput
                  label={`cam-${field.key}`}
                  testId={`cam-${field.key}`}
                  value={key.rect[field.key]}
                  min={'min' in field ? field.min : undefined}
                  step={1}
                  onCommit={(value) => onPatch({ ...key.rect, [field.key]: value })}
                />
              </label>
            ))}
          </div>
          <p className="muted" style={{ margin: '6px 0' }}>
            {clip.id} · 改数只改这一个关键帧
          </p>
        </>
      )}

      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" data-testid="cam-add" onClick={onAdd} disabled={busy}>
          在当前时刻加一个
        </button>
        <button type="button" data-testid="cam-del" onClick={onDel} disabled={busy || blocks.length <= 1}>
          删掉这个
        </button>
      </div>
      {status === undefined ? null : (
        <p className="muted" data-testid="cam-status" style={{ margin: '6px 0 0' }}>
          {status}
        </p>
      )}
    </section>
  );
}

