import { readFileSync } from 'node:fs';
import { Ajv } from 'ajv';
import addFormatsModule from 'ajv-formats';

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
