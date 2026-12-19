// 绘画台静息位图纹理的加载：按素材里各几何部件的 `paint.texture.src` 预加载资产，
// 交给 `Raster.texturedMesh` 做逐三角变形。底图失败（还没加载完）时画布先只显示手绘 / 填色。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sceneStore } from '../../scene-store.ts';
import { useSnap } from '../../store/useSnap.ts';
import { targetOf } from '../../open-project.ts';
import type { FigProto } from '../../../contract/fig-types.ts';
import { partAbilitiesOf, partTextureOf } from '../../../runtime/interpreters/part-kind.ts';
import type { TextureResolver } from '../../components/canvas/raster2d.ts';

export interface PaintTextures {
  readonly version: number;
  readonly resolve: TextureResolver;
}

function textureSourcesOf(proto: FigProto | null): string[] {
  if (proto === null) return [];
  const out: string[] = [];
  for (const part of proto.parts) {
    if (!partAbilitiesOf(part).texture) continue;
    const src = partTextureOf(part)?.src;
    if (src !== undefined && !out.includes(src)) out.push(src);
  }
  return out;
}

export function usePaintTextures(proto: FigProto | null): PaintTextures {
  const root = useSnap(sceneStore, (snapshot) => snapshot.root);
  const sources = useMemo(() => textureSourcesOf(proto), [proto]);
  const key = sources.join('|');
  const mapRef = useRef(new Map<string, HTMLImageElement>());
  const loadedRoot = useRef<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (root === null || sources.length === 0) return;
    if (loadedRoot.current !== root) {
      mapRef.current = new Map();
      loadedRoot.current = root;
    }
    const base = targetOf(root)?.base ?? '';
    let cancelled = false;
    const missing = sources.filter((src) => !mapRef.current.has(src));
    if (missing.length === 0) return;
    let left = missing.length;
    const done = (): void => {
      left -= 1;
      if (cancelled || left > 0) return;
      setVersion((v) => v + 1);
    };
    for (const src of missing) {
      const image = new Image();
      // writer 走 CORS 头；不声明匿名跨域会让画布 taint，导出 / 合成受限。
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        if (cancelled) return;
        mapRef.current.set(src, image);
        done();
      };
      image.onerror = () => {
        if (cancelled) return;
        done();
      };
      image.src = `${base}/asset?path=${encodeURIComponent(src)}&root=${encodeURIComponent(root)}`;
    }
    return () => { cancelled = true; };
    // sources 内容由 key 代表；source 数组每次渲染新引用，不放进依赖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, root]);

  const resolve = useCallback<TextureResolver>((src) => mapRef.current.get(src) ?? null, [version]);
  return { version, resolve };
}