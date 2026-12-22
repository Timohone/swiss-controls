import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { extractPdf, type RawPdf } from '../../src/finma/extract.js';

let raw: RawPdf;
beforeAll(async () => {
  const buf = readFileSync(new URL('../fixtures/finma/finma-rs-2023-01-20221207.pdf', import.meta.url));
  raw = await extractPdf(new Uint8Array(buf));
});

test('one anchor per Rz', () => {
  expect(raw.anchors).toHaveLength(114);
  const perPage = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((p) => raw.anchors.filter((a) => a.page === p).length);
  expect(perPage).toEqual([7, 11, 6, 7, 13, 10, 10, 8, 10, 10, 9, 9, 4]);
});

test('lines carry text, height and bold', () => {
  expect(raw.lines.find((l) => l.page === 3 && l.text === 'I. Gegenstand und Geltungsbereich')).toMatchObject({ bold: true });
  expect(
    raw.lines.find((l) => l.page === 3 && l.text.startsWith('ätze zum einwandfreien Management'))!.superscripts.map((s) => s.text),
  ).toEqual(['1']);
  expect(raw.lines.some((l) => l.text === '3/16')).toBe(false);
});
