// 迁入实例的拾取态（M3-04，draw `extraPick.targetLayerId`）：只活在会话里，不落盘。
//
// 为什么要单开一个 hook：`usePaintState` 已压在 80 行硬线附近，这四件事（拾取目标层 / 开关 /
// 拾取回调 / 一句失败原因）自成一组，搬出来读起来也更直。
import { useEffect, useState } from 'react';
import type { FigProto } from '../../../contract/schema/fig.ts';
import { defaultPaintLayerIdOf, isRefLayer } from '../../../runtime/interpreters/layer-kinds.ts';

/** 拾取态：`pull` 非空 = 正等着在画布上点一件搬进这一层。 */
export function usePaintPull(
  mode: string,
  kind: string | null,
  proto: FigProto | null,
  onPull: (part: string, layer: string) => Promise<boolean>,
) {
  const [pull, setPull] = useState<string | null>(null);
  const [pullMsg, setPullMsg] = useState<string | undefined>(undefined);
  // 切态（Tab）或换素材就退出拾取：目标层的语义已经变了。
  useEffect(() => {
    if (mode !== 'object') setPull(null);
  }, [mode, kind]);
  // Esc 取消（右键取消在画布上不接管，Esc 足够）。
  useEffect(() => {
    if (pull === null) return;
    const onEsc = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setPull(null);
      setPullMsg(undefined);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [pull]);
  const togglePull = (layerId: string): void => {
    setPull((prev) => (prev === layerId ? null : layerId));
    setPullMsg(undefined);
  };
  /** 画布点空处传空串：留在拾取态并给原因（draw `pickIntoLayer` 同口径）。 */
  const pullPart = (partId: string): void => {
    if (pull === null) return;
    if (partId === '') {
      setPullMsg('这里没有可选实例：点可见且未锁定的实例，Esc / 右键取消');
      return;
    }
    if (proto !== null) {
      const targetPart = proto.parts.find((item) => item.id === partId);
      const firstLayer = defaultPaintLayerIdOf(proto) ?? 'layer1';
      const source = proto.layers.find((item) => item.id === (targetPart?.layer ?? firstLayer));
      const target = proto.layers.find((item) => item.id === pull);
      if (isRefLayer(target)) {
        setPullMsg('迁入失败：参考图层只放图片，不能迁入实例');
        return;
      }
      if (targetPart === undefined || source === undefined) {
        setPullMsg('迁入失败：实例或源图层不存在');
        return;
      }
      if (source.id === pull) {
        setPullMsg(`实例「${targetPart.name ?? targetPart.id}」已经在「${target?.name ?? pull}」里了`);
        return;
      }
      if (source.locked === true) {
        setPullMsg(`迁入失败：源图层「${source.name ?? source.id}」已锁定，先解锁再迁`);
        return;
      }
      if (target?.locked === true) {
        setPullMsg(`迁入失败：目标图层「${target.name ?? target.id}」已锁定，先解锁再迁`);
        return;
      }
    }
    void onPull(partId, pull).then((ok) => {
      setPullMsg(ok ? undefined : '迁入失败：源 / 目标图层锁定时要先解锁');
      if (ok) setPull(null);
    });
  };
  return { pull, pullMsg, togglePull, pullPart };
}
