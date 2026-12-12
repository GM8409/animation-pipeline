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
import type { PaintAddMode, PaintEditSub } from './paint-points.ts';
import { usePaintKeys } from './paint-keys.ts';
import type { PaintMode } from './paint-keys.ts';
import { statusOf } from './paint-status.ts';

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
  const [point, setPoint] = useState<number | null>(null);
  /** 编辑态子态：点 / 边 / 面；切子态就清掉旧选择（序号体系不同，不能沿用）。 */
  const [editSub, setEditSubRaw] = useState<PaintEditSub>('point');
  const [edge, setEdge] = useState<[number, number] | null>(null);
  const [face, setFace] = useState<number | null>(null);
  /** 加点工具：面内 / 边中点 / 边自由点；非空时画布左键只加点，不做选择。 */
  const [addMode, setAddMode] = useState<PaintAddMode | null>(null);
  const setEditSub = (next: PaintEditSub): void => {
    setEditSubRaw(next);
    setPoint(null);
    setEdge(null);
    setFace(null);
    setAddMode(null);
  };
  /** draw 的三态：对象 / 编辑（点）/ 骨架；Tab 在对象↔编辑之间跳，Esc 逐级退。 */
  const [mode, setMode] = useState<PaintMode>('object');
  const skeleton = mode === 'skeleton';
  const edit = mode === 'edit';
  /** 矩形工具：对象态在画布上拖框；切编辑/骨架态自动收起。 */
  const [rectTool, setRectTool] = useState(false);
  /** 路径面板：`new` 从"新建…"进来（新建工程 = 建第一份素材），`open` 从"打开…"进来。 */
  const [picker, setPicker] = useState<'open' | 'new' | null>(null);
  const bones = useBoneEdit();
  const boneDrop = useBoneDelete();
  const protoCreate = useProtoCreate();
  const changeMode = (next: PaintMode): void => {
    setMode(next);
    setPoint(null);
    setEdge(null);
    setFace(null);
    setAddMode(null);
    if (next !== 'object') setRectTool(false);
  };
  const pickPart = (next: string | null): void => {
    setPart(next);
    setPoint(null);
    setEdge(null);
    setFace(null);
    setAddMode(null);
  };
  usePaintKeys(mode, changeMode, setBone, () => {
    setRectTool(false);
    setAddMode(null);
  }, setEditSub);
  const scene = paintScene(state, kind, bone);
  const actions = paintActions(scene.current, bones, boneDrop, setBone);
  /** 编辑态 Delete / Backspace：按子态删点 / 删边 / 删面；输入框里不抢键。 */
  useEditDelete({ mode, part, point, edge, face, editSub }, actions, (kind) => {
    if (kind === 'point') setPoint(null);
    else if (kind === 'edge') setEdge(null);
    else setFace(null);
  });
  /** 建完空白素材 → 选中它（对象态、没骨没部件，画布空着等加部件）。 */
  const newProto = (): void => {
    void protoCreate.create().then((made) => {
      if (made === null) return;
      setKind(made);
      setBone(null);
      pickPart(null);
      changeMode('object');
    });
  };
  const openProject = (next: string): void => {
    sceneStore.set((prev) => ({ ...prev, root: next }));
    setPicker(null);
  };
  return { state, kind, setKind, view, setView, open, setOpen, bone, setBone, part, setPart: pickPart, point, setPoint, editSub, setEditSub, edge, setEdge, face, setFace, addMode, setAddMode, mode, setMode: changeMode, skeleton, edit, rectTool, setRectTool, picker, setPicker, openProject, bones, boneDrop, protoCreate, newProto, scene, actions };
}

/** 这块部件当前的点数——面内加点会追加到末尾，新索引就是旧点数。 */
function pointCountOf(found: ReturnType<typeof usePaintState>['scene']['found'], part: string): number {
  if (found === null || found.proto.engine !== 'fig') return 0;
  const target = found.proto.parts.find((item) => item.id === part);
  return target?.paint.type === 'shape' ? (target.paint.points?.length ?? 0) : 0;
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
 * 快捷键与按钮同源：Tab 对象↔编辑，Esc 逐级退，1 进编辑（draw 的 Tab / Esc / 1/2/3，见 draw-interact §10）。
 */
function PaintBody() {
  const paint = usePaintState();
  const { state, setKind, view, setView, open, setOpen, bone, setBone, part, setPart, point, setPoint, editSub, setEditSub, edge, setEdge, face, setFace, addMode, setAddMode, mode, setMode, skeleton, edit, rectTool, setRectTool, picker, setPicker, openProject, bones, boneDrop, protoCreate, newProto, scene, actions } = paint;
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
      data-mode={mode}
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
        edit={edit}
        rectTool={rectTool}
        current={current}
        status={statusOf(paint)}
        onSkeleton={(next) => setMode(next ? 'skeleton' : 'object')}
        onEdit={(next) => setMode(next ? 'edit' : 'object')}
        onRect={setRectTool}
      />
      <PaintStage
        found={found}
        width={width}
        height={height}
        bone={bone}
        part={part}
        skeleton={skeleton}
        edit={edit}
        editSub={editSub}
        addMode={addMode}
        point={point}
        edge={edge}
        face={face}
        rectTool={rectTool}
        onPick={setBone}
        onPickPart={setPart}
        onAng={actions.onAng}
        onBox={actions.onBox}
        onAddPart={addPart}
        onPickPoint={setPoint}
        onAddPoint={(part, point) => {
          actions.onAddPoint(part, point);
          setPoint(pointCountOf(found, part));
          setAddMode(null);
        }}
        onPickEdge={setEdge}
        onPickFace={setFace}
        onPoints={actions.onPoints}
        onInsertPoint={(part, a, b, point) => {
          actions.onInsertPoint(part, a, b, point);
          setPoint(a + 1);
        }}
      />
      <PaintRight paint={paint} />
    </div>
  );
}

/** 右侧三块（坞 / 侧栏 / 路径面板）；单独成函数只是为了把 `PaintBody` 压回 80 行硬线。 */
function PaintRight({ paint }: { readonly paint: ReturnType<typeof usePaintState> }) {
  const { state, kind, view, open, picker, bone, part, point, editSub, edge, face, addMode, setAddMode, setEditSub, skeleton, edit, setBone, setPart, setKind, setPicker, newProto, openProject, actions, scene } = paint;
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
        edit={edit}
        editSub={editSub}
        addMode={addMode}
        point={point}
        edge={edge}
        face={face}
        onSub={setEditSub}
        onAddMode={setAddMode}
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
            setPart(null);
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

/** 编辑态的 Delete 分派；单独成钩子只为把 `usePaintState` 压回 80 行。 */
function useEditDelete(
  sel: {
    readonly mode: PaintMode;
    readonly part: string | null;
    readonly point: number | null;
    readonly edge: readonly [number, number] | null;
    readonly face: number | null;
    readonly editSub: PaintEditSub;
  },
  actions: ReturnType<typeof paintActions>,
  clear: (kind: PaintEditSub) => void,
): void {
  const { mode, part, point, edge, face, editSub } = sel;
  useEffect(() => {
    if (mode !== 'edit' || part === null) return;
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.code !== 'Delete' && event.code !== 'Backspace') return;
      if (editSub === 'point' && point !== null) actions.onDeletePoint(part, point);
      else if (editSub === 'edge' && edge !== null) actions.onDeleteEdge(part, [edge]);
      else if (editSub === 'face' && face !== null) actions.onDeleteFace(part, [face]);
      else return;
      event.preventDefault();
      clear(editSub);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [mode, part, point, edge, face, editSub, actions, clear]);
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
    onPoints: (part: string, points: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'points', part, points });
    },
    onAddPoint: (part: string, point: readonly [number, number]): void => {
      if (current !== null) void bones.edit(current, { k: 'pointAdd', part, point });
    },
    onInsertPoint: (part: string, a: number, b: number, point: readonly [number, number]): void => {
      if (current !== null) void bones.edit(current, { k: 'pointInsert', part, a, b, point });
    },
    onDeletePoint: (part: string, index: number): void => {
      if (current !== null) void bones.edit(current, { k: 'pointDelete', part, index });
    },
    onDeleteEdge: (part: string, edges: readonly (readonly [number, number])[]): void => {
      if (current !== null) void bones.edit(current, { k: 'edgeDelete', part, edges });
    },
    onDeleteFace: (part: string, faces: readonly number[]): void => {
      if (current !== null) void bones.edit(current, { k: 'faceDelete', part, faces });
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
