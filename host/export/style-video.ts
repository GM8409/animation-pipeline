// 视频播放器版式：顶栏 + 等比舞台 + 底栏（播放 / 时间 / 进度 / 倍速 / 全屏）。
export const VIDEO_CSS = `
.vp-shell {
  height: 100%; display: flex; flex-direction: column;
  background: radial-gradient(1100px 580px at 50% -8%, #121b29 0%, #070a10 62%);
}
.vp-shell:fullscreen, .vp-shell.faux-full { width: 100vw; height: 100vh; background: #05080d; }
.vp-head {
  flex: none; height: 46px; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 0 16px; border-bottom: 1px solid rgba(34,45,60,.82); background: rgba(9,13,19,.82);
}
.vp-brand { display: flex; align-items: center; gap: 9px; min-width: 0; }
.vp-dot {
  flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--film-accent);
  box-shadow: 0 0 10px rgba(106,169,255,.8);
}
.vp-title {
  min-width: 0; font-size: 13px; font-weight: 600; letter-spacing: .01em;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.vp-meta {
  flex: none; display: flex; align-items: center; gap: 10px; color: var(--film-muted); font-size: 11.5px;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.vp-hint { display: flex; align-items: center; gap: 6px; color: #7b8da4; }
.vp-stage-wrap { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 22px 28px 14px; }
.vp-stage {
  display: block; max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain;
  background: #000; border-radius: 8px;
  box-shadow: 0 20px 64px rgba(0,0,0,.58), 0 0 0 1px rgba(255,255,255,.07);
}
.vp-bar {
  flex: none; height: 60px; display: flex; align-items: center; gap: 11px; padding: 0 16px;
  border-top: 1px solid rgba(34,45,60,.82); background: rgba(9,13,19,.88);
}
.vp-time {
  min-width: 88px; font-size: 12px; color: #b8c8dc; white-space: nowrap;
  font-variant-numeric: tabular-nums; letter-spacing: .01em;
}
.vp-seek {
  flex: 1; min-width: 80px; height: 4px; margin: 0; appearance: none; -webkit-appearance: none;
  border-radius: 999px; outline: none; cursor: pointer;
  background: linear-gradient(to right,
    var(--film-accent) 0%, var(--film-accent) var(--p, 0%),
    #263345 var(--p, 0%), #263345 100%);
}
.vp-seek::-webkit-slider-thumb {
  -webkit-appearance: none; width: 13px; height: 13px; border-radius: 50%;
  background: #eef4ff; border: 2px solid var(--film-accent);
  box-shadow: 0 0 0 3px rgba(106,169,255,.16); cursor: pointer;
}
.vp-seek::-moz-range-thumb {
  width: 11px; height: 11px; border-radius: 50%; background: #eef4ff; border: 2px solid var(--film-accent);
  box-shadow: 0 0 0 3px rgba(106,169,255,.16); cursor: pointer;
}
.vp-speed {
  height: 30px; padding: 0 7px; border-radius: 7px; border: 1px solid var(--film-line);
  background: #111925; color: #c9d8eb; font-size: 12px; outline: none; cursor: pointer;
}
.vp-speed:hover { border-color: #3a4f6b; }
.vp-shell:fullscreen .vp-head, .vp-shell.faux-full .vp-head { background: rgba(5,8,13,.9); }
.vp-shell:fullscreen .vp-stage-wrap, .vp-shell.faux-full .vp-stage-wrap { padding: 14px 26px 10px; }
@media (max-width: 760px) {
  .vp-hint { display: none; }
  .vp-stage-wrap { padding: 14px 14px 8px; }
  .vp-bar { gap: 8px; padding: 0 12px; }
  .vp-time { min-width: 74px; font-size: 11.5px; }
}
`;