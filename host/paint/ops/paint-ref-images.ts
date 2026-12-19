// 参考图层导入的图片加载：上传到 media/ref → 取回 <img> 给待定框定；图层加载共用 loadRefElement。
//
// writer 在另一个源（端口）：不带 crossOrigin 会把图污染成不可导出画布，抠纹理时 toBlob 直接 SecurityError。
import { sceneStore } from '../../scene-store.ts';
import { refLayersOf } from '../../../runtime/interpreters/layer-kinds.ts';
import { deleteRef, refAssetUrl, uploadRef } from './paint-ref-apply.ts';

export interface PendingRef {
  readonly src: string;
  readonly name: string;
  readonly w: number;
  readonly h: number;
  readonly img: HTMLImageElement;
}

/** 只有没被任何原型的参考层引用时才删资产：同图去重上传后取消，不能把已有层的图删了。 */
export function discardRefAssetIfUnused(src: string): void {
  const scene = sceneStore.get().scene;
  if (scene == null) return;
  const used = scene.prototypes.some((proto) => proto.engine === 'fig' && refLayersOf(proto).some((layer) => layer.ref.src === src));
  if (!used) void deleteRef(src);
}

/** 按工程资产路径建一个带 CORS 的图片元素（不等待加载；调用方挂 onload / onerror）。 */
export function refElementOf(src: string, root: string): HTMLImageElement {
  const element = new Image();
  element.crossOrigin = 'anonymous';
  element.src = refAssetUrl(root, src);
  return element;
}

/** 上传一张参考图并等它解码完成；失败时把已上传的孤儿资产删掉。 */
export async function uploadPendingRef(file: File): Promise<{ readonly pending: PendingRef | null; readonly error: string | null }> {
  const uploaded = await uploadRef(file);
  if (uploaded.path === null) return { pending: null, error: uploaded.error ?? '上传失败' };
  const root = sceneStore.get().root;
  if (root === null) {
    discardRefAssetIfUnused(uploaded.path);
    return { pending: null, error: '没有打开的工程' };
  }
  const element = refElementOf(uploaded.path, root);
  try {
    await new Promise<void>((resolve, reject) => {
      element.onload = () => resolve();
      element.onerror = () => reject(new Error('图片解码失败'));
    });
  } catch (error) {
    discardRefAssetIfUnused(uploaded.path);
    return { pending: null, error: error instanceof Error ? error.message : String(error) };
  }
  const w = element.naturalWidth;
  const h = element.naturalHeight;
  if (w < 1 || h < 1) {
    discardRefAssetIfUnused(uploaded.path);
    return { pending: null, error: '图片尺寸无效' };
  }
  return { pending: { src: uploaded.path, name: file.name, w, h, img: element }, error: null };
}