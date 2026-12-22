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

test('footnote blocks stay lines, numbers merged into the text', () => {
  const small = raw.lines.filter((l) => l.page === 3 && l.height < 9);
  const starts = small.filter((l) => /^\d+ /.test(l.text));
  expect(starts.map((l) => l.text.split(' ')[0])).toEqual(['1', '2', '3']);
  expect(starts[0]!.text).toBe('1 BCBS Revisions to the Principles for the Sound Management of Operational Risk (31 March 2021)');
  expect(small).toHaveLength(5);
  expect(small.every((l) => l.superscripts.length === 0)).toBe(true);
});

test('body superscript numbers match footnote line numbers', () => {
  const sups = new Set(raw.lines.flatMap((l) => l.superscripts.map((s) => Number(s.text))));
  const notes = new Set(raw.lines.filter((l) => l.height < 9 && /^\d+ /.test(l.text)).map((l) => Number(l.text.split(' ')[0])));
  const all = Array.from({ length: 27 }, (_, i) => i + 1);
  expect([...sups].sort((a, b) => a - b)).toEqual(all);
  expect([...notes].sort((a, b) => a - b)).toEqual(all);
});

test('lines keep their items', () => {
  for (const l of raw.lines) {
    expect(l.items.length).toBeGreaterThanOrEqual(1);
    expect(l.items.map((i) => i.text).join('').replace(/\s/g, '')).toBe(l.text.replace(/\s/g, ''));
  }
});
