// 跑完之后的结论行（B8c2 从 `probe-app.mjs` 分出来的：那边导出顶到 9 个，硬线是 8）。
//
// 只做"把已取到的读数拼成一句话"，不读页面、不判断成败——判断在 `judge` / `judgeApp`。
import path from 'node:path';

export function report({ started, isApp, shell, play, picked, after, picked2, edited, clicked, set, dragged, opened, shotPath, perf, crossHash, at, zoom, zoomed, root, clickId }) {
  const played = play === null ? '' : ` · 播 ${(play.ms ?? 1200) / 1000} s 帧 ${play.after.frames - play.before.frames} / 壳渲染 ${play.after.renders - play.before.renders}`;
  const editedLine = edited === null ? '' : ` · 坞改 dur→1.2 ${edited.status || '（无状态）'}`;
  const openedLine = opened === null ? '' : ` · 面板打开 ${opened.ok === true ? '✓' : `✗ ${opened.reason}`}`;
  const clickLine = clicked === null ? '' : ` · 点 ${clickId} ${clicked.ok === true ? `✓ 状态栏「${clicked.status}」` : `✗ ${clicked.reason}`}`;  const setLine = set === null ? '' : ` · 设值 ${set.ok === true ? '✓' : `✗ ${set.reason}`}`;
  const dragLine = dragged === null ? '' : ` · 拖 ${dragged.selected || '（没中）'} 坞「${dragged.status}」`;
  const shotLine = shotPath === null ? '' : ` · 图 ${path.relative(root, shotPath)}`;
  // 第二次点选（绑定拾取那一步）：它才是"绑上了没有"的证据，单列一段（带坞里的结果）。
  const againLine = picked2 === null ? '' : ` · 再点 ${picked2.selected || '（没中）'}${picked2.status === '' ? '' : ` 坞「${picked2.status}」`}`;
  console.log(
    isApp
      ? `[probe] ok：${Math.round((Date.now() - started) / 1000)} s，` +
          `壳 state=${shell.state} clips=${shell.clips}${played}${picked === null ? '' : ` · 点选 ${picked.selected || '（没中）'} · 选中 ${after?.shapes ?? -1} 个 / 骨 ${after?.bones ?? -1} 根`}${againLine}${editedLine}${clickLine}${setLine}${dragLine}${openedLine}${shotLine} · 无 pageerror`
      : `[probe] ok：${Math.round((Date.now() - started) / 1000)} s，` +
          `frames=${perf.frames} mounts=${perf.mounts} ` +
          `t=${Number(perf.lastT).toFixed(3)} callHash=${perf.lastHash}` +
          (at === null ? '' : ' · 跨页面同 t 同 hash ✓') + shotLine,
  );
  if (zoomed !== null) console.log(`[probe] 滚 ${zoom} 格（≈${(1.1 ** Number(zoom)).toFixed(2)}×）`);
  // 多步点选的 trace：`mode-object@870,510→1/0` 就是"这步之后选中 1 个实例、0 根骨"。
  if (clicked?.trail !== undefined) console.log(`[probe] 步骤 ${clicked.trail.join(' | ')}`);
  // 点不中时最需要的就是"画布落在屏幕哪、点在哪个内部像素"——没这行只能靠看截图猜。
  if (picked?.geometry !== undefined && picked.geometry !== null) console.log(`[probe] 画布 ${JSON.stringify(picked.geometry)}`);
}
