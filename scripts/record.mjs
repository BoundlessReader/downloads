// Records today's download totals for Boundless Reader and Boundless Player.
//
// GitHub keeps only a running count per release file, never a history, so
// this writes one row a day to data/downloads.csv: the date (UTC) and each
// app's total over every release file, counted the same way as the
// download badges in the two repositories. A second run on the same day
// replaces that day's row.
//
// Run: node scripts/record.mjs   (GITHUB_TOKEN is optional; it raises the rate limit)

import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const apps = JSON.parse(await readFile(new URL('data/apps.json', root), 'utf8'));
const csvUrl = new URL('data/downloads.csv', root);

async function total(repo) {
  let sum = 0;
  for (let page = 1; ; page += 1) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, {
      headers: Object.assign(
        { accept: 'application/vnd.github+json', 'user-agent': 'boundless-downloads' },
        process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {},
      ),
    });
    if (!res.ok) throw new Error(`${repo}: GitHub answered ${res.status}`);
    const releases = await res.json();
    for (const r of releases) for (const a of r.assets || []) sum += a.download_count || 0;
    if (releases.length < 100) return sum;
  }
}

const today = new Date().toISOString().slice(0, 10);
const reader = await total(apps.reader.repo);
const player = await total(apps.player.repo);

const lines = (await readFile(csvUrl, 'utf8')).trim().split('\n');
const header = lines.shift();
const rows = lines.filter((l) => l && !l.startsWith(`${today},`));
rows.push(`${today},${reader},${player}`);
rows.sort();
await writeFile(csvUrl, `${[header, ...rows].join('\n')}\n`);
console.log(`${today}: Reader ${reader}, Player ${player}, together ${reader + player}`);
