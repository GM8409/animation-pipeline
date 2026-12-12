// 对象 / 骨架的选择集（draw 的 `objsel` 退化版）：`part` / `bone` 是 active，另存整组。
//
// 规则与 draw 一致：Shift 加选、再 Shift 同一项减选；单选换掉整组；空白不按 Shift 清空。
// 删部件 / 删骨 / 换素材后把失效 id 剔掉（draw 的 `reconcileSelection`）。
import { useEffect, useState } from 'react';
import type { Prototype } from '../../contract/schema/prototype.ts';

type Found = { readonly proto: Prototype } | null;

export interface PaintSelection {
  readonly part: string | null;
  readonly bone: string | null;
  readonly selParts: readonly string[];
  readonly selBones: readonly string[];
  readonly setPart: (next: string | null, additive?: boolean) => void;
  readonly setBone: (next: string | null, additive?: boolean) => void;
  readonly pickParts: (ids: readonly string[], additive: boolean) => void;
}

export function usePaintSelection(
  found: Found,
  clearEditSelection: () => void,
  layerOf: (id: string | null) => string | null,
  setLayer: (layer: string | null) => void,
): PaintSelection {
  const [part, setPartRaw] = useState<string | null>(null);
  const [bone, setBoneRaw] = useState<string | null>(null);
  const [selParts, setSelParts] = useState<readonly string[]>([]);
  const [selBones, setSelBones] = useState<readonly string[]>([]);

  const setPart = (next: string | null, additive = false): void => {
    if (next === null) {
      if (!additive) {
        setPartRaw(null);
        setSelParts([]);
      }
      return;
    }
    if (additive) {
      const has = selParts.includes(next);
      const list = has ? selParts.filter((id) => id !== next) : [...selParts, next];
      setSelParts(list);
      setPartRaw(has ? (list[0] ?? null) : next);
    } else {
      setSelParts([next]);
      setPartRaw(next);
    }
    clearEditSelection();
    setLayer(layerOf(next));
  };

  const pickParts = (ids: readonly string[], additive: boolean): void => {
    if (ids.length === 0) {
      if (!additive) {
        setPartRaw(null);
        setSelParts([]);
      }
      return;
    }
    const list = additive ? [...new Set([...selParts, ...ids])] : [...new Set(ids)];
    setSelParts(list);
    setPartRaw(ids[ids.length - 1] ?? list[0] ?? null);
    clearEditSelection();
    setLayer(layerOf(ids[ids.length - 1] ?? null));
  };

  const setBone = (next: string | null, additive = false): void => {
    if (next === null) {
      if (!additive) {
        setBoneRaw(null);
        setSelBones([]);
      }
      return;
    }
    const has = selBones.includes(next);
    const list = additive ? (has ? selBones.filter((id) => id !== next) : [...selBones, next]) : [next];
    setSelBones(list);
    setBoneRaw(additive && has ? (list[0] ?? null) : next);
  };

  useEffect(() => {
    if (found === null || found.proto.engine !== 'fig') return;
    const partIds = new Set(found.proto.parts.map((item) => item.id));
    const keepParts = selParts.filter((id) => partIds.has(id));
    if (keepParts.length !== selParts.length) {
      setSelParts(keepParts);
      if (part !== null && !partIds.has(part)) setPartRaw(keepParts[0] ?? null);
    }
    const boneIds = new Set(found.proto.bones.map((item) => item.id));
    const keepBones = selBones.filter((id) => boneIds.has(id));
    if (keepBones.length !== selBones.length) {
      setSelBones(keepBones);
      if (bone !== null && !boneIds.has(bone)) setBoneRaw(keepBones[0] ?? null);
    }
  }, [found, selParts, selBones, part, bone]);

  return { part, bone, selParts, selBones, setPart, setBone, pickParts };
}
