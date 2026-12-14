// M3-09 参考图的四个动作（选图 / 定标一步 / 开始定标 / 移除）。
//
// 从 `usePaintRef.ts` 拆出来只为守 80 行函数硬线：那边只管"加载图 + 会话开关"，
// 这边管"一次动作里先做什么、失败了写哪句话"。
import { useCallback } from 'react';
import { sceneStore } from '../../scene-store.ts';
import type { Prototype } from '../../../contract/schema/prototype.ts';
import type { Project } from '../../../contract/schema/project.ts';
import type { ProjectRef } from '../../../contract/schema/index.ts';
import { figPartBoxes } from '../../../runtime/interpreters/fig.ts';
import type { Box } from '../../../contract/types.ts';
import { calFromClicks, nextCalStep } from '../canvas/paint-ref.ts';
import type { PaintCal } from '../canvas/paint-ref-types.ts';
import { deleteRef, uploadRef, writeProjectRef } from '../ops/paint-ref-apply.ts';

/** 素材的部件包围盒（定标对齐用）；没有部件回 null。 */
function partBoxOf(proto: Prototype | null): Box | null {
  if (proto === null || proto.engine !== 'fig') return null;
  const boxes = figPartBoxes(proto, {});
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((item) => item.box.x));
  const y = Math.min(...boxes.map((item) => item.box.y));
  const r = Math.max(...boxes.map((item) => item.box.x + item.box.w));
  const b = Math.max(...boxes.map((item) => item.box.y + item.box.h));
  return { x, y, w: r - x, h: b - y };
}

export interface RefActions {
  readonly pick: (file: File) => void;
  readonly startCal: () => void;
  readonly calAt: (image: { readonly x: number; readonly y: number }) => boolean;
  readonly clear: () => void;
}

export function usePaintRefActions(
  proto: Prototype | null,
  cal: PaintCal | null,
  setCal: (next: PaintCal | null) => void,
  setNote: (next: string) => void,
  ready: boolean,
): RefActions {
  const pick = useCallback((file: File): void => {
    const state = sceneStore.get();
    if (state.scene === null) { setNote('没有打开的工程'); return; }
    void uploadRef(file).then(async (uploaded) => {
      if (uploaded.path === null) { setNote(`上传失败：${uploaded.error ?? '未知错误'}`); return; }
      const next: Project = {
        ...state.scene!.project,
        ref: { url: uploaded.path, name: file.name, calibrated: false, scale: 1, x0: 0, y0: 0 },
      };
      const failure = await writeProjectRef(next);
      if (failure !== null) { setNote(`上传失败：${failure}`); return; }
      setCal({ step: 'top', top: null, bottom: null, center: null });
      setNote('定标 1/3：点头顶位置');
    }).catch((error: unknown) => setNote(`上传失败：${error instanceof Error ? error.message : String(error)}`));
  }, [setCal, setNote]);

  const startCal = useCallback((): void => {
    if (!ready) { setNote('先选择一张参考图'); return; }
    setCal({ step: 'top', top: null, bottom: null, center: null });
    setNote('定标 1/3：点头顶位置');
  }, [ready, setCal, setNote]);

  const calAt = useCallback((image: { readonly x: number; readonly y: number }): boolean => {
    if (cal === null) return false;
    const step = nextCalStep(cal, image);
    if (step.rejected) { setNote('脚底离头顶太近，重新点一次'); return true; }
    if (step.done === null) {
      setCal(step.cal);
      setNote(step.cal?.step === 'center' ? `脚底 y=${Math.round(image.y)}，再点中线` : `头顶 y=${Math.round(image.y)}，再点脚底`);
      return true;
    }
    setCal(null);
    const applied = calFromClicks(partBoxOf(proto), step.done);
    if (applied === null) { setNote('定标失败：头顶与脚底太近'); return true; }
    const project = sceneStore.get().scene?.project;
    if (project === undefined) return true;
    const next: Project = { ...project, ref: { ...project.ref, ...applied, calibrated: true } as ProjectRef };
    setNote(`定标中：身高 ${Math.round(Math.abs(step.done.bottom - step.done.top))} px，缩放 ${Math.round(applied.scale * 100) / 100}×`);
    void writeProjectRef(next).then((failure) => {
      setNote(failure === null ? `定标完成：图身高对齐素材高（${Math.round(applied.scale * 100) / 100}×）` : `定标没写进去：${failure}`);
    });
    return true;
  }, [cal, proto, setCal, setNote]);

  const clear = useCallback((): void => {
    const state = sceneStore.get();
    const project = state.scene?.project;
    if (project === undefined) return;
    const url = project.ref?.url;
    const next: Project = { ...project };
    delete next.ref;
    void writeProjectRef(next).then((failure) => {
      if (failure !== null) { setNote(`移除失败：${failure}`); return; }
      setCal(null);
      setNote('已移除参考图');
      if (url !== undefined) void deleteRef(url);
    });
  }, [setCal, setNote]);

  return { pick, startCal, calAt, clear };
}
