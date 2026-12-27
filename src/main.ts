import './style.css';
import { exportPdf } from './pdf';
import { calculate, offcuts, type Inputs, type Geometry, type Point } from './geometry';
import { Model } from './model';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const form = get<HTMLFormElement>('parameters');
const canvas = get<HTMLCanvasElement>('scheme');
const ctx = canvas.getContext('2d')!;
const number = (value: number, precision = 1) => value.toLocaleString('ru-RU', { maximumFractionDigits: precision });
const mm = (value: number) => number(value) + ' мм';
const degrees = (value: number) => number(value, 2) + '°';
const angleText = (p: Inputs, g: Geometry) => degrees(p.angle === 'long' ? 90 - g.angle * 180 / Math.PI : g.angle * 180 / Math.PI);
const measureText = (p: Inputs) => p.measure === 'faces' ? 'по плоскостям' : 'по вершинам';
const variantText = ['','Три реза, две детали','Два симметричных реза','Один косой рез'];
let current: { p: Inputs; g: Geometry } | undefined;
let model: Model | undefined;
let activeTab = 'model';
const tabs = ['model', 'scheme', 'details'];

function read(): Inputs {
  const d = new FormData(form);
  const n = (name: string) => Number(d.get(name));
  return {
    length: n('length'), width: n('width'), height: n('height'), rows: n('rows'),
    diameter: n('diameter'), measure: d.get('measure') as Inputs['measure'],
    variant: n('variant') as Inputs['variant'], joint: n('joint'), kerf: n('kerf'),
    reserve: n('reserve'), angle: String(d.get('angle')),
  };
}

function draw(p: Inputs, g: Geometry) {
  const edges: { a: Point; b: Point; label: string; color: string }[] = [];
  const scraps = offcuts(p, g);
  const seen = new Set<string>();
  const add = (a: Point, b: Point, label: string, color: string) => {
    const length = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (length < 1e-8) return;
    const key = [a, b].map(v => v.map(n => n.toFixed(6)).join(',')).sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ a, b, label: label + ' ' + mm(length), color });
  };
  g.pieces.forEach((piece, i) => {
    const prefix = 'Д' + (i + 1) + ' · ';
    add(piece[0], piece[1], prefix + (i === 0 ? 'Наруж.' : 'Внутр.'), i === 0 ? '#425e50' : '#456b87');
    add(piece[3], piece[2], prefix + (i === 0 ? 'Внутр.' : 'Наруж.'), i === 0 ? '#456b87' : '#425e50');
  });
  scraps.forEach((piece, i) => {
    const top = [piece[0], piece[1]], bottom = [piece[3], piece[2]];
    const [a, b] = top[1][0] - top[0][0] >= bottom[1][0] - bottom[0][0] ? top : bottom;
    add(a, b, 'О' + (i + 1), '#76634b');
  });
  const upper: typeof edges = [], lower: typeof edges = [];
  for (const edge of edges) {
    const y = (edge.a[1] + edge.b[1]) / 2;
    (y < p.width / 2 ? upper : lower).push(edge);
  }
  const diagramTop = 150 + upper.length * 18 + 22;
  const scale = Math.min(850 / p.length, 260 / p.width);
  const w = p.length * scale, h = p.width * scale, left = (1200 - w) / 2;
  const bottom = diagramTop + h;
  const footer = bottom + 32 + lower.length * 18;
  canvas.width = 1200;
  canvas.height = Math.ceil(footer + 100);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const text = (value: string, x: number, y: number, size = 22, color = '#28312b', align: CanvasTextAlign = 'left') => {
    ctx.fillStyle = color; ctx.font = size + 'px Arial'; ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };
  const line = (a: Point, b: Point, color: string, width = 2) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
  };
  const point = ([x, y]: Point): Point => [left + x * scale, diagramTop + y * scale];
  const polygon = (points: Point[], fill: string, stroke: string) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
  };
  text('СХЕМА НАРЕЗКИ / ВАРИАНТ ' + p.variant, 35, 40, 22, '#425e50');
  text(variantText[p.variant], 35, 75, 28);
  text('Кирпич ' + [p.length, p.width, p.height].map(v => number(v)).join(' × ') + ' мм  ·  Шов ' + mm(p.joint) + '  ·  Пропил ' + mm(p.kerf), 35, 110, 22);
  const brick: Point[] = [[0, 0], [p.length, 0], [p.length, p.width], [0, p.width]];
  polygon(brick.map(point), '#e6ddd1', '#9d9284');
  scraps.forEach(piece => polygon(piece.map(point), '#e6ddd1', '#9d9284'));
  g.pieces.forEach((piece, i) => {
    polygon(piece.map(point), '#a9c1ad', '#486550');
    const center = piece.reduce((sum, v) => [sum[0] + v[0] / 4, sum[1] + v[1] / 4] as Point, [0, 0] as Point);
    const [x, y] = point(center);
    text('Д' + (i + 1), x, y + 7, 24, '#283d2e', 'center');
  });
  g.cuts.forEach(cut => {
    const band: Point[] = [cut.a, cut.b, [cut.b[0] + cut.offset, cut.b[1]], [cut.a[0] + cut.offset, cut.a[1]]];
    if (p.kerf > 0) polygon(band.map(point), '#b95543', '#a94637');
    else line(point(cut.a), point(cut.b), '#b95543');
  });
  // Align horizontal dimensions in rows, reserving separate rows for overlapping labels.
  const place = (group: typeof edges, above: boolean) => {
    const lanes: [number, number][][] = [];
    ctx.font = '10px Arial';
    group.sort((a, b) => a.a[0] - b.a[0]);
    group.forEach(edge => {
      const a = point(edge.a), b = point(edge.b);
      const center = (a[0] + b[0]) / 2;
      const halfLabel = ctx.measureText(edge.label).width / 2 + 4;
      const interval: [number, number] = [Math.min(a[0], b[0], center - halfLabel), Math.max(a[0], b[0], center + halfLabel)];
      let lane = lanes.findIndex(row => row.every(([l, r]) => interval[1] + 4 < l || interval[0] - 4 > r));
      if (lane < 0) { lane = lanes.length; lanes.push([]); }
      lanes[lane].push(interval);
      const y = above ? diagramTop - 20 - lane * 18 : bottom + 20 + lane * 18;
      const start: Point = [a[0], y], end: Point = [b[0], y];
      line(a, [a[0], y + (above ? -3 : 3)], edge.color, 1);
      line(b, [b[0], y + (above ? -3 : 3)], edge.color, 1);
      line(start, end, edge.color, 1);
      for (const [x, yy] of [start, end]) {
        line([x - 3, yy + 3], [x + 3, yy - 3], edge.color, 1);
      }
      ctx.fillStyle = '#fff'; ctx.fillRect(center - halfLabel, y - 12, halfLabel * 2, 13);
      text(edge.label, center, y - 3, 10, edge.color, 'center');
    });
  };
  place(upper, true); place(lower, false);
  text('Д — деталь · О — обрезок · Размеры в мм', 35, footer + 12, 21, '#425e50');
  text('Угол реза ' + angleText(p, g) + '  ·  Диаметр ' + mm(g.diameter) + ' (' + measureText(p) + ')', 35, footer + 42, 21);
  text(g.n + ' блоков × ' + p.rows + ' рядов  ·  Покупка ' + number(g.bricks + g.extra, 0) + ' шт.', 35, footer + 72, 20);
}

function updateModel() {
  if (!current || activeTab !== 'model') return;
  try {
    model ??= new Model(get('model'));
    model.update(current.p, current.g);
    get('model').hidden = false;
    get('model-info').hidden = true;
  } catch (e) {
    get('model').hidden = true;
    get('model-info').textContent = e instanceof Error ? e.message : 'Не удалось создать 3D-модель.';
    get('model-info').hidden = false;
  }
}

function update() {
  try {
    if (!form.checkValidity()) throw new Error('Проверьте значения параметров.');
    const p = read(), g = calculate(p);
    const price = (form.elements.namedItem('price') as HTMLInputElement).valueAsNumber;
    const cost = (g.bricks + g.extra) * price;
    if (!Number.isFinite(cost)) throw new Error('Проверьте стоимость кирпича.');
    current = { p, g };
    get('error').hidden = true; get('output').hidden = false;
    const deviation = g.diameter - p.diameter;
    const hearthHeight = p.rows * p.height + (p.rows - 1) * p.joint;
    const metrics = [
      ['Стоимость', number(cost, 2) + ' ₽', 'По ' + number(price, 2) + ' ₽ за кирпич'],
      ['Количество кирпичей', number(g.bricks + g.extra, 0), 'Включая запас ' + g.extra + ' шт.'],
      ['Количество блоков', number(g.total, 0), 'На все ряды'],
      ['Блоков в ряду', number(g.n, 0), 'Перевязка ' + degrees(180 / g.n)],
      ['Диаметр', mm(g.diameter), measureText(p)],
      ['Высота', mm(hearthHeight), 'С учётом швов'],
      ['Отклонение диаметра', (deviation > 0 ? '+' : '') + mm(deviation), 'От заданного размера'],
      ['Угол косого реза', angleText(p, g), 'Центральный угол ' + degrees(360 / g.n)],
    ];
    get('metrics').innerHTML = metrics.map(([label, value, note], i) => '<div class="metric' + (i < 2 ? ' emphasis' : '') + '"><span>' + label + '</span><strong>' + value + '</strong><small>' + note + '</small></div>').join('');
    const kerfPercent = 100 * g.cuts.reduce((sum, cut) => sum + Math.abs(cut.offset), 0) / p.length;
    const info = [
      ['Наружная грань блока', mm(g.outer)], ['Внутренняя грань блока', mm(g.inner)],
      ['Диаметр по плоскостям', mm(g.faces)], ['Диаметр по вершинам', mm(g.vertices)],
      ['Готовых деталей из кирпича', String(g.pieces.length)], ['Кирпичей без запаса', number(g.bricks, 0)],
      ['Запас на брак', number(g.extra, 0) + ' шт.'], ['Лишние готовые детали', number(g.spare, 0) + ' шт.'],
      ['Отходы нарезки (включая пропил)', number(g.waste, 2) + '%'],
      ['Доля пропила', number(kerfPercent, 2) + '%'],
      ['Высота кладки', mm(hearthHeight)],
    ];
    get('details').innerHTML = info.map(([label, value]) => '<dt>' + label + '</dt><dd>' + value + '</dd>').join('');
    get('scheme-subtitle').textContent = variantText[p.variant] + ' · ' + g.pieces.length + ' дет. из кирпича';
    draw(p, g); updateModel();
  } catch (e) {
    current = undefined; get('output').hidden = true; get('error').hidden = false;
    get('error').textContent = e instanceof Error ? e.message : 'Ошибка расчёта.';
  }
}

function selectTab(tab: string, focus = false) {
  activeTab = tab;
  for (const name of tabs) {
    const button = get<HTMLButtonElement>(name + '-tab');
    button.setAttribute('aria-selected', String(name === tab));
    button.tabIndex = name === tab ? 0 : -1;
    get(name + '-pane').hidden = name !== tab;
    if (focus && name === tab) button.focus();
  }
  updateModel();
}

for (const tab of tabs) {
  const button = get(tab + '-tab');
  button.addEventListener('click', () => selectTab(tab));
  button.addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const index = tabs.indexOf(tab);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (index + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
      selectTab(tabs[next], true);
    }
  });
}
const brick = get<HTMLSelectElement>('brick');
const dimensions = ['length', 'width', 'height'].map(name => form.elements.namedItem(name) as HTMLInputElement);
form.addEventListener('input', event => {
  if (event.target === brick && brick.value) {
    const sizes = brick.value.split(',');
    dimensions.forEach((input, i) => { input.value = sizes[i]; });
  } else if (dimensions.some(input => event.target === input)) {
    const sizes = dimensions.map(input => input.valueAsNumber).join(',');
    brick.value = Array.from(brick.options).some(option => option.value === sizes) ? sizes : '';
  }
  update();
});
form.addEventListener('submit', e => e.preventDefault());
get('reset-camera').addEventListener('click', () => model?.reset());
get('png').addEventListener('click', () => {
  const a = document.createElement('a'); a.download = 'hearth-cutting.png'; a.href = canvas.toDataURL('image/png'); a.click();
});
get('pdf').addEventListener('click', async () => { 
  try { await exportPdf(canvas); } catch { window.print(); }
});
get('print').addEventListener('click', () => window.print());
update();





