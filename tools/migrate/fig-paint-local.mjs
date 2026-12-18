#!/usr/bin/env node
// 一次性修复（2026-12-18）：手绘部件曾因 reboxPart 把新盒原点写进盒局部笔迹，导致笔迹越拖越偏、画完不可见。
// 这里把异常的 paint.strokes 归一到盒局部原点（0,0）；尺寸与 box 一致时只平移，不动外观。
// 用法：node tools/migrate/fig-paint-local.mjs projects fixtures
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, out);
    else if (entry.name === 'proto.json') out.push(abs);
  }
  return out;
};

const boxOf = (strokes) => {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const stroke of strokes) {
    const pad = stroke.width / 2;
    for (const [x, y] of stroke.points) {
      x0 = Math.min(x0, x - pad); y0 = Math.min(y0, y - pad);
      x1 = Math.max(x1, x + pad); y1 = Math.max(y1, y + pad);
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

const roots = process.argv.slice(2);
if (roots.length === 0) {
  console.error('用法：node tools/migrate/fig-paint-local.mjs <目录...>');
  process.exit(1);
}

let fixed = 0;
for (const root of roots) {
  for (const file of walk(path.resolve(root))) {
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    const source = doc.proto !== undefined && doc.engine === undefined ? doc.proto : doc;
    if (source.engine !== 'fig') continue;
    let changed = false;
    const parts = source.parts.map((part) => {
      if (part.paint.type !== 'paint' || part.paint.strokes.length === 0) return part;
      const b = boxOf(part.paint.strokes);
      if (Math.abs(b.x) < 1e-4 && Math.abs(b.y) < 1e-4) return part;
      changed = true;
      const dx = -b.x;
      const dy = -b.y;
      const strokes = part.paint.strokes.map((stroke) => ({
        ...stroke,
        points: stroke.points.map(([x, y]) => [x + dx, y + dy]),
      }));
      const box = { x: part.box.x, y: part.box.y, w: b.w, h: b.h };
      return { ...part, box, paint: { ...part.paint, strokes } };
    });
    if (!changed) continue;
    const next = doc.proto !== undefined && doc.engine === undefined ? { ...doc, proto: { ...source, parts } } : { ...source, parts };
    writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    fixed += 1;
    console.log(`fixed ${path.relative(process.cwd(), file)}`);
  }
}
console.log(`done: ${fixed} files fixed`);