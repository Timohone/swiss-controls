import { expect, test } from 'vitest';
import { sectionLabel, toMaesterFramework } from '../../src/generate/maester.js';
import { readSource } from '../../src/sources.js';

const dsv = readSource('sources/ch-dsv');
const fw = toMaesterFramework(dsv, 'https://raw.githubusercontent.com/Timohone/swiss-controls/main/dist/oscal/ch-dsv.json');

test('shape', () => {
  expect(Object.keys(fw)).toEqual(['Framework', 'Name', 'Version', 'Url', 'Notes', 'Requirements']);
  expect(fw).toMatchObject({ Framework: 'ch-dsv', Name: 'DSV', Version: '2025-12-01', Url: 'https://fedlex.data.admin.ch/eli/cc/2022/568/20251201/de' });
  expect(fw.Notes).toBe(`Requirement ids of ${dsv.meta.name}. Full text: https://raw.githubusercontent.com/Timohone/swiss-controls/main/dist/oscal/ch-dsv.json`);
});

test('only active ids, all levels, no text', () => {
  const ids = fw.Requirements.map((r) => r.Id);
  expect(ids).toContain('art-3.abs-1.lit-a');
  expect(ids).not.toContain('art-41.abs-1');
  expect(ids.indexOf('art-3')).toBeLessThan(ids.indexOf('art-3.abs-1'));
  expect(Object.keys(fw.Requirements[0])).toEqual(['Id', 'Section']);
  expect(JSON.stringify(fw)).not.toMatch(/Zugriffskontrolle/);
});

// Rule: Section = "<label from nearest group id> <group title>"; nested controls inherit their article's group.
test('sectionLabel per id form', () => {
  expect(sectionLabel('kap-2')).toBe('2');
  expect(sectionLabel('kap-2.abschn-1')).toBe('2.1');
  expect(sectionLabel('kap-iv')).toBe('IV');
  expect(sectionLabel('kap-iv.b')).toBe('IV.B');
  expect(sectionLabel('kap-iv.b.a')).toBe('IV.B.a');
  expect(sectionLabel('PR.AC')).toBe('PR.AC');
});

test('Notes carry rights when set', () => {
  const ikt = readSource('sources/ch-ikt-ms');
  expect(toMaesterFramework(ikt, 'x').Notes).toBe(`Requirement ids of ${ikt.meta.name}. Full text: x ${ikt.meta.rights}`);
  expect(fw.Notes).not.toMatch(/Licensed/);
});

test('Section is the nearest group label and title', () => {
  const sec = (f: typeof fw, id: string): string | undefined => f.Requirements.find((r) => r.Id === id)?.Section;
  expect(sec(fw, 'art-3')).toBe(sec(fw, 'art-3.abs-1.lit-a'));
  expect(sec(fw, 'art-3')).toMatch(/^\d+(\.\d+)? \S/);
  const ikt = toMaesterFramework(readSource('sources/ch-ikt-ms'), 'x');
  expect(sec(ikt, 'PR.AC-1')).toBe('PR.AC Zugriffsmanagement und -steuerung (Access Control)');
});
