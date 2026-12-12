// 绘画台的工程动作：新建一份空白素材、换工程根。
//
// 从 `PaintShell.tsx` 切出来只为把 `usePaintState` 压回 80 行硬线；这里只管
// "建完选中它 / 换根后关掉选择框"，取数与画布仍归 `PaintShell`。
import { sceneStore } from '../app/state.ts';

interface ProtoMaker {
  readonly create: () => Promise<string | null>;
}

export function usePaintProject(
  protoCreate: ProtoMaker,
  setKind: (kind: string | null) => void,
  setBone: (bone: string | null) => void,
  pickPart: (part: string | null) => void,
  setMode: (mode: 'object') => void,
  setPicker: (picker: 'open' | 'new' | null) => void,
) {
  /** 建完空白素材 → 选中它（对象态、没骨没部件，画布空着等加部件）。 */
  const newProto = (): void => {
    void protoCreate.create().then((made) => {
      if (made === null) return;
      setKind(made);
      setBone(null);
      pickPart(null);
      setMode('object');
    });
  };
  const openProject = (next: string): void => {
    sceneStore.set((prev) => ({ ...prev, root: next }));
    setPicker(null);
  };
  return { newProto, openProject };
}
