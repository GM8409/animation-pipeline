// 剪辑区静息纹理加载：按所有原型里几何部件的 `paint.texture.src` 预加载图片资产，
// 返回给 CanvasHost → contextRaster 的 TextureResolver，供 Raster.texturedMesh 做逐三角变形。
// 未加载完 / 加载失败的纹理 resolve 返回 null，texture-mesh 会退回只画手绘 / 填色，不阻塞渲染。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { partAbilitiesOf, partTextureOf } from '../../../runtime/interpreters/part-kind.ts';
import type { WriterTarget } from '../../store/dispatch.ts';
import type { TextureResolver } from '../../components/canvas/raster2d.ts';

export interface ProtoTextures {
  readonly version: number;
  readonly resolve: TextureResolver;
}

function textureSourcesOf(prototypes: readonly Prototype[]): string[] {
  const out: string[] = [];
  for (const proto of prototypes) {
    if (proto.engine !== 'fig') continue;
    for (const part of proto.parts) {
      if (!partAbilitiesOf(part).texture) continue;
      const src = partTextureOf(part)?.src;
      if (src !== undefined && !out.includes(src)) out.push(src);
    }
  }
  return out;
}

export function useProtoTextures(prototypes: readonly Prototype[], target: WriterTarget | null): ProtoTextures {
  const sources = useMemo(() => textureSourcesOf(prototypes), [prototypes]);
  // sources 内容由 key 代表；原型数组换引用但纹理路径没变时不应重跑 effect（避免播放 / 拖动时反复取消加载）。
  const key = useMemo(() => JSON.stringify(sources), [sources]);
  const mapRef = useRef(new Map<string, HTMLImageElement>());
  const loadedTargetRef = useRef<string | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const base = target?.base ?? '';
  const root = target?.root ?? '';
  const targetKey = target === null ? null : `${base}\n${root}`;

  useEffect(() => {
    if (loadedTargetRef.current !== targetKey) {
      loadedTargetRef.current = targetKey;
      mapRef.current = new Map();
      setVersion((v) => v + 1);
    }
    if (target === null || sources.length === 0) return;
    const prefix = base.replace(/\/+$/, '');
    let cancelled = false;
    const missing = sources.filter((src) => !mapRef.current.has(src));
    for (const src of missing) {
      const image = new Image();
      // writer 的 /asset 带 CORS 头；不声明 anonymous 会让画布 taint，toDataURL / 导出会受限。
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        if (cancelled) return;
        mapRef.current.set(src, image);
        // 任何一张图加载完成都推进 version，resolve 引用随之变化 → CanvasHost effect 重跑重画。
        setVersion((v) => v + 1);
      };
      image.onerror = () => {
        // 保持缺图状态：texturedMesh 会只画手绘 / 填色兜底；等下一次原型或工程刷新时再试。
      };
      image.src = `${prefix}/asset?path=${encodeURIComponent(src)}&root=${encodeURIComponent(root)}`;
    }
    return () => {
      cancelled = true;
    };
    // sources 内容由 key 代表；target 字段已拆成 base / root 进依赖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, targetKey, base, root]);

  const resolve = useCallback<TextureResolver>((src) => mapRef.current.get(src) ?? null, [version]);
  return { version, resolve };
}