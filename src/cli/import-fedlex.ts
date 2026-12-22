import { existsSync } from 'node:fs';
import { FEDLEX_ACTS } from '../fedlex/acts.js';
import { fetchLatestXmlUrl } from '../fedlex/latest.js';
import { parseAkn } from '../fedlex/parse.js';
import { mergeReimport, readSource, writeSource } from '../sources.js';

type Key = keyof typeof FEDLEX_ACTS;

const arg = process.argv[2];
const keys = arg === 'all' ? (Object.keys(FEDLEX_ACTS) as Key[]) : [arg as Key];
if (!arg || keys.some((k) => !(k in FEDLEX_ACTS))) {
  console.error(`usage: import-fedlex <${Object.keys(FEDLEX_ACTS).join('|')}|all>`);
  process.exit(1);
}

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());

for (const key of keys) {
  const { eli, sr } = FEDLEX_ACTS[key];
  const url = await fetchLatestXmlUrl(eli, today);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}: ${url}`);
  let act = parseAkn(await res.text(), key, sr);
  const dir = `sources/${key}`;
  if (existsSync(dir)) {
    const previous = readSource(dir);
    const merged = mergeReimport(previous, act);
    act = merged.act;
    const r = merged.report;
    const lines = [
      ...(['version', 'sourceUrl'] as const)
        .filter((f) => previous.meta[f] !== act.meta[f])
        .map((f) => `${f} ${previous.meta[f]} -> ${act.meta[f]}`),
      ...r.added.map((x) => `added ${x}`),
      ...r.removed.map((x) => `removed ${x}`),
      ...r.textChanged.map((x) => `text changed ${x}`),
      ...r.moved.map((x) => `moved ${x}`),
      ...r.newlyWithdrawn.map((x) => `withdrawn ${x}`),
    ];
    console.log(`${key}: ${lines.length ? `\n${lines.join('\n')}` : 'no changes'}`);
  } else {
    console.log(`${key}: new import from ${url}`);
  }
  writeSource(dir, act);
}
