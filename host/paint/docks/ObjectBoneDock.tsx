// 对象态单选一根骨时的「骨属性」坞（draw `inspector.syncBoneFields` / `syncInspector`）。
//
// 骨在对象态就是「一个有名字的东西」：只给改名 + 一行只读的 id/父 + 体检 + 删骨树。
// 语义 / 限位 / 父骨归「编辑 · 骨架」的结构面板，这里不塞（draw 明确这条分工）。
import type { BoneEdit } from '../../../runtime/bones.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { boneDiagOf } from '../../../runtime/interpreters/fig-bind.ts';
import { Field } from '../../components/ui/Field.tsx';
import { TextInput } from '../../components/atoms/TextInput.tsx';

export interface ObjectBoneDockProps {
  readonly proto: Prototype;
  readonly path: string;
  readonly bone: string;
  readonly onBone: (path: string, change: BoneEdit) => void;
  readonly bindPickMode?: 'bone' | 'part' | 'relChild' | 'relParent' | null;
  readonly onBindToggle?: () => void;
  readonly onRelBind?: (kind: 'child' | 'parent', bone: string | null) => void;
  readonly onDeleteSelection: (parts: readonly string[], bones: readonly string[]) => Promise<boolean>;
}

export function ObjectBoneDock({ proto, path, bone, onBone, bindPickMode = null, onBindToggle, onRelBind, onDeleteSelection }: ObjectBoneDockProps) {
  if (proto.engine !== 'fig') return null;
  const node = proto.bones.find((item) => item.id === bone);
  if (node === undefined) return null;
  const diag = boneDiagOf(proto, bone);
  return (
    <div data-testid="paint-bone-dock" data-bone={bone}>
      <Field label="骨名">
        <TextInput
          value={node.name ?? null}
          label={`${bone} 骨名`}
          testId={`bone-name-${bone}`}
          placeholder="例如 右上臂"
          onCommit={(next) => onBone(path, { k: 'name', bone, name: next })}
        />
      </Field>
      <div className="row" data-testid="paint-bone-id">
        <span>骨 id</span>
        <b>{node.parent ? `${bone}  ← ${node.parent}` : `${bone}  · 根`}</b>
      </div>
      <details className="dock-sect" data-testid="paint-bone-diag" open>
        <summary>诊断</summary>
        <div className="dock-sect-b">
          <div className="row"><span>骨 id</span><b>{diag.id}</b></div>
          <div className="row"><span>绑定</span><b>{diag.parts} 零件 · {diag.points} 点</b></div>
          <p className="note">骨 id 永不变，改名不影响权重 / 绑定 / IK 链。</p>
        </div>
      </details>
      <div className="btns">
        <button
          type="button"
          data-testid="paint-bone-bind"
          data-state={bindPickMode === 'part' ? 'active' : undefined}
          title={bindPickMode === 'part' ? '取消绑定拾取' : '点画布上的实例，把它绑到选中骨上（Esc / 右键取消）'}
          onClick={() => onBindToggle?.()}
        >
          {bindPickMode === 'part' ? '结束绑定' : '绑定实例'}
        </button>
      </div>
      <div className="btns">
        <button
          type="button"
          data-testid="paint-selection-bind-child"
          data-state={bindPickMode === 'relChild' ? 'active' : undefined}
          title="点画布上的骨挂到选中骨下（可连点；Esc / 右键取消）"
          onClick={() => onRelBind?.('child', bone)}
        >
          {bindPickMode === 'relChild' ? '结束绑定子骨' : '绑定子骨'}
        </button>
        <button
          type="button"
          data-testid="paint-selection-bind-parent"
          data-state={bindPickMode === 'relParent' ? 'active' : undefined}
          title="点画布上的一根骨，把选中骨挂到它下面（Esc / 右键取消）"
          onClick={() => onRelBind?.('parent', bone)}
        >
          {bindPickMode === 'relParent' ? '结束绑定父骨' : '绑定父骨'}
        </button>
      </div>
      <div className="btns">
        <button
          type="button"
          data-testid="paint-bone-delete"
          title="删除这根骨及其全部后代骨树；绑定与权重一并摘掉，几何实例保留"
          onClick={() => { void onDeleteSelection([], [bone]); }}
        >
          删除选中骨树
        </button>
      </div>
      <p className="note">
        这是骨属性：改名只影响显示，id 不变；「语义」导出给播放器，动作按语义绑骨。
      </p>
    </div>
  );
}
