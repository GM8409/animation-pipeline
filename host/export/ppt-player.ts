// PPT 只读播放器入口：建 view/controller，绑按钮、缩略图、画布点击、键盘与全屏。
import type { ExportRuntime } from './stage.ts';
import { filmPptPlans } from '../../runtime/film-ppt.ts';
import type { PptPagePlan } from '../../runtime/film-ppt.ts';
import { bindFullscreen } from './dom.ts';
import { svgIcon } from './icons.ts';
import { createPptController } from './ppt-controller.ts';
import { createPptView } from './ppt-view.ts';

function plansOf(runtime: ExportRuntime): PptPagePlan[] {
  const given = runtime.payload.plans;
  if (Array.isArray(given) && given.length === runtime.payload.clips.length) return [...given];
  return filmPptPlans(runtime.payload.clips, runtime.payload.project);
}

function bindKeys(controller: ReturnType<typeof createPptController>, full: () => void, pageCount: number): void {
  window.addEventListener('keydown', (event) => {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'SELECT' || (tag === 'INPUT' && (target as HTMLInputElement).type !== 'range')) return;
    if (event.code === 'Space' || event.code === 'PageDown') {
      event.preventDefault();
      controller.nextStep();
    } else if (event.code === 'ArrowRight') {
      event.preventDefault();
      controller.nextStep();
    } else if (event.code === 'ArrowLeft' || event.code === 'PageUp') {
      event.preventDefault();
      controller.prev();
    } else if (event.code === 'Home') {
      event.preventDefault();
      controller.jump(0);
    } else if (event.code === 'End') {
      event.preventDefault();
      controller.jump(pageCount - 1);
    } else if (event.key === 'f' || event.key === 'F') {
      event.preventDefault();
      full();
    }
  });
}

/** 挂载 PPT 播放器到 #film-root。 */
export function mountPptPlayer(root: HTMLElement, runtime: ExportRuntime): void {
  const plans = plansOf(runtime);
  const view = createPptView(root, runtime, plans);
  const controller = createPptController(view, runtime, plans);
  view.slides.forEach((item) => {
    item.button.addEventListener('click', () => controller.jump(item.index));
  });
  view.prevBtn.addEventListener('click', () => controller.prev());
  view.nextBtn.addEventListener('click', () => controller.nextStep());
  view.nextClipBtn.addEventListener('click', () => controller.nextClip());
  view.canvas.addEventListener('click', () => controller.nextStep());
  bindFullscreen(view.shell, view.fullBtn, (full) => {
    view.shell.classList.toggle('film-shell-fullscreen', full);
    view.fullBtn.innerHTML = svgIcon(full ? 'shrink' : 'expand', 16);
    view.fullBtn.title = full ? '退出全屏（F）' : '全屏（F）';
    view.fullBtn.setAttribute('aria-label', full ? '退出全屏' : '全屏');
  });
  bindKeys(controller, () => view.fullBtn.click(), plans.length);
  const slideParam = new URLSearchParams(window.location.search).get('slide');
  if (slideParam !== null) {
    const page = Number(slideParam);
    if (Number.isFinite(page)) controller.jump(Math.min(Math.max(Math.trunc(page), 1), plans.length) - 1);
  }
  window.addEventListener('pagehide', () => controller.dispose());
}