// B7f · 侧栏骨架树（draw 的 "骨架·树" tab，`docs/shots/draw/111-skeleton-tree.png`）
//
// 三件事只在骨架态出现，所以组件自己不做模式判断——由 `AppShell` 决定挂不挂它。
// 骨名与层级来自 `runtime/bones.ts`（`BoneNode`），host 拿不到 `Bone`，判断不了长度与限制，
// 这里也不需要：树上只有"谁是谁的子"和"点哪根"。
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { boneTreeOf } from '../../../runtime/bones.ts';
import type { BoneRef } from '../session.ts';

export interface BoneTreeProps {
  readonly prototype: Prototype | null;
  readonly instanceId: string | null;
  readonly picked: readonly BoneRef[];
  readonly onPick: (instance: string, bone: string) => void;
}

export function BoneTree({ prototype, instanceId, picked, onPick }: BoneTreeProps) {
  const nodes = prototype === null ? [] : boneTreeOf(prototype);
  return (
    <>
      <h2>骨架</h2>
      {nodes.length === 0 ? (
        <p className="muted" data-testid="bone-tree-empty">
          {prototype === null ? '点画布上的骨，或先在对象态选中一个有骨的实例' : `${prototype.kind} 没有骨`}
        </p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="bone-tree">
          {nodes.map((node) => {
            const on =
              instanceId !== null && picked.some((pick) => pick.instance === instanceId && pick.bone === node.id);
            return (
              <li key={node.id} style={{ paddingLeft: node.depth * 12 }}>
                <button
                  type="button"
                  data-testid={`bone-${node.id}`}
                  data-on={on ? '1' : '0'}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    background: on ? '#2c2517' : 'transparent',
                    color: on ? '#ffd166' : 'inherit',
                    border: 0,
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    if (instanceId !== null) onPick(instanceId, node.id);
                  }}
                >
                  {node.parent === null ? '◇ ' : '· '}
                  {node.id}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
