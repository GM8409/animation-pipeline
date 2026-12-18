// 引力场坞：draw `#dock-field` 的迁移（半径滑杆 + 一句用法）。
//
// 以前这块是塞在「点属性」坞里的一个 `FieldBlock`：面板一互斥，
// 开引力场就把点属性顶掉，结果引力场的半径也跟着没了（2026-12-17 手测暴露）。
// draw 里它本来就是独立一张卡，所以拆出来，参数不跟别的坞走。
import { DockFrame } from '../../components/dock/DockFrame.tsx';

export function FieldDock({
  field,
}: {
  readonly field: { readonly on: boolean; readonly r: number; readonly toggle: () => void; readonly setR: (next: number) => void };
}) {
  return (
    <DockFrame id="field" title="引力场">
      <label className="row">
        <span>半径</span>
        <input
          type="range"
          data-testid="paint-field-r"
          aria-label="引力场半径"
          min={2}
          max={40}
          step={1}
          value={field.r}
          onChange={(event) => field.setR(Number(event.target.value))}
        />
        <b>{field.r}%</b>
      </label>
      <p className="note">
        {field.on ? '开着的：按住左键拖动，半径内的点跟着走。' : '点工具条上的「引力场」开启；关掉这张面板即退出。'}
      </p>
    </DockFrame>
  );
}