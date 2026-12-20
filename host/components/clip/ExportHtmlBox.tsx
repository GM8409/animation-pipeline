// 右栏「工程输出」区的成片导出入口：把当前工程编译成单个 HTML（视频播放器 / PPT 播放器）。
// 编译在 writer 侧完成并写入工程 dist/；这里只负责按钮态、回执（文件名+体积+相对路径）与报错。
import { useState } from 'react';
import type { HtmlExportResult } from '../../store/fsClient.ts';

export interface ExportHtmlBoxProps {
  readonly onExport?: (player: 'video' | 'ppt') => Promise<HtmlExportResult>;
}

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const FilmGlyph = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
    <path
      d="M8 5v14M16 5v14M3 9.5h5M16 9.5h5M3 14.5h5M16 14.5h5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    />
  </svg>
);

const SlidesGlyph = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="12.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
    <path d="M8 20h8M12 17v3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export function ExportHtmlBox({ onExport }: ExportHtmlBoxProps) {
  const [busy, setBusy] = useState<'video' | 'ppt' | null>(null);
  const [receipt, setReceipt] = useState<HtmlExportResult | null>(null);
  const [error, setError] = useState('');

  if (onExport === undefined) return null;

  const run = (player: 'video' | 'ppt'): void => {
    if (busy !== null) return;
    setBusy(player);
    setError('');
    setReceipt(null);
    onExport(player)
      .then((result) => setReceipt(result))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(null));
  };

  return (
    <div className="ci-export" data-testid="clip-export">
      <div className="ci-export-grid">
        <button
          type="button"
          className="ci-export-btn"
          data-testid="export-html-video"
          data-busy={busy === 'video' ? '1' : '0'}
          disabled={busy !== null}
          title="把当前工程编译成单个 HTML：带视频播放器（连续成片时间轴），图片 base64 内联、无额外附件"
          onClick={() => run('video')}
        >
          <FilmGlyph />
          <span className="ci-export-label">视频播放器</span>
          <span className="ci-export-sub">{busy === 'video' ? '编译中…' : 'HTML'}</span>
        </button>
        <button
          type="button"
          className="ci-export-btn"
          data-testid="export-html-ppt"
          data-busy={busy === 'ppt' ? '1' : '0'}
          disabled={busy !== null}
          title="把当前工程编译成单个 HTML：只读 PPT 播放器（左缩略图竖条 + 右舞台 + 页内自动拍点），图片 base64 内联"
          onClick={() => run('ppt')}
        >
          <SlidesGlyph />
          <span className="ci-export-label">PPT 播放器</span>
          <span className="ci-export-sub">{busy === 'ppt' ? '编译中…' : 'HTML'}</span>
        </button>
      </div>
      <p className="ci-note">成片编译成单个 HTML（脚本、样式、code.js、图片 base64 全部内联），输出到工程 dist/，双击即可离线打开。</p>
      {receipt === null ? null : (
        <p className="ci-note ci-export-ok" data-testid="export-receipt" role="status" title={receipt.out}>
          已导出 <strong>{receipt.file}</strong> · {formatBytes(receipt.bytes)}
          {receipt.assets > 0 ? ` · 内联图片 ${receipt.assets} 张` : ''}
          <span className="ci-export-path">{receipt.rel || receipt.out}</span>
        </p>
      )}
      {error === '' ? null : (
        <p className="ci-note ci-warn ci-export-error" data-testid="export-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}