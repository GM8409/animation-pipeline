// 字幕的样式三件（从 `SubPanel` 抽出来的，2026-12-15：面板函数 95 行顶破 80 硬线）。
//
// 三个控件为什么放在一起：它们的默认值来自同一个地方（`runtime/subs.ts` 的三个常量），
// 而且"字号是比例"这条最容易被人当成 px——单独一个文件好写清。
import { useRef } from 'react';
import type { TextBlock } from '../../../contract/schema/channel.ts';
import { Field } from '../../components/atoms/Field.tsx';
import { EnumSelect } from '../../components/atoms/EnumSelect.tsx';
import { NumberInput } from '../../components/atoms/NumberInput.tsx';
import type { SubPatch } from '../patch-subs.ts';

export interface SubStyleFieldsProps {
  readonly block: TextBlock;
  readonly onPatch: (patch: SubPatch) => void;
}

/**
 * 取色器：**拖动时不提交，松手（失焦）才写一次盘**。
 *
 * `<input type="color">` 在 Chrome 里拖色轮会连续触发 `input`（React 的 `onChange` 就绑这个），
 * 一次选色能发几十条 `/op`，撤销栈被染色微步塞满。这里只在 `onBlur` 提交最后一次的值。
 */
function ColorField({ block, onPatch }: { readonly block: TextBlock; readonly onPatch: (patch: SubPatch) => void }) {
  const draft = useRef<string | null>(null);
  const current = block.color ?? '#ffffff';
  return (
    <input
      key={`${block.bid}:${current}`}
      type="color"
      aria-label="字幕颜色"
      data-testid={`sub-color-${block.bid}`}
      defaultValue={current}
      style={{ width: 40, height: 20, background: 'transparent', border: '1px solid #2c2c36', borderRadius: 4, padding: 0 }}
      onChange={(event) => {
        draft.current = event.target.value;
      }}
      onBlur={() => {
        const raw = draft.current;
        draft.current = null;
        if (raw === null || raw === current) return;
        onPatch({ color: raw });
      }}
    />
  );
}

export function SubStyleFields({ block, onPatch }: SubStyleFieldsProps) {
  return (
    <>
      {/* 字号是"占输出高度的比例"：0.055 ≈ 1080 高的 59px。用相对值而不是 px，
          同一句字幕在 1080 与 720 的输出上都该长得一样大。 */}
      <Field label="字号">
        <NumberInput
          label={`${block.bid} 字号`}
          testId={`sub-size-${block.bid}`}
          value={block.size ?? 0.055}
          min={0.02}
          onCommit={(size) => onPatch({ size })}
        />
      </Field>
      <Field label="颜色">
        <ColorField block={block} onPatch={onPatch} />
      </Field>
      <Field label="位置">
        <EnumSelect
          value={block.place ?? 'bottom'}
          options={['bottom', 'middle', 'top']}
          label="字幕位置"
          testId={`sub-place-${block.bid}`}
          // "（不填）"对位置没有意义：不填就是 bottom（字幕的常识位置）。
          onCommit={(place) => onPatch({ place: place === 'middle' || place === 'top' ? place : 'bottom' })}
        />
      </Field>
    </>
  );
}