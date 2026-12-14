// 段位置：段条与播放头靠它换算，算错了"点 body 停在 intro 末"。
import { describe, expect, it } from 'vitest';
import { globalOf, spansOf } from '../../host/app/spans.ts';
import { localOfPointer } from '../../host/components/widgets/scrub.ts';

const clips = [
  { id: 'intro', duration: 3 },
  { id: 'body', duration: 4.5 },
  { id: 'outro', duration: 1.5 },
];

describe('spansOf · 段的起点', () => {
  it('一段接一段排，起点是前面各段之和', () => {
    expect(spansOf(clips).map((span) => [span.id, span.start, span.duration])).toEqual([
      ['intro', 0, 3],
      ['body', 3, 4.5],
      ['outro', 7.5, 1.5],
    ]);
  });

  it('空工程给空数组（不抛）', () => {
    expect(spansOf([])).toEqual([]);
  });

  it('globalOf：段内时刻夹进这一段，不越到下一段', () => {
    const all = spansOf(clips);
    const intro = all[0];
    const body = all[1];
    if (intro === undefined || body === undefined) throw new Error('段少了');
    expect(globalOf(intro, 1.2)).toBeCloseTo(1.2);
    expect(globalOf(intro, 99)).toBeCloseTo(3); // 不从 intro 越到 body 里
    expect(globalOf(body, -5)).toBeCloseTo(3);
    expect(globalOf(body, 2)).toBeCloseTo(5);
  });
});

describe('localOfPointer · 播放头定位', () => {
  it('按 pxPerSec 换算，毫秒取整', () => {
    // 轨道左沿在 100，指针在 245，每秒 120px → (245-100)/120 = 1.2083… → 1.208
    expect(localOfPointer(245, 100, 120, 3)).toBe(1.208);
  });

  it('拖出轨道两端：夹到 0 与段长', () => {
    expect(localOfPointer(-50, 100, 120, 3)).toBe(0);
    expect(localOfPointer(9999, 100, 120, 3)).toBe(3);
  });

  it('pxPerSec 非正：直接报错，不悄悄给 0', () => {
    expect(() => localOfPointer(200, 100, 0, 3)).toThrow(/每秒像素/);
  });
});

