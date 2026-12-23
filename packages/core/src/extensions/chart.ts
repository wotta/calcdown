import type { BlockEntry, BlockInput, BlockOutput, Extension } from '../extensions.ts';
import type { ResultValue } from '../values.ts';

export interface ChartOptions {
  /** Colors for the first, second, ... series. */
  colors?: string[];
  text?: string;
  grid?: string;
}
type Theme = Required<ChartOptions>;

interface Point { label: string; value: number; text: string }
interface Series { name: string; points: (Point | null)[] }
interface ChartData { labels: string[]; series: Series[]; unit: ResultValue; title: string | null; positions: number[] | null }

const MAX_POINTS = 200, MAX_SLICES = 6;
const escape = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const px = (x: number) => String(Math.round(x * 100) / 100);
// Close enough to reserve space without a browser to measure in.
const widthOf = (s: string) => [...s].length * 7.4;
function shorten(s: string, width: number): string {
  const max = Math.floor(width / 7.4);
  return [...s].length > max ? `${[...s].slice(0, Math.max(1, max - 1)).join('')}…` : s;
}

const isNumeric = (v: ResultValue) => ['number', 'percent', 'money', 'quantity'].includes(v.type);
const unitOf = (v: ResultValue) => (v.type === 'money' ? v.currency : v.type === 'quantity' ? v.unit : v.type);

function read({ entries, format }: BlockInput): ChartData {
  const items = (entry: BlockEntry): ResultValue[] => {
    const value = entry.result?.ok ? entry.result.value : null;
    return !value ? [] : value.type === 'list' ? value.value : [value];
  };
  const find = (key: string) => entries.find(e => e.key?.toLowerCase() === key);
  const labelEntry = find('labels'), rows = entries.filter(e => e !== labelEntry && e.result);
  if (!rows.length) throw new Error('A chart needs values, such as "Total: costs.Total"');

  const labelValues = labelEntry ? items(labelEntry) : [];
  const count = Math.max(...rows.map(row => items(row).length));
  if (count > MAX_POINTS) throw new Error(`A chart can show at most ${MAX_POINTS} values`);
  const labels = Array.from({ length: count }, (_, i) => (labelValues[i] && labelValues[i].type !== 'empty' ? format(labelValues[i]) : String(i + 1)));

  let unit: ResultValue | undefined;
  const series = rows.map((row, i): Series => ({
    name: row.key ?? (rows.length > 1 ? `Series ${i + 1}` : ''),
    points: labels.map((label, j) => {
      const value = items(row)[j];
      if (!value || !isNumeric(value)) return null;
      unit ??= value;
      if (unitOf(value) !== unitOf(unit)) throw new Error(`Values in one chart need the same unit, not ${unitOf(unit)} and ${unitOf(value)}`);
      return { label, value: Number((value as { value: string }).value), text: format(value) };
    }),
  }));
  if (!unit) throw new Error('These values contain no numbers');
  const times = labelValues.length >= count && labelValues.every(v => v.type === 'date') ? labelValues.map(v => Date.parse(v.value as string)) : null;
  return { labels, series, unit, title: find('title')?.text ?? null, positions: times?.every((t, i) => !i || t > times[i - 1]!) ? times : null };
}

function legend(series: Series[], { colors, text }: Theme, y: number, width: number): { svg: string; height: number } {
  if (series.length < 2) return { svg: '', height: 0 };
  let x = 0, row = 0;
  const svg = series.map(({ name }, i) => {
    const label = shorten(name, width - 16), size = 14 + widthOf(label) + 14;
    if (x && x + size > width) {
      x = 0;
      row++;
    }
    const at = x;
    x += size;
    return `<rect x="${px(at)}" y="${px(y + row * 18 + 1)}" width="10" height="10" rx="2" fill="${colors[i % colors.length]}"/><text x="${px(at + 14)}" y="${px(y + row * 18 + 10)}" fill="${text}">${escape(label)}</text>`;
  }).join('');
  return { svg, height: (row + 1) * 18 + 6 };
}

function bars({ labels, series }: ChartData, theme: Theme, width: number, top: number): { svg: string; height: number } {
  const points = series.flatMap(s => s.points.filter(p => p !== null));
  const min = Math.min(0, ...points.map(p => p.value)), max = Math.max(0, ...points.map(p => p.value)), span = max - min || 1;
  const valueWidth = Math.min(width * 0.35, Math.max(...points.map(p => widthOf(p.text))) + 8);
  const labelWidth = Math.min(width * 0.35, Math.max(...labels.map(l => widthOf(l))) + 10);
  const left = labelWidth + (min < 0 ? valueWidth : 0), plot = Math.max(20, width - left - (max > 0 ? valueWidth : 0));
  const thickness = series.length === 1 ? 16 : 12, band = series.length * (thickness + 2) + 8, zero = left + (-min / span) * plot;

  const svg = labels.map((label, i) => {
    const y = top + i * band;
    return `<text x="0" y="${px(y + (band - 8) / 2 + 4)}" fill="${theme.text}">${escape(shorten(label, labelWidth - 8))}</text>` + series.map(({ name, points: own }, s) => {
      const point = own[i];
      if (!point) return '';
      const length = (Math.abs(point.value) / span) * plot, r = Math.min(4, length), h = thickness, x = zero, at = y + s * (h + 2), sign = point.value < 0 ? -1 : 1;
      const path = `M${px(x)} ${px(at)}h${px(sign * (length - r))}q${px(sign * r)} 0 ${px(sign * r)} ${px(r)}v${px(h - 2 * r)}q0 ${px(r)} ${px(-sign * r)} ${px(r)}h${px(-sign * (length - r))}z`;
      const tip = `${label}${name ? `, ${name}` : ''}: ${point.text}`;
      return `<g><title>${escape(tip)}</title><rect x="0" y="${px(at - 1)}" width="${px(width)}" height="${h + 2}" fill="transparent"/>${length ? `<path d="${path}" fill="${theme.colors[s % theme.colors.length]}"/>` : ''}<text x="${px(x + sign * (length + 6))}" y="${px(at + h / 2 + 4)}" fill="${theme.text}"${sign < 0 ? ' text-anchor="end"' : ''}>${escape(point.text)}</text></g>`;
    }).join('');
  }).join('');
  const height = labels.length * band;
  return { svg: `${svg}<path d="M${px(zero)} ${px(top - 2)}V${px(top + height - 6)}" stroke="${theme.grid}"/>`, height };
}

function niceTicks(min: number, max: number): number[] {
  const step = 10 ** Math.floor(Math.log10((max - min || Math.abs(max) || 1) / 3));
  const size = [1, 2, 5, 10].map(m => m * step).find(s => (max - min) / s <= 4) ?? step * 10;
  const first = Math.floor(min / size), last = Math.max(first + 1, Math.ceil(max / size));
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * size);
}

function lines({ labels, series, unit, positions }: ChartData, theme: Theme, width: number, top: number, locale: string): { svg: string; height: number } {
  const all = series.flatMap(s => s.points.filter(p => p !== null)).map(p => p.value);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all)), low = ticks[0]!, high = ticks.at(-1)!;
  const axis = new Intl.NumberFormat(locale, { numberingSystem: 'latn', notation: high >= 1e4 || low <= -1e4 ? 'compact' : 'standard', maximumFractionDigits: 6, ...(unit.type === 'money' && { style: 'currency', currency: unit.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0 }) });
  const tickText = ticks.map(t => axis.format(t) + (unit.type === 'percent' ? '%' : unit.type === 'quantity' ? ` ${unit.unit}` : ''));
  const last = series.length === 1 ? series[0]!.points.findLast(p => p !== null) : null;
  const left = Math.max(...tickText.map(t => widthOf(t))) + 8, right = last ? Math.min(width * 0.3, widthOf(last.text) + 10) : 8;
  const plot = Math.max(20, width - left - right), height = 140, bottom = top + height;
  const first = positions?.[0] ?? 0, range = positions ? positions[labels.length - 1]! - first : labels.length - 1;
  const x = (i: number) => left + (range ? ((positions ? positions[i]! - first : i) / range) * plot : plot / 2);
  const y = (value: number) => bottom - ((value - low) / (high - low)) * height;

  const grid = ticks.map((t, i) => `<path d="M${px(left)} ${px(y(t))}H${px(left + plot)}" stroke="${theme.grid}"/><text x="${px(left - 6)}" y="${px(y(t) + 4)}" text-anchor="end" fill="${theme.text}">${escape(tickText[i]!)}</text>`).join('');
  const drawn = series.map(({ points }, s) => {
    const color = theme.colors[s % theme.colors.length];
    // A missing value breaks the line, instead of pretending there was a value in between.
    const path = points.map((p, i) => (p ? `${i && points[i - 1] ? 'L' : 'M'}${px(x(i))} ${px(y(p.value))}` : '')).join('');
    const dots = points.map((p, i) => (p && (labels.length <= 12 || i === points.length - 1 || (!points[i - 1] && !points[i + 1])) ? `<circle cx="${px(x(i))}" cy="${px(y(p.value))}" r="4" fill="${color}" stroke="#fff" stroke-width="2"/>` : '')).join('');
    return `<path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
  }).join('');
  const lastIndex = last ? series[0]!.points.lastIndexOf(last) : 0;
  const end = last ? `<text x="${px(x(lastIndex) + 9)}" y="${px(y(last.value) + 4)}" fill="${theme.text}">${escape(last.text)}</text>` : '';

  const shortDate = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', calendar: 'gregory', numberingSystem: 'latn', day: 'numeric', month: 'short', ...(range > 330 * 864e5 && { year: 'numeric' }) });
  let free = -Infinity;
  const names = labels.map((label, i) => {
    const text = positions ? shortDate.format(positions[i]) : shorten(label, 90), size = widthOf(text), start = Math.min(Math.max(0, x(i) - size / 2), width - size);
    if (start < free) return '';
    free = start + size + 12;
    return `<text x="${px(start)}" y="${px(bottom + 18)}" fill="${theme.text}">${escape(text)}</text>`;
  }).join('');
  const targets = labels.map((label, i) => {
    const from = i ? (x(i - 1) + x(i)) / 2 : left - 4, to = i < labels.length - 1 ? (x(i) + x(i + 1)) / 2 : left + plot + 4;
    const values = series.flatMap(({ name, points }) => (points[i] ? `${name ? `${name}: ` : ''}${points[i].text}` : [])).join('\n');
    return `<g class="calcdown-chart-point"><title>${escape(`${label}\n${values}`)}</title><rect x="${px(from)}" y="${px(top)}" width="${px(Math.max(1, to - from))}" height="${height}" fill="transparent"/></g>`;
  }).join('');
  return { svg: grid + drawn + end + names + targets, height: height + 24 };
}

function pie({ series, unit }: ChartData, theme: Theme, width: number, top: number, input: BlockInput): { svg: string; height: number } {
  if (series.length > 1) throw new Error('A pie chart shows one row of values');
  let points = series[0]!.points.filter(p => p !== null && p.value !== 0) as Point[];
  if (points.some(p => p.value < 0)) throw new Error('A pie chart cannot show negative values');
  const total = points.reduce((n, p) => n + p.value, 0);
  if (!total) throw new Error('A pie chart needs a value above zero');
  if (points.length > MAX_SLICES) {
    const ranked = [...points].sort((a, b) => b.value - a.value), kept = new Set(ranked.slice(0, MAX_SLICES - 1)), rest = ranked.slice(MAX_SLICES - 1).reduce((n, p) => n + p.value, 0);
    points = [...points.filter(p => kept.has(p)), { label: 'Other', value: rest, text: input.format({ ...unit, value: String(+rest.toPrecision(12)) } as ResultValue) }];
  }
  const share = new Intl.NumberFormat(input.locale, { style: 'percent', maximumFractionDigits: 1 });
  const r = Math.min(64, width * 0.22), cx = r + 1, cy = top + r + 1;
  let angle = -Math.PI / 2;
  const slices = points.map((p, i) => {
    const from = angle, to = (angle += (p.value / total) * 2 * Math.PI), at = (a: number) => `${px(cx + r * Math.cos(a))} ${px(cy + r * Math.sin(a))}`;
    const shape = points.length === 1 ? `<circle cx="${px(cx)}" cy="${px(cy)}" r="${px(r)}"` : `<path d="M${px(cx)} ${px(cy)}L${at(from)}A${px(r)} ${px(r)} 0 ${to - from > Math.PI ? 1 : 0} 1 ${at(to)}z"`;
    return `<g><title>${escape(`${p.label}: ${p.text}, ${share.format(p.value / total)}`)}</title>${shape} fill="${theme.colors[i % theme.colors.length]}" stroke="#fff" stroke-width="2"/></g>`;
  }).join('');
  const below = width - (cx + r + 16) < 210, x = below ? 0 : cx + r + 16, first = below ? 2 * r + 12 : 0;
  const rows = points.map((p, i) => {
    const y = top + first + 10 + i * 20, value = `${p.text} (${share.format(p.value / total)})`, room = width - x - 14;
    return `<rect x="${px(x)}" y="${y - 9}" width="10" height="10" rx="2" fill="${theme.colors[i % theme.colors.length]}"/><text x="${px(x + 14)}" y="${y}" fill="${theme.text}">${escape(shorten(p.label, Math.max(24, room - widthOf(value) * 1.08 - 8)))} <tspan font-weight="700">${escape(value)}</tspan></text>`;
  }).join('');
  return { svg: slices + rows, height: Math.max(2 * r + 4, first + points.length * 20) };
}

function table({ labels, series, title }: ChartData): string {
  const cell = (s: string) => s.replace(/[\\`*_[\]<>|]/g, '\\$&');
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
  return [
    ...(title ? [`**${cell(title)}**`, ''] : []),
    row(['', ...series.map(s => cell(s.name) || 'Value')]), row(['---', ...series.map(() => '---:')]),
    ...labels.map((label, i) => row([cell(label), ...series.map(s => cell(s.points[i]?.text ?? ''))])),
  ].join('\n');
}

function draw(input: BlockInput, theme: Theme): BlockOutput {
  const kind = input.info.toLowerCase() || 'bar', data = read(input), { width } = input;
  if (!['bar', 'line', 'pie'].includes(kind)) throw new Error(`Unknown chart "${input.info}". Use bar, line or pie`);
  const top = data.title ? 24 : 4, title = data.title ? `<text x="0" y="13" font-size="14" font-weight="700" fill="${theme.text}">${escape(shorten(data.title, width * 0.85))}</text>` : '';
  const key = kind === 'pie' ? { svg: '', height: 0 } : legend(data.series, theme, top, width), start = top + key.height;
  const body = kind === 'bar' ? bars(data, theme, width, start) : kind === 'line' ? lines(data, theme, width, start + 4, input.locale) : pie(data, theme, width, start, input);
  const height = Math.ceil(start + body.height + 6);
  const summary = `${data.title ?? `${kind} chart`}. ${data.labels.slice(0, 20).map((label, i) => `${label}: ${data.series.map(s => s.points[i]?.text ?? '-').join(', ')}`).join('. ')}`;
  return {
    html: `<svg class="calcdown-chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${px(width)} ${height}" width="${px(width)}" height="${height}" role="img" aria-label="${escape(summary)}" font-family="'Source Sans 3', Calibri, system-ui, sans-serif" font-size="12">${title}${key.svg}${body.svg}</svg>`,
    markdown: table(data),
  };
}

/** Draws ```` ```chart bar ````, `line` and `pie` blocks as SVG. In Markdown output they become a table. */
export function chart({ colors = ['#E11486', '#403c3e', '#F28DC4', '#8E878A', '#F9D3E6', '#CFC9CC'], text = '#403c3e', grid = '#e6e0e3' }: ChartOptions = {}): Extension {
  return { blocks: { chart: { textKeys: ['title'], render: input => draw(input, { colors, text, grid }) } } };
}
