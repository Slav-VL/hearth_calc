export type Point = [number, number];
export type Inputs = {
  length: number; width: number; height: number; rows: number; diameter: number;
  measure: 'faces' | 'vertices'; variant: 1 | 2 | 3;
  joint: number; kerf: number; reserve: number; angle: string;
};
export type Cut = { a: Point; b: Point; offset: number };
export type Geometry = {
  n: number; radius: number; outer: number; inner: number; angle: number;
  diameter: number; faces: number; vertices: number; polygon: Point[];
  pieces: Point[][]; cuts: Cut[]; waste: number; total: number;
  bricks: number; extra: number; spare: number;
};

// Partition the unused brick along the two boundaries of each saw kerf.
export function offcuts(p: Inputs, g: Geometry): Point[][] {
  const lines: [number, number][] = [[0, 0], [p.length, p.length]];
  for (const cut of g.cuts) {
    const [a, b] = cut.a[1] === 0 ? [cut.a, cut.b] : [cut.b, cut.a];
    lines.push([a[0], b[0]], [a[0] + cut.offset, b[0] + cut.offset]);
  }
  const at = (l: [number, number], y: number) => l[0] + (l[1] - l[0]) * y / p.width;
  const sorted = lines.filter(l => at(l, p.width / 2) >= 0 && at(l, p.width / 2) <= p.length)
    .sort((a, b) => at(a, p.width / 2) - at(b, p.width / 2));
  const inside = (x: number, y: number, poly: Point[]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  };
  const result: Point[][] = [];
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1], b = sorted[i], y = p.width / 2;
    const x = (at(a, y) + at(b, y)) / 2;
    if (at(b, y) - at(a, y) < 1e-8 || g.pieces.some(piece => inside(x, y, piece))) continue;
    if (g.cuts.some(cut => {
      const [a, b] = cut.a[1] === 0 ? [cut.a, cut.b] : [cut.b, cut.a];
      const edge = (a[0] + b[0]) / 2;
      return x > Math.min(edge, edge + cut.offset) && x < Math.max(edge, edge + cut.offset);
    })) continue;
    result.push([[a[0], 0], [b[0], 0], [b[1], p.width], [a[1], p.width]]);
  }
  return result;
}

export function calculate(p: Inputs): Geometry {
  const values = [p.length, p.width, p.height, p.rows, p.diameter];
  if (values.some(v => !Number.isFinite(v) || v <= 0) || !Number.isSafeInteger(p.rows))
    throw new Error('Введите положительные размеры и целое количество рядов.');
  if ([p.joint, p.kerf, p.reserve].some(v => !Number.isFinite(v) || v < 0))
    throw new Error('Шов, пропил и запас должны быть неотрицательными.');
  const L = p.length, W = p.width;
  const count = p.variant === 1 ? 2 : 1;
  const cutCount = 4 - p.variant;
  if (L <= cutCount * p.kerf) throw new Error('Ширина пропила не оставляет места для полезных деталей.');
  function candidate(n: number) {
    const theta = 2 * Math.PI / n;
    const angle = p.variant === 3 ? theta : theta / 2;
    const t = Math.tan(angle), sec = 1 / Math.cos(angle), k = p.kerf * sec;
    const outer = p.variant === 1 ? (L + W * t - 3 * k) / 2 : L - cutCount * k;
    const taper = (p.variant === 3 ? 1 : 2) * W * t;
    const inner = outer - taper;
    if (inner <= 0 || !Number.isFinite(inner)) return null;
    const radius = p.variant === 3
      ? (outer + p.joint) / (2 * Math.tan(theta / 2))
      : (outer + p.joint * sec) / (2 * t);
    // Align the outer corners of adjacent asymmetric blocks. Their mating
    // faces remain parallel, with the specified perpendicular joint gap.
    const x0 = p.variant === 3 ? (p.joint - outer) / 2 : -outer / 2;
    const x1 = x0 + outer;
    const inset = p.variant === 3 ? 0 : W * t;
    const polygon: Point[] = [[x0, radius], [x1, radius], [x1 - W * t, radius - W], [x0 + inset, radius - W]];
    const faces = 2 * radius;
    const vertices = 2 * Math.max(Math.hypot(x0, radius), Math.hypot(x1, radius));
    const diameter = p.measure === 'faces' ? faces : vertices;
    return { n, radius, outer, inner, angle, polygon, faces, vertices, diameter, k, t };
  }

  // The feasible diameter increases with n. Locate the first feasible ring,
  // then the two candidates bounding the requested diameter.
  let low = p.variant === 3 ? 5 : 3, high = low;
  while (!candidate(high) || candidate(high)!.diameter < p.diameter) {
    if (high >= 1_000_000) throw new Error('Диаметр требует слишком большого количества блоков.');
    high *= 2;
  }
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const c = candidate(mid);
    if (!c || c.diameter < p.diameter) low = mid + 1;
    else high = mid;
  }
  const upper = candidate(low)!;
  const lower = low > (p.variant === 3 ? 5 : 3) ? candidate(low - 1) : null;
  const best = lower && Math.abs(lower.diameter - p.diameter) <= Math.abs(upper.diameter - p.diameter) ? lower : upper;
  const { k, t, outer, inner } = best;
  const start = p.variant === 3 ? 0 : k;
  const first: Point[] = [[start, 0], [start + outer, 0], [start + outer - W * t, W], [start + (p.variant === 3 ? 0 : W * t), W]];
  const pieces = [first];
  const cuts: Cut[] = [];
  if (p.variant !== 3) cuts.push({ a: first[0], b: first[3], offset: -k });
  cuts.push({ a: first[1], b: first[2], offset: k });
  if (p.variant === 1) {
    const second: Point[] = [[first[1][0] + k, 0], [first[1][0] + k + inner, 0], [first[2][0] + k + outer, W], [first[2][0] + k, W]];
    pieces.push(second);
    cuts.push({ a: second[1], b: second[2], offset: k });
  }
  const total = best.n * p.rows;
  const bricks = Math.ceil(total / count);
  const extra = Math.ceil(bricks * p.reserve / 100);
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(bricks + extra))
    throw new Error('Слишком большое количество кирпичей.');
  const waste = Math.max(0, 100 * (1 - count * (outer + inner) / (2 * L)));
  return { ...best, pieces, cuts, total, bricks, extra, spare: bricks * count - total, waste };
}



