import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { calculate, offcuts, type Inputs, type Point } from '../src/geometry.ts';

const area = (polygon: Point[]) => Math.abs(polygon.reduce((sum, a, i) => {
  const b = polygon[(i + 1) % polygon.length];
  return sum + a[0] * b[1] - b[0] * a[1];
}, 0)) / 2;

for (const variant of [1, 2, 3] as const) {
  for (const kerf of [0, 3]) {
    test(`Вариант ${variant}, пропил ${kerf} мм: площадь деталей и обрезков`, () => {
      const p: Inputs = { length: 250, width: 120, height: 65, rows: 3, diameter: 1000,
        measure: 'faces', variant, joint: 3, kerf, reserve: 0, angle: 'long' };
      const g = calculate(p);
      const retained = [...g.pieces, ...offcuts(p, g)].reduce((sum, piece) => sum + area(piece), 0);
      const saw = g.cuts.reduce((sum, cut) => sum + Math.abs(cut.offset) * p.width, 0);
      assert.ok(Math.abs(retained + saw - p.length * p.width) < 1e-6);
    });
  }
}
