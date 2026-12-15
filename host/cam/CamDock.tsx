// B4b · 摄像数值面板：关键帧列表 + 四个数 + 加/删
//
// 只回调，不写盘：`onPatch / onAdd / onDel` 由壳交给 `useEditCam`。
// 面板读的是"选中关键帧"的矩形，不是当前插值——编辑单位是 key（见 `keyAtOf`）。
import type { Clip } from '../../contract/schema/clip.ts';
import type { Box } from '../../contract/types.ts';
import { Empty } from '../components/atoms/Empty.tsx';
import { NumberField } from '../components/ui/NumberField.tsx';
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
      <ul className="list-clean mb-8">
        {blocks.map((item) => (
          <li key={item.at}>
            <button
              type="button"
              className="btn"
              data-testid="cam-key"
              data-at={item.at}
              data-on={item.at === keyAt ? '1' : undefined}
              onClick={() => onSelect(item.at)}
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
          <div className="pair wrap">
            {FIELDS.map((field) => (
              <label key={field.key} className="pair">
                {field.label}
                <NumberField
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
          <p className="muted">
            {clip.id} · 改数只改这一个关键帧
          </p>
        </>
      )}

      <div className="btns">
        <button type="button" className="btn" data-testid="cam-add" onClick={onAdd} disabled={busy}>
          在当前时刻加一个
        </button>
        <button type="button" className="btn" data-testid="cam-del" onClick={onDel} disabled={busy || blocks.length <= 1}>
          删掉这个
        </button>
      </div>
      {status === undefined ? null : (
        <p className="muted mt-6" data-testid="cam-status">
          {status}
        </p>
      )}
    </section>
  );
}

