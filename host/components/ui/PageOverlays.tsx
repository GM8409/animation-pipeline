// 两页共用的全局悬浮层：错误横幅（顶部）+ 成功 Toast（右下）。
// 固定定位，与壳的栅格无关；剪辑页与绘画台各挂一份。
import { BannerHost } from './BannerHost.tsx';
import { ToastHost } from './ToastHost.tsx';

export function PageOverlays() {
  return (
    <>
      <BannerHost />
      <ToastHost />
    </>
  );
}
