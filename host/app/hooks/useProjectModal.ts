// 路径面板的会话：模式 / 当前目录 / 标题 / 输出路径 / 错误 / 忙，与四个动作（进目录 / 打开 / 跑任务 / 导出）。
//
// 列目录失败不当成致命：面板还要显示"上一级"和模式切换，错误单独一格，列表退化成"空"（见 useListing）。
import { useState } from 'react';
import { exportAt, initProject } from '../../store/fsClient.ts';
import { readWriter, saveRoot } from '../../open-project.ts';
import { useListing } from './useListing.ts';
import type { Mode } from '../modal/modes.ts';
import { exportFromOf, exportModeOf, sayError, shownErrorOf, type ProjectModalProps } from '../modal/project-modal-model.ts';

export interface ProjectPanel {
  readonly mode: Mode;
  readonly listing: ReturnType<typeof useListing>['listing'];
  readonly loading: boolean;
  readonly title: string;
  readonly out: string;
  readonly busy: boolean;
  readonly shown: string | null;
  readonly enter: (path: string) => void;
  readonly open: (path: string) => void;
  readonly switchMode: (next: Mode) => void;
  readonly setTitle: (title: string) => void;
  readonly setOut: (out: string) => void;
  readonly onOpenHere: () => void;
  readonly onInitHere: () => void;
  readonly onExport: () => void;
}

export function useProjectModal({ root, onOpen, initialMode = 'open' }: ProjectModalProps): ProjectPanel {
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
      setError(sayError(problem));
    } finally {
      setBusy(false);
    }
  };

  const onExport = (): void => {
    const target = out.trim();
    const from = exportFromOf(root, listing);
    if (from === '' || target === '') return;
    const exportMode = exportModeOf(mode);
    void run(async () => {
      const done = await exportAt(exportMode, target, from);
      // 另存成功 = 从现在开始编辑那份新拷贝；出片成功不动工程。
      if (exportMode === 'project') open(done.out);
      else setOut('');
    });
  };

  const onInitHere = (): void => {
    if (listing === null) return;
    void run(async () => {
      const created = await initProject(listing.path, title.trim());
      open(created.dir);
    });
  };

  return {
    mode,
    listing,
    loading,
    title,
    out,
    busy,
    shown: shownErrorOf(error, listError),
    enter,
    open,
    switchMode: (next) => {
      setMode(next);
      setError(null);
    },
    setTitle,
    setOut,
    onOpenHere: () => {
      if (listing !== null) open(listing.path);
    },
    onInitHere,
    onExport,
  };
}
