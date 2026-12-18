// B3d · 路径面板的目录列（只画、只回调）
//
// "进目录"与"打开工程"是**同一个点击**的两个后果，按模式分：open 模式下点一个含
// `project.json` 的目录=打开它，点别的=进去；其他模式下点任何目录都是进去。
// 分成两个按钮（"进入"/"打开"）会让每个文件夹变成两行，列表一下就散了。
//
// 皮肤：照 draw 的 `.list > .item`（part-lab.css 44–76）。以前是 `<ul class="list-clean">`
// + `<button class="blockhead">`，两个类名只有剪辑页有，绘画台里是一串白底按钮。
import type { DirEntry } from '../../store/fsClient.ts';

export interface DirListProps {
  readonly entries: readonly DirEntry[];
  readonly isOpen: boolean;
  readonly onEnter: (name: string) => void;
  readonly onOpen: (name: string) => void;
}

export function DirList({ entries, isOpen, onEnter, onOpen }: DirListProps) {
  if (entries.length === 0) {
    return <p className="note">这个目录下没有子目录：可以直接在这里新建。</p>;
  }
  return (
    <div className="list" data-testid="dir-list">
      {entries.map((entry) => (
        <div
          key={entry.name}
          role="button"
          tabIndex={0}
          className="item"
          data-testid={`dir-${entry.name}`}
          data-project={entry.hasProject ? '1' : '0'}
          onClick={() => (isOpen && entry.hasProject ? onOpen(entry.name) : onEnter(entry.name))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') (isOpen && entry.hasProject ? onOpen : onEnter)(entry.name);
          }}
        >
          <span>{entry.hasProject ? '▣' : '▸'}</span>
          <span>{entry.name}</span>
          {entry.hasProject ? <span className="tag">工程</span> : null}
        </div>
      ))}
    </div>
  );
}