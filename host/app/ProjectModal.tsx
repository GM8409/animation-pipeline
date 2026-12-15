// B3d · 路径面板：一套控件四种模式（打开 / 新建 / 出片 / 另存）
//
// 为什么不是四个弹窗：**这里只有一个控件**——"在服务器上选一个目录"。四种模式的区别
// 只是"选定之后做什么"，做成四套就是四份列目录、四份面包屑、四份错误显示。
//
// 它只在两种时刻出现：启动时没有工程，或用户点"工程"菜单（d 段只接前一种）。
// **不做遮罩**：没有工程时本来也没有画面可挡。
//
// 2026-12-14 拆块：会话（状态与四个动作）搬 `hooks/useProjectModal.ts`，纯判定搬
// `modal/project-modal-model.ts`，模式页签搬 `modal/ModeTabs.tsx`、上一级/面包屑搬 `modal/PathRow.tsx`；
// 本文件只剩摆块。
import { useProjectModal } from './hooks/useProjectModal.ts';
import { joinPath } from './hooks/useListing.ts';
import { DirList } from './modal/DirList.tsx';
import { Actions } from './modal/Actions.tsx';
import { ModeTabs } from './modal/ModeTabs.tsx';
import { PathRow } from './modal/PathRow.tsx';
import type { ProjectModalProps } from './modal/project-modal-model.ts';

export function ProjectModal({ root, onOpen, initialMode = 'open' }: ProjectModalProps) {
  const panel = useProjectModal({ root, onOpen, initialMode });
  return (
    <section data-testid="project-modal" data-mode={panel.mode} style={{ maxWidth: 560, margin: '24px auto', padding: 12 }}>
      <ModeTabs mode={panel.mode} onSwitch={panel.switchMode} />
      <PathRow listing={panel.listing} loading={panel.loading} onEnter={panel.enter} />
      <div style={{ maxHeight: 240, overflow: 'auto', border: '1px solid var(--line)', padding: 4 }}>
        <DirList
          entries={panel.listing?.entries ?? []}
          isOpen={panel.mode === 'open'}
          onEnter={(name) => {
            if (panel.listing !== null) panel.enter(joinPath(panel.listing.path, name));
          }}
          onOpen={(name) => {
            if (panel.listing !== null) panel.open(joinPath(panel.listing.path, name));
          }}
        />
      </div>
      <div style={{ marginTop: 8 }}>
        <Actions
          mode={panel.mode}
          isProject={panel.listing?.isProject ?? false}
          canInit={panel.listing?.canInit ?? false}
          title={panel.title}
          out={panel.out}
          busy={panel.busy}
          onTitle={panel.setTitle}
          onOut={panel.setOut}
          onOpenHere={panel.onOpenHere}
          onInitHere={panel.onInitHere}
          onExport={panel.onExport}
        />
      </div>
      {panel.shown === null ? null : (
        <p data-testid="modal-error" style={{ color: 'var(--danger)', marginTop: 8 }}>
          {panel.shown}
        </p>
      )}
    </section>
  );
}
