// 对象 / 骨架的选择集（draw 的 `objsel` 退化版）：`part` / `bone` 是 active，另存整组；
// 编辑子态的散装选择（点 / 边 / 面 / 加面模式）也归这里，选实例时由本 hook 统一清掉。
//
// 规则与 draw 一致：Shift 加选、再 Shift 同一项减选；单选换掉整组；空白不按 Shift 清空。
// 删部件 / 删骨 / 换素材后把失效 id 剔掉（draw 的 `reconcileSelection`）。
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import { expandGroupIdsOf } from '../../../runtime/interpreters/layer-groups.ts';
import type { PaintAddMode } from '../canvas/paint-points.ts';

type Found = { readonly proto: Prototype } | null;

/** 编辑子态的点 / 边 / 面散装选择与对象态拆面拾取模式。 */
export interface PaintEditSelection {
  readonly selPoints: readonly number[];
  readonly point: number | null;
  readonly point2: number | null;
  readonly edges: readonly (readonly [number, number])[];
  readonly faces: readonly number[];
  readonly addMode: PaintAddMode | null;
  readonly setPoint: (index: number | null) => void;
  readonly setPoint2: (index: number | null) => void;
  readonly pickPoints: (indices: readonly number[], additive: boolean) => void;
  readonly setEdges: Dispatch<SetStateAction<readonly (readonly [number, number])[]>>;
  readonly setFaces: Dispatch<SetStateAction<readonly number[]>>;
  readonly setAddMode: Dispatch<SetStateAction<PaintAddMode | null>>;
  readonly clearEditSelection: () => void;
}

export interface PaintSelection extends PaintEditSelection {
  readonly part: string | null;
  readonly bone: string | null;
  readonly selParts: readonly string[];
  readonly selBones: readonly string[];
  readonly setPart: (next: string | null, additive?: boolean) => void;
  readonly setBone: (next: string | null, additive?: boolean) => void;
  readonly pickParts: (ids: readonly string[], additive: boolean) => void;
  /** 同 `pickParts`，但不按组合展开：给"解组后选择收敛"这种服务端已给出目标集的场景。 */
  readonly pickPartsRaw: (ids: readonly string[], additive: boolean) => void;
  /** 选中坞里逐项移除：删 active 时把 active 退到剩下的最后一项。 */
  readonly removePart: (id: string) => void;
  readonly removeBone: (id: string) => void;
  /** 清空选择（draw 的 `清空选择`：实例与骨一起清）。 */
  readonly clearSelection: () => void;
  /** 宿主把"当前可见的部件 id 表"同步进来（编辑态是草稿表）；传 null 回落已提交版本。 */
  readonly syncParts: (ids: readonly string[] | null) => void;
  /** 同 `syncParts`：编辑态草稿新增/删除骨时，选择集剪枝以草稿骨表为准，不能拿已提交版本把新骨立刻剔掉。 */
  readonly syncBones: (ids: readonly string[] | null) => void;
}

/** Shift 加减选：在列表里就摘掉，不在就追加（draw 的 `toggleSelection`）。 */
function toggled(list: readonly string[], id: string): readonly string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

/** 选择集当前的读值 + 写口：两个 setter 工厂共用，不各自摸一遍 state。 */
interface SelState {
  readonly part: string | null;
  readonly bone: string | null;
  readonly selParts: readonly string[];
  readonly selBones: readonly string[];
  readonly setPartRaw: (value: string | null) => void;
  readonly setBoneRaw: (value: string | null) => void;
  readonly setSelParts: (value: readonly string[]) => void;
  readonly setSelBones: (value: readonly string[]) => void;
}

function partSetters(s: SelState) {
  const setPart = (next: string | null, additive = false): void => {
    if (next === null) {
      if (!additive) {
        s.setPartRaw(null);
        s.setSelParts([]);
      }
      return;
    }
    if (additive) {
      const list = toggled(s.selParts, next);
      s.setSelParts(list);
      s.setPartRaw(list.includes(next) ? (list[0] ?? null) : next);
      return;
    }
    // draw 的 `replaceSelection`：换选实例会把骨一起换掉，两者共用一个选择集。
    s.setSelParts([next]);
    s.setSelBones([]);
    s.setBoneRaw(null);
    s.setPartRaw(next);
  };
  const pickParts = (ids: readonly string[], additive: boolean): void => {
    if (ids.length === 0) {
      if (!additive) {
        s.setPartRaw(null);
        s.setSelParts([]);
      }
      return;
    }
    const list = additive ? [...new Set([...s.selParts, ...ids])] : [...new Set(ids)];
    s.setSelParts(list);
    if (!additive) {
      s.setSelBones([]);
      s.setBoneRaw(null);
    }
    s.setPartRaw(ids[ids.length - 1] ?? list[0] ?? null);
  };
  /** Shift 点组内成员：整组都在选择集里就整组摘掉，否则整组加进来。 */
  const toggleParts = (ids: readonly string[]): void => {
    const all = ids.every((id) => s.selParts.includes(id));
    const list = all ? s.selParts.filter((id) => !ids.includes(id)) : [...new Set([...s.selParts, ...ids])];
    s.setSelParts(list);
    s.setPartRaw(all ? (list[0] ?? null) : (ids[ids.length - 1] ?? null));
  };
  return { setPart, pickParts, toggleParts };
}

function boneSetter(s: SelState): (next: string | null, additive?: boolean) => void {
  return (next, additive = false) => {
    if (next === null) {
      if (!additive) {
        s.setBoneRaw(null);
        s.setSelBones([]);
      }
      return;
    }
    const has = s.selBones.includes(next);
    const list = additive ? toggled(s.selBones, next) : [next];
    s.setSelBones(list);
    if (!additive) {
      s.setSelParts([]);
      s.setPartRaw(null);
    }
    s.setBoneRaw(additive && has ? (list[0] ?? null) : next);
  };
}

/** 纯选择集：不碰编辑子态、不碰层，`usePaintSelection` 只负责把这两件事接上。 */
function useSelectionSet() {
  const [part, setPartRaw] = useState<string | null>(null);
  const [bone, setBoneRaw] = useState<string | null>(null);
  const [selParts, setSelParts] = useState<readonly string[]>([]);
  const [selBones, setSelBones] = useState<readonly string[]>([]);
  const state: SelState = { part, bone, selParts, selBones, setPartRaw, setBoneRaw, setSelParts, setSelBones };
  const { setPart, pickParts, toggleParts } = partSetters(state);
  const setBone = boneSetter(state);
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

  return { part, bone, selParts, selBones, setPart, pickParts, toggleParts, setBone, removePart, removeBone, clearSelection, pruneParts, pruneBones };
}

/** 编辑子态散装选择：点列表（前两个点兼容 point / point2）、边、面、加面拾取模式。 */
function useEditSelection(): PaintEditSelection {
  const [selPoints, setSelPoints] = useState<readonly number[]>([]);
  // point / point2 仍对外保持原来的"第一个 / 第二个点"口径（连接两点 / 方向键 / 单测钩子），
  // 但底层改成列表：框选一次能选任意多个点，前两个自动占位给旧接口。
  const point = selPoints[0] ?? null;
  const point2 = selPoints[1] ?? null;
  const setPoint = (index: number | null): void => { setSelPoints(index === null ? [] : [index]); };
  const setPoint2 = (index: number | null): void => {
    setSelPoints((prev) => {
      if (index === null) return prev.slice(0, 1);
      return prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index];
    });
  };
  const pickPoints = (indices: readonly number[], additive: boolean): void => {
    const uniq = [...new Set(indices)];
    setSelPoints((prev) => (additive ? [...new Set([...prev, ...uniq])] : uniq));
  };
  const [edges, setEdges] = useState<readonly (readonly [number, number])[]>([]);
  const [faces, setFaces] = useState<readonly number[]>([]);
  /** 对象态拆面拾取（M1-09 · E11）：在等用户点哪一块实例上的哪个面。 */
  const [addMode, setAddMode] = useState<PaintAddMode | null>(null);
  const clearEditSelection = (): void => {
    setPoint(null); setPoint2(null); setEdges([]); setFaces([]); setAddMode(null);
  };
  return { selPoints, point, point2, setPoint, setPoint2, pickPoints, edges, setEdges, faces, setFaces, addMode, setAddMode, clearEditSelection };
}

export function usePaintSelection(
  found: Found,
  layerOf: (id: string | null) => string | null,
  setLayer: (layer: string | null) => void,
): PaintSelection {
  const { part, bone, selParts, selBones, setPart, pickParts, toggleParts, setBone, removePart, removeBone, clearSelection, pruneParts, pruneBones } = useSelectionSet();
  const editSelection = useEditSelection();
  const { clearEditSelection } = editSelection;

  /** 组合成员：点任一成员就整组参与选择（draw 的 `group` 展开）。 */
  const expand = (ids: readonly string[]): readonly string[] =>
    found?.proto.engine === 'fig' ? expandGroupIdsOf(found.proto, ids) : ids;

  // 选中一块 = 清掉编辑子态的散装选择（点 / 边 / 面），并把层挂到它身上。
  const selectPart = (next: string | null, additive = false): void => {
    if (next !== null) {
      const ids = expand([next]);
      if (ids.length > 1) {
        if (additive) toggleParts(ids);
        else pickParts(ids, false);
        clearEditSelection();
        setLayer(layerOf(ids[ids.length - 1] ?? null));
        return;
      }
    }
    setPart(next, additive);
    clearEditSelection();
    if (next !== null) setLayer(layerOf(next));
  };
  const selectParts = (ids: readonly string[], additive: boolean): void => {
    const all = expand(ids);
    pickParts(all, additive);
    clearEditSelection();
    setLayer(layerOf(all[all.length - 1] ?? null));
  };

  const liveParts = useRef<readonly string[] | null>(null);
  const syncParts = (ids: readonly string[] | null): void => {
    liveParts.current = ids;
  };
  const liveBones = useRef<readonly string[] | null>(null);
  const syncBones = (ids: readonly string[] | null): void => {
    liveBones.current = ids;
  };

  useEffect(() => {
    if (found === null || found.proto.engine !== 'fig') return;
    const partIds = new Set(liveParts.current ?? found.proto.parts.map((item) => item.id));
    const keepParts = selParts.filter((id) => partIds.has(id));
    if (keepParts.length !== selParts.length) {
      pruneParts(keepParts);
      // 选中的部件整个消失（撤销拆面 / 删掉最后一块）时落到现存第一块，不留"什么都没选"的空台面。
      const fallback = liveParts.current?.[0];
      if (keepParts.length === 0 && fallback !== undefined) pickParts([fallback], false);
    }
    const boneIds = new Set(liveBones.current ?? found.proto.bones.map((item) => item.id));
    const keepBones = selBones.filter((id) => boneIds.has(id));
    if (keepBones.length !== selBones.length) pruneBones(keepBones);
  }, [found, selParts, selBones]);

  return { part, bone, selParts, selBones, setPart: selectPart, pickParts: selectParts, pickPartsRaw: pickParts, setBone, removePart, removeBone, clearSelection, syncParts, syncBones, ...editSelection };
}
