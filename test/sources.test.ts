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
function withNotes(act: ParsedAct, id: string, notes: { n: string; text: string }[]): ParsedAct {
  const copy = clone(act);
  find(copy, id).notes = notes;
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

  test('a moved article exists once, active, at its new place', () => {
    const next = clone(dsv);
    const parent = (function hit(gs: Group[]): Group | undefined {
      for (const g of gs) {
        if (g.controls.some((c) => c.id === 'art-3')) return g;
        const h = hit(g.groups);
        if (h) return h;
      }
    })(next.groups)!;
    const art = parent.controls.splice(parent.controls.findIndex((c) => c.id === 'art-3'), 1)[0];
    parent.groups.push({ id: 'abschn-new', title: 'Neu', groups: [], controls: [art] });
    const { act, report } = mergeReimport(dsv, next);
    const all: string[] = [];
    eachControl(act, (c) => all.push(c.id));
    expect(all.filter((id) => id === 'art-3')).toHaveLength(1);
    expect(find(act, 'art-3').status).toBe('active');
    expect(find(act, 'art-3.abs-1').status).toBe('active');
    expect(act).toEqual(next);
    expect(report.moved).toEqual(['art-3']);
    expect(report.removed).toEqual([]);
  });

  test('merging an act with itself changes nothing', () => {
    const { act, report } = mergeReimport(dsv, clone(dsv));
    expect(act).toEqual(dsv);
    expect(report).toEqual({ added: [], removed: [], textChanged: [], newlyWithdrawn: [], moved: [] });
  });

  test('notes round trip and stay out of catalog.yaml', () => {
    const act = withNotes(dsv, 'art-3', [{ n: '1', text: 'Fussnote eins' }]);
    writeSource(tmp, act);
    expect(readSource(tmp)).toEqual(act);
    expect(readFileSync(join(tmp, 'catalog.yaml'), 'utf8')).not.toMatch(/notes|Fussnote/);
  });

  test('changed notes are reported', () => {
    const a = withNotes(dsv, 'art-3', [{ n: '1', text: 'alt' }]);
    const b = withNotes(dsv, 'art-3', [{ n: '1', text: 'neu' }]);
    expect(mergeReimport(a, b).report.textChanged).toEqual(['art-3']);
  });

  test('group text and refs round trip, stay out of catalog.yaml', () => {
    const act = clone(dsv);
    act.groups[0]!.text = 'Beschreibung';
    act.groups[0]!.refs = [{ standard: 'ISO 27001:2022', text: 'A.5.2' }];
    writeSource(tmp, act);
    expect(readSource(tmp)).toEqual(act);
    expect(readFileSync(join(tmp, 'catalog.yaml'), 'utf8')).not.toMatch(/Beschreibung|A\.5\.2/);
  });

  test('changed group refs are reported', () => {
    const a = clone(dsv);
    const b = clone(dsv);
    a.groups[0]!.refs = [{ standard: 'X', text: '1' }];
    b.groups[0]!.refs = [{ standard: 'X', text: '2' }];
    expect(mergeReimport(a, b).report.textChanged).toEqual([a.groups[0]!.id]);
  });

  test('act without entryIntoForce and with rights round trips', () => {
    const act = clone(dsv);
    delete act.meta.entryIntoForce;
    act.meta.rights = 'Text: X. Licensed under CC BY 4.0.';
    writeSource(tmp, act);
    expect(readSource(tmp)).toEqual(act);
  });

  test('act without sr round trips', () => {
    const act = clone(dsv);
    delete act.meta.sr;
    writeSource(tmp, act);
    expect(readSource(tmp)).toEqual(act);
    expect(readFileSync(join(tmp, 'catalog.yaml'), 'utf8')).not.toMatch(/sr:/);
  });
});
