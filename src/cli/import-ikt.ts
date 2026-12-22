import { existsSync } from 'node:fs';
import { downloadPdf } from '../pdf/download.js';
import { extractPdf } from '../finma/extract.js';
import { parseIkt } from '../ikt/parse.js';
import type { ActMeta } from '../model.js';
import { mergeReimport, readSource, writeSource } from '../sources.js';
import { findDuplicateIds } from '../validate.js';

const meta: ActMeta = {
  key: 'ch-ikt-ms',
  name: 'Minimalstandard zur Verbesserung der IKT-Resilienz',
  shortName: 'IKT-Minimalstandard',
  version: '2023-05-15',
  sourceUrl: 'https://www.bacs.admin.ch/dam/de/sd-web/dJRSfIeFXoTP/ikt-minimalstandard-2023-de.pdf',
  rights:
    'Text: Bundesamt für wirtschaftliche Landesversorgung BWL; «Minimalstandard zur Verbesserung der IKT-Resilienz», Bern, 2018, Revision Mai 2023, NIST SP 800-53 Rev. 5 und ISO 27001:2022. Licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: converted to OSCAL, line breaks and hyphenation removed, only Part 2 included. No endorsement by BWL or BACS is implied.',
};

const showHyphens = process.argv.includes('--hyphens');

let act = parseIkt(await extractPdf(await downloadPdf(meta.sourceUrl)), meta, (where, left, right) => {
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
