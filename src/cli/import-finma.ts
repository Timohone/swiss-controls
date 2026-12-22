import { existsSync } from 'node:fs';
import { extractPdf } from '../finma/extract.js';
import { parseFinma } from '../finma/parse.js';
import type { ActMeta } from '../model.js';
import { mergeReimport, readSource, writeSource } from '../sources.js';
import { findDuplicateIds } from '../validate.js';

const meta: ActMeta = {
  key: 'ch-finma-rs-2023-1',
  name: 'FINMA-Rundschreiben 2023/1 „Operationelle Risiken und Resilienz – Banken“',
  shortName: 'FINMA-RS 23/1',
  version: '2022-12-07',
  entryIntoForce: '2024-01-01',
  sourceUrl: 'https://www.finma.ch/de/~/media/finma/dokumente/dokumentencenter/myfinma/rundschreiben/finma-rs-2023-01-20221207.pdf',
};

const isPdf = (d: Uint8Array): boolean => new TextDecoder('latin1').decode(d.slice(0, 5)) === '%PDF-';
const showHyphens = process.argv.includes('--hyphens');

// finma.ch sometimes answers 200 with an empty body, so retry a few times
let data = new Uint8Array();
for (let attempt = 1; attempt <= 3 && !isPdf(data); attempt++) {
  const res = await fetch(meta.sourceUrl, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: '*/*', 'Accept-Encoding': 'identity' } });
  if (!res.ok) throw new Error(`download ${res.status}: ${meta.sourceUrl}`);
  data = new Uint8Array(await res.arrayBuffer());
}
if (!isPdf(data)) throw new Error(`not a PDF (${data.length} bytes): ${meta.sourceUrl}`);

let act = parseFinma(await extractPdf(data), meta, (where, left, right) => {
  if (showHyphens) console.log(`${where}: ${left}|${right} → ${left.replace(/-$/, '')}${right}`);
});
const dup = findDuplicateIds(act);
if (dup.length) throw new Error(`duplicate ids: ${dup.join(', ')}`);

const dir = `sources/${meta.key}`;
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
  console.log(`${meta.key}: ${lines.length ? `\n${lines.join('\n')}` : 'no changes'}`);
} else {
  console.log(`${meta.key}: new import from ${meta.sourceUrl}`);
}
writeSource(dir, act);
