// PPT 拍点推进状态机：静止态 → 点击逐拍播放（1x）→ 本页拍点走完进入下一张并播入口转场。
// 跨页衔接：从本页最后一拍点「下一步」进入下一张时，入口转场（或直接落页）结束后自动按下一拍口径起播：
//   - 落点是循环拍点区间起点 → 进入循环；
//   - 下一页有拍点 → 自动播到第一拍停住（clip 起点视作一拍，不额外要求点击）；
//   - 下一页没有拍点（项目拍点表里该页为空）→ 从入口一路播到最后一帧停住。
// 任意时刻点击会落到当前动作终点；拍点播放途中再点击 = 跳拍：直接跳到当前目标拍点，并立刻开始播下一拍；
// 单独“下一张 clip”/缩略图/上一张保持旧语义：只落页，不自动起播（页入口是循环起点除外）。
import type { ClipCore, CoreTransition } from '../../contract/schema/clip-core.ts';
import type { FilmFrame } from '../../runtime/film.ts';
import { clipFrameAt, transitionBetweenFrames } from '../../runtime/film.ts';
import { beatLoopTimeAt } from '../../runtime/beat.ts';
import type { PptPagePlan } from '../../runtime/film-ppt.ts';
import type { ExportRuntime } from './stage.ts';
import type { PptView } from './ppt-view.ts';

type PptPhase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loop'; readonly start: number; readonly end: number; elapsed: number }
  | { readonly kind: 'beat'; readonly from: number; readonly to: number; readonly skipLoop?: boolean }
  | {
      readonly kind: 'transition';
      readonly fromFrame: FilmFrame;
      readonly toFrame: FilmFrame;
      readonly transition: CoreTransition;
      readonly autoPlay: boolean;
      progress: number;
    };

export interface PptSnapshot {
  readonly index: number;
  readonly localT: number;
  readonly phase: PptPhase['kind'];
  readonly progress: number | null;
  readonly beatCount: number;
  readonly frame: FilmFrame;
}

export interface PptController {
  nextStep(): void;
  prev(): void;
  nextClip(): void;
  jump(index: number): void;
  snapshot(): PptSnapshot;
  dispose(): void;
}

interface DeckState {
  index: number;
  localT: number;
  phase: PptPhase;
  frame: FilmFrame;
  raf: number;
  lastTs: number;
}

const BEAT_EPS = 1e-4;
const PHASE_TAG: Record<string, string> = {
  crossfade: '叠化转场',
  dip: '压暗转场',
  morph: '平滑转场',
  reveal: '圆形揭示转场',
};

const phaseNoteOf = (state: DeckState): string => {
  if (state.phase.kind === 'loop') return '循环拍点';
  if (state.phase.kind === 'beat') return '拍点播放';
  if (state.phase.kind === 'transition') {
    const tag = PHASE_TAG[state.phase.transition.kind] ?? '转场';
    return `${tag} ${Math.round(state.phase.progress * 100)}%`;
  }
  return '';
};

/** 只读 runtime 的 PPT 翻页/拍点控制器：所有跳转规则集中在这里，view 只负责画。 */
class PptDeck implements PptController {
  private readonly clips: readonly ClipCore[];
  private readonly plans: readonly PptPagePlan[];
  private readonly project: ExportRuntime['payload']['project'];
  private readonly total: number;
  private readonly state: DeckState;
  private readonly tick = (stamp: number): void => {
    if (this.state.phase.kind === 'idle') {
      this.state.raf = 0;
      return;
    }
    const dt = Math.min(Math.max((stamp - this.state.lastTs) / 1000, 0), 0.1);
    this.state.lastTs = stamp;
    if (this.state.phase.kind === 'loop') {
      const phase = this.state.phase;
      phase.elapsed += dt;
      this.state.localT = beatLoopTimeAt(phase, phase.elapsed);
      this.state.frame = clipFrameAt(this.clips[this.state.index] as ClipCore, this.state.localT, this.state.index, this.project);
      this.show();
      this.state.raf = requestAnimationFrame(this.tick);
      return;
    }
    if (this.state.phase.kind === 'beat') {
      const phase = this.state.phase;
      this.state.localT = Math.min(phase.to, this.state.localT + dt);
      this.state.frame = clipFrameAt(this.clips[this.state.index] as ClipCore, this.state.localT, this.state.index, this.project);
      if (this.state.localT >= phase.to - BEAT_EPS) {
        this.finishBeat();
        return;
      }
      this.show();
      this.state.raf = requestAnimationFrame(this.tick);
      return;
    }
    const phase = this.state.phase;
    phase.progress = Math.min(1, phase.progress + dt / Math.max(phase.transition.dur, 1e-4));
    if (phase.progress >= 1) {
      this.state.raf = 0;
      this.finishTransition();
      return;
    }
    this.state.frame = transitionBetweenFrames(phase.fromFrame, phase.toFrame, phase.transition, phase.progress);
    this.show();
    this.state.raf = requestAnimationFrame(this.tick);
  };

  constructor(
    private readonly view: PptView,
    runtime: ExportRuntime,
    plans: readonly PptPagePlan[],
  ) {
    this.clips = runtime.payload.clips;
    this.plans = plans;
    this.project = runtime.payload.project;
    this.total = this.clips.length;
    this.state = {
      index: 0,
      localT: plans[0]?.entryT ?? 0,
      phase: { kind: 'idle' },
      frame: clipFrameAt(this.clips[0] as ClipCore, plans[0]?.entryT ?? 0, 0, this.project),
      raf: 0,
      lastTs: 0,
    };
    if (!this.startLoopAtCurrent()) this.show();
  }

  /** 当前停靠点正好是某个循环拍点区间起点时启动常驻 rAF：区间 [start, end) 回绕。 */
  private startLoopAtCurrent(): boolean {
    const plan = this.plans[this.state.index] as PptPagePlan;
    const range = (plan.loops ?? []).find((loop) => Math.abs(this.state.localT - loop.start) <= BEAT_EPS);
    if (range === undefined || !(range.end - range.start > BEAT_EPS)) return false;
    this.state.phase = { kind: 'loop', start: range.start, end: range.end, elapsed: 0 };
    this.state.localT = range.start;
    this.state.frame = clipFrameAt(this.clips[this.state.index] as ClipCore, range.start, this.state.index, this.project);
    this.state.lastTs = performance.now();
    this.show();
    this.ensureTick();
    return true;
  }

  private restFrameOf(index: number): FilmFrame {
    return clipFrameAt(this.clips[index] as ClipCore, (this.plans[index] as PptPagePlan).entryT, index, this.project);
  }

  private nextBeatAfter(index: number, localT: number): number | null {
    for (const beat of (this.plans[index] as PptPagePlan).beats) {
      if (beat > localT + BEAT_EPS) return beat;
    }
    return null;
  }

  private stopRaf(): void {
    if (this.state.raf !== 0) cancelAnimationFrame(this.state.raf);
    this.state.raf = 0;
  }

  private ensureTick(): void {
    if (this.state.raf === 0) this.state.raf = requestAnimationFrame(this.tick);
  }

  private show(): void {
    const plan = this.plans[this.state.index] as PptPagePlan;
    const beatsDone =
      this.state.phase.kind === 'transition'
        ? 0
        : plan.beats.filter((beat) => beat <= this.state.localT + BEAT_EPS).length;
    const hasBeat = this.state.phase.kind === 'idle' && this.nextBeatAfter(this.state.index, this.state.localT) !== null;
    const transitionTarget = this.state.phase.kind === 'transition' ? this.state.phase.toFrame.index : this.state.index;
    const canNext =
      this.state.phase.kind !== 'idle' || hasBeat || this.state.index < this.total - 1;
    this.view.show(this.state.frame, {
      slideIndex: this.state.index,
      localT: this.state.localT,
      phase: this.state.phase.kind,
      phaseNote: phaseNoteOf(this.state),
      beatsDone,
      beatsTotal: plan.beats.length,
      canPrev: this.state.index > 0 || this.state.phase.kind === 'transition',
      canNext,
      canNextClip: transitionTarget < this.total - 1,
    });
  }

  /** 落在页入口静止帧：先判循环起点自动开表；autoPlay 时立即按“下一页第一拍”起播，无拍点则整段播到最后一帧。 */
  private settleAtEntry(autoPlay: boolean): void {
    this.state.lastTs = 0;
    if (this.startLoopAtCurrent()) return;
    if (!autoPlay) {
      this.show();
      return;
    }
    const first = this.nextBeatAfter(this.state.index, this.state.localT);
    if (first !== null) {
      this.startBeat(first);
      return;
    }
    const duration = (this.clips[this.state.index] as ClipCore).duration;
    if (duration > this.state.localT + BEAT_EPS) {
      this.startBeat(duration);
      return;
    }
    this.show();
  }

  private finishTransition(): void {
    if (this.state.phase.kind !== 'transition') return;
    const autoPlay = this.state.phase.autoPlay;
    this.stopRaf();
    const target = this.state.phase.toFrame.index;
    this.state.index = target;
    this.state.localT = (this.plans[target] as PptPagePlan).entryT;
    this.state.frame = this.state.phase.toFrame;
    this.state.phase = { kind: 'idle' };
    this.settleAtEntry(autoPlay);
  }

  private startBeat(to: number, skipLoop = false): void {
    this.state.phase = skipLoop
      ? { kind: 'beat', from: this.state.localT, to, skipLoop: true }
      : { kind: 'beat', from: this.state.localT, to };
    this.state.lastTs = performance.now();
    this.ensureTick();
  }

  private startTransition(index: number, autoPlay = false): void {
    const transition = this.clips[index]?.transitionIn;
    const target = this.restFrameOf(index);
    if (transition === undefined || !(transition.dur > 1e-4)) {
      this.go(index, false, autoPlay);
      return;
    }
    this.state.phase = {
      kind: 'transition',
      fromFrame: this.state.frame,
      toFrame: target,
      transition,
      autoPlay,
      progress: 0,
    };
    this.state.lastTs = performance.now();
    this.ensureTick();
  }

  private go(index: number, animated: boolean, autoPlay = false): void {
    if (index < 0 || index >= this.total) return;
    if (this.state.phase.kind === 'transition') this.finishTransition();
    if (index === this.state.index) {
      this.stopRaf();
      this.state.phase = { kind: 'idle' };
      this.state.localT = (this.plans[index] as PptPagePlan).entryT;
      this.state.frame = this.restFrameOf(index);
      this.settleAtEntry(autoPlay);
      return;
    }
    if (animated) {
      this.startTransition(index, autoPlay);
      return;
    }
    this.stopRaf();
    this.state.index = index;
    this.state.localT = (this.plans[index] as PptPagePlan).entryT;
    this.state.frame = this.restFrameOf(index);
    this.state.phase = { kind: 'idle' };
    this.settleAtEntry(autoPlay);
  }

  private finishBeat(): void {
    if (this.state.phase.kind !== 'beat') return;
    const phase = this.state.phase;
    this.stopRaf();
    this.state.localT = phase.to;
    this.state.frame = clipFrameAt(this.clips[this.state.index] as ClipCore, this.state.localT, this.state.index, this.project);
    this.state.phase = { kind: 'idle' };
    if (phase.skipLoop === true || !this.startLoopAtCurrent()) this.show();
  }

  /** 跳拍：跳到当前拍目标点后立刻起播下一拍；没有下一拍就落到下一张并自动续播（转场后起播第一拍/整段），末页则停住。 */
  private jumpBeatAndContinue(): void {
    if (this.state.phase.kind !== 'beat') return;
    const phase = this.state.phase;
    this.stopRaf();
    this.state.localT = phase.to;
    this.state.frame = clipFrameAt(this.clips[this.state.index] as ClipCore, phase.to, this.state.index, this.project);
    this.state.phase = { kind: 'idle' };
    this.state.lastTs = 0;
    if (phase.skipLoop !== true && this.startLoopAtCurrent()) return;
    const next = this.nextBeatAfter(this.state.index, this.state.localT);
    if (next !== null) {
      this.startBeat(next);
      return;
    }
    if (this.state.index < this.total - 1) {
      this.go(this.state.index + 1, true, true);
      return;
    }
    this.show();
  }

  nextStep(): void {
    if (this.state.phase.kind === 'transition') {
      this.finishTransition();
      return;
    }
    // 循环中点击下一步 = 按逐拍口径跳出循环：把当前循环段播到终点并停住，不立刻再进循环。
    if (this.state.phase.kind === 'loop') {
      const end = this.state.phase.end;
      if (end - this.state.localT <= BEAT_EPS) {
        this.stopRaf();
        this.state.localT = end;
        this.state.frame = clipFrameAt(this.clips[this.state.index] as ClipCore, end, this.state.index, this.project);
        this.state.phase = { kind: 'idle' };
        this.show();
        return;
      }
      this.startBeat(end, true);
      return;
    }
    // 当前拍播放途中再按一次 = 跳拍：直接跳到这一拍并立刻开始播下一拍（不先停成静止态）。
    if (this.state.phase.kind === 'beat') {
      this.jumpBeatAndContinue();
      return;
    }
    const next = this.nextBeatAfter(this.state.index, this.state.localT);
    if (next !== null) {
      this.startBeat(next);
      return;
    }
    if (this.state.index < this.total - 1) this.go(this.state.index + 1, true, true);
  }

  prev(): void {
    if (this.state.phase.kind === 'transition') this.finishTransition();
    if (this.state.index > 0) this.go(this.state.index - 1, false);
  }

  nextClip(): void {
    if (this.state.phase.kind === 'transition') this.finishTransition();
    if (this.state.index < this.total - 1) this.go(this.state.index + 1, true);
  }

  jump(index: number): void {
    this.go(index, false);
  }

  snapshot(): PptSnapshot {
    const phase = this.state.phase;
    return {
      index: this.state.index,
      localT: this.state.localT,
      phase: phase.kind,
      progress: phase.kind === 'transition' ? phase.progress : null,
      beatCount: (this.plans[this.state.index] as PptPagePlan).beats.length,
      frame: this.state.frame,
    };
  }

  dispose(): void {
    this.stopRaf();
  }
}

/** 建控制器：只读 runtime，驱动 view.show 与 rAF；所有跳转规则都集中在这里。 */
export function createPptController(
  view: PptView,
  runtime: ExportRuntime,
  plans: readonly PptPagePlan[],
): PptController {
  return new PptDeck(view, runtime, plans);
}