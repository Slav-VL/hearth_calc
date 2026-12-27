import './style.css';
import { exportPdf } from './pdf';
import { calculate, type Inputs, type Geometry, type Point } from './geometry';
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
  canvas.width = 1200;
  canvas.height = 770;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const text = (value: string, x: number, y: number, size = 22, color = '#28312b', align: CanvasTextAlign = 'left') => {
    ctx.fillStyle = color; ctx.font = size + 'px Arial'; ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };
  const line = (a: Point, b: Point, color = '#677068', width = 2) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
  };
  const polygon = (points: Point[], fill: string, stroke: string) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
  };
  text('СХЕМА НАРЕЗКИ / ВАРИАНТ ' + p.variant, 35, 40, 22, '#425e50');
  text(variantText[p.variant], 35, 75, 28);
  text('Кирпич ' + [p.length, p.width, p.height].map(v => number(v)).join(' × ') + ' мм  ·  Шов ' + mm(p.joint) + '  ·  Пропил ' + mm(p.kerf), 35, 110, 22);
  const scale = Math.min(960 / p.length, 360 / p.width);
  const w = p.length * scale, h = p.width * scale;
  const left = (canvas.width - w) / 2, top = 202 + (360 - h) / 2;
  const point = ([x, y]: Point): Point => [left + x * scale, top + y * scale];
  const box: Point[] = [[0, 0], [p.length, 0], [p.length, p.width], [0, p.width]];
  polygon(box.map(point), '#e6ddd1', '#9d9284');
  g.pieces.forEach((piece, i) => {
    polygon(piece.map(point), '#a9c1ad', '#486550');
    const center = piece.reduce((sum, v) => [sum[0] + v[0] / 4, sum[1] + v[1] / 4], [0, 0] as Point);
    const [x, y] = point(center);
    if (w / g.pieces.length > 150 && h > 45) text('Деталь ' + (i + 1), x, y + 7, 24, '#283d2e', 'center');
    const outer = i === 0 ? [piece[0], piece[1]] : [piece[3], piece[2]];
    const [a, b] = outer.map(point);
    line(a, b, '#425e50', 5);
    text('Наружная: ' + mm(g.outer), (a[0] + b[0]) / 2, i === 0 ? top - 12 : top + h + 30, 20, '#425e50', 'center');
  });
  for (const cut of g.cuts) {
    const band: Point[] = [cut.a, cut.b, [cut.b[0] + cut.offset, cut.b[1]], [cut.a[0] + cut.offset, cut.a[1]]];
    if (p.kerf > 0) polygon(band.map(point), '#b95543', '#a94637');
    else line(point(cut.a), point(cut.b), '#b95543', 2);
  }
  // Dimension lines refer to the uncut brick.
  const dimension = (a: Point, b: Point) => {
    line(a, b);
    const horizontal = a[1] === b[1];
    for (const [x, y] of [a, b]) line([x - (horizontal ? 0 : 6), y - (horizontal ? 6 : 0)], [x + (horizontal ? 0 : 6), y + (horizontal ? 6 : 0)]);
  };
  dimension([left, top - 55], [left + w, top - 55]);
  text(mm(p.length), left + w / 2, top - 64, 21, '#525953', 'center');
  dimension([left - 30, top], [left - 30, top + h]);
  ctx.save(); ctx.translate(left - 42, top + h / 2); ctx.rotate(-Math.PI / 2);
  text(mm(p.width), 0, 0, 21, '#525953', 'center'); ctx.restore();
  text('Внутренняя грань ' + mm(g.inner) + '    |    Угол реза ' + angleText(p, g), 35, 632, 24);
  text('Показ угла: ' + (p.angle === 'long' ? 'к длинной грани' : p.angle === 'side' ? 'к короткой грани' : 'от прямого реза'), 35, 663, 20);
  text('Диаметр ' + mm(g.diameter) + ' (' + measureText(p) + ')    |    ' + g.n + ' блоков × ' + p.rows + ' рядов', 35, 695, 22);
  text('Задано ' + mm(p.diameter) + '  ·  Запас ' + number(p.reserve) + '%  ·  Покупка ' + number(g.bricks + g.extra, 0) + ' шт.', 35, 725, 20);
  const legend: [string, string][] = [['#a9c1ad','Деталь'], ['#e6ddd1','Отходы'], ['#b95543','Пропил / удаляемая сторона']];
  legend.forEach(([color, label], i) => {
    const x = 35 + i * 225;
    ctx.fillStyle = color; ctx.fillRect(x, 740, 18, 18); text(label, x + 26, 755, 19);
  });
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
      ['Высота', mm(hearthHeight), 'С учётом швов между рядами'],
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





