// 同一 app 的两页互相走：剪辑（`host/app`）↔ 绘画（`host/paint`）
//
// 两页是两套 shell（各自的 store 与 `main`），所以"切页"= 换 `index.html`；
// 但工程与 writer 必须跟着走——不带参数切过去就是另一个空工程，人会以为"作品没了"。
//
// 参数统一从 `open-project.ts` 读（`?root=` 优先、其次 sessionStorage）：
// 人在页面里用「打开…」换过工程之后，切页带的也是新工程，而不是地址栏里那个旧的。
import { readRoot, readWriter } from './open-project.ts';

/** 两页的目录名，正好也是 `index.html` 的兄弟目录。 */
export type PageName = 'app' | 'paint';

/** 地址栏上的一个参数；空串当没写（`?proto=` 这种半截链接不算数）。 */
export function urlParamOf(name: string): string | null {
  const value = new URLSearchParams(location.search).get(name);
  return value === null || value === '' ? null : value;
}

/**
 * 另一页的地址：带 root / writer，外加调用方点名的参数（剪辑跳绘画时带当前素材 `proto`）。
 * 用相对当前页面解析，dev（`/host/app/index.html`）与产物都成立。
 */
export function pageHrefOf(page: PageName, extra: Readonly<Record<string, string | null>> = {}): string {
  const url = new URL(`../${page}/index.html`, location.href);
  const root = readRoot();
  const writer = readWriter();
  if (root !== null && root !== '') url.searchParams.set('root', root);
  if (writer !== '') url.searchParams.set('writer', writer);
  for (const [key, value] of Object.entries(extra)) {
    if (value !== null && value !== '') url.searchParams.set(key, value);
  }
  return url.href;
}

export function gotoPage(page: PageName, extra: Readonly<Record<string, string | null>> = {}): void {
  location.href = pageHrefOf(page, extra);
}

/** 走之前停在哪儿、选着谁。整页跳过去会丢，只能放会话里。 */
export interface ClipSpot {
  readonly t: number;
  readonly id: string | null;
}

const SPOT_KEY = 'anim:jump-in';

/*
 * 只记"一次往返"：回来时读一次就删。
 * 不这么做的话按 F5 也会跳回上次的第 8 秒，想看开头的人每次都得手动拖回去。
 */
export function rememberSpot(spot: ClipSpot): void {
  try {
    sessionStorage.setItem(SPOT_KEY, JSON.stringify(spot));
  } catch {
    // 隐私模式会抛：记不住就当没记，损失只是位置。
  }
}

const isSpot = (value: unknown): value is ClipSpot =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { t?: unknown }).t === 'number' &&
  (typeof (value as { id?: unknown }).id === 'string' || (value as { id?: unknown }).id === null);

/** 取走这次往返记下的位置；没有就返回 null（包括被人手改坏的会话值）。 */
export function takeSpot(): ClipSpot | null {
  try {
    const raw = sessionStorage.getItem(SPOT_KEY);
    if (raw === null) return null;
    sessionStorage.removeItem(SPOT_KEY);
    const parsed: unknown = JSON.parse(raw);
    return isSpot(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 剪辑 → 绘画台：记住停在哪、选中谁，并把正在编的素材带过去。
 *
 * 一条函数而不是三处调用，是因为"记住位置"与"带素材"必须同时发生：
 * 少一样，人回来时就得自己找位置。
 */
export function gotoPaint(t: number, id: string | null, proto: string | null): void {
  rememberSpot({ t, id });
  gotoPage('paint', { proto });
}