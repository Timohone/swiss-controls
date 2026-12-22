import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { parseAkn } from '../src/fedlex/parse.js';
import type { Control, Group, ParsedAct } from '../src/model.js';
import { mergeReimport, readSource, writeSource } from '../src/sources.js';

const load = (f: string) => readFileSync(new URL(`fixtures/fedlex/${f}`, import.meta.url), 'utf8');
const dsv = parseAkn(load('dsv-20251201.xml'), 'ch-dsv', '235.11');
const dsg = parseAkn(load('dsg-20250707.xml'), 'ch-dsg', '235.1');

const clone = <T>(x: T): T => structuredClone(x);
function eachControl(act: ParsedAct, fn: (c: Control, siblings: Control[]) => void): void {
  const cs = (list: Control[]): void => list.forEach((c) => { fn(c, list); cs(c.controls); });
  const gs = (list: Group[]): void => list.forEach((g) => { cs(g.controls); gs(g.groups); });
  cs(act.controls);
  gs(act.groups);
}
function find(act: ParsedAct, id: string): Control {
  let hit: Control | undefined;
  eachControl(act, (c) => { if (c.id === id) hit = c; });
  if (!hit) throw new Error(`not found: ${id}`);
  return hit;
}
function withoutControl(act: ParsedAct, id: string): ParsedAct {
  const copy = clone(act);
  eachControl(copy, (c, siblings) => { if (c.id === id) siblings.splice(siblings.indexOf(c), 1); });
  return copy;
}
function withText(act: ParsedAct, id: string, text: string): ParsedAct {
  const copy = clone(act);
  find(copy, id).text = text;
  return copy;
}

let tmp: string;
beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'sc-')); });

describe('sources', () => {
  test('round trip is lossless', () => {
    writeSource(tmp, dsv);
    expect(readSource(tmp)).toEqual(dsv);
    const dir2 = mkdtempSync(join(tmpdir(), 'sc-'));
    writeSource(dir2, dsg);
    expect(readSource(dir2)).toEqual(dsg);
  });

  test('catalog.yaml holds no title or text', () => {
    writeSource(tmp, dsv);
    const y = readFileSync(join(tmp, 'catalog.yaml'), 'utf8');
    expect(y).not.toMatch(/title:|text:|Zugriffskontrolle/);
  });

  test('writing twice is byte-identical', () => {
    writeSource(tmp, dsv);
    const read = () => ['catalog.yaml', 'text.de.yaml'].map((f) => readFileSync(join(tmp, f), 'utf8'));
    const first = read();
    writeSource(tmp, readSource(tmp));
    expect(read()).toEqual(first);
  });
});

describe('mergeReimport', () => {
  test('ids that disappear are kept as withdrawn and reported', () => {
    const next = withoutControl(dsv, 'art-3.abs-1.lit-c');
    const { act, report } = mergeReimport(dsv, next);
    expect(find(act, 'art-3.abs-1.lit-c').status).toBe('withdrawn');
    expect(find(act, 'art-3.abs-1.lit-c').text).toBeUndefined();
    expect(report.removed).toEqual(['art-3.abs-1.lit-c']);
    const ids = find(act, 'art-3.abs-1').controls.map((c) => c.id);
    expect(ids).toEqual(find(dsv, 'art-3.abs-1').controls.map((c) => c.id));
  });

  test('text changes are reported', () => {
    const next = withText(dsv, 'art-3.abs-1.lit-a', 'geändert');
    const { act, report } = mergeReimport(dsv, next);
    expect(report.textChanged).toEqual(['art-3.abs-1.lit-a']);
    expect(find(act, 'art-3.abs-1.lit-a').text).toBe('geändert');
  });

  test('added and newly withdrawn are reported', () => {
    const next = clone(dsv);
    find(next, 'art-3.abs-1.lit-a').status = 'withdrawn';
    next.controls.push({ id: 'art-999', status: 'active', controls: [] });
    const { report } = mergeReimport(dsv, next);
    expect(report.added).toEqual(['art-999']);
    expect(report.newlyWithdrawn).toEqual(['art-3.abs-1.lit-a']);
  });
});
