// B8d3 · `--click` 的多步版：`"mode-skeleton;mode-skeleton|870,491;mode-edit"`。
//
// 为什么需要多步：draw 的"拖骨末端"是四步——选实例 → 切骨架 → 点骨 → 切装配 → 拖，
// 而 `--pick` / `--click` 各只有一个槽。拆成独立文件是因为 `probe-app.mjs` 的导出已顶到硬线 8 个。
import { driveClick, drivePick, readShell } from './probe-app.mjs';

/**
 * 按 `;` 切成多步，每步先点按钮（`id`），带 `|x,y` 的再在画布上点一次。
 *
 * 返回最后一步的点击结果（与单步 `driveClick` 同形）外加 `trail`：每步之后的
 * `selShapes/selBones`。多步点选失败时，没有这个 trace 就只能猜"是第几步没中"。
 */
export async function driveSteps(cdp, spec) {
  let last = null;
  const trail = [];
  for (const step of spec.split(';')) {
    const [id, at] = step.split('|');
    if (id !== '') last = await driveClick(cdp, id);
    // 点画布之前多等一拍：切态后 React 要重渲染、画布要按新口径重画一帧，
    // 命中用的是"画面上那一帧"，早 100 ms 打进去就是打在上一帧的几何上（B8d3 手测）。
    if (at !== undefined) await new Promise((resolve) => setTimeout(resolve, 400));
    if (at !== undefined) await drivePick(cdp, false, at.split(',').map(Number));
    // 等一次 React 渲染下来再读壳：`select.bone` 是 store 同步、`data-*` 是渲染后才有的。
    await new Promise((resolve) => setTimeout(resolve, 300));
    const shell = await readShell(cdp);
    // 再隔 800 ms 读第二遍：两次不一样 = 有异步的东西正在改选中，比"第一次读到几"更值得记。
    await new Promise((resolve) => setTimeout(resolve, 800));
    const again = await readShell(cdp);
    const mark = shell?.bones === again?.bones ? `${again?.shapes ?? '?'}/${again?.bones ?? '?'}` : `${shell?.shapes ?? '?'}/${shell?.bones ?? '?'}→${again?.shapes ?? '?'}/${again?.bones ?? '?'}`;
    trail.push(`${id || '点'}${at === undefined ? '' : `@${at}`}→${mark}`);
  }
  return last === null ? null : { ...last, trail };
}
