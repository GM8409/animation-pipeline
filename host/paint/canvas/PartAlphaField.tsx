// 素材自带透明度（M3-07）：拖动只改本地预览，松手/失焦/键盘松手才写一次盘（一次编辑 = 一步撤销）。
//
// 皮肤：draw 的 `.row` 只有三种子元素——`span`（标签，part-lab.css 87 固定 52px）、
// `input`（`.row input[type=range]` 是 `flex:1`）、`b`（数值，`.dock .row b` 撑得开）。
// 以前这里用 `<span>` 把滑杆和数值包了一层，那个外层 span 被 `.row span{width:52px;flex:none}`
// 压成 52px，滑杆和 `100%` 就分别溢出到上下两行——右坞看起来像散了架。平铺即可。
import { useRef } from 'react';
import { Field } from '../../components/ui/Field.tsx';

export function PartAlphaField({
  part,
  alpha,
  onAlpha,
  onAlphaEnd,
}: {
  readonly part: string;
  readonly alpha: number;
  readonly onAlpha?: (part: string, alpha: number) => void;
  readonly onAlphaEnd?: (part: string, alpha: number) => void;
}) {
  const pct = Math.round(alpha * 100);
  const read = (event: { currentTarget: EventTarget & { value: string } }): number => Number(event.currentTarget.value) / 100;
  // 挂起值：只在这次拖动改过之后才在松手 / 失焦 / 键盘松手时提交一次；
  // 单纯点一下滑杆（没改值）再失焦不该多写一次盘（一次编辑 = 一次真改动）。
  const pending = useRef<number | null>(null);
  const preview = (next: number): void => {
    pending.current = next;
    onAlpha?.(part, next);
  };
  const settle = (): void => {
    const next = pending.current;
    pending.current = null;
    if (next !== null) onAlphaEnd?.(part, next);
  };
  return (
    <Field label="透明度">
      <input
        type="range"
        data-testid="part-alpha"
        aria-label={`${part} 透明度`}
        title="素材自带的整体透明度（draw `shape.alpha`）：与剪辑里的实例透明度相乘"
        min={0}
        max={100}
        value={pct}
        onChange={(event) => preview(read(event))}
        onPointerUp={settle}
        onKeyUp={settle}
        onBlur={settle}
      />
      <b className="val" data-testid="part-alpha-value">
        {pct}%
      </b>
    </Field>
  );
}