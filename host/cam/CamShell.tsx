// B4b · 摄像区外壳：世界视图 | 数值面板 / 关键帧轨
//
// 这一区回答一个问题：**从哪看**。世界永远不动（todo-5 目标），拖的是视口。
//
// 三条纪律：
//   1. **播放不写 store**：时钟直接调 `WorldView.draw`（与绘画区的 A7 同一条），暂停才把 t 交回；
//   2. **编辑单位是 key**：暂停时视口框 = 选中关键帧的矩形，拖动所见即所得（不会"拖一点、画面跳一段"）；
//      播放时框随 t 插值，只作预览，不落盘；
//   3. **取景不随拖动变**：`overview` 只在 stage 换时算一次。拖动时重算会让画面一边拖一边缩放。
import { useEffect, useMemo, useRef } from 'react';
import type { Box } from '../../contract/types.ts';
import { camAt } from '../../runtime/cam.ts';
import { clipAt, frameAt } from '../../runtime/render.ts';
import type { Stage } from '../../runtime/render.ts';
import round4 from '../../runtime/round.ts';
import { perf } from '../perf.ts';
import { useSnap } from '../store/useSnap.ts';
import { sceneStore } from '../app/state.ts';
import { useSceneLoad } from '../app/hooks/useSceneLoad.ts';
import { useStage } from '../app/hooks/useStage.ts';
import { createClock } from '../components/clock/clock.ts';
import { KeyTrack } from '../components/widgets/KeyTrack.tsx';
import { CamDock } from './CamDock.tsx';
import { WorldView } from './WorldView.tsx';
import type { WorldViewHandle } from './WorldView.tsx';
import { camStore as camStoreT } from './state.ts';
import { dispatchCam } from './commands.ts';
import { useEditCam } from './hooks/useEditCam.ts';
import { keyAtOf } from './patchCam.ts';
import { camBlocksOf } from '../../runtime/channels.ts';
import { worldOf } from './world.ts';

export function CamShell() {
  perf().renders += 1;
  const state = useSnap(sceneStore, (snapshot) => snapshot);
  const stage = useStage(state.scene, state.root);
  useSceneLoad(state.root);

  if (state.root === null) {
    return (
      <div className="shell" data-testid="cam-shell" data-state="no-root">
        <p className="empty">没有工程：用 ?root= 指一个工程目录再打开</p>
      </div>
    );
  }
  if (state.loading) {
    return (
      <div className="shell" data-testid="cam-shell" data-state="loading">
        <p className="empty">读取 {state.root} …</p>
      </div>
    );
  }
  if (state.error !== null) {
    return (
      <div className="shell" data-testid="cam-shell" data-state="error">
        <p className="empty">读不进来：{state.error}</p>
      </div>
    );
  }

  return (
    <div className="shell" data-testid="cam-shell" data-state="ready">
      {stage === null ? <p className="empty">建素材…</p> : <CamBody stage={stage} />}
    </div>
  );
}

function CamBody({ stage }: { stage: Stage }) {
  const t = useSnap(camStoreT, (snapshot) => snapshot.t);  const playing = useSnap(camStoreT, (snapshot) => snapshot.playing);
  const selected = useSnap(camStoreT, (snapshot) => snapshot.keyAt);
  const drag = useSnap(camStoreT, (snapshot) => snapshot.drag);
  const viewRef = useRef<WorldViewHandle | null>(null);
  const clockText = useRef<HTMLSpanElement | null>(null);
  const { edit, status, busy } = useEditCam();

  const { clip, local } = clipAt(stage, t);
  const total = stage.clips.reduce((sum, item) => sum + item.duration, 0);
  const camBlocks = camBlocksOf(clip);
  // 换段后旧选中可能不在这一段：回落到"当前时刻对应的 key"，不静默给 null。
  const keyAt = selected !== null && camBlocks.some((block) => block.at === selected) ? selected : keyAtOf(clip, local);
  const keyRect = camBlocks.find((block) => block.at === keyAt)?.rect ?? camAt(camBlocks, local);
  const viewport: Box = drag ?? (playing ? camAt(camBlocks, local) : keyRect);

  // 只在 stage 换时算：拖动中重算会让画面"边拖边缩放"。
  const overview = useMemo(() => {
    const first = camBlocksOf(clipAt(stage, 0).clip)[0]?.rect ?? { x: 0, y: 0, w: stage.project.output.w, h: stage.project.output.h };
    return worldOf(frameAt(stage, 0).instances.map((view) => view.box), first);
  }, [stage]);

  // 探针判据之一：画布真的挂上了（与绘画区的 `island` 同一个计数，不另开一套）。
  useEffect(() => {
    perf().mounts += 1;
  }, [stage]);

  // 播放：时钟直写世界层，不经 React、不写 store；暂停才把播放头交回。
  useEffect(() => {
    if (!playing || total <= 0) return;
    let lastT = 0;
    const clock = createClock({
      duration: total,
      onFrame: (frameT) => {
        lastT = frameT;
        viewRef.current?.draw(frameT);
        if (clockText.current !== null) clockText.current.textContent = frameT.toFixed(2);
      },
    });
    clock.start();
    return () => {
      clock.stop();
      if (lastT > 0) camStoreT.set((prev) => ({ ...prev, t: lastT }));
    };
  }, [playing, total, stage]);

  const patch = (rect: Box): void => {
    void edit(clip.id, { kind: 'rect', at: keyAt, rect });
  };

  return (
    <>
      <main className="cam-stage">
        <WorldView
          ref={viewRef}
          stage={stage}
          t={t}
          viewport={viewport}
          overview={overview}
          aspect={stage.project.framing.lock ? stage.project.framing.aspect : undefined}
          onPreview={(rect) => dispatchCam({ k: 'drag', rect })}
          onCommit={patch}
        />
      </main>
      <aside className="cam-side">
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10 }}>
          <button type="button" data-testid="cam-play" onClick={() => dispatchCam({ k: playing ? 'pause' : 'play' })}>
            {playing ? '暂停' : '播放'}
          </button>
          <span className="muted">
            <span ref={clockText} data-testid="cam-clock">
              {t.toFixed(2)}
            </span>{' '}
            / {total.toFixed(2)} s
          </span>
        </div>
        <CamDock
          clip={clip}
          keyAt={keyAt}
          onSelect={(at) => dispatchCam({ k: 'key', at })}
          onPatch={patch}
          onAdd={() => void edit(clip.id, { kind: 'add', at: round4(local), rect: keyRect })}
          onDel={() => void edit(clip.id, { kind: 'del', at: keyAt })}
          status={status}
          busy={busy}
        />
      </aside>
      <footer className="cam-track">
        <KeyTrack
          duration={clip.duration}
          keys={camBlocks}
          selected={keyAt}
          onSelect={(at) => dispatchCam({ k: 'key', at })}
          t={playing ? undefined : local}
        />
      </footer>
    </>
  );
}
