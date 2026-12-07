// Draws chart.svg from data/downloads.csv: three lines over time, Reader,
// Player and the two together, in the Boundless Mint style (the black
// ground, Archivo 900 at 125% for the figure, IBM Plex Mono for the labels,
// gold for the combined line). Both faces are embedded, so the picture looks
// the same wherever GitHub shows it.
//
// Before daily records began there is no history to draw: each app's line
// runs dashed from zero on its first release day to its first recorded total,
// and the note under the chart says so.
//
// Run: node scripts/chart.mjs

import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const apps = JSON.parse(await readFile(new URL('data/apps.json', root), 'utf8'));
const csv = (await readFile(new URL('data/downloads.csv', root), 'utf8')).trim().split('\n').slice(1).filter(Boolean);
const font = async (f) => (await readFile(new URL(`fonts/${f}`, root))).toString('base64');

const BG = '#0b0b0c', BONE = '#ece7db', BODY = '#b7b3a9', DIM = '#8d8a82', GOLD = '#d9b25a', LINE = 'rgba(236,231,219,0.16)';
const W = 1200, H = 640;
const X0 = 96, X1 = 1140, Y0 = 226, Y1 = 548;
const DAY = 86400000;
const t = (d) => Date.parse(`${d}T00:00:00Z`);

const records = csv.map((l) => {
  const [date, reader, player] = l.split(',');
  return { date, reader: Number(reader), player: Number(player) };
});
if (!records.length) throw new Error('data/downloads.csv has no rows yet: run scripts/record.mjs first');
const first = records[0];
const last = records[records.length - 1];

// One app's points: zero on its first release, then every recorded day.
function series(key) {
  return [{ x: t(apps[key].first_release), y: 0 }].concat(records.map((r) => ({ x: t(r.date), y: r[key] })));
}
function at(points, x) {
  if (x < points[0].x) return 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1], b = points[i];
    if (x <= b.x) return b.x === a.x ? b.y : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  }
  return points[points.length - 1].y;
}
const reader = series('reader');
const player = series('player');
const xs = [...new Set(reader.concat(player).map((p) => p.x))].sort((a, b) => a - b);
const both = xs.map((x) => ({ x, y: at(reader, x) + at(player, x) }));

// Scales. The time axis runs from the first release to the last record (at
// least a week past the first, so a young chart is not a single column).
const tMin = xs[0];
const tMax = Math.max(t(last.date), tMin + 7 * DAY);
const top = last.reader + last.player;
const step = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000]
  .find((s) => Math.ceil((top * 1.08) / s) <= 5) || 100000;
const yMax = Math.max(step, Math.ceil((top * 1.08) / step) * step);
const px = (x) => X0 + ((x - tMin) / (tMax - tMin)) * (X1 - X0);
const py = (y) => Y1 - (y / yMax) * (Y1 - Y0);
const n = (v) => Math.round(v).toLocaleString('en-GB');
const f = (v) => v.toFixed(1);

// A line in two parts: dashed up to the first record, solid after it.
function path(points, colour, width) {
  const cut = t(first.date);
  const pre = points.filter((p) => p.x <= cut);
  const post = points.filter((p) => p.x >= cut);
  const d = (ps) => ps.map((p, i) => `${i ? 'L' : 'M'}${f(px(p.x))} ${f(py(p.y))}`).join(' ');
  const out = [];
  if (pre.length > 1) out.push(`<path d="${d(pre)}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-dasharray="2 9" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (post.length > 1) out.push(`<path d="${d(post)}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  const end = points[points.length - 1];
  out.push(`<circle cx="${f(px(end.x))}" cy="${f(py(end.y))}" r="${width + 3}" fill="${colour}"/>`);
  return out.join('\n');
}

const grid = [];
for (let v = 0; v <= yMax; v += step) {
  grid.push(`<line x1="${X0}" x2="${X1}" y1="${f(py(v))}" y2="${f(py(v))}" stroke="${LINE}" stroke-width="1"/>`);
  grid.push(`<text x="${X0 - 18}" y="${f(py(v) + 5)}" text-anchor="end" class="mono" font-size="14" fill="${DIM}">${n(v)}</text>`);
}
const months = [];
const startMonth = new Date(tMin);
for (let m = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + 1, 1)); m.getTime() <= tMax; m.setUTCMonth(m.getUTCMonth() + 1)) {
  const x = px(m.getTime());
  months.push(`<line x1="${f(x)}" x2="${f(x)}" y1="${Y1}" y2="${Y1 + 8}" stroke="${LINE}" stroke-width="1"/>`);
  months.push(`<text x="${f(x)}" y="${Y1 + 32}" text-anchor="middle" class="mono" font-size="14" fill="${DIM}">${m.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }).toUpperCase()}${m.getUTCMonth() === 0 ? ` ${m.getUTCFullYear()}` : ''}</text>`);
}

const fmt = (d) => new Date(t(d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).toUpperCase();

// The key, right aligned at the top: a short stroke, the name, the figure.
const key = [
  ['TOGETHER', top, GOLD, 4],
  ['READER', last.reader, BONE, 2.5],
  ['PLAYER', last.player, DIM, 2.5],
];
let kx = X1;
const keyOut = [];
for (const [name, value, colour, width] of key.slice().reverse()) {
  const label = `${name} ${n(value)}`;
  const wText = label.length * 9.9;
  keyOut.push(`<text x="${f(kx)}" y="96" text-anchor="end" class="mono" font-size="15" fill="${BODY}">${name} <tspan fill="${BONE}">${n(value)}</tspan></text>`);
  keyOut.push(`<line x1="${f(kx - wText - 46)}" x2="${f(kx - wText - 18)}" y1="91" y2="91" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`);
  kx -= wText + 84;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
<title id="title">Boundless downloads</title>
<desc id="desc">Total downloads from GitHub releases: Reader ${n(last.reader)}, Player ${n(last.player)}, together ${n(top)}, as of ${last.date}.</desc>
<style>
@font-face { font-family: 'Archivo'; src: url(data:font/woff2;base64,${await font('Archivo-Variable-latin.woff2')}) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
@font-face { font-family: 'Plex Mono'; src: url(data:font/woff2;base64,${await font('PlexMono-400-latin.woff2')}) format('woff2'); font-weight: 400; }
.mono { font-family: 'Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.06em; }
.big { font-family: 'Archivo', 'Arial Black', sans-serif; font-weight: 900; font-stretch: 125%; letter-spacing: -0.01em; }
</style>
<rect width="${W}" height="${H}" fill="${BG}"/>
<text x="${X0 - 40}" y="70" class="mono" font-size="15" fill="${DIM}">DOWNLOADS FROM GITHUB RELEASES</text>
<text x="${X0 - 43}" y="158" class="big" font-size="76" fill="${BONE}">${n(top)}</text>
${keyOut.join('\n')}
${grid.join('\n')}
${months.join('\n')}
${path(player, DIM, 2.5)}
${path(reader, BONE, 2.5)}
${path(both, GOLD, 4)}
<text x="${X0 - 40}" y="${H - 26}" class="mono" font-size="13" fill="${DIM}">RECORDED DAILY FROM ${fmt(first.date)}. DASHED: FROM EACH FIRST RELEASE TO THE FIRST RECORD. UPDATED ${fmt(last.date)}.</text>
</svg>
`;
await writeFile(new URL('chart.svg', root), svg);
console.log(`chart.svg: Reader ${n(last.reader)}, Player ${n(last.player)}, together ${n(top)}`);
