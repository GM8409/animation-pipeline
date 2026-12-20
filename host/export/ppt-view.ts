// PPT 只读播放器的 DOM 视图：左缩略图竖条 + 右舞台 + 底栏；控制器只通过 show() 推帧与状态。
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { FilmFrame } from '../../runtime/film.ts';
import type { PptPagePlan } from '../../runtime/film-ppt.ts';
import { clipFrameAt } from '../../runtime/film.ts';
import type { ExportRuntime } from './stage.ts';
import { drawExportFrame } from './stage.ts';
import { h, q, query } from './dom.ts';
import { svgIcon } from './icons.ts';

export interface PptSlideItem {
  readonly index: number;
  readonly button: HTMLButtonElement;
  readonly thumb: HTMLCanvasElement;
}

export interface PptViewInfo {
  readonly slideIndex: number;
  readonly localT: number;
  readonly phase: string;
  readonly phaseNote: string;
  readonly beatsDone: number;
  readonly beatsTotal: number;
  readonly canPrev: boolean;
  readonly canNext: boolean;
  readonly canNextClip: boolean;
}

export interface PptView {
  readonly shell: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly prevBtn: HTMLButtonElement;
  readonly nextBtn: HTMLButtonElement;
  readonly nextClipBtn: HTMLButtonElement;
  readonly fullBtn: HTMLButtonElement;
  readonly slides: readonly PptSlideItem[];
  show(frame: FilmFrame, info: Omit<PptViewInfo, 'phaseNote'> & { readonly phaseNote?: string }): void;
}

const THUMB_W = 320;

const shellHtml = (): string => `
<div class="ppt-shell" data-testid="export-ppt" id="film-player">
  <aside class="ppt-rail">
    <div class="ppt-rail-head">
      <span class="ppt-rail-title">幻灯片</span>
      <span class="ppt-rail-count" data-testid="ppt-rail-count"></span>
    </div>
    <div class="ppt-slides" data-testid="ppt-slides"></div>
  </aside>
  <section class="ppt-main">
    <header class="ppt-top">
      <div class="ppt-title-group">
        <span class="ppt-title" data-testid="ppt-title"></span>
        <span class="film-badge">${svgIcon('slides', 13)}PPT 播放器</span>
      </div>
      <span class="ppt-page-id">
        <span data-testid="ppt-page"></span>
        <span data-testid="ppt-time"></span>
        <span class="ppt-phase" data-testid="ppt-phase"></span>
      </span>
    </header>
    <main class="ppt-stage" data-testid="ppt-stage" title="点击进入下一步；当前拍播放中再点一次直接跳到下一拍继续播；进入下一张会自动起播第一拍，无拍点页整段播到最后一帧">
      <canvas class="ppt-canvas" data-testid="ppt-canvas"></canvas>
    </main>
    <footer class="ppt-controls">
      <button type="button" class="film-btn" data-testid="ppt-prev" title="上一张（←）">${svgIcon('chevronLeft', 15)}上一张</button>
      <button type="button" class="film-btn primary ppt-next" data-testid="ppt-next" title="下一步（空格 / 点击画面）：先走本页拍点；本页拍点走完进入下一张并自动起播第一拍（无拍点则整段播到最后一帧）；拍点播放中再按一次直接跳到下一拍继续播">${svgIcon('stepNext', 15)}下一步</button>
      <button type="button" class="film-btn ppt-next-clip" data-testid="ppt-next-clip" title="直接切到下一张 clip（跳过本页剩余拍点）">${svgIcon('skipNext', 14)}下一张 clip</button>
      <span class="ppt-hint"><kbd class="film-kbd">空格</kbd> / 点击 下一步 · <kbd class="film-kbd">←</kbd><kbd class="film-kbd">→</kbd> 翻页 · <kbd class="film-kbd">F</kbd> 全屏</span>
      <span class="ppt-spacer"></span>
      <span class="ppt-beats" data-testid="ppt-beats" title="本页拍点：点击/空格按顺序推进；停点由项目拍点表决定，删空后本页无拍点、自动播到最后一帧"></span>
      <span class="ppt-counter" data-testid="ppt-counter"></span>
      <button type="button" class="film-btn icon-only" data-testid="ppt-full" title="全屏（F）" aria-label="全屏">${svgIcon('expand', 16)}</button>
    </footer>
  </section>
</div>`;

function buildSlide(index: number, clip: ClipCore, thumbH: number): PptSlideItem {
  const button = h('button', 'ppt-slide');
  button.type = 'button';
  button.setAttribute('data-testid', `ppt-slide-${index}`);
  button.dataset.slide = String(index);
  button.title = `第 ${index + 1} 页 · ${clip.id}`;
  const num = h('span', 'ppt-slide-num', String(index + 1).padStart(2, '0'));
  const box = h('span', 'ppt-thumb-box');
  const thumb = h('canvas', 'ppt-thumb');
  thumb.width = THUMB_W;
  thumb.height = thumbH;
  thumb.setAttribute('data-testid', `ppt-thumb-${index}`);
  box.appendChild(thumb);
  button.append(num, box);
  return { index, button, thumb };
}

function paintBeats(host: HTMLElement, done: number, total: number): void {
  host.replaceChildren();
  if (total <= 0) {
    host.appendChild(h('span', 'ppt-beat-label', '无拍点'));
    return;
  }
  for (let i = 0; i < total; i += 1) {
    host.appendChild(h('span', i < done ? 'ppt-beat-dot done' : 'ppt-beat-dot'));
  }
  host.appendChild(h('span', 'ppt-beat-label', `${done}/${total} 拍`));
}

/** 建好 PPT 壳、缩略图（各页静止帧）与 show() 渲染入口。 */
export function createPptView(
  root: HTMLElement,
  runtime: ExportRuntime,
  plans: readonly PptPagePlan[],
): PptView {
  const payload = runtime.payload;
  const { clips, project } = payload;
  root.innerHTML = shellHtml();
  const shell = query<HTMLElement>(root, '#film-player');
  const canvas = q<HTMLCanvasElement>(shell, 'ppt-canvas');
  canvas.width = project.output.w;
  canvas.height = project.output.h;
  q(shell, 'ppt-title').textContent = project.title || '未命名演示';
  q(shell, 'ppt-rail-count').textContent = `${clips.length} 页`;
  const slidesHost = q(shell, 'ppt-slides');
  const thumbH = Math.max(1, Math.round((THUMB_W * project.output.h) / project.output.w));
  const slides = clips.map((clip, index) => {
    const item = buildSlide(index, clip, thumbH);
    slidesHost.appendChild(item.button);
    return item;
  });
  clips.forEach((clip, index) => {
    const plan = plans[index] as PptPagePlan;
    drawExportFrame(runtime, (slides[index] as PptSlideItem).thumb, clipFrameAt(clip, plan.entryT, index, project));
  });
  let activeIndex = -1;
  const show: PptView['show'] = (frame, info) => {
    drawExportFrame(runtime, canvas, frame);
    shell.dataset.slide = String(info.slideIndex);
    shell.dataset.clip = frame.clipId;
    shell.dataset.t = info.localT.toFixed(3);
    shell.dataset.phase = info.phase;
    shell.dataset.beats = `${info.beatsDone}/${info.beatsTotal}`;
    shell.dataset.transition = frame.transition?.kind ?? '';
    if (activeIndex !== info.slideIndex) {
      if (activeIndex >= 0) (slides[activeIndex] as PptSlideItem).button.classList.remove('active');
      const current = slides[info.slideIndex] as PptSlideItem;
      current.button.classList.add('active');
      current.button.setAttribute('aria-current', 'true');
      if (activeIndex >= 0) (slides[activeIndex] as PptSlideItem).button.removeAttribute('aria-current');
      if (typeof current.button.scrollIntoView === 'function') {
        current.button.scrollIntoView({ block: 'nearest' });
      }
      activeIndex = info.slideIndex;
    }
    q(shell, 'ppt-page').textContent = (clips[info.slideIndex] as ClipCore).id;
    q(shell, 'ppt-time').textContent = ` · ${info.localT.toFixed(2)}/${frame.clip.duration.toFixed(2)}s`;
    const phaseEl = q(shell, 'ppt-phase');
    phaseEl.textContent = info.phaseNote ?? '';
    phaseEl.style.display = info.phaseNote ? '' : 'none';
    q(shell, 'ppt-counter').textContent = `${info.slideIndex + 1} / ${clips.length}`;
    paintBeats(q(shell, 'ppt-beats'), info.beatsDone, info.beatsTotal);
    const prevBtn = q<HTMLButtonElement>(shell, 'ppt-prev');
    const nextBtn = q<HTMLButtonElement>(shell, 'ppt-next');
    const nextClipBtn = q<HTMLButtonElement>(shell, 'ppt-next-clip');
    prevBtn.disabled = !info.canPrev;
    nextBtn.disabled = !info.canNext;
    nextClipBtn.disabled = !info.canNextClip;
  };
  return {
    shell,
    canvas,
    prevBtn: q<HTMLButtonElement>(shell, 'ppt-prev'),
    nextBtn: q<HTMLButtonElement>(shell, 'ppt-next'),
    nextClipBtn: q<HTMLButtonElement>(shell, 'ppt-next-clip'),
    fullBtn: q<HTMLButtonElement>(shell, 'ppt-full'),
    slides,
    show,
  };
}