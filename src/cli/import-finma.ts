import { existsSync } from 'node:fs';
import { downloadPdf } from '../pdf/download.js';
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

const showHyphens = process.argv.includes('--hyphens');

let act = parseFinma(await extractPdf(await downloadPdf(meta.sourceUrl)), meta, (where, left, right) => {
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
