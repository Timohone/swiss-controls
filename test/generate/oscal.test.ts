import { readdirSync } from 'node:fs';
import { v5 as uuidv5 } from 'uuid';
import { expect, test } from 'vitest';
import { toOscal } from '../../src/generate/oscal.js';
import { readSource } from '../../src/sources.js';
import { validateOscalCatalog } from '../../src/validate.js';

const dsv = readSource('sources/ch-dsv');
const NS = 'c33cfc4c-9626-4907-85de-db65986dceb5';

function findOscalControl(doc: any, id: string): any {
  const walk = (node: any): any => {
    for (const c of node.controls ?? []) {
      if (c.id === id) return c;
      const r = walk(c);
      if (r) return r;
    }
    for (const g of node.groups ?? []) {
      const r = walk(g);
      if (r) return r;
    }
  };
  return walk(doc.catalog);
}

test.each(readdirSync('sources'))('%s is valid against NIST schema', (dir) => {
  expect(validateOscalCatalog(toOscal(readSource(`sources/${dir}`)))).toEqual([]);
});

test('validator rejects an invalid catalog', () => {
  expect(validateOscalCatalog({ catalog: {} }).length).toBeGreaterThan(0);
});

test('rights replace the Art. 5 remark', () => {
  const doc = toOscal({ ...dsv, meta: { ...dsv.meta, rights: 'Text: X. Licensed under CC BY 4.0.' } }) as any;
  expect(doc.catalog.metadata.remarks).toContain('Text: X. Licensed under CC BY 4.0.');
  expect(doc.catalog.metadata.remarks).not.toContain('Art. 5 URG');
});

test('group overview and references parts validate', () => {
  const act = structuredClone(dsv);
  const g = act.groups[0]!;
  g.text = 'Beschreibung';
  g.refs = [{ standard: 'ISO 27001:2022', text: 'A.5.2' }, { standard: 'NIST CSF', text: 'GV.RR' }];
  delete act.meta.entryIntoForce;
  const doc = toOscal(act) as any;
  expect(doc.catalog.groups[0].parts).toEqual([
    { id: `${g.id}_ovw`, name: 'overview', prose: 'Beschreibung' },
    { id: `${g.id}_refs`, name: 'references', parts: [
      { id: `${g.id}_ref-1`, name: 'reference', title: 'ISO 27001:2022', prose: 'A.5.2' },
      { id: `${g.id}_ref-2`, name: 'reference', title: 'NIST CSF', prose: 'GV.RR' },
    ] },
  ]);
  expect(validateOscalCatalog(doc)).toEqual([]);
});

test('deterministic', () => {
  expect(JSON.stringify(toOscal(dsv))).toBe(JSON.stringify(toOscal(dsv)));
});

test('metadata', () => {
  const m = (toOscal(dsv) as any).catalog.metadata;
  expect(m['oscal-version']).toBe('1.2.3');
  expect(m.version).toBe('2025-12-01');
  expect(m['last-modified']).toBe('2025-12-01T00:00:00Z');
  expect(m.title).toBe(dsv.meta.name);
  expect(m.remarks).toMatch(/Art\. 5 URG/);
});

test('back-matter source resource', () => {
  const r = (toOscal(dsv) as any).catalog['back-matter'].resources[0];
  expect(r.uuid).toBe(uuidv5('source:ch-dsv:2025-12-01', NS));
  expect(r.rlinks).toEqual([{ href: dsv.meta.sourceUrl }]);
});

test('controls nest and carry statement text', () => {
  const c = findOscalControl(toOscal(dsv), 'art-3.abs-1.lit-a');
  expect(c.parts[0]).toMatchObject({ name: 'statement', prose: expect.stringMatching(/Zugriffskontrolle/) });
});

test('withdrawn is a status prop without statement', () => {
  const c = findOscalControl(toOscal(dsv), 'art-41.abs-1');
  expect(c.props).toContainEqual({ name: 'status', value: 'withdrawn' });
  expect(c.parts).toBeUndefined();
});

test('title fallback from id', () => {
  const doc = toOscal(dsv);
  expect(findOscalControl(doc, 'art-3.abs-1').title).toBe('Abs. 1');
  expect(findOscalControl(doc, 'art-3.abs-1.lit-a').title).toBe('lit. a');
});

test('title fallback for FINMA margin numbers', () => {
  const doc = toOscal(readSource('sources/ch-finma-rs-2023-1'));
  expect(findOscalControl(doc, 'rz-1').title).toBe('Rz 1');
});

test('catalog uuid is UUIDv5 of key and version', () => {
  expect((toOscal(dsv) as any).catalog.uuid).toBe(uuidv5('catalog:ch-dsv:2025-12-01', NS));
});

test('notes become guidance parts and still validate', () => {
  const act = structuredClone(dsv);
  type C = (typeof act.controls)[number];
  const dig = (g: (typeof act.groups)[number]): C | undefined => g.controls[0] ?? g.groups.map(dig).find(Boolean);
  const first = act.controls[0] ?? act.groups.map(dig).find(Boolean)!;
  first.notes = [{ n: '1', text: 'Fussnote eins' }];
  const doc = toOscal(act);
  expect(findOscalControl(doc, first.id).parts).toContainEqual({ id: `${first.id}_fn-1`, name: 'guidance', prose: 'Fussnote eins' });
  expect(validateOscalCatalog(doc)).toEqual([]);
});
