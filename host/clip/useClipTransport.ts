// 剪辑区播放 / 逐拍 / 循环 / 时间推进 hook：ClipShell 只保留状态声明，播放状态机收在这里。
import { useCallback, useEffect, useRef } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { BeatLoopRange } from '../../runtime/beat.ts';
import { advancePlaybackFrame, planStepPlay } from './clip-playback.ts';
import type { StepPlan } from './clip-playback.ts';

export interface ClipTransportOptions {
  readonly axis: 'main' | 'clip';
  readonly clip: ClipCore | null;
  readonly filmTotal: number;
  readonly t: number;
  readonly setT: Dispatch<SetStateAction<number>>;
  readonly playing: boolean;
  readonly setPlaying: Dispatch<SetStateAction<boolean>>;
  readonly filmT: number;
  readonly setFilmT: Dispatch<SetStateAction<number>>;
  readonly filmPlaying: boolean;
  readonly setFilmPlaying: Dispatch<SetStateAction<boolean>>;
  readonly clipBeatTimes: readonly number[];
  readonly filmBeats: readonly number[];
  readonly clipLoopRanges: readonly BeatLoopRange[];
  readonly filmLoopRanges: readonly BeatLoopRange[];
}

export interface ClipTransportActions {
  readonly stopClipPlay: () => void;
  readonly stopFilmPlay: () => void;
  readonly clearClipStep: () => void;
  readonly seekClip: (next: number) => void;
  readonly seekFilm: (next: number) => void;
  readonly togglePlay: () => void;
  readonly stepPlay: () => void;
}

interface TransportRefs {
  readonly playingRef: MutableRefObject<boolean>;
  readonly tRef: MutableRefObject<number>;
  readonly axisRef: MutableRefObject<'main' | 'clip'>;
  readonly filmTRef: MutableRefObject<number>;
  readonly filmPlayingRef: MutableRefObject<boolean>;
  readonly clipRef: MutableRefObject<ClipCore | null>;
  readonly filmTotalRef: MutableRefObject<number>;
  readonly clipStopAtRef: MutableRefObject<number | null>;
  readonly filmStopAtRef: MutableRefObject<number | null>;
  readonly clipLoopRangesRef: MutableRefObject<readonly BeatLoopRange[]>;
  readonly filmLoopRangesRef: MutableRefObject<readonly BeatLoopRange[]>;
}

interface FrameLoopOptions {
  readonly enabled: boolean;
  readonly duration: number;
  readonly restartKey: unknown;
  readonly currentRef: MutableRefObject<number>;
  readonly stopAtRef: MutableRefObject<number | null>;
  readonly loopRangesRef: MutableRefObject<readonly BeatLoopRange[]>;
  readonly setValue: Dispatch<SetStateAction<number>>;
  readonly setPlaying: Dispatch<SetStateAction<boolean>>;
}

/** 一帧一帧推进播放头（clip / film 两条轴各用一份，保留各自 ref 与 setter）。 */
function useFrameLoop(options: FrameLoopOptions): void {
  const { enabled, duration, restartKey, currentRef, stopAtRef, loopRangesRef, setValue, setPlaying } = options;
  const rafRef = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    let last = performance.now();
    let current = currentRef.current;
    const tick = (now: number): void => {
      const dt = (now - last) / 1000;
      last = now;
      // 播放期间被手动定位（外部 setValue）时跟上新位置，不要下一帧跳回旧值。
      if (Math.abs(currentRef.current - current) > 1e-9) current = currentRef.current;
      const result = advancePlaybackFrame({
        current,
        dt,
        duration,
        stopAt: stopAtRef.current,
        loopRanges: loopRangesRef.current,
      });
      stopAtRef.current = result.stopAt;
      if (result.done) {
        currentRef.current = result.next;
        setValue(result.next);
        setPlaying(false);
        return;
      }
      current = result.next;
      currentRef.current = result.next;
      setValue(result.next);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [enabled, duration, restartKey, currentRef, stopAtRef, loopRangesRef, setValue, setPlaying]);
}

function useTransportRefs(options: ClipTransportOptions): TransportRefs {
  const { axis, clip, filmTotal, t, playing, filmT, filmPlaying, clipLoopRanges, filmLoopRanges } = options;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const tRef = useRef(t);
  tRef.current = t;
  const axisRef = useRef(axis);
  axisRef.current = axis;
  const filmTRef = useRef(filmT);
  filmTRef.current = filmT;
  const filmPlayingRef = useRef(filmPlaying);
  filmPlayingRef.current = filmPlaying;
  const clipRef = useRef(clip);
  clipRef.current = clip;
  const filmTotalRef = useRef(filmTotal);
  filmTotalRef.current = filmTotal;
  /** 逐拍播放的目标时刻（当前轴）；普通播放 / 暂停 / 手动操作时清空。 */
  const clipStopAtRef = useRef<number | null>(null);
  const filmStopAtRef = useRef<number | null>(null);
  /** 普通播放的循环区间（渲染时更新；逐拍目标非空时绕过，方便逐拍跳出循环）。 */
  const clipLoopRangesRef = useRef<readonly BeatLoopRange[]>(clipLoopRanges);
  clipLoopRangesRef.current = clipLoopRanges;
  const filmLoopRangesRef = useRef<readonly BeatLoopRange[]>(filmLoopRanges);
  filmLoopRangesRef.current = filmLoopRanges;
  return {
    playingRef,
    tRef,
    axisRef,
    filmTRef,
    filmPlayingRef,
    clipRef,
    filmTotalRef,
    clipStopAtRef,
    filmStopAtRef,
    clipLoopRangesRef,
    filmLoopRangesRef,
  };
}

function useTransportLoops(options: ClipTransportOptions, refs: TransportRefs): void {
  const { clip, filmTotal, playing, setPlaying, setT, filmPlaying, setFilmPlaying, setFilmT } = options;
  useFrameLoop({
    enabled: playing && clip !== null,
    duration: clip?.duration ?? 0,
    restartKey: clip,
    currentRef: refs.tRef,
    stopAtRef: refs.clipStopAtRef,
    loopRangesRef: refs.clipLoopRangesRef,
    setValue: setT,
    setPlaying,
  });
  useFrameLoop({
    enabled: filmPlaying && filmTotal > 0,
    duration: filmTotal,
    restartKey: filmTotal,
    currentRef: refs.filmTRef,
    stopAtRef: refs.filmStopAtRef,
    loopRangesRef: refs.filmLoopRangesRef,
    setValue: setFilmT,
    setPlaying: setFilmPlaying,
  });
  useEffect(() => {
    setFilmT((value) => Math.min(Math.max(value, 0), filmTotal));
  }, [filmTotal, setFilmT]);
}

function useTransportControls(
  options: ClipTransportOptions,
  refs: TransportRefs,
): Pick<ClipTransportActions, 'stopClipPlay' | 'stopFilmPlay' | 'clearClipStep' | 'seekClip' | 'seekFilm' | 'togglePlay'> {
  const { setT, setPlaying, setFilmT, setFilmPlaying } = options;
  const { axisRef, clipRef, playingRef, tRef, filmPlayingRef, filmTRef, filmTotalRef } = refs;
  const stopClipPlay = useCallback((): void => {
    refs.clipStopAtRef.current = null;
    setPlaying(false);
  }, [refs, setPlaying]);
  const stopFilmPlay = useCallback((): void => {
    refs.filmStopAtRef.current = null;
    setFilmPlaying(false);
  }, [refs, setFilmPlaying]);
  const clearClipStep = useCallback((): void => {
    refs.clipStopAtRef.current = null;
  }, [refs]);
  /** 手动定位播放头时取消在途逐拍目标并停下，避免下一帧又跳回旧拍点 / 继续被循环区间困住。 */
  const seekClip = useCallback(
    (next: number): void => {
      refs.clipStopAtRef.current = null;
      setPlaying(false);
      setT(next);
    },
    [refs, setPlaying, setT],
  );
  /** 主轴定位：同样清掉逐拍目标并停下。 */
  const seekFilm = useCallback(
    (next: number): void => {
      refs.filmStopAtRef.current = null;
      setFilmPlaying(false);
      setFilmT(next);
    },
    [refs, setFilmPlaying, setFilmT],
  );
  const togglePlay = useCallback((): void => {
    if (axisRef.current === 'main') {
      if (filmPlayingRef.current) {
        stopFilmPlay();
        return;
      }
      const total = filmTotalRef.current;
      if (!(total > 0)) return;
      if (filmTRef.current >= total - 1e-6) {
        filmTRef.current = 0;
        setFilmT(0);
      }
      refs.filmStopAtRef.current = null;
      setFilmPlaying(true);
      return;
    }
    const current = clipRef.current;
    if (current === null) return;
    if (playingRef.current) {
      stopClipPlay();
      return;
    }
    if (tRef.current >= current.duration) setT(0);
    refs.clipStopAtRef.current = null;
    setPlaying(true);
  }, [axisRef, clipRef, filmPlayingRef, filmTRef, filmTotalRef, playingRef, refs, setFilmPlaying, setFilmT, setPlaying, setT, stopClipPlay, stopFilmPlay]);
  return { stopClipPlay, stopFilmPlay, clearClipStep, seekClip, seekFilm, togglePlay };
}

function applyClipPlan(
  plan: StepPlan,
  tRef: MutableRefObject<number>,
  stopAtRef: MutableRefObject<number | null>,
  setT: Dispatch<SetStateAction<number>>,
  setPlaying: Dispatch<SetStateAction<boolean>>,
): void {
  if (plan.seekTo !== undefined) {
    tRef.current = plan.seekTo;
    setT(plan.seekTo);
  }
  if (plan.stopAt !== undefined) stopAtRef.current = plan.stopAt;
  if (plan.playing !== undefined) setPlaying(plan.playing);
}

function applyFilmPlan(
  plan: StepPlan,
  filmTRef: MutableRefObject<number>,
  filmStopAtRef: MutableRefObject<number | null>,
  setFilmT: Dispatch<SetStateAction<number>>,
  setFilmPlaying: Dispatch<SetStateAction<boolean>>,
): void {
  if (plan.seekTo !== undefined) {
    filmTRef.current = plan.seekTo;
    setFilmT(plan.seekTo);
  }
  if (plan.stopAt !== undefined) filmStopAtRef.current = plan.stopAt;
  if (plan.playing !== undefined) setFilmPlaying(plan.playing);
}

function useStepPlay(options: ClipTransportOptions, refs: TransportRefs): () => void {
  const { clipBeatTimes, filmBeats, setPlaying, setT, setFilmPlaying, setFilmT } = options;
  return useCallback((): void => {
    if (refs.axisRef.current === 'main') {
      const plan = planStepPlay({
        current: refs.filmTRef.current,
        duration: refs.filmTotalRef.current,
        beats: filmBeats,
        steppingTarget: refs.filmStopAtRef.current,
        playing: refs.filmPlayingRef.current,
      });
      if (plan !== null) applyFilmPlan(plan, refs.filmTRef, refs.filmStopAtRef, setFilmT, setFilmPlaying);
      return;
    }
    const current = refs.clipRef.current;
    if (current === null) return;
    const plan = planStepPlay({
      current: refs.tRef.current,
      duration: current.duration,
      beats: clipBeatTimes,
      steppingTarget: refs.clipStopAtRef.current,
      playing: refs.playingRef.current,
    });
    if (plan !== null) applyClipPlan(plan, refs.tRef, refs.clipStopAtRef, setT, setPlaying);
  }, [clipBeatTimes, filmBeats, refs, setFilmPlaying, setFilmT, setPlaying, setT]);
}

export function useClipTransport(options: ClipTransportOptions): ClipTransportActions {
  const refs = useTransportRefs(options);
  useTransportLoops(options, refs);
  const controls = useTransportControls(options, refs);
  const stepPlay = useStepPlay(options, refs);
  return { ...controls, stepPlay };
}