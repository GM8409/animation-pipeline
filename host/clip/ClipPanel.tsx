// 右侧面板在「没选中实例」时显示的东西：片段级参数（时长 / 出口）+ 工程级输出（画幅 / fps）。
//
// 为什么住右侧面板而不是另开设置弹窗：这几项改完要立刻在时间轴（尺子长度）/ 画布（适配比例）上看见结果；
// 选中实例时让位给实例属性，省掉一块常驻面板。写盘：片段走 clip 文档，工程输出走 project.json。
import { useEffect, useState } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import { DEFAULT_FPS } from '../../contract/schema/project.ts';
import { CoreEditError, MIN_DUR, patchClipDuration, patchClipExit } from '../app/core-edit.ts';
import { ProjectEditError, patchProjectFps, patchProjectOutput, roundT } from './clip-ops.ts';
import { patchClipTransition, TRANSITION_LABEL } from './clip-transition.ts';
import { NumField } from './NumField.tsx';

export interface ClipPanelProps {
  readonly clip: ClipCore | null;
  readonly project: Project;
  /** 当前片段是不是全片第一段（第一段没有上一段，入口转场不生效）。 */
  readonly isFirst?: boolean;
  readonly onClipCommit: (next: ClipCore, note: string) => void;
  readonly onProjectCommit: (next: Project) => Promise<string>;
  /** 右栏数值输入实时预览（不落盘）：传下一份 clip / project，`null` 撤掉预览。 */
  readonly onClipPreview?: (next: ClipCore | null) => void;
  readonly onProjectPreview?: (next: Project | null) => void;
  /** 收起右栏（按钮放在面板顶部）。 */
  readonly onCollapse?: () => void;
}

type Where = 'clip' | 'project';

export function ClipPanel({
  clip,
  project,
  isFirst = false,
  onClipCommit,
  onProjectCommit,
  onClipPreview,
  onProjectPreview,
  onCollapse,
}: ClipPanelProps) {
  const [notice, setNotice] = useState<{ where: Where; text: string } | null>(null);
  const [receipt, setReceipt] = useState('');
  const clipId = clip?.id ?? '';

  // 换片段：上一个片段的回执 / 报错不带过来。
  useEffect(() => {
    setNotice(null);
    setReceipt('');
  }, [clipId]);

  const runClip = (make: () => ClipCore, note: string): boolean => {
    try {
      const next = make();
      setNotice(null);
      onClipCommit(next, note);
      return true;
    } catch (error) {
      if (!(error instanceof CoreEditError)) throw error;
      onClipPreview?.(null);
      setNotice({ where: 'clip', text: error.message });
      return false;
    }
  };

  /** 输入中的实时预览：只把合法中间态交给上层改内存，不写盘；不合法就保持上一份合法预览。 */
  const previewClip = (make: () => ClipCore): void => {
    if (onClipPreview === undefined) return;
    try {
      onClipPreview(make());
    } catch (error) {
      if (!(error instanceof CoreEditError)) throw error;
    }
  };

  const previewProject = (make: () => Project): void => {
    if (onProjectPreview === undefined) return;
    try {
      onProjectPreview(make());
    } catch (error) {
      if (!(error instanceof ProjectEditError)) throw error;
    }
  };

  const runProject = (make: () => Project): boolean => {
    let next: Project;
    try {
      next = make();
    } catch (error) {
      if (error instanceof ProjectEditError) {
        onProjectPreview?.(null);
        setNotice({ where: 'project', text: error.message });
        return false;
      }
      throw error;
    }
    setNotice(null);
    setReceipt('');
    onProjectCommit(next)
      .then((text) => setReceipt(text))
      .catch((error: unknown) => {
        setNotice({ where: 'project', text: error instanceof Error ? error.message : String(error) });
      });
    return true;
  };

  if (clip === null) {
    return (
      <aside className="clip-side" data-testid="clip-panel" data-empty="1">
        <div className="clip-side-head">
          <span>片段属性</span>
          {onCollapse === undefined ? null : (
            <button type="button" className="clip-fold-btn clip-side-fold" title="收起右栏" onClick={onCollapse}>
              ›
            </button>
          )}
        </div>
        <p className="clip-side-empty">选一段剪辑（左栏「片段」），或点「＋ 新建」。</p>
      </aside>
    );
  }

  const exit = clip.exit;
  const fps = project.fps ?? DEFAULT_FPS;

  return (
    <aside className="clip-side" data-testid="clip-panel">
      <div className="clip-side-head">
        <span className="clip-side-id" title={clip.id}>
          {clip.id}
        </span>
        <span className="clip-side-kind">片段</span>
        {onCollapse === undefined ? null : (
          <button type="button" className="clip-fold-btn clip-side-fold" title="收起右栏" onClick={onCollapse}>
            ›
          </button>
        )}
      </div>

      <section className="ci-sec">
        <div className="ci-sec-title">片段</div>
        <div className="ci-line">
          <span className="ci-label">时长</span>
          <NumField
            value={clip.duration}
            step={0.5}
            min={MIN_DUR}
            title="整段片子的长度（秒）"
            onPreview={(next) => previewClip(() => patchClipDuration(clip, next))}
            onCancel={() => onClipPreview?.(null)}
            onCommit={(next) => runClip(() => patchClipDuration(clip, next), `片段时长 ${next}s`)}
          />
          <span className="ci-unit">s</span>
        </div>
        <div className="ci-line">
          <span className="ci-label">出口</span>
          <select
            value={exit.kind}
            onChange={(event) => {
              const kind = event.target.value;
              if (kind === 'cut') {
                runClip(() => patchClipExit(clip, { kind: 'cut' }), '出口：切');
              } else {
                const dur = roundT(Math.min(clip.duration, 0.5));
                runClip(() => patchClipExit(clip, { kind: 'fade', dur }), `出口渐出 ${dur}s`);
              }
            }}
          >
            <option value="cut">切（cut）</option>
            <option value="fade">渐出（fade）</option>
          </select>
        </div>
        {exit.kind === 'fade' ? (
          <div className="ci-line">
            <span className="ci-label">渐出</span>
            <NumField
              value={exit.dur}
              step={0.1}
              min={MIN_DUR}
              max={clip.duration}
              title="片尾最后多少秒淡出"
              onPreview={(next) => previewClip(() => patchClipExit(clip, { kind: 'fade', dur: next }))}
              onCancel={() => onClipPreview?.(null)}
              onCommit={(next) => runClip(() => patchClipExit(clip, { kind: 'fade', dur: next }), `出口渐出 ${next}s`)}
            />
            <span className="ci-unit">s</span>
          </div>
        ) : null}
        <p className="ci-note">时长 = 整段片子多长；缩短时不能把实例或出口渐出截断。出口渐出 = 片尾最后 N 秒整段淡出。</p>
        {notice?.where === 'clip' ? (
          <p className="ci-note ci-warn" role="alert">
            {notice.text}
          </p>
        ) : null}
      </section>

      <section className="ci-sec">
        <div className="ci-sec-title">
          入口转场 <span className="ci-sec-sub">{isFirst ? '第一段 · 不生效' : '从上一段切进来'}</span>
        </div>
        <div className="ci-line">
          <span className="ci-label">方式</span>
          <select
            value={clip.transitionIn?.kind ?? 'none'}
            disabled={isFirst}
            title={isFirst ? '第一段前面没有片段，入口转场不生效' : '从上一段切进本段时怎么过'}
            onChange={(event) => {
              const kind = event.target.value;
              if (kind === 'none') {
                runClip(() => patchClipTransition(clip, null), '去掉入口转场');
                return;
              }
              if (kind !== 'crossfade' && kind !== 'dip') return;
              const dur = clip.transitionIn?.dur ?? roundT(Math.min(clip.duration, 0.5));
              runClip(() => patchClipTransition(clip, { kind, dur }), `入口转场：${TRANSITION_LABEL[kind]} ${dur}s`);
            }}
          >
            <option value="none">无（硬切）</option>
            <option value="crossfade">交叉叠化（crossfade）</option>
            <option value="dip">压暗过场（dip）</option>
          </select>
        </div>
        {clip.transitionIn === undefined ? null : (
          <div className="ci-line">
            <span className="ci-label">时长</span>
            <NumField
              value={clip.transitionIn.dur}
              step={0.1}
              min={MIN_DUR}
              max={clip.duration}
              disabled={isFirst}
              title="入口转场时长（秒）"
              onPreview={(next) => {
                const kind = clip.transitionIn?.kind;
                if (kind === undefined) return;
                previewClip(() => patchClipTransition(clip, { kind, dur: next }));
              }}
              onCancel={() => onClipPreview?.(null)}
              onCommit={(next) => {
                const kind = clip.transitionIn?.kind;
                if (kind === undefined) return true;
                return runClip(() => patchClipTransition(clip, { kind, dur: next }), `入口转场 ${next}s`);
              }}
            />
            <span className="ci-unit">s</span>
          </div>
        )}
        <p className="ci-note">转场挂在后一段的入口（clip.transitionIn）；主轴在两块之间的接缝槽上画 ⋈ 标记。</p>
      </section>

      <section className="ci-sec">
        <div className="ci-sec-title">工程输出</div>
        <div className="ci-line">
          <span className="ci-label">画幅</span>
          <NumField
            value={project.output.w}
            step={10}
            min={1}
            title="宽（像素）"
            onPreview={(next) => previewProject(() => patchProjectOutput(project, next, project.output.h))}
            onCancel={() => onProjectPreview?.(null)}
            onCommit={(next) => runProject(() => patchProjectOutput(project, next, project.output.h))}
          />
          <span className="ci-unit">×</span>
          <NumField
            value={project.output.h}
            step={10}
            min={1}
            title="高（像素）"
            onPreview={(next) => previewProject(() => patchProjectOutput(project, project.output.w, next))}
            onCancel={() => onProjectPreview?.(null)}
            onCommit={(next) => runProject(() => patchProjectOutput(project, project.output.w, next))}
          />
          <span className="ci-unit">px</span>
        </div>
        <div className="ci-line">
          <span className="ci-label">fps</span>
          <NumField
            value={fps}
            step={1}
            min={1}
            max={240}
            title="输出帧率（帧/秒）"
            onPreview={(next) => previewProject(() => patchProjectFps(project, next))}
            onCancel={() => onProjectPreview?.(null)}
            onCommit={(next) => runProject(() => patchProjectFps(project, next))}
          />
          <span className="ci-unit">帧/秒</span>
        </div>
        <p className="ci-note">画幅与 fps 存在 project.json（整部片一份）；画幅改了画布立刻按新比例重新适配。</p>
        {receipt === '' ? null : <p className="ci-note">{receipt}</p>}
        {notice?.where === 'project' ? (
          <p className="ci-note ci-warn" role="alert">
            {notice.text}
          </p>
        ) : null}
      </section>
    </aside>
  );
}