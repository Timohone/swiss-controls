import { readFileSync } from 'node:fs';
import { Ajv } from 'ajv';
import addFormatsModule from 'ajv-formats';
import type { Control, Group, ParsedAct } from './model.js';

const schema = JSON.parse(readFileSync(new URL('../schemas/oscal_catalog_schema.json', import.meta.url), 'utf8'));
const ajv = new Ajv({ allErrors: true });
// ajv-formats is CJS; under nodenext the callable is on .default
const addFormats = (addFormatsModule as unknown as { default: (a: Ajv) => void }).default;
addFormats(ajv);
const validate = ajv.compile(schema);

/** Returns validation errors; an empty list means the document is valid. */
export function validateOscalCatalog(doc: object): string[] {
  if (validate(doc)) return [];
  return (validate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message}`);
}

/** Returns ids that occur more than once anywhere in the act (groups and controls share one id space). */
export function findDuplicateIds(act: ParsedAct): string[] {
  const seen = new Set<string>();
  const dups = new Set<string>();
  const add = (id: string): void => { if (seen.has(id)) dups.add(id); seen.add(id); };
  const cs = (l: Control[]): void => l.forEach((c) => { add(c.id); cs(c.controls); });
  const gs = (l: Group[]): void => l.forEach((g) => { add(g.id); cs(g.controls); gs(g.groups); });
  cs(act.controls);
  gs(act.groups);
  return [...dups];
}
