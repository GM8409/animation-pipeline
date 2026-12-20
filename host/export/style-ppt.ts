// PPT 只读播放器版式：左缩略图竖条 + 右舞台；底栏上一张 / 下一步 / 下一张 clip / 拍点 / 页码 / 全屏。
export const PPT_CSS = `
.ppt-shell {
  height: 100%; display: flex;
  background: radial-gradient(1000px 620px at 72% -12%, #121b29 0%, #070a10 62%);
}
.ppt-shell:fullscreen, .ppt-shell.faux-full { width: 100vw; height: 100vh; background: #05080d; }
.ppt-rail {
  flex: none; width: 236px; min-height: 0; display: flex; flex-direction: column;
  background: rgba(11,16,24,.94); border-right: 1px solid var(--film-line);
}
.ppt-rail-head {
  flex: none; height: 46px; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 0 14px; border-bottom: 1px solid var(--film-line-soft);
}
.ppt-rail-title { font-size: 12px; font-weight: 600; letter-spacing: .04em; color: #d5e2f2; }
.ppt-rail-count { font-size: 11px; color: var(--film-muted); font-variant-numeric: tabular-nums; }
.ppt-slides {
  flex: 1; min-height: 0; overflow-y: auto; padding: 10px 10px 16px;
  display: flex; flex-direction: column; gap: 6px;
  scrollbar-width: thin; scrollbar-color: #2a384c transparent;
}
.ppt-slides::-webkit-scrollbar { width: 8px; }
.ppt-slides::-webkit-scrollbar-thumb { background: #2a384c; border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
.ppt-slide {
  display: grid; grid-template-columns: 22px 1fr; gap: 7px; align-items: start; width: 100%;
  padding: 7px 8px; border-radius: 9px; border: 1px solid transparent; background: transparent;
  text-align: left; transition: background .15s ease, border-color .15s ease, box-shadow .15s ease;
}
.ppt-slide:hover { background: rgba(255,255,255,.045); }
.ppt-slide:focus-visible { outline: none; border-color: rgba(106,169,255,.65); box-shadow: 0 0 0 2px rgba(106,169,255,.22); }
.ppt-slide.active {
  background: rgba(106,169,255,.13); border-color: rgba(106,169,255,.52);
  box-shadow: inset 0 0 0 1px rgba(106,169,255,.1);
}
.ppt-slide-num {
  padding-top: 3px; font-size: 11px; line-height: 1; color: #7e90a7; text-align: center;
  font-variant-numeric: tabular-nums;
}
.ppt-slide.active .ppt-slide-num { color: #b1d2ff; font-weight: 600; }
.ppt-thumb-box {
  display: block; width: 100%; overflow: hidden; border-radius: 5px; background: #0a0e15;
  border: 1px solid #2a3647;
}
.ppt-slide.active .ppt-thumb-box { border-color: rgba(106,169,255,.85); box-shadow: 0 0 0 1px rgba(106,169,255,.25); }
.ppt-thumb { display: block; width: 100%; height: auto; }
.ppt-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.ppt-top {
  flex: none; height: 46px; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 0 18px; border-bottom: 1px solid rgba(34,45,60,.7); background: rgba(9,13,19,.66);
}
.ppt-title-group { display: flex; align-items: center; gap: 9px; min-width: 0; }
.ppt-title {
  min-width: 0; font-size: 13px; font-weight: 600; letter-spacing: .01em;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ppt-page-id {
  flex: none; display: inline-flex; align-items: center; font-size: 11.5px; color: #8ea0b7;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.ppt-phase {
  margin-left: 8px; padding: 2px 7px; border-radius: 999px;
  border: 1px solid rgba(106,169,255,.24); background: rgba(106,169,255,.11);
  color: #a6c9ff; font-size: 10.5px; line-height: 1.35;
}
.ppt-stage {
  position: relative; flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center;
  padding: 22px 30px 16px; cursor: pointer; user-select: none;
}
.ppt-canvas {
  display: block; max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain;
  background: #000; border-radius: 6px;
  box-shadow: 0 22px 66px rgba(0,0,0,.58), 0 0 0 1px rgba(255,255,255,.08);
}
.ppt-controls {
  flex: none; height: 60px; display: flex; align-items: center; gap: 10px; padding: 0 18px;
  border-top: 1px solid rgba(34,45,60,.82); background: rgba(9,13,19,.88);
}
.ppt-controls .ppt-spacer { flex: 1; min-width: 8px; }
.ppt-next { min-width: 92px; }
.ppt-next-clip { color: #c7d8ed; }
.ppt-hint {
  display: flex; align-items: center; gap: 6px; margin-left: 6px;
  color: #7d8fa6; font-size: 11.5px; white-space: nowrap;
}
.ppt-beats { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--film-muted); white-space: nowrap; }
.ppt-beat-dot {
  width: 7px; height: 7px; border-radius: 50%; background: #2a3648;
  transition: background .15s ease, box-shadow .15s ease;
}
.ppt-beat-dot.done { background: var(--film-accent); box-shadow: 0 0 8px rgba(106,169,255,.7); }
.ppt-beat-label { margin-left: 3px; font-variant-numeric: tabular-nums; }
.ppt-counter {
  padding: 0 4px; font-size: 12px; color: #c6d5e8; white-space: nowrap; font-variant-numeric: tabular-nums;
}
.ppt-shell:fullscreen .ppt-rail, .ppt-shell.faux-full .ppt-rail { display: none; }
.ppt-shell:fullscreen .ppt-top, .ppt-shell.faux-full .ppt-top { display: none; }
.ppt-shell:fullscreen .ppt-stage, .ppt-shell.faux-full .ppt-stage { padding: 16px 24px 10px; }
.ppt-shell:fullscreen .ppt-controls, .ppt-shell.faux-full .ppt-controls { background: rgba(5,8,13,.9); }
@media (max-width: 980px) {
  .ppt-hint { display: none; }
  .ppt-rail { width: 204px; }
  .ppt-stage { padding: 16px 18px 12px; }
}
`;