// 导出单 HTML 的播放器入口（Vite lib IIFE 打成一段内联脚本，不引 React/编辑器）。
// 载荷来自编译期写入的 window.__FILM_EXPORT__；零网络请求，可直接 file:// 打开。
import { h } from './dom.ts';
import { mountPptPlayer } from './ppt-player.ts';
import { prepareExportRuntime } from './stage.ts';
import { EXPORT_CSS } from './style.ts';
import { mountVideoPlayer } from './video-player.ts';

function showFatal(root: HTMLElement, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  window.__FILM_EXPORT_ERROR__ = message;
  document.documentElement.dataset.exportError = '1';
  const box = h('div', 'film-fatal');
  const card = h('div', 'film-fatal-card');
  card.append(h('h1', 'film-fatal-title', '成片播放器无法启动'), h('p', 'film-fatal-msg', message));
  box.appendChild(card);
  root.replaceChildren(box);
}

async function boot(): Promise<void> {
  const root = document.getElementById('film-root');
  if (!(root instanceof HTMLElement)) return;
  const payload = window.__FILM_EXPORT__;
  if (payload === undefined) {
    showFatal(root, new Error('缺少内嵌的导出载荷（window.__FILM_EXPORT__）'));
    return;
  }
  const style = document.createElement('style');
  style.textContent = EXPORT_CSS;
  document.head.appendChild(style);
  const modeLabel = payload.kind === 'ppt' ? 'PPT 播放器' : '视频播放器';
  document.title = `${payload.project.title || '未命名成片'} · ${modeLabel}`;
  try {
    const runtime = await prepareExportRuntime(payload);
    if (payload.kind === 'ppt') mountPptPlayer(root, runtime);
    else mountVideoPlayer(root, runtime);
    window.__FILM_EXPORT_READY__ = true;
    document.documentElement.dataset.exportReady = '1';
  } catch (error) {
    showFatal(root, error);
  }
}

void boot();