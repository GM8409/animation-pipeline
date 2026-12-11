// B3b / B6a / B6b · 画布区：挂一次孤岛，之后播放/命中都不经过 React 的渲染
//
// 这一块是 A7 的现场。三条纪律破了任何一条，`__perf.renders === 0` 就再也测不出来：
//   1. 播放时**不写 store**（`t` 写进去 = 每个订阅者都重渲染）；
//   2. 命中用 `island.t()` 而不是 store 里的 `t`（播放中两者不同）；
//   3. 画布内部分辨率固定为工程输出尺寸，坞开合只改 CSS 显示尺寸。
//
// B6a 加的是"允许人做的三个动作"（G12 新口径）：点选、Shift 加选、空白拖框选。
// B6b 加第四个：拖实例——**过程只动浮层**，松手才发一条 `ins.move` 落盘（一次拖动 = 一次 `/op`）。
import { useEffect, useRef } from 'react';
import type { Box } from '../../contract/types.ts';
import type { Stage } from '../../runtime/render.ts';
import { clipAt, frameAt, screenBoxOf } from '../../runtime/render.ts';
import { createClock } from '../components/clock/clock.ts';
import { perf } from '../perf.ts';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore, timelineStore } from './state.ts';
import { dispatchSession } from './commands.ts';
import { createIsland } from './canvas/island.ts';
import type { Island, RenderOpts } from './canvas/island.ts';
import { boxSelect, visibleIn } from './session.ts';
import { toCanvasPoint } from './canvas/interact.ts';
import type { Pt } from './canvas/interact.ts';
import { DRAG_MIN_PX, dragPx, dragStart, dragTo, isDrag, worldDeltaOf } from './canvas/drag.ts';
import type { DragState } from './canvas/drag.ts';
import { drawOverlay } from './canvas/overlay.ts';
import { drawBones, drawAim, hitBone, jointOf } from './canvas/bones.ts';
import type { BoneRef } from './session.ts';
import { usePoseEdit } from './hooks/usePoseEdit.ts';
import type { Viewport } from './canvas/view.ts';
import { IDENTITY, fitTo, panBy, zoomAt } from './canvas/view.ts';
import { useMoveInstance } from './hooks/useMoveInstance.ts';

const normRect = (a: Pt, b: Pt): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(b.x - a.x),
  h: Math.abs(b.y - a.y),
});

/** 关节 → 指针的角度（度）。世界与屏幕只差等比缩放与平移，角度可以照抄。 */
const angleOf = (a: { readonly x: number; readonly y: number }, b: Pt): number =>
  (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

/** 一次拖骨：按下时的角度与姿态增量，松手时用"起点 + 角度差"算最终 deg。 */
interface PoseDrag {
  readonly ref: BoneRef;
  readonly joint: { readonly x: number; readonly y: number };
  readonly ang0: number;
  readonly deg0: number;
  deg: number;
}

export function CanvasArea({ stage }: { stage: Stage }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const islandRef = useRef<Island | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const bandStartRef = useRef<Pt | null>(null);
  const bandRef = useRef<Box | null>(null);
  // 视图只活在会话里（不落盘、不进货 frame）：缩放/平移是"人怎么看"，不是"片子怎么拍"。
  const viewRef = useRef<Viewport>(IDENTITY);
  const panRef = useRef<Pt | null>(null);
  // 拖骨（B7e）：只记起点角度与当前姿态增量，松手才落一条 `/op`。
  const poseRef = useRef<PoseDrag | null>(null);
  const aimRef = useRef<
    { readonly joint: { readonly x: number; readonly y: number }; readonly pointer: Pt; readonly deg: number } | null
  >(null);
  const poses = usePoseEdit();
  const commitPoseRef = useRef(poses.pose);
  commitPoseRef.current = poses.pose;
  // 监听器只挂一次；回调每次渲染都会变，所以从 ref 里读。
  const downRef = useRef<(event: PointerEvent) => void>(() => {});
  const moveRef = useRef<(event: PointerEvent) => void>(() => {});
  const upRef = useRef<(event: PointerEvent) => void>(() => {});
  const moves = useMoveInstance();
  const commitMoveRef = useRef(moves.move);
  commitMoveRef.current = moves.move;
  const t = useSnap(timelineStore, (state) => state.t);
  const playing = useSnap(timelineStore, (state) => state.playing);
  const mode = useSnap(timelineStore, (state) => state.mode);
  const selection = useSnap(timelineStore, (state) => state.selection);
  const total = useSnap(sceneStore, (state) =>
    state.scene === null ? 0 : state.scene.clips.reduce((sum, clip) => sum + clip.duration, 0),
  );

  /**
   * 静止态要的那一层"编辑器 chrome"：三态可见面 + 选中框 + 框选带。
   * 直接读 store 而不是读 props：指针回调只在挂载时绑一次，闭包里的 props 会旧。
   */
  const chrome = (): RenderOpts => {
    const island = islandRef.current;
    const now = timelineStore.get();
    const at = island?.t() ?? 0;
    // D11：编辑 / 骨架态按"入场已完成"求值。摆位与命中都要看见完整构图——
    // t=0.2 时那张 0.4 秒才入场的卡片必须是白色可见的，不是半透明的中间帧。
    const edit = now.mode !== 'object';
    const frame = frameAt(stage, at, { edit });
    const drag = dragRef.current;
    const shift = drag !== null && isDrag(drag) ? dragPx(drag) : null;
    // 骨架态把实例压到 35%：骨链要能压在半透明部件上读出来（同 draw 的骨架态观感）。
    const skeleton = now.mode === 'skeleton';
    return {
      edit,
      only: visibleIn(now.mode, now.selection, frame.instances, stage.materials),
      view: viewRef.current,
      ...(skeleton ? { dim: 0.35 } : {}),
      overlay: (raster, painted) => {
        // 骨架态：画骨、不画实例框（draw 的骨架态里框是噪声，骨才是被选中的东西）。
        if (now.mode === 'skeleton') {
          drawBones(raster, stage, painted, viewRef.current, now.selection.bones);
          const aim = aimRef.current;
          if (aim !== null) drawAim(raster, aim.joint, aim.pointer, aim.deg);
        }
        drawOverlay(
          raster,
          stage,
          now.mode === 'skeleton' ? [] : now.selection.shapes,
          painted,
          bandRef.current,
          shift,
          viewRef.current,
        );
      },
    };
  };

  downRef.current = (event) => {
    const island = islandRef.current;
    if (island === null) return;
    // 中键（或 Alt+左键）= 平移视图：不选中、不框选，只挪画布。
    if (event.button === 1 || (event.button === 0 && event.altKey)) {
      panRef.current = toCanvasPoint(island.canvas, event);
      event.preventDefault();
      return;
    }
    if (event.button !== 0) return;
    const point = toCanvasPoint(island.canvas, event);
    // 骨架态先点骨：骨是这一态真正被操作的东西，点它的 6px 内就选它，
    // 落在部件上才回落到"选这根实例的根骨"（B7d）。
    if (timelineStore.get().mode === 'skeleton') {
      const bone = hitBone(stage, frameAt(stage, island.t(), { edit: true }), viewRef.current, point.x, point.y);
      if (bone !== null) {
        dispatchSession({ k: 'select.bone', id: bone.instance, bone: bone.bone });
        // 选中的同时起"拖骨"：按下不动 = 只选中；挪超过 1° 才算在转（B7e）。
        const frame = frameAt(stage, island.t(), { edit: true });
        const joint = jointOf(stage, frame, viewRef.current, bone);
        const deg0 = frame.instances.find((view) => view.id === bone.instance)?.structure[bone.bone] ?? 0;
        if (joint !== null) {
          poseRef.current = { ref: bone, joint, ang0: angleOf(joint, point), deg0, deg: deg0 };
          try {
            island.canvas.setPointerCapture(event.pointerId);
          } catch {
            /* 合成事件没有真实 pointerId：抓不到也照样收 move/up */
          }
        }
        return;
      }
    }
    const hit = island.hitAll(point.x, point.y)[0] ?? null;
    if (hit !== null) {
      if (event.shiftKey) {
        // Shift 只改选中，不起拖：加选时手还在动，直接进拖动会拖错一组。
        dispatchSession({ k: 'select', id: hit, additive: true });
        return;
      }
      const before = timelineStore.get().selection;
      // 骨架态点实例 = 选它的一根骨（B6d：骨树与骨拖动还没进来，先选根骨看姿态）：
      // 骨名只能从素材的动作表读——工程数据里没有骨。
      if (timelineStore.get().mode === 'skeleton') {
        const view = frameAt(stage, timelineStore.get().t).instances.find((item) => item.id === hit);
        const material = view === undefined ? undefined : stage.materials.get(view.proto);
        const pose = material?.actions.find((action) => action.name.startsWith('pose:'))?.name;
        dispatchSession({ k: 'select.bone', id: hit, bone: pose === undefined ? null : pose.slice('pose:'.length) });
        return;
      }
      if (!before.shapes.includes(hit)) dispatchSession({ k: 'select', id: hit });
      // 起拖快照取"点完之后"的选中：按住一个没选中的实例，先选中它、再拖它。
      dragRef.current = dragStart(timelineStore.get().selection.shapes, point);
      try {
        island.canvas.setPointerCapture(event.pointerId);
      } catch {
        /* 合成事件（探针）没有真实 pointerId，捕获会抛：抓不到也照样收 move/up */
      }
      return;
    }
    // 空白：开框选。Shift 在空白上不清空已选（加选的下一次点击才是意图）。
    bandStartRef.current = point;
    bandRef.current = { x: point.x, y: point.y, w: 0, h: 0 };
    // 合成事件（探针）没有真实 pointerId，捕获会抛 InvalidPointerId：抓不抓得到都不影响框选。
    try {
      island.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* 没有指针可捕获：指针已经在画布上，事件照样来 */
    }
  };

  moveRef.current = (event) => {
    const island = islandRef.current;
    if (island === null) return;
    const point = toCanvasPoint(island.canvas, event);
    const pan = panRef.current;
    if (pan !== null) {
      viewRef.current = panBy(viewRef.current, point.x - pan.x, point.y - pan.y);
      panRef.current = point;
      island.render(island.t(), chrome());
      return;
    }
    const drag = dragRef.current;
    if (drag !== null) {
      dragRef.current = dragTo(drag, point);
      island.render(island.t(), chrome());
      return;
    }
    const bone = poseRef.current;
    if (bone !== null) {
      bone.deg = bone.deg0 + angleOf(bone.joint, point) - bone.ang0;
      aimRef.current = { joint: bone.joint, pointer: point, deg: bone.deg };
      island.render(island.t(), chrome());
      return;
    }
    const from = bandStartRef.current;
    if (from === null) return;
    bandRef.current = normRect(from, point);
    island.render(island.t(), chrome());
  };

  upRef.current = (event) => {
    const island = islandRef.current;
    if (island === null) return;

    const pan = panRef.current;
    if (pan !== null) {
      panRef.current = null;
      return;
    }

    const drag = dragRef.current;
    if (drag !== null) {
      dragRef.current = null;
      try {
        island.canvas.releasePointerCapture(event.pointerId);
      } catch {
        /* 同上：没捕获过就没有可释放的 */
      }
      // 先把拖影撤掉，再决定要不要落盘：写盘失败时画面不能停在"看起来已经挪了"。
      island.render(island.t(), chrome());
      if (isDrag(drag)) {
        const at = island.t();
        const frame = frameAt(stage, at, { edit: timelineStore.get().mode !== 'object' });
        const depth = frame.instances.find((view) => view.id === drag.ids[0])?.depth ?? 1;
        const delta = worldDeltaOf(stage, at, dragPx(drag), depth);
        void commitMoveRef.current(clipAt(stage, at).clip.id, drag.ids, delta);
      }
      return;
    }

    const bone = poseRef.current;
    if (bone !== null) {
      poseRef.current = null;
      aimRef.current = null;
      try {
        island.canvas.releasePointerCapture(event.pointerId);
      } catch {
        /* 同上：没捕获过就没有可释放的 */
      }
      island.render(island.t(), chrome());
      if (Math.abs(bone.deg - bone.deg0) > 1) {
        const at = island.t();
        void commitPoseRef.current(clipAt(stage, at).clip.id, {
          instance: bone.ref.instance,
          bone: bone.ref.bone,
          deg: bone.deg,
          at: clipAt(stage, at).local,
        });
      }
      return;
    }

    const from = bandStartRef.current;
    if (from === null) return;
    bandStartRef.current = null;
    const band = bandRef.current;
    bandRef.current = null;
    if (band !== null && band.w > DRAG_MIN_PX && band.h > DRAG_MIN_PX) {
      const at = island.t();
      const frame = frameAt(stage, at, { edit: timelineStore.get().mode !== 'object' });
      const boxes = frame.instances.map((view) => ({
        id: view.id,
        box: screenBoxOf(stage, at, view.box, undefined, view.depth),
      }));
      dispatchSession({ k: 'select.box', ids: boxSelect(band, boxes) });
    } else if (island.hitAll(from.x, from.y).length === 0) {
      // 原地按一下空白（没拖出框）= 清空选中，与 draw 的"点空白取消"同义。
      dispatchSession({ k: 'select.clear' });
    }
    try {
      island.canvas.releasePointerCapture(event.pointerId);
    } catch {
      /* 同上：没捕获过就没有可释放的 */
    }
    island.render(island.t(), chrome());
  };

  /** 滚轮：以指针为锚缩放（不做锚点的话，滚一下画面就往左上飞）。 */
  const wheelRef = useRef<(event: WheelEvent) => void>(() => {});
  wheelRef.current = (event) => {
    const island = islandRef.current;
    if (island === null) return;
    event.preventDefault();
    const point = toCanvasPoint(island.canvas, event);
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    viewRef.current = zoomAt(viewRef.current, factor, point.x, point.y);
    island.render(island.t(), chrome());
  };

  /** 双击 = 适配窗口（把整块输出塞回画布，留 16px 边）。 */
  const fitRef = useRef<() => void>(() => {});
  fitRef.current = () => {
    const island = islandRef.current;
    if (island === null) return;
    viewRef.current = fitTo(island.canvas.width, island.canvas.height, stage.project.output.w, stage.project.output.h);
    island.render(island.t(), chrome());
  };

  // 挂孤岛：只随 stage 换（换工程 = 换素材，画布必须重建）。
  // 指针三件事在这里一并挂上——不能在子组件的 effect 里挂：React 的子 effect 先于父执行，
  // 那时 island 还没建出来（第一版就是这么写的，点了没反应）。
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return;
    const island = createIsland({
      container: host,
      width: stage.project.output.w,
      height: stage.project.output.h,
      stage,
    });
    islandRef.current = island;
    perf().mounts += 1;
    island.render(0, chrome());

    const down = (event: PointerEvent): void => downRef.current(event);
    const move = (event: PointerEvent): void => moveRef.current(event);
    const up = (event: PointerEvent): void => upRef.current(event);
    const wheel = (event: WheelEvent): void => wheelRef.current(event);
    const double = (): void => fitRef.current();
    island.canvas.addEventListener('pointerdown', down);
    island.canvas.addEventListener('pointermove', move);
    island.canvas.addEventListener('pointerup', up);
    // `passive: false`：要 preventDefault 拦住页面滚动，否则滚轮滚的是整个壳。
    island.canvas.addEventListener('wheel', wheel, { passive: false });
    island.canvas.addEventListener('dblclick', double);
    return () => {
      island.canvas.removeEventListener('pointerdown', down);
      island.canvas.removeEventListener('pointermove', move);
      island.canvas.removeEventListener('pointerup', up);
      island.canvas.removeEventListener('wheel', wheel);
      island.canvas.removeEventListener('dblclick', double);
      island.destroy();
      islandRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chrome 读的是最新 store，不参与依赖
  }, [stage]);

  // 静止态：`t` / 三态 / 选中变了才画一帧（seek、暂停回写、切模式都走这里）。
  useEffect(() => {
    islandRef.current?.render(t, timelineStore.get().playing ? {} : chrome());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chrome 是函数，语义等价于 mode/selection/stage
  }, [t, stage, mode, selection]);

  // 播放：时钟只管画布；`t` 不回写 store（A7 第 1 条），暂停时才回写。
  // 播放中不叠编辑器 chrome：此刻看的是片子，不是选中框。
  useEffect(() => {
    if (!playing || total <= 0) return;
    const island = islandRef.current;
    if (island === null) return;
    let lastT = 0;
    const clock = createClock({
      duration: total,
      onFrame: (frameT) => {
        lastT = frameT;
        island.render(frameT);
      },
    });
    clock.start();
    return () => {
      clock.stop();
      // 暂停时把播放头交回 store：不打时间轴的桩，但"再按播放从哪开始"必须说得清。
      if (lastT > 0) timelineStore.set((prev) => ({ ...prev, t: lastT }));
    };
  }, [playing, total, stage]);

  return (
    <div
      ref={hostRef}
      data-testid="canvas-area"
      style={{ flex: 1, minWidth: 0, overflow: 'hidden', background: '#0b0b0f' }}
    />
  );
}
