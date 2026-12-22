import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { pickLatestXml } from '../../src/fedlex/latest.js';

const csv = readFileSync(new URL('../fixtures/fedlex/sparql-dsv.csv', import.meta.url), 'utf8');

test('picks newest version not in the future', () => {
  expect(pickLatestXml(csv, '2026-12-22')).toBe('https://fedlex.data.admin.ch/filestore/fedlex.data.admin.ch/eli/cc/2022/568/20251201/de/xml/fedlex-data-admin-ch-eli-cc-2022-568-20251201-de-xml-2.xml');
  expect(pickLatestXml(csv, '2025-06-30')).toMatch(/20250401/);
});

test('highest file number wins for the same version date', () => {
  const u = (n: number) => `https://x/eli/cc/1/20250101/de/xml/f-xml-${n}.xml`;
  const two = `"expr","file"\n"e","${u(2)}"\n"e","${u(10)}"\n`;
  expect(pickLatestXml(two, '2026-01-01')).toBe(u(10));
});

test('throws when no version is in force', () => {
  expect(() => pickLatestXml(csv, '2020-01-01')).toThrow();
});
