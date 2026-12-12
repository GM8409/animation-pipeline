// B8e · 绘画台：**这份素材**的台面（draw 原样的那一半）
//
// 与 `host/app`（剪辑）的分界只有一条：这一页不知道"段 / 时间轴 / 播放 / 实例"这几个词。
// 它只认"一工程里的若干份素材"——选中一份、画它的部件与骨、改骨架结构、绑部件；
// 剪辑从工程里拿素材、按素材给的 `pose:<骨>` 编排，那是另一页的事（用户第 4 次讲的职责线）。
//
// 素材 = 本工程里的一份原型（`proto.json`）。draw 一份工程只有一份素材、一套骨；
// 这里的"一工程多素材"由**选择**解决，不是把多份素材塞进同一张骨——每份素材自己一张骨。
import { useState } from 'react';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore } from '../app/state.ts';
import { useSceneLoad } from '../app/hooks/useSceneLoad.ts';
import { useBoneEdit } from '../app/hooks/useBoneEdit.ts';
import { useBoneDelete } from '../app/hooks/useBoneDelete.ts';
import { findProto } from '../app/lookup.ts';
import { boneTreeOf } from '../../runtime/bones.ts';
import { PaintCanvas } from './PaintCanvas.tsx';
import { PaintSide } from './PaintSide.tsx';
import { PaintDocks, PaintRail, PaintStage, PaintToolbar } from './PaintChrome.tsx';
import type { PaintView } from './PaintChrome.tsx';
export function PaintShell() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  useSceneLoad(state.root);
  const hasRoot = state.root !== null && !state.loading && state.error === null;
  return hasRoot ? <PaintBody /> : <PaintEarly />;
}

/** 没有工程 / 正在读 / 读失败：与剪辑页同一套（`EarlyShell`），不另写一份状态判断。 */
function PaintEarly() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  if (state.root === null) {
    return (
      <div className="shell" data-testid="paint-shell" data-state="no-root">
        <main className="empty">
          <p>打开一个工程：URL 带 <code>?root=&lt;工程目录&gt;&amp;writer=&lt;写服务&gt;</code>。</p>
        </main>
      </div>
    );
  }
  return (
    <div className="shell" data-testid="paint-shell" data-state={state.loading ? 'loading' : 'error'}>
      <main className="empty">{state.loading ? `读取 ${state.root} …` : `读不进来：${state.error}`}</main>
    </div>
  );
}

function PaintBody() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  const [kind, setKind] = useState<string | null>(null);
  const [view, setView] = useState<PaintView>('assets');
  const [open, setOpen] = useState(true);
  const [bone, setBone] = useState<string | null>(null);
  // draw 进来是对象态（骨不显形）；要看骨、拖骨，切"骨架"。
  const [skeleton, setSkeleton] = useState(false);
  const bones = useBoneEdit();
  const boneDrop = useBoneDelete();
  const scene = state.scene;
  const first = scene?.prototypes.find((proto) => proto.engine === 'fig')?.kind ?? scene?.prototypes[0]?.kind ?? null;
  const current = kind ?? first;
  const found = scene === null || current === null ? null : findProto(scene, current);
  const tree = found === null ? [] : boneTreeOf(found.proto);
  const node = tree.find((item) => item.id === bone) ?? null;
  const status = boneDrop.status ?? bones.status ?? '拖骨改静息角；部件与绑定在下面的骨坞';

  return (
    <div
      className="shell"
      data-testid="paint-shell"
      data-state="ready"
      data-kind={current ?? ''}
      data-bone={bone ?? ''}
      data-mode={skeleton ? 'skeleton' : 'object'}
      data-side={open ? view : 'closed'}
      style={{ gridTemplateColumns: `152px ${open ? '260px' : '0px'} minmax(0, 1fr) 300px` }}
    >
      <PaintRail
        open={open}
        view={view}
        count={scene?.prototypes.length ?? 0}
        onView={(next) => { setView(next); setOpen(true); }}
        onToggle={() => setOpen((prev) => !prev)}
      />
      <PaintToolbar skeleton={skeleton} current={current} status={status} onSkeleton={setSkeleton} />
      <PaintStage
        found={found}
        width={scene?.project.output.w ?? 1280}
        height={scene?.project.output.h ?? 720}
        bone={bone}
        skeleton={skeleton}
        onPick={setBone}
        onAng={(id, ang) => { if (current !== null) void bones.edit(current, { k: 'ang', bone: id, ang }); }}
      />
      <PaintDocks
        found={found}
        node={node}
        tree={tree}
        bone={bone}
        skeleton={skeleton}
        onPick={setBone}
        onBone={(path, change) => {
          if (current !== null) void bones.edit(current, change);
        }}
        onDeleteBone={(id) => {
          if (current === null) return;
          void boneDrop.remove(current, id).then(() => setBone(null));
        }}
        onBindPart={(part, next) => {
          if (current !== null) void bones.edit(current, { k: 'bone', part, bone: next });
        }}
      />
      {open ? (
        <PaintSide
          state={state}
          kind={current}
          view={view}
          onPick={(next) => {
            setKind(next);
            setBone(null);
          }}
        />
      ) : null}
    </div>
  );
}
