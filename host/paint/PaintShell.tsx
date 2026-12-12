// B8e · 绘画台：**这份素材**的台面（draw 原样的那一半）
//
// 与 `host/app`（剪辑）的分界只有一条：这一页不知道"段 / 时间轴 / 播放 / 实例"这几个词。
// 它只认"一工程里的若干份素材"——选中一份、画它的部件与骨、改骨架结构、绑部件；
// 剪辑从工程里拿素材、按素材给的 `pose:<骨>` 编排，那是另一页的事（用户第 4 次讲的职责线）。
//
// 素材 = 本工程里的一份原型（`proto.json`）。draw 一份工程只有一份素材、一套骨；
// 这里的"一工程多素材"由**选择**解决，不是把多份素材塞进同一张骨——每份素材自己一张骨。
import { useEffect, useState } from 'react';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore } from '../app/state.ts';
import type { SceneState } from '../app/state.ts';
import { useSceneLoad } from '../app/hooks/useSceneLoad.ts';
import { useBoneEdit } from '../app/hooks/useBoneEdit.ts';
import { useBoneDelete } from '../app/hooks/useBoneDelete.ts';
import { useProtoCreate } from './useProtoCreate.ts';
import { findProto } from '../app/lookup.ts';
import { boneTreeOf } from '../../runtime/bones.ts';
import type { BoneEdit } from '../../runtime/bones.ts';
import type { Box } from '../../contract/types.ts';
import { PaintCanvas } from './PaintCanvas.tsx';
import { ProjectModal } from '../app/ProjectModal.tsx';
import { PaintSide } from './PaintSide.tsx';
import { PaintDocks, PaintPicker, PaintRail, PaintStage, PaintToolbar } from './PaintChrome.tsx';
import type { PaintView } from './PaintChrome.tsx';
export function PaintShell() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  useSceneLoad(state.root);
  const hasRoot = state.root !== null && !state.loading && state.error === null;
  return hasRoot ? <PaintBody key={state.root} /> : <PaintEarly />;
}

/**
 * 没有工程 / 正在读 / 读失败。没有工程时给的是**同一个路径面板**（打开 / 新建），
 * 不是一句"URL 带 ?root="——draw 的 `railNew` 就是"新建工程 = 建一份素材"，
 * 这里如果只剩一个死说明，竖条上的"新建…/打开…"就没有落点。
 */
function PaintEarly() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  if (state.root === null) {
    return (
      <div className="shell" data-testid="paint-shell" data-state="no-root">
        <ProjectModal root={null} onOpen={(root) => sceneStore.set((prev) => ({ ...prev, root }))} />
      </div>
    );
  }
  return (
    <div className="shell" data-testid="paint-shell" data-state={state.loading ? 'loading' : 'error'}>
      <main className="empty">{state.loading ? `读取 ${state.root} …` : `读不进来：${state.error}`}</main>
    </div>
  );
}

/** 取数：当前素材、它的骨树、选中的骨、画布尺寸。`PaintBody` 只管把这几样交给四个块。 */
function paintScene(state: SceneState, kind: string | null, bone: string | null) {
  const scene = state.scene;
  const first = scene?.prototypes.find((proto) => proto.engine === 'fig')?.kind ?? scene?.prototypes[0]?.kind ?? null;
  const current = kind ?? first;
  const found = scene === null || current === null ? null : findProto(scene, current);
  const tree = found === null ? [] : boneTreeOf(found.proto);
  return {
    current,
    found,
    tree,
    node: tree.find((item) => item.id === bone) ?? null,
    total: scene?.prototypes.length ?? 0,
    width: scene?.project.output.w ?? 1280,
    height: scene?.project.output.h ?? 720,
  };
}

/**
 * 台面的取数：状态（选哪份素材、哪个视图、选中的骨/部件、对象还是骨架、要不要路径面板）、
 * 写盘手柄、由状态算出的素材与骨树。`PaintBody` 只负责把这包东西交给五个块。
 */
function usePaintState() {
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  const [kind, setKind] = useState<string | null>(null);
  const [view, setView] = useState<PaintView>('assets');
  const [open, setOpen] = useState(true);
  const [bone, setBone] = useState<string | null>(null);
  const [part, setPart] = useState<string | null>(null);
  /** draw 进来是对象态（骨不显形）；要看骨、拖骨，切"骨架"。 */
  const [skeleton, setSkeleton] = useState(false);
  /** 矩形工具：对象态在画布上拖框；切骨架态自动收起。 */
  const [rectTool, setRectTool] = useState(false);
  /** 路径面板：`new` 从"新建…"进来（新建工程 = 建第一份素材），`open` 从"打开…"进来。 */
  const [picker, setPicker] = useState<'open' | 'new' | null>(null);
  const bones = useBoneEdit();
  const boneDrop = useBoneDelete();
  const protoCreate = useProtoCreate();
  usePaintKeys(skeleton, setSkeleton, setBone, () => setRectTool(false));
  const scene = paintScene(state, kind, bone);
  const actions = paintActions(scene.current, bones, boneDrop, setBone);
  /** 建完空白素材 → 选中它（对象态、没骨没部件，画布空着等加部件）。 */
  const newProto = (): void => {
    void protoCreate.create().then((made) => {
      if (made === null) return;
      setKind(made);
      setBone(null);
      setPart(null);
    });
  };
  const openProject = (next: string): void => {
    sceneStore.set((prev) => ({ ...prev, root: next }));
    setPicker(null);
  };
  return { state, kind, setKind, view, setView, open, setOpen, bone, setBone, part, setPart, skeleton, setSkeleton, rectTool, setRectTool, picker, setPicker, openProject, bones, boneDrop, protoCreate, newProto, scene, actions };
}

/** 矩形工具抬手：生成 id、写 `partAdd`、落盘成功后选中新块并退出工具。 */
function makeAddPart(
  current: string | null,
  found: ReturnType<typeof usePaintState>['scene']['found'],
  bones: ReturnType<typeof useBoneEdit>,
  setPart: (part: string | null) => void,
  setRectTool: (on: boolean) => void,
): (box: Box, boneId: string | null) => void {
  return (box, boneId) => {
    if (current === null || found === null || found.proto.engine !== 'fig') return;
    const id = nextPartId(found.proto.parts.map((item) => item.id));
    void bones.edit(current, { k: 'partAdd', id, box, bone: boneId }).then((ok) => {
      if (!ok) return;
      setPart(id);
      setRectTool(false);
    });
  };
}

/**
 * 台面本体：把 `usePaintState` 那一包交给竖条 / 工具条 / 画布 / 坞 / 侧栏 / 路径面板。
 * 快捷键与按钮同源：Tab 轮转对象 / 骨架，Esc 放下选中的骨（draw 的 Tab / Esc，见 draw-interact §10）；
 * 只有两态是因为"编辑"还没有可编的几何——先不放一个点了没东西的第三态。
 */
function PaintBody() {
  const paint = usePaintState();
  const { state, setKind, view, setView, open, setOpen, bone, setBone, part, setPart, skeleton, setSkeleton, rectTool, setRectTool, picker, setPicker, openProject, bones, boneDrop, protoCreate, newProto, scene, actions } = paint;
  const { current, found, tree, node, total, width, height } = scene;
  const addPart = makeAddPart(current, found, bones, setPart, setRectTool);
  return (
    <div
      className="shell"
      data-testid="paint-shell"
      data-state="ready"
      data-kind={current ?? ''}
      data-bone={bone ?? ''}
      data-part={part ?? ''}
      data-mode={skeleton ? 'skeleton' : 'object'}
      data-side={open ? view : 'closed'}
      style={{ gridTemplateColumns: `152px ${open ? '260px' : '0px'} minmax(0, 1fr) 300px` }}
    >
      <PaintRail
        open={open}
        view={view}
        count={total}
        onView={(next) => { setView(next); setOpen(true); }}
        onToggle={() => setOpen((prev) => !prev)}
        onNew={() => setPicker('new')}
        onNewProto={newProto}
        onOpen={() => setPicker('open')}
      />
      <PaintToolbar
        skeleton={skeleton}
        rectTool={rectTool}
        current={current}
        status={rectTool ? '矩形工具：在画布上拖一个框，抬手落部件（Esc / 再点「矩形」退出）' : protoCreate.status ?? boneDrop.status ?? bones.status ?? '滚轮缩放 · 空白拖平移 · 双击适配 · Tab 切态 · 拖骨改静息角'}
        onSkeleton={(next) => {
          setSkeleton(next);
          if (next) setRectTool(false);
        }}
        onRect={setRectTool}
      />
      <PaintStage
        found={found}
        width={width}
        height={height}
        bone={bone}
        part={part}
        skeleton={skeleton}
        rectTool={rectTool}
        onPick={setBone}
        onPickPart={setPart}
        onAng={actions.onAng}
        onBox={actions.onBox}
        onAddPart={addPart}
      />
      <PaintRight paint={paint} />
    </div>
  );
}

/** 右侧三块（坞 / 侧栏 / 路径面板）；单独成函数只是为了把 `PaintBody` 压回 80 行硬线。 */
function PaintRight({ paint }: { readonly paint: ReturnType<typeof usePaintState> }) {
  const { state, kind, view, open, picker, bone, part, skeleton, setBone, setPart, setKind, setPicker, newProto, openProject, actions, scene } = paint;
  const { found, tree, node } = scene;
  return (
    <>
      <PaintDocks
        found={found}
        node={node}
        tree={tree}
        bone={bone}
        part={part}
        skeleton={skeleton}
        onPick={setBone}
        onBone={actions.onBone}
        onDeleteBone={actions.onDeleteBone}
        onBindPart={actions.onBindPart}
        onPickPart={setPart}
        onBox={actions.onBox}
        onRadius={actions.onRadius}
      />
      {open ? (
        <PaintSide
          state={state}
          kind={kind}
          view={view}
          onPick={(next) => {
            setKind(next);
            setBone(null);
          }}
          onNewProto={newProto}
        />
      ) : null}
      {picker === null ? null : (
        <PaintPicker mode={picker} root={state.root} onDone={openProject} onClose={() => setPicker(null)} />
      )}
    </>
  );
}

/** 写盘动作成一组：四个回调都在做同一件事——把"改哪份素材"补上，再交给 `useBoneEdit`。 */
function paintActions(
  current: string | null,
  bones: ReturnType<typeof useBoneEdit>,
  boneDrop: ReturnType<typeof useBoneDelete>,
  setBone: (bone: string | null) => void,
) {
  return {
    onAng: (id: string, ang: number): void => {
      if (current !== null) void bones.edit(current, { k: 'ang', bone: id, ang });
    },
    onBone: (path: string, change: BoneEdit): void => {
      if (current !== null) void bones.edit(current, change);
    },
    onDeleteBone: (id: string): void => {
      if (current === null) return;
      void boneDrop.remove(current, id).then(() => setBone(null));
    },
    onBindPart: (part: string, next: string | null): void => {
      if (current !== null) void bones.edit(current, { k: 'bone', part, bone: next });
    },
    onBox: (part: string, box: Box): void => {
      if (current !== null) void bones.edit(current, { k: 'box', part, box });
    },
    onRadius: (part: string, radius: number): void => {
      if (current !== null) void bones.edit(current, { k: 'radius', part, radius });
    },
  };
}

/** 下一个没占用的部件 id：不复用已删 id（旧引用会跟错块），从 1 找最小空号。 */
function nextPartId(ids: readonly string[]): string {
  const taken = new Set(ids);
  for (let n = 1; ; n += 1) {
    const id = `part${n}`;
    if (!taken.has(id)) return id;
  }
}

/** Tab 轮转两态、Esc 放骨 / 退出矩形工具。输入框里不抢键（与剪辑页 `useKeys` 同一条判据）。 */
function usePaintKeys(
  skeleton: boolean,
  setSkeleton: (next: boolean) => void,
  setBone: (bone: string | null) => void,
  onEscape?: () => void,
): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.code === 'Tab') {
        event.preventDefault();
        setSkeleton(!skeleton);
        return;
      }
      if (event.code === 'Escape') {
        setBone(null);
        onEscape?.();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [skeleton, setSkeleton, setBone, onEscape]);
}
