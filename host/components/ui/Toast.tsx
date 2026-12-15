// UI v2 · Toast：右下 300ms 出现、3s 自己走；动画结束回调 onDone，
// prefers-reduced-motion 下 CSS 不动画只显示（见 controls.css）
export interface ToastProps {
  readonly text: string;
  readonly onDone?: () => void;
}

export function Toast({ text, onDone }: ToastProps) {
  return (
    <div
      className="toast"
      onAnimationEnd={(event) => {
        if (event.animationName === 'toast-out') onDone?.();
      }}
    >
      {text}
    </div>
  );
}
