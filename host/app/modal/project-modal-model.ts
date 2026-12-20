// 路径面板的入参形状与纯判定：`ProjectModal` 只负责摆块，"出片还是另存 / 从哪拷 / 显示哪条错"在这里算。
//
// 类型里不带 `= 默认值`：`initialMode = 'open'` 留在分发处（`useProjectModal` 的签名），避免两处默认。
import type { ExportMode } from '../../store/fsClient.ts';
import type { Listing } from '../../store/fsClient.ts';
import type { Mode } from './modes.ts';

export interface ProjectModalProps {
  /** 当前工程根（可能为 null）；出片/另存要带它。 */
  readonly root: string | null;
  readonly onOpen: (root: string) => void;
  /** 从竖条"新建…"进来时直接停在新建页；缺省是打开。 */
  readonly initialMode?: Mode;
  /** 点右上角 X / 遮罩 / Esc 关闭；直接嵌入（无工程首屏）时可不传。 */
  readonly onClose?: () => void;
}

/** 后端原话贴出来；非 Error 就 String()。 */
export const sayError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** 面板复用同一个导出路由；洗牌后只剩另存工程。 */
export const exportModeOf = (_mode: Mode): ExportMode => 'project';

/** 导出的"从哪拷"：当前工程根优先，没有就拿列表路径，再没有就是空（前端拦掉，不发请求）。 */
export const exportFromOf = (root: string | null, listing: Listing | null): string => root ?? listing?.path ?? '';

/** 面板显示的错误：本次操作的错优先，列目录的错兜底。 */
export const shownErrorOf = (error: string | null, listError: string | null): string | null => error ?? listError;
