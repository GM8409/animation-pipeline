// 镜头属性面板：片段级镜头机位（静态 / 关键帧）+ 固定开关 + 镜头关键帧清单。
//
// 口径与实例姿态一致：**默认改组镜头本身不自动打关键帧**；时间轴栏勾「自动落帧」后才会在当前时刻直接写镜头帧。
//   - 还没有任何镜头关键帧 → 改 cx/cy/zoom / 拖画布 / 滚轮 = 直接改静态机位；
//   - 已有镜头关键帧且播放头正好在某一帧 → 改这一帧；
//   - 已有关键帧但播放头这一刻没帧 → 只记未落帧预览，点「在播放头打镜头帧」才写盘；
//   - 勾选「自动落帧」→ 上述没帧情况改机位直接在当前时刻写一颗镜头帧。
import { useEffect, useRef, useState } from 'react';
import type { ClipCore, CoreEase } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import {
  CoreEditError,
  removeCoreCameraKey,
  setCoreCameraKeyEase,
  setCoreCameraStatic,
  writeCoreCameraKey,
} from '../app/core-edit.ts';
import { cameraHasKeys, cameraKeyTimes } from '../../runtime/camera.ts';
import {
  cameraHasKeyAt,
  cameraPendingAt,
  cameraPoseForDisplay,
  clampCameraPose,
  pinCameraKey,
} from './clip-camera.ts';
import type { CameraPending } from './clip-camera.ts';
import { roundT } from './clip-ops.ts';
import { NumField } from './NumField.tsx';

export interface CameraInspectorProps {
  readonly clip: ClipCore;
  readonly project: Project;
  readonly t: number;
  readonly onSeek: (t: number) => void;
  readonly onCommit: (next: ClipCore, note: string) => void;
  /** 右栏数值输入实时预览（不落盘）：传下一份 clip，`null` 撤掉预览。 */
  readonly onPreview?: (next: ClipCore | null) => void;
  readonly selectedKey: number | null;
  readonly onSelectKey: (t: number | null) => void;
  readonly pending: CameraPending | null;
  readonly onPending: (next: CameraPending | null) => void;
  /** 自动落帧（时间轴栏复选框）：勾选后改机位在当前时刻没镜头帧就直接写一颗。 */
  readonly autoKey: boolean;
  readonly fixed: boolean;
  readonly onToggleFixed: () => void;
  readonly onCollapse?: () => void;
}

const EASE_LABEL: Record<CoreEase, string> = { linear: '线性', inOut: '缓入缓出', hold: '保持（定格）' };

function Help({ text }: { readonly text: string }) {
  return (
    <span className="ci-help" title={text} aria-label={text}>
      ?
    </span>
  );
}

export function CameraInspector({
  clip,
  project,
  t,
  onSeek,
  onCommit,
  onPreview,
  selectedKey,
  onSelectKey,
  pending,
  onPending,
  autoKey,
  fixed,
  onToggleFixed,
  onCollapse,
}: CameraInspectorProps) {
  const [notice, setNotice] = useState<string | null>(null);
  /** 聚焦数值格时记下的镜头未落帧预览：Esc 回滚用。 */
  const pendingBaseline = useRef<CameraPending | null>(pending);
  useEffect(() => {
    setNotice(null);
  }, [clip.id]);
  // 外部提交 / 换片段把未落帧镜头预览清空后，Esc 基线也回到空。
  useEffect(() => {
    if (pending === null) pendingBaseline.current = null;
  }, [pending]);

  const captureBaseline = (): void => {
    pendingBaseline.current = pending;
  };

  const cancelTransient = (): void => {
    onPreview?.(null);
    onPending(pendingBaseline.current);
  };

  /** 输入中的实时预览：合法中间态只改上层内存；不合法就保持上一份合法预览。 */
  const previewNext = (make: () => ClipCore): void => {
    if (onPreview === undefined) return;
    try {
      onPreview(make());
    } catch (error) {
      if (!(error instanceof CoreEditError)) throw error;
    }
  };

  const keys = cameraKeyTimes(clip);
  const hasKeys = cameraHasKeys(clip);
  const hasKeyNow = cameraHasKeyAt(clip, roundT(t));
  const pendingHere = cameraPendingAt(pending, t);
  const keyT = roundT(Math.min(Math.max(t, 0), clip.duration));
  const display = cameraPoseForDisplay(clip, project, t, pending);
  const pose = display.pose;
  const modeLabel = autoKey
    ? hasKeyNow
      ? '正在改这一帧（自动落帧）'
      : '自动落帧（改机位即写帧）'
    : hasKeys
      ? hasKeyNow
        ? '正在改这一帧'
        : '预览，未落帧'
      : '静态机位';
  const keySel = selectedKey !== null && keys.some((key) => Math.abs(key - selectedKey) <= 1e-6) ? selectedKey : null;
  const keyIsLast = keySel !== null && keys.length > 0 && Math.abs(keySel - (keys[keys.length - 1] as number)) <= 1e-6;
  const selectedKeyRaw = keySel === null ? undefined : clip.camera?.keys?.find((key) => Math.abs(key.t - keySel) <= 1e-6);
  const easeValue: CoreEase = selectedKeyRaw === undefined ? 'linear' : selectedKeyRaw.ease ?? 'linear';

  const run = (make: () => ClipCore, note: string): boolean => {
    try {
      const next = make();
      setNotice(null);
      onCommit(next, note);
      return true;
    } catch (error) {
      if (!(error instanceof CoreEditError)) throw error;
      onPreview?.(null);
      setNotice(error.message);
      return false;
    }
  };

  /** 改机位通道：按「自动落帧 / 无关键帧=静态机位 / 这一刻有帧=改帧 / 有帧但这一刻没帧=未落帧预览」分流。 */
  const validPose = (next: { cx: number; cy: number; zoom: number }): boolean =>
    Number.isFinite(next.cx) && Number.isFinite(next.cy) && Number.isFinite(next.zoom) && next.zoom > 0;

  const previewPose = (patch: Partial<{ cx: number; cy: number; zoom: number }>): void => {
    const next = clampCameraPose({ ...pose, ...patch });
    if (!validPose(next)) return;
    if (autoKey) {
      previewNext(() => writeCoreCameraKey(clip, keyT, next));
      return;
    }
    if (!hasKeys) {
      previewNext(() => setCoreCameraStatic(clip, next));
      return;
    }
    if (hasKeyNow) {
      previewNext(() => writeCoreCameraKey(clip, roundT(t), next));
      return;
    }
    setNotice(null);
    onPending({ t, ...next });
    onSelectKey(null);
  };

  const editPose = (patch: Partial<{ cx: number; cy: number; zoom: number }>): boolean | 'preview' => {
    const next = clampCameraPose({ ...pose, ...patch });
    if (!validPose(next)) {
      setNotice('镜头机位必须是有限数，且 zoom > 0');
      return false;
    }
    if (autoKey) {
      const ok = run(() => writeCoreCameraKey(clip, keyT, next), `在 ${keyT.toFixed(2)}s 自动落帧（${Object.keys(patch).join('/')}）`);
      if (ok) {
        onPending(null);
        onSelectKey(keyT);
      }
      return ok;
    }
    if (!hasKeys) {
      return run(() => setCoreCameraStatic(clip, next), `改镜头机位（${Object.keys(patch).join('/')}）`);
    }
    if (hasKeyNow) {
      const ok = run(() => writeCoreCameraKey(clip, roundT(t), next), `改 ${t.toFixed(2)}s 镜头帧（${Object.keys(patch).join('/')}）`);
      if (ok) onSelectKey(roundT(t));
      return ok;
    }
    setNotice(null);
    // 未落帧镜头预览不是真写盘：不推进 Esc 基线。
    onPending({ t, ...next });
    onSelectKey(null);
    return 'preview';
  };

  const pin = (): void => {
    const ok = run(() => pinCameraKey(clip, project, keyT, pending), `在 ${keyT.toFixed(2)}s 打镜头帧`);
    if (ok) {
      onPending(null);
      onSelectKey(keyT);
    }
  };

  const pickKey = (key: number): void => {
    onSeek(roundT(key));
    onSelectKey(key);
  };

  return (
    <aside className="clip-side" data-testid="camera-inspector">
      <div className="clip-side-head">
        <span className="clip-side-id">镜头</span>
        <span className="clip-side-kind">片段镜头</span>
        {onCollapse === undefined ? null : (
          <button type="button" className="clip-fold-btn clip-side-fold" title="收起右栏" onClick={onCollapse}>
            ›
          </button>
        )}
      </div>

      <section className="ci-sec" data-testid="ci-camera">
        <div className="ci-sec-title">
          机位
          <Help text="cx / cy = 镜头看的世界中心（画幅左上为原点）；zoom = 放大倍数，1 看完整画幅，2 看画幅一半。默认改机位不自动打镜头帧；时间轴栏勾选「自动落帧」后，当前时刻没帧会直接写一颗镜头帧。" />
          <span className="ci-sec-sub" data-testid="ci-cam-mode">{modeLabel}</span>
        </div>
        <div className="ci-grid">
          <span className="ci-label">cx</span>
          <NumField
            value={pose.cx}
            step={10}
            onPreview={(cx) => previewPose({ cx })}
            onCancel={cancelTransient}
            onBaseline={captureBaseline}
            onCommit={(cx) => editPose({ cx })}
          />
          <span className="ci-label">cy</span>
          <NumField
            value={pose.cy}
            step={10}
            onPreview={(cy) => previewPose({ cy })}
            onCancel={cancelTransient}
            onBaseline={captureBaseline}
            onCommit={(cy) => editPose({ cy })}
          />
          <span className="ci-label">缩放</span>
          <NumField
            value={pose.zoom}
            step={0.1}
            min={0.05}
            max={40}
            onPreview={(zoom) => previewPose({ zoom })}
            onCancel={cancelTransient}
            onBaseline={captureBaseline}
            onCommit={(zoom) => editPose({ zoom })}
          />
          <span className="ci-label" />
          <span />
        </div>
        <div className="ci-actions">
          <button
            type="button"
            className={pendingHere === null ? 'ci-btn' : 'ci-btn ci-btn-pending'}
            data-testid="ci-cam-pin"
            title="把当前有效机位写成播放头这一刻的镜头关键帧"
            onClick={pin}
          >
            在播放头打镜头帧
          </button>
          <button
            type="button"
            className={fixed ? 'ci-btn ci-btn-on' : 'ci-btn'}
            data-testid="ci-cam-fixed"
            aria-pressed={fixed}
            title={
              fixed
                ? '已固定：取景框停在画布中央，拖画布 / 滚轮直接改当前机位；播放时世界跟着镜头动'
                : '固定镜头：把取景框钉在画布中央，让镜头的移动变成画布的移动'
            }
            onClick={onToggleFixed}
          >
            {fixed ? '固定：开' : '固定'}
          </button>
          <span className="ci-note">
            {fixed ? '取景框已固定 · 拖画布改机位' : autoKey ? modeLabel : hasKeys ? (hasKeyNow ? '正在改这一帧' : '预览，未落帧') : '自由机位（无关键帧）'}
          </span>
        </div>
        {pendingHere === null ? null : (
          <p className="ci-note ci-warn" data-testid="ci-cam-pending-hint">
            ● 未打镜头帧：当前机位只是预览，换播放头或换选中会丢掉——点「在播放头打镜头帧」记录。
          </p>
        )}
        {notice === null ? null : (
          <p className="ci-note ci-warn" role="alert">
            {notice}
          </p>
        )}
      </section>

      <section className="ci-sec">
        <div className="ci-sec-title">
          镜头关键帧
          <Help text="镜头是片段自己的轨道：可以在整张画布上从一个块摇到另一个块。点时间胶囊或时间轴「镜头」行上的 ♦ 选中某一帧并改它到下一帧的过渡；拖 ♦ 改时间。" />
          <span className="ci-sec-sub">{keys.length} 个</span>
        </div>
        {keys.length === 0 ? (
          <p className="ci-note">还没有镜头关键帧。选中一个块可点「镜头聚焦到此块」，或点上方「在播放头打镜头帧」。</p>
        ) : (
          <ul className="ci-keys">
            {keys.map((key) => (
              <li key={key} className={keySel !== null && Math.abs(key - keySel) <= 1e-6 ? 'on' : ''}>
                <button type="button" className="ci-key-time" onClick={() => pickKey(key)}>
                  {key.toFixed(2)}s
                </button>
                <button
                  type="button"
                  className="ci-key-del"
                  title="删掉这一刻的镜头关键帧（Delete / Backspace）"
                  onClick={() => {
                    const ok = run(() => removeCoreCameraKey(clip, key), `删镜头帧 ${key.toFixed(2)}s`);
                    if (ok && keySel !== null && Math.abs(key - keySel) <= 1e-6) onSelectKey(null);
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {selectedKeyRaw === undefined ? null : (
          <div className="ci-key-detail" data-testid="ci-cam-key-detail">
            <div className="ci-key-head">
              <span className="ci-key-at">{selectedKeyRaw.t.toFixed(2)}s</span>
              <span className="ci-sec-sub">选中的镜头帧</span>
            </div>
            <div className="ci-kv">
              <span className="ci-kv-item">
                <span className="ci-kv-k">cx</span>
                <span className="ci-kv-v">{roundT(selectedKeyRaw.cx)}</span>
              </span>
              <span className="ci-kv-item">
                <span className="ci-kv-k">cy</span>
                <span className="ci-kv-v">{roundT(selectedKeyRaw.cy)}</span>
              </span>
              <span className="ci-kv-item">
                <span className="ci-kv-k">zoom</span>
                <span className="ci-kv-v">{roundT(selectedKeyRaw.zoom)}</span>
              </span>
            </div>
            <label className="ci-line" title={keyIsLast ? '这是最后一个镜头帧，后面没有过渡段' : '这一帧到下一帧镜头怎么走'}>
              <span className="ci-label">过渡</span>
              <select
                value={easeValue}
                disabled={keyIsLast}
                title={keyIsLast ? '这是最后一个镜头帧，后面没有过渡段' : '这一帧到下一帧镜头怎么走'}
                onChange={(event) => {
                  const ease = event.target.value;
                  if (ease !== 'linear' && ease !== 'inOut' && ease !== 'hold') return;
                  run(
                    () => setCoreCameraKeyEase(clip, selectedKeyRaw.t, ease),
                    `镜头帧 ${selectedKeyRaw.t}s 过渡 → ${EASE_LABEL[ease]}`,
                  );
                }}
              >
                <option value="linear">线性</option>
                <option value="inOut">缓入缓出</option>
                <option value="hold">保持（定格）</option>
              </select>
            </label>
          </div>
        )}
      </section>
    </aside>
  );
}