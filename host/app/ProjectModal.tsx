// 工程选择 modal：仿文件资源管理器的左右分区。
//
// 左：位置（最近 / 默认工程 / 此电脑）；右：对应目录树 / 最近列表 + 当前目录动作。
// 同一套控件服务打开 / 新建 / 另存：模式只决定“选定之后做什么”，列目录与路径导航共用。
// 具体摆块在 modal/ProjectModalHead.tsx 与 modal/ProjectModalBody.tsx；这里只管挂载与接线。
import { useEffect, useState } from 'react';
import { useProjectModal } from './hooks/useProjectModal.ts';
import { joinPath } from './hooks/useListing.ts';
import { readRecentProjects } from '../recent-projects.ts';
import { ProjectModalHead } from './modal/ProjectModalHead.tsx';
import { ProjectModalBody } from './modal/ProjectModalBody.tsx';
import type { ExplorerSection } from './modal/ExplorerNav.tsx';
import type { ProjectModalProps } from './modal/project-modal-model.ts';

export function ProjectModal({ root, onOpen, initialMode = 'open', onClose }: ProjectModalProps) {
  const panel = useProjectModal({ root, onOpen, initialMode });
  const [section, setSection] = useState<ExplorerSection>('default');
  const [recent] = useState(readRecentProjects);
  const listing = panel.listing;

  useEffect(() => {
    if (onClose === undefined) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);

  const openName = (name: string): void => {
    if (listing !== null) panel.open(joinPath(listing.path, name));
  };
  const enterName = (name: string): void => {
    if (listing !== null) panel.enter(joinPath(listing.path, name));
  };

  return (
    <div
      className="project-modal-backdrop"
      data-testid="project-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && onClose !== undefined) onClose();
      }}
    >
      <section
        className="project-modal"
        data-testid="project-modal"
        data-mode={panel.mode}
        data-section={section}
        role="dialog"
        aria-modal="true"
        aria-label="工程"
      >
        <ProjectModalHead mode={panel.mode} onSwitch={panel.switchMode} onClose={onClose} />
        <ProjectModalBody
          panel={panel}
          section={section}
          recent={recent}
          onSection={setSection}
          onEnterName={enterName}
          onOpenName={openName}
        />
      </section>
    </div>
  );
}