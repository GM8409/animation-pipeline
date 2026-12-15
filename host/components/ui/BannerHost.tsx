// UI v2 ⑤ · BannerHost：两页顶部的错误横幅宿主。
//
// 两个来源：① 错误总线（写盘 409 / 撤销失败，带可选重试）；② sceneStore.error（工程载入失败）。
// 载入失败的重试 = 刷新整页；总线那条的重试由发布方给（重读再写 / 撤销重来）。
import { useSnap } from '../../store/useSnap.ts';
import { sceneStore } from '../../scene-store.ts';
import { useErrorNote } from '../../error-bus.ts';
import { Banner } from './Banner.tsx';

export function BannerHost() {
  const note = useErrorNote();
  const loadError = useSnap(sceneStore, (state) => state.error);
  const retry = note?.retry ?? (loadError !== null ? () => window.location.reload() : undefined);
  const message = note?.message ?? loadError;
  if (message === null) return null;
  return (
    <div className="banner-host">
      <Banner tone="error" onRetry={retry}>
        <b>出错了</b>
        {message}
      </Banner>
    </div>
  );
}
