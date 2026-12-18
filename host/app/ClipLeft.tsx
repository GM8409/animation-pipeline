// 剪辑页左侧双栏（照 draw 的 `.leftdock` = 主竖条 `.rail` + 副栏 `.side.left`）。
//
// 2026-12-17：竖条只挑「段 / 层」并管主竖条收成 52px 图标条；副栏（`.side.left`）铺开
// 对应内容，底栏一颗「收起 ‹」把副栏收掉（主竖条还在，点「段 / 层」再摊开）。
// 段表增删、素材 / 图层清单都在这里装配，Editor 只摆这整块。
import type { Shell } from './hooks/useShell.ts';
import { useEditSegment } from './hooks/useEditSegment.ts';
import { ClipRail } from './ClipRail.tsx';
import { ClipSide } from './ClipSide.tsx';

export function ClipLeft({ shell }: { readonly shell: Shell }) {
  const { state, t, selectedId, stage, view, setView, sideOpen, setSideOpen, railMini, setRailMini, selection, instances, edits } = shell;
  const segments = useEditSegment();
  return (
    <div
      className={`leftdock${railMini ? ' rail-mini' : ''}${sideOpen ? '' : ' panel-closed'}`}
      data-testid="clip-left"
      data-rail={railMini ? 'mini' : 'full'}
    >
      <ClipRail
        view={view}
        open={sideOpen}
        mini={railMini}
        count={state.scene?.prototypes.length ?? 0}
        t={t}
        selectedId={selectedId}
        stage={stage}
        onView={(next) => {
          setView(next);
          setSideOpen(true);
        }}
        onToggle={() => setRailMini((prev) => !prev)}
      />
      {sideOpen ? (
        <ClipSide
          state={state}
          stage={stage}
          t={t}
          view={view}
          selectedId={selectedId}
          selectedIds={selection.shapes}
          onCreate={instances.create}
          onDuration={edits.setDuration}
          onAddSegment={() => void segments.add()}
          onRemoveSegment={(clipId) => void segments.remove(clipId)}
          onCollapse={() => setSideOpen(false)}
        />
      ) : null}
    </div>
  );
}