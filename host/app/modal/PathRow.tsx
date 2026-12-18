// 上一级 + 当前路径面包屑：盘根时禁掉"上一级"（不给一个会被 400 拒掉的路径）。
//
// 皮肤：弹层两页共用，按钮同时要"带 btn 类"（剪辑页 controls.css）又"在 .btns 里"
// （绘画台的 draw CSS）——见 `Actions.tsx` 顶部同一段说明。路径用 `.note` 显示，
// 不再用 `<code class="muted grow ellipsis">`：那三个类只有剪辑页认。
import type { Listing } from '../../store/fsClient.ts';

export function PathRow({
  listing,
  loading,
  onEnter,
}: {
  readonly listing: Listing | null;
  readonly loading: boolean;
  readonly onEnter: (path: string) => void;
}) {
  return (
    <>
      <div className="btns">
        <button
          type="button"
          className="btn"
          data-testid="up"
          disabled={listing?.parent == null}
          onClick={() => {
            if (listing?.parent != null) onEnter(listing.parent);
          }}
        >
          上一级
        </button>
      </div>
      <p className="note" data-testid="cwd" style={{ wordBreak: 'break-all' }}>
        {loading ? '…' : (listing?.path ?? '（拿不到路径）')}
      </p>
    </>
  );
}