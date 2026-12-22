import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { readSource } from '../sources.js';
import { toOscal } from '../generate/oscal.js';
import { toMaesterFramework } from '../generate/maester.js';
import { findDuplicateIds, validateOscalCatalog } from '../validate.js';

const RAW = 'https://raw.githubusercontent.com/Timohone/swiss-controls/main/dist';
const write = (path: string, doc: object): void => writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`);

mkdirSync('dist/oscal', { recursive: true });
mkdirSync('dist/maester', { recursive: true });

const keys = readdirSync('sources', { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

let failed = false;
for (const key of keys) {
  const act = readSource(`sources/${key}`);
  const dups = findDuplicateIds(act);
  if (dups.length > 0) {
    failed = true;
    console.error(`${key}: duplicate ids: ${dups.join(', ')}`);
    continue;
  }
  const oscal = toOscal(act);
  const errors = validateOscalCatalog(oscal);
  if (errors.length > 0) {
    failed = true;
    console.error(`${key}: invalid\n${errors.map((e) => `  ${e}`).join('\n')}`);
    continue;
  }
  write(`dist/oscal/${key}.json`, oscal);
  const maester = toMaesterFramework(act, `${RAW}/oscal/${key}.json`);
  write(`dist/maester/${key}.json`, maester);
  console.log(`${key}: ok (${maester.Requirements.length} requirements)`);
}
if (failed) process.exit(1);
