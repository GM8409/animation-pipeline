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
  /** 选中坞里逐项移除：删 active 时把 active 退到剩下的最后一项。 */
  readonly removePart: (id: string) => void;
  readonly removeBone: (id: string) => void;
  /** 清空选择（draw 的 `清空选择`：实例与骨一起清）。 */
  readonly clearSelection: () => void;
}

/** 纯选择集：不碰编辑子态、不碰层，`usePaintSelection` 只负责把这两件事接上。 */
function useSelectionSet() {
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
  const removePart = (id: string): void => {
    const list = selParts.filter((item) => item !== id);
    setSelParts(list);
    if (part === id) setPartRaw(list[list.length - 1] ?? null);
  };
  const removeBone = (id: string): void => {
    const list = selBones.filter((item) => item !== id);
    setSelBones(list);
    if (bone === id) setBoneRaw(list[list.length - 1] ?? null);
  };
  const clearSelection = (): void => {
    setSelParts([]);
    setSelBones([]);
    setPartRaw(null);
    setBoneRaw(null);
  };

  /** 剔除失效 id；active 若被删就退到剩下的第一项（draw 的 reconcile）。 */
  const pruneParts = (keep: readonly string[]): void => {
    setSelParts(keep);
    if (part !== null && !keep.includes(part)) setPartRaw(keep[0] ?? null);
  };
  const pruneBones = (keep: readonly string[]): void => {
    setSelBones(keep);
    if (bone !== null && !keep.includes(bone)) setBoneRaw(keep[0] ?? null);
  };

  return { part, bone, selParts, selBones, setPart, pickParts, setBone, removePart, removeBone, clearSelection, pruneParts, pruneBones };
}

export function usePaintSelection(
  found: Found,
  clearEditSelection: () => void,
  layerOf: (id: string | null) => string | null,
  setLayer: (layer: string | null) => void,
): PaintSelection {
  const { part, bone, selParts, selBones, setPart, pickParts, setBone, removePart, removeBone, clearSelection, pruneParts, pruneBones } = useSelectionSet();

  // 选中一块 = 清掉编辑子态的散装选择（点 / 边 / 面），并把层挂到它身上。
  const selectPart = (next: string | null, additive = false): void => {
    setPart(next, additive);
    clearEditSelection();
    if (next !== null) setLayer(layerOf(next));
  };
  const selectParts = (ids: readonly string[], additive: boolean): void => {
    pickParts(ids, additive);
    clearEditSelection();
    setLayer(layerOf(ids[ids.length - 1] ?? null));
  };

  useEffect(() => {
    if (found === null || found.proto.engine !== 'fig') return;
    const partIds = new Set(found.proto.parts.map((item) => item.id));
    const keepParts = selParts.filter((id) => partIds.has(id));
    if (keepParts.length !== selParts.length) pruneParts(keepParts);
    const boneIds = new Set(found.proto.bones.map((item) => item.id));
    const keepBones = selBones.filter((id) => boneIds.has(id));
    if (keepBones.length !== selBones.length) pruneBones(keepBones);
  }, [found, selParts, selBones]);

  return { part, bone, selParts, selBones, setPart: selectPart, pickParts: selectParts, setBone, removePart, removeBone, clearSelection };
}
