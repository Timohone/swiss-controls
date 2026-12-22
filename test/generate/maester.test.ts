import { expect, test } from 'vitest';
import { toMaesterFramework } from '../../src/generate/maester.js';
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

// Rule: Section = title of the nearest enclosing group; nested controls inherit their article's group.
// Ids of the standard itself (upper case) are prefixed to the title, because IKT titles carry no number.
test('Section is the nearest group title', () => {
  const sec = (f: typeof fw, id: string): string | undefined => f.Requirements.find((r) => r.Id === id)?.Section;
  expect(sec(fw, 'art-3')).toBe(sec(fw, 'art-3.abs-1.lit-a'));
  expect(sec(fw, 'art-3')).toMatch(/\S/);
  const ikt = toMaesterFramework(readSource('sources/ch-ikt-ms'), 'x');
  expect(sec(ikt, 'PR.AC-1')).toBe('PR.AC Zugriffsmanagement und -steuerung (Access Control)');
});
