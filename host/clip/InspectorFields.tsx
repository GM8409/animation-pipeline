// ClipInspector 的两个独立受控字段组件：文字内容草稿框、卡片透明度滑块（只搬文件，行为/样式/testid 不变）。
import { useEffect, useRef, useState } from 'react';
import { clamp } from './clip-scale.ts';

/** 文字框内容：本地草稿，失焦 / Ctrl+Enter 提交；Esc 放弃草稿。 */
export function TextContentField({
  value,
  onCommit,
  formula = false,
}: {
  readonly value: string;
  readonly onCommit: (next: string) => void;
  readonly formula?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const cancelRef = useRef(false);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  return (
    <textarea
      className="ci-textarea"
      data-testid="ci-text-content"
      rows={3}
      value={draft}
      placeholder={formula ? '输入 LaTeX 公式，如 f(n)=g(n)+h(n)' : '输入文字…'}
      title="失焦或 Ctrl+Enter 提交；Esc 放弃修改"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (cancelRef.current) {
          cancelRef.current = false;
          setDraft(value);
          return;
        }
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          cancelRef.current = true;
          event.currentTarget.blur();
        }
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) event.currentTarget.blur();
      }}
    />
  );
}

/** 卡片「透明度」滑块：0% = 实心填充，100% = 只留边线；拖动实时预览，松手 / 失焦落盘一次。 */
export function CardOpacityField({
  opacity,
  onPreview,
  onCommit,
}: {
  readonly opacity: number;
  readonly onPreview: (opacity: number) => void;
  readonly onCommit: (opacity: number) => boolean;
}) {
  const propPct = Math.round((1 - clamp(opacity, 0, 1)) * 100);
  const [draft, setDraft] = useState<number | null>(null);
  const active = useRef(false);
  const draftRef = useRef<number | null>(null);
  const shown = draft ?? propPct;
  useEffect(() => {
    if (active.current) return;
    draftRef.current = null;
    setDraft(null);
  }, [propPct]);
  const change = (raw: string): void => {
    const pct = Number(raw);
    if (!Number.isFinite(pct)) return;
    active.current = true;
    draftRef.current = pct;
    setDraft(pct);
    onPreview(1 - pct / 100);
  };
  const settle = (): void => {
    if (!active.current) return;
    active.current = false;
    const pct = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (pct !== null) onCommit(1 - pct / 100);
  };
  return (
    <div className="ci-opacity ci-grid-span" title="填充透明度：0% 实心填充，100% 只留边线（可配虚线做重点框选）">
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={shown}
        aria-label="填充透明度"
        data-testid="ci-card-opacity"
        onPointerDown={() => {
          active.current = true;
        }}
        onKeyDown={() => {
          active.current = true;
        }}
        onChange={(event) => change(event.currentTarget.value)}
        onPointerUp={settle}
        onPointerCancel={settle}
        onKeyUp={settle}
        onBlur={settle}
      />
      <span className="ci-opacity-val" data-testid="ci-card-opacity-val">
        {shown}%
      </span>
    </div>
  );
}