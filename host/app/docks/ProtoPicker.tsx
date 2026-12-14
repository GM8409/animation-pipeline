// 侧栏的"从工程引入素材"：每个原型一个按钮，点一下在本段造一个实例。
//
// 为什么单拎：`SidePanel` 是 101 行的冻结档（只许降不许涨），而这一块是它里面
// 唯一"整段自成一体"的东西（标题 + 一排按钮 + 禁用态）。
import type { Prototype } from '../../../contract/schema/prototype.ts';

export interface ProtoPickerProps {
  readonly prototypes: readonly Prototype[];
  readonly disabled: boolean;
  readonly onCreate: (proto: string) => void;
}

export function ProtoPicker({ prototypes, disabled, onCreate }: ProtoPickerProps) {
  return (
    <>
      <h2>从工程引入素材（点一下 = 在本段造一个实例）</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} data-testid="proto-list">
        {prototypes.map((proto) => (
          <button key={proto.kind} type="button" data-testid={`create-${proto.kind}`} disabled={disabled} onClick={() => onCreate(proto.kind)}>
            ＋ {proto.kind}
          </button>
        ))}
      </div>
    </>
  );
}