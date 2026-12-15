// 上一级 + 当前路径面包屑：盘根时禁掉"上一级"（不给一个会被 400 拒掉的路径）。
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
    <div className="pair mb-6">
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
      <code data-testid="cwd" className="muted grow ellipsis">
        {loading ? '…' : (listing?.path ?? '（拿不到路径）')}
      </code>
    </div>
  );
}
