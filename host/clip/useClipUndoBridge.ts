// 剪辑区撤销桥接与工程写盘 glue：统一撤销栈读写（片段步走 session.undo，工程步回写 Project 快照）、
// project.json 串行写盘 / hash / preview 清理，以及拍点删除的工程写盘入口。
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { ClipCore } from '../../contract/schema/clip-core.ts';
import type { Project } from '../../contract/schema/project.ts';
import { commitProject } from '../app/commit-project.ts';
import type { WriterTarget } from '../store/dispatch.ts';
import { patchProjectRemoveBeat } from './beat-ops.ts';
import type { CameraPending } from './clip-camera.ts';
import { messageOf } from './clip-ops.ts';
import type { PendingPose } from './clip-pose.ts';
import { enqueueSerial } from './clip-write-queue.ts';
import {
  cloneProject,
  dropUndoStep,
  projectEditLabel,
  pushUndoStep,
  sameProject,
  topUndoStep,
} from './clip-undo.ts';
import type { ClipUndoStep } from './clip-undo.ts';
import type { ClipSession } from './useClip.ts';

export interface ClipUndoStack {
  readonly undoNotice: string | null;
  readonly setUndoNotice: Dispatch<SetStateAction<string | null>>;
  readonly recordClipWrite: (writtenFile: string) => void;
  readonly undoStackRef: MutableRefObject<readonly ClipUndoStep[]>;
  readonly undoQueueRef: MutableRefObject<Promise<unknown>>;
}

interface ClipUndoUi {
  readonly setClipPreview: (clip: ClipCore | null) => void;
  readonly setProjectPreview: (project: Project | null) => void;
  readonly setPending: (pending: PendingPose | null) => void;
  readonly setCameraPending: (pending: CameraPending | null) => void;
  readonly setSelectedBeatAt: (at: number | null) => void;
  readonly setSelectedKey: (key: number | null) => void;
  readonly setSelectedBoneId: (id: string | null) => void;
  readonly setProblem: (message: string | null) => void;
}

interface ClipProjectWritesOptions {
  readonly project: Project;
  readonly hashes: Readonly<Record<string, string>>;
  readonly target: WriterTarget | null;
  readonly onProjectChange: (project: Project, hash?: string) => void;
  readonly previewVersion: MutableRefObject<number>;
  readonly session: ClipSession;
  readonly undo: ClipUndoStack;
  readonly ui: ClipUndoUi;
}

export interface ClipProjectWrites {
  readonly saveProject: (next: Project) => Promise<string>;
  readonly postProject: (next: Project) => Promise<PostedProject>;
  readonly deleteSelectedBeat: (at: number) => void;
  readonly undoLastAction: () => Promise<{ ok: boolean; error?: string }>;
}

interface ProjectWriteRefs {
  readonly projectSaveQueue: MutableRefObject<Promise<unknown>>;
  readonly projectHashRef: MutableRefObject<string | undefined>;
  readonly projectRef: MutableRefObject<Project>;
}

type PostedProject = Awaited<ReturnType<typeof commitProject>>;

interface ProjectDocEnv {
  readonly target: WriterTarget;
  readonly projectHashRef: MutableRefObject<string | undefined>;
  readonly projectRef: MutableRefObject<Project>;
}

/** 提交一份 project.json 并更新本地最新 hash / project 快照（不触碰撤销栈与 UI）。 */
async function commitProjectDoc(env: ProjectDocEnv, next: Project): Promise<PostedProject> {
  const posted = await commitProject(env.target, next, env.projectHashRef.current);
  env.projectHashRef.current = posted.hash;
  env.projectRef.current = posted.project;
  return posted;
}

/** 撤销栈本体：必须在 useClip 之前调用，把 recordClipWrite 传给片段写盘捕获。 */
export function useClipUndoStack(): ClipUndoStack {
  const undoStackRef = useRef<readonly ClipUndoStep[]>([]);
  const undoQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const [undoNotice, setUndoNotice] = useState<string | null>(null);
  const recordClipWrite = useCallback((writtenFile: string): void => {
    undoStackRef.current = pushUndoStep(undoStackRef.current, { kind: 'clip', file: writtenFile });
    setUndoNotice(null);
  }, []);
  return { undoNotice, setUndoNotice, recordClipWrite, undoStackRef, undoQueueRef };
}

function useProjectWriteRefs(
  project: Project,
  hashes: Readonly<Record<string, string>>,
): ProjectWriteRefs {
  /** project.json 写盘串行队列 + 本地跟踪最新 hash（连续改两个数值时不拿旧 hash 撞 409）。 */
  const projectSaveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const projectHashRef = useRef(hashes['project.json']);
  /** 连续工程编辑拿最新一份做快照基线：不用等 AppShell 的 prop 回流。 */
  const projectRef = useRef<Project>(project);
  const lastProjectPropRef = useRef<Project>(project);
  if (lastProjectPropRef.current !== project) {
    lastProjectPropRef.current = project;
    projectRef.current = project;
  }
  useEffect(() => {
    projectHashRef.current = hashes['project.json'];
  }, [hashes]);
  return { projectSaveQueue, projectHashRef, projectRef };
}

/** 改工程级输出参数（画幅 / fps / 节拍）：走 project.json 写盘出口，写前快照进撤销栈，写完回传新 hash。 */
function useSaveProject(
  options: ClipProjectWritesOptions,
  refs: ProjectWriteRefs,
): (next: Project) => Promise<string> {
  const { target, onProjectChange, previewVersion, undo, ui } = options;
  const { projectSaveQueue, projectHashRef, projectRef } = refs;
  const { undoStackRef, setUndoNotice } = undo;
  const { setProjectPreview } = ui;
  return useCallback(
    (next: Project): Promise<string> => {
      const version = previewVersion.current;
      return enqueueSerial(projectSaveQueue, async () => {
        if (target === null) throw new Error('没有连上 writer：先打开一个工程');
        const clearIfUnchanged = (): void => {
          if (previewVersion.current !== version) return;
          setProjectPreview(null);
        };
        try {
          const before = cloneProject(projectRef.current);
          const posted = await commitProjectDoc({ target, projectHashRef, projectRef }, next);
          if (!sameProject(before, posted.project)) {
            undoStackRef.current = pushUndoStep(undoStackRef.current, {
              kind: 'project',
              label: projectEditLabel(before, posted.project),
              before,
            });
          }
          setUndoNotice(null);
          onProjectChange(posted.project, posted.hash);
          clearIfUnchanged();
          return `已写入 project.json（${posted.ms} ms）`;
        } catch (error) {
          clearIfUnchanged();
          throw error;
        }
      });
    },
    [onProjectChange, previewVersion, projectHashRef, projectRef, projectSaveQueue, setProjectPreview, setUndoNotice, target, undoStackRef],
  );
}

/** 新建片段时直接提交 project.json（不走撤销栈，保持旧语义）。 */
function usePostProject(
  options: ClipProjectWritesOptions,
  refs: ProjectWriteRefs,
): (next: Project) => Promise<PostedProject> {
  const { target, onProjectChange } = options;
  const { projectHashRef, projectRef } = refs;
  return useCallback(
    async (next: Project): Promise<PostedProject> => {
      if (target === null) throw new Error('没有连上 writer：先打开一个工程');
      const posted = await commitProjectDoc({ target, projectHashRef, projectRef }, next);
      onProjectChange(posted.project, posted.hash);
      return posted;
    },
    [onProjectChange, projectHashRef, projectRef, target],
  );
}

/** Delete / Backspace 删选中的拍点：和右栏「删选中」走同一条 patchProjectRemoveBeat + saveProject（可 Ctrl+Z 撤销）。 */
function useDeleteSelectedBeat(
  options: ClipProjectWritesOptions,
  projectRef: MutableRefObject<Project>,
  saveProject: (next: Project) => Promise<string>,
): (at: number) => void {
  const { setProjectPreview, setSelectedBeatAt, setProblem } = options.ui;
  return useCallback(
    (at: number): void => {
      try {
        const next = patchProjectRemoveBeat(projectRef.current, at);
        setProjectPreview(null);
        setSelectedBeatAt(null);
        setProblem(null);
        void saveProject(next).catch((error: unknown) => {
          setProblem(`删拍点失败：${messageOf(error)}`);
        });
      } catch (error) {
        setProblem(`删拍点失败：${messageOf(error)}`);
      }
    },
    [projectRef, saveProject, setProblem, setProjectPreview, setSelectedBeatAt],
  );
}

/**
 * 统一撤销 Ctrl+Z / 顶栏「撤销」/ CLIPLAB.undo：
 *   - 栈顶是工程步（拍点、画幅、fps…）→ 把写前那份 Project 快照按当前 hash 写回 project.json；
 *   - 栈顶是片段步 → 仍走 session.undo() 的 writer `.bak`；
 *   - 栈空（例如刷新后）→ 回退片段 `.bak`，保持原有兼容。
 * 撤销期间别的操作再入栈时按对象身份移除本步，不盲删栈顶。
 */
function useUndoLastAction(
  options: ClipProjectWritesOptions,
  refs: ProjectWriteRefs,
): () => Promise<{ ok: boolean; error?: string }> {
  const { target, onProjectChange, session, undo, ui } = options;
  const { projectSaveQueue, projectHashRef, projectRef } = refs;
  const { undoStackRef, undoQueueRef, setUndoNotice } = undo;
  const { setClipPreview, setProjectPreview, setPending, setCameraPending, setSelectedKey, setSelectedBoneId, setProblem } = ui;
  return useCallback(
    (): Promise<{ ok: boolean; error?: string }> =>
      enqueueSerial(undoQueueRef, async (): Promise<{ ok: boolean; error?: string }> => {
        await projectSaveQueue.current;
        const step = topUndoStep(undoStackRef.current);
        if (step === null || step.kind === 'clip') {
          setClipPreview(null);
          setPending(null);
          setCameraPending(null);
          const result = await session.undo();
          if (!result.ok) return { ok: false, error: result.error ?? '撤销失败' };
          if (step !== null) {
            undoStackRef.current = dropUndoStep(undoStackRef.current, step);
            setSelectedKey(null);
            setSelectedBoneId(null);
          }
          setUndoNotice(null);
          return { ok: true };
        }
        if (target === null) {
          const error = '没有连上 writer：先打开一个工程';
          setProblem(error);
          return { ok: false, error };
        }
        setProjectPreview(null);
        setProblem(null);
        try {
          const posted = await enqueueSerial(projectSaveQueue, () =>
            commitProjectDoc({ target, projectHashRef, projectRef }, step.before),
          );
          undoStackRef.current = dropUndoStep(undoStackRef.current, step);
          onProjectChange(posted.project, posted.hash);
          setUndoNotice(`已撤销：${step.label}（${posted.ms} ms）`);
          return { ok: true };
        } catch (error) {
          const message = `撤销失败：${messageOf(error)}`;
          setProblem(message);
          return { ok: false, error: message };
        }
      }),
    [
      onProjectChange,
      projectHashRef,
      projectRef,
      projectSaveQueue,
      session,
      setCameraPending,
      setClipPreview,
      setPending,
      setProblem,
      setProjectPreview,
      setSelectedBoneId,
      setSelectedKey,
      setUndoNotice,
      target,
      undoQueueRef,
      undoStackRef,
    ],
  );
}

export function useClipProjectWrites(options: ClipProjectWritesOptions): ClipProjectWrites {
  const refs = useProjectWriteRefs(options.project, options.hashes);
  const saveProject = useSaveProject(options, refs);
  const postProject = usePostProject(options, refs);
  const deleteSelectedBeat = useDeleteSelectedBeat(options, refs.projectRef, saveProject);
  const undoLastAction = useUndoLastAction(options, refs);
  return { saveProject, postProject, deleteSelectedBeat, undoLastAction };
}