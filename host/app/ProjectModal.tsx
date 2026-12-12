// B3d · 路径面板：一套控件四种模式（打开 / 新建 / 出片 / 另存）
//
// 为什么不是四个弹窗：**这里只有一个控件**——"在服务器上选一个目录"。四种模式的区别
// 只是"选定之后做什么"，做成四套就是四份列目录、四份面包屑、四份错误显示。
//
// 它只在两种时刻出现：启动时没有工程，或用户点"工程"菜单（d 段只接前一种）。
// **不做遮罩**：没有工程时本来也没有画面可挡。
import { useState } from 'react';
import { exportAt, initProject } from '../store/fsClient.ts';
import type { ExportMode } from '../store/fsClient.ts';
import { readWriter, saveRoot } from './openProject.ts';
import { useListing, joinPath } from './hooks/useListing.ts';
import { DirList } from './modal/DirList.tsx';
import { Actions } from './modal/Actions.tsx';
import { MODES } from './modal/modes.ts';
import type { Mode } from './modal/modes.ts';

export interface ProjectModalProps {
  /** 当前工程根（可能为 null）；出片/另存要带它。 */
  readonly root: string | null;
  readonly onOpen: (root: string) => void;
  /** 从竖条"新建…"进来时直接停在新建页；缺省是打开。 */
  readonly initialMode?: Mode;
}

const say = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function ProjectModal({ root, onOpen, initialMode = 'open' }: ProjectModalProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [cwd, setCwd] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [out, setOut] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { listing, error: listError, loading } = useListing(cwd, readWriter());

  const enter = (path: string): void => setCwd(path);
  const open = (path: string): void => {
    saveRoot(path);
    onOpen(path);
  };
  const run = async (task: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (problem) {
      setError(say(problem));
    } finally {
      setBusy(false);
    }
  };

  const onExport = (): void => {
    const target = out.trim();
    const from = root ?? listing?.path ?? '';
    if (from === '' || target === '') return;
    const exportMode: ExportMode = mode === 'export' ? 'film' : 'project';
    void run(async () => {
      const done = await exportAt(exportMode, target, from);
      // 另存成功 = 从现在开始编辑那份新拷贝；出片成功不动工程。
      if (exportMode === 'project') open(done.out);
      else setOut('');
    });
  };

  const shown = error ?? listError;
  return (
    <section data-testid="project-modal" data-mode={mode} style={{ maxWidth: 560, margin: '24px auto', padding: 12 }}>
      <nav style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`mode-${item.id}`}
            aria-pressed={mode === item.id}
            onClick={() => {
              setMode(item.id);
              setError(null);
            }}
            style={{ background: mode === item.id ? '#26262f' : 'none', color: 'inherit', border: '1px solid #2c2c36', borderRadius: 4, padding: '2px 8px', cursor: 'pointer' }}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <p style={{ color: '#6f6f7a', margin: '0 0 6px' }}>{MODES.find((item) => item.id === mode)?.hint}</p>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
        <button
          type="button"
          data-testid="up"
          disabled={listing?.parent == null}
          onClick={() => {
            if (listing?.parent != null) enter(listing.parent);
          }}
        >
          上一级
        </button>
        <code data-testid="cwd" style={{ color: '#8a8a96', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {loading ? '…' : (listing?.path ?? '（拿不到路径）')}
        </code>
      </div>

      <div style={{ maxHeight: 240, overflow: 'auto', border: '1px solid #24242c', padding: 4 }}>
        <DirList
          entries={listing?.entries ?? []}
          isOpen={mode === 'open'}
          onEnter={(name) => {
            if (listing !== null) enter(joinPath(listing.path, name));
          }}
          onOpen={(name) => {
            if (listing !== null) open(joinPath(listing.path, name));
          }}
        />
      </div>

      <div style={{ marginTop: 8 }}>
        <Actions
          mode={mode}
          isProject={listing?.isProject ?? false}
          canInit={listing?.canInit ?? false}
          title={title}
          out={out}
          busy={busy}
          onTitle={setTitle}
          onOut={setOut}
          onOpenHere={() => {
            if (listing !== null) open(listing.path);
          }}
          onInitHere={() => {
            if (listing === null) return;
            void run(async () => {
              const created = await initProject(listing.path, title.trim());
              open(created.dir);
            });
          }}
          onExport={onExport}
        />
      </div>

      {shown === null ? null : (
        <p data-testid="modal-error" style={{ color: '#e08a8a', marginTop: 8 }}>
          {shown}
        </p>
      )}
    </section>
  );
}
