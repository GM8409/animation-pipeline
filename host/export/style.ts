// 导出播放器样式总入口：维护期按播放器拆成三份，最终内联进同一个 <style>。
import { BASE_CSS } from './style-base.ts';
import { PPT_CSS } from './style-ppt.ts';
import { VIDEO_CSS } from './style-video.ts';

export const EXPORT_CSS = `${BASE_CSS}\n${VIDEO_CSS}\n${PPT_CSS}`;