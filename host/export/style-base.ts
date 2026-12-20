// 导出播放器基础样式：与编辑区一致的深色细边框语言（#070a10 底 / #222d3c 线 / #6aa9ff 强调）。
export const BASE_CSS = `
:root {
  color-scheme: dark;
  --film-bg: #070a10;
  --film-panel: #0d131c;
  --film-line: #222d3c;
  --film-line-soft: #18212d;
  --film-text: #dbe6f4;
  --film-muted: #8b9bb0;
  --film-accent: #6aa9ff;
  --film-accent-strong: #3f86ee;
}
* { box-sizing: border-box; }
html, body {
  margin: 0; height: 100%; overflow: hidden; background: var(--film-bg); color: var(--film-text);
  font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif;
  -webkit-font-smoothing: antialiased;
}
button, select, input { font: inherit; color: inherit; }
button { cursor: pointer; }
button:disabled { cursor: default; }
#film-root { height: 100%; }
.film-boot {
  height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
  color: var(--film-muted); font-size: 13px; letter-spacing: .02em;
}
.film-boot-spinner {
  width: 28px; height: 28px; border-radius: 50%;
  border: 2px solid rgba(106,169,255,.18); border-top-color: var(--film-accent);
  animation: film-spin .9s linear infinite;
}
@keyframes film-spin { to { transform: rotate(360deg); } }
.film-fatal {
  height: 100%; display: flex; align-items: center; justify-content: center; padding: 32px;
  background: radial-gradient(800px 500px at 50% 20%, #121a27, #070a10 70%);
}
.film-fatal-card {
  max-width: 560px; width: 100%; padding: 22px 24px; border-radius: 12px;
  border: 1px solid rgba(255,120,120,.32); background: rgba(24,16,20,.88);
  box-shadow: 0 18px 50px rgba(0,0,0,.45);
}
.film-fatal-title { margin: 0 0 8px; font-size: 15px; font-weight: 600; color: #ffd6d6; }
.film-fatal-msg { margin: 0; font-size: 12.5px; line-height: 1.65; color: #d7b9b9; word-break: break-word; }
.film-badge {
  display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 999px;
  border: 1px solid rgba(106,169,255,.28); background: rgba(106,169,255,.11);
  color: #a9cdff; font-size: 11px; font-weight: 500; white-space: nowrap; letter-spacing: .01em;
}
.film-badge svg { display: block; }
.film-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 12px;
  border-radius: 8px; border: 1px solid #283445;
  background: linear-gradient(180deg, #182131, #121924); color: #dbe6f4;
  font-size: 12.5px; line-height: 1; white-space: nowrap;
  transition: background .15s ease, border-color .15s ease, box-shadow .15s ease, transform .08s ease;
}
.film-btn:hover:not(:disabled) { border-color: #3d5370; background: linear-gradient(180deg, #1e2a3d, #151e2c); }
.film-btn:active:not(:disabled) { transform: translateY(1px); }
.film-btn:focus-visible, .film-select:focus-visible, .film-range:focus-visible {
  outline: none; box-shadow: 0 0 0 3px rgba(106,169,255,.28);
}
.film-btn:disabled { opacity: .38; }
.film-btn svg { display: block; flex: none; }
.film-btn.primary {
  border-color: #4a8ef0; background: linear-gradient(180deg, #559bf7, #3578dd); color: #fff;
  box-shadow: 0 4px 14px rgba(53,120,221,.25);
}
.film-btn.primary:hover:not(:disabled) { border-color: #6aa9ff; background: linear-gradient(180deg, #66a8fb, #3f86ee); }
.film-btn.icon-only { width: 34px; padding: 0; }
.film-kbd {
  display: inline-block; min-width: 18px; padding: 1px 5px; border-radius: 4px;
  border: 1px solid #2b3749; background: #111925; color: #93a6be; font-size: 10.5px; line-height: 1.45;
  text-align: center; font-family: inherit;
}
.film-shell-fullscreen { background: #05080d !important; }
`;