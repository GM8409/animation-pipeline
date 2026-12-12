// 创建几何坞：draw 的 `dock-create`（线 / 矩形 / 圆形 / 多边形 / 骨）。
//
// 绘画台目前只有「矩形」这一条真实路径（拖框 → 四角一面），其余类型不在这一批里，
// 先禁用并写明，不从顶栏再放一个孤零零的矩形按钮。
import { DockFrame } from '../components/dock/DockFrame.tsx';

export function CreateDock({
  rectTool,
  onRect,
}: {
  readonly rectTool: boolean;
  readonly onRect: (next: boolean) => void;
}) {
  return (
    <DockFrame id="create" title="创建几何">
      <div className="row" style={{ marginBottom: 6, flexWrap: 'wrap', justifyContent: 'flex-start' }}>
        {['线', '矩形', '圆形', '多边形', '骨'].map((name) => (
          <button
            key={name}
            type="button"
            data-testid={name === '矩形' ? 'paint-rect' : `paint-create-${name}`}
            data-on={name === '矩形' && rectTool ? '1' : '0'}
            disabled={name !== '矩形'}
            title={name === '矩形' ? '矩形：在画布上拖一个框，抬手落一块四角一面的几何' : `${name}：这一批还没接`}
            onClick={() => onRect(!rectTool)}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {rectTool ? '矩形工具：在画布上拖框；Esc / 再点「矩形」退出。' : '当前只接了矩形；其余几何类型等后面的创建工具。'}
      </p>
    </DockFrame>
  );
}
