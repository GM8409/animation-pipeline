// 剪辑页边界守卫（2026-12-13）：一个素材 = 一个实例；剪辑页不编辑素材内部。
//
// 这里不测行为，测“入口不存在”：`arch-4` 的剪辑页只做实例摆位 / 时间轴 / 行为 / 播放，
// 素材的三态、骨树、加删换父、绑定、权重全部留在 `host/paint`。静态守卫先红，
// 后面剥离时就不会一边删一边又被人加回来。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

/** 只看代码：注释里写“某入口已移除”不算入口还在。 */
const code = (path: string): string =>
  read(path)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');

describe('剪辑页边界', () => {
  it('顶部没有对象 / 编辑 / 骨架三态', () => {
    const text = code('host/app/ToolBar.tsx');
    expect(text).not.toContain('骨架');
    expect(text).not.toContain('mode-');
    expect(text).not.toContain('Mode');
  });

  it('侧栏没有骨树 / 加根骨', () => {
    const text = code('host/app/SidePanel.tsx');
    expect(text).not.toContain('BoneTree');
    expect(text).not.toContain('onAddRoot');
    expect(text).not.toContain('骨架');
  });

  it('壳不再把骨架编辑句柄交给画布 / 坞', () => {
    const editor = code('host/app/Editor.tsx');
    expect(editor).not.toContain('useBoneEdit');
    expect(editor).not.toContain('onAddRoot');
    expect(editor).not.toContain('onDeleteBone');
    expect(editor).not.toContain('onBindPart');
    const shell = code('host/app/hooks/useShell.ts');
    expect(shell).not.toContain('useBoneEdit');
    expect(shell).not.toContain('useBoneDelete');
  });

  it('会话状态只有剪辑选中，没有三态 / 骨选中 / 绘画 store', () => {
    const state = code('host/app/state.ts');
    expect(state).not.toContain('drawStore');
    expect(state).not.toContain('rigStore');
    expect(state).not.toContain('Mode');
    const commands = code('host/app/commands.ts');
    expect(commands).not.toContain('select.bone');
    expect(commands).not.toContain('boneSelection');
    expect(commands).not.toContain('nextMode');
    expect(commands).not.toContain("k: 'mode'");
  });

  it('画布不画骨 / 不拖骨 / 不按骨架态收窄', () => {
    const canvas = code('host/app/CanvasArea.tsx');
    expect(canvas).not.toContain('drawBones');
    expect(canvas).not.toContain('visibleIn');
    expect(canvas).not.toContain('skeleton');
    const pointer = code('host/app/canvas/pointer.ts');
    expect(pointer).not.toContain('grabBone');
    expect(pointer).not.toContain('PoseDrag');
    expect(pointer).not.toContain('visibleIn');
  });

  it('检查器不再分派骨架面板', () => {
    const text = code('host/app/docks/Inspector.tsx');
    expect(text).not.toContain('BonePanel');
    expect(text).not.toContain('BoneRef');
  });

  it('一个 Vite app 的构建入口包含绘画台', () => {
    const text = read('vite.config.ts');
    expect(text).toContain("paint: 'host/paint/index.html'");
  });
});

