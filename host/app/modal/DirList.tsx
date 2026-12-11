// B3d · 路径面板的目录列（只画、只回调）
//
// "进目录"与"打开工程"是**同一个点击**的两个后果，按模式分：open 模式下点一个含
// `project.json` 的目录=打开它，点别的=进去；其他模式下点任何目录都是进去。
// 分成两个按钮（"进入"/"打开"）会让每个文件夹变成两行，列表一下就散了。
import type { DirEntry } from '../../store/fsClient.ts';

export interface DirListProps {
  readonly entries: readonly DirEntry[];
  readonly isOpen: boolean;
  readonly onEnter: (name: string) => void;
  readonly onOpen: (name: string) => void;
}

export function DirList({ entries, isOpen, onEnter, onOpen }: DirListProps) {
  if (entries.length === 0) {
    return <p style={{ color: '#6f6f7a', margin: '6px 0' }}>这个目录下没有子目录：可以直接在这里新建。</p>;
  }
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="dir-list">
      {entries.map((entry) => (
        <li key={entry.name}>
          <button
            type="button"
            data-testid={`dir-${entry.name}`}
            data-project={entry.hasProject ? '1' : '0'}
            onClick={() => (isOpen && entry.hasProject ? onOpen(entry.name) : onEnter(entry.name))}
            style={{ width: '100%', textAlign: 'left', padding: '3px 6px', color: 'inherit', background: 'none', border: 0, cursor: 'pointer' }}
          >
            {entry.hasProject ? '▣ ' : '▸ '}
            {entry.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
