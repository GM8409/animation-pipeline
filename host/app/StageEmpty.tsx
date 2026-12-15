// 空段 EmptyState：压在画布中央的主操作（选素材 / 去绘画台做素材）。
//
// 单独一个文件：Editor 的函数体贴着 80 行硬线，空态这一整块 JSX 搬出来才不顶破。
import { EmptyState } from '../components/ui/EmptyState.tsx';

export interface StageEmptyProps {
  /** 主操作：切到右栏「段与素材」视图。 */
  readonly onPick: () => void;
  /** 次操作：去绘画台做素材。 */
  readonly onPaint: () => void;
}

export function StageEmpty({ onPick, onPaint }: StageEmptyProps) {
  return (
    <div data-testid="stage-empty" className="stage-empty">
      <EmptyState
        icon="image"
        title="这一段还没有实例"
        text="从右侧「段与素材」选一份素材造实例，或去绘画台先把素材做出来。"
        action={
          <div className="stage-empty__actions">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              data-testid="stage-empty-pick"
              onClick={onPick}
            >
              选择素材
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              data-testid="stage-empty-paint"
              onClick={onPaint}
            >
              去绘画台做素材
            </button>
          </div>
        }
      />
    </div>
  );
}
