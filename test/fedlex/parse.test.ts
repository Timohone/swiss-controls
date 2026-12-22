import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseAkn } from '../../src/fedlex/parse.js';
import type { Control, Group, ParsedAct } from '../../src/model.js';

const load = (f: string) => readFileSync(new URL(`../fixtures/fedlex/${f}`, import.meta.url), 'utf8');
const dsv = parseAkn(load('dsv-20251201.xml'), 'ch-dsv', '235.11');
const dsg = parseAkn(load('dsg-20250707.xml'), 'ch-dsg', '235.1');

function walkGroups(gs: Group[]): Control[] {
  return gs.flatMap((g) => [...g.controls, ...walkGroups(g.groups)]);
}
function flatten(act: ParsedAct): Control[] {
  const all = (cs: Control[]): Control[] => cs.flatMap((c) => [c, ...all(c.controls)]);
  return all([...act.controls, ...walkGroups(act.groups)]);
}
function find(act: ParsedAct, id: string): Control {
  const c = flatten(act).find((x) => x.id === id);
  if (!c) throw new Error(`not found: ${id}`);
  return c;
}
const countArticles = (act: ParsedAct) =>
  flatten(act).filter((c) => c.id.startsWith('art-') && !c.id.includes('.')).length;

describe('parseAkn', () => {
  test('meta', () => {
    expect(dsv.meta).toMatchObject({ key: 'ch-dsv', shortName: 'DSV', version: '2025-12-01', entryIntoForce: '2023-09-01',
      sourceUrl: 'https://fedlex.data.admin.ch/eli/cc/2022/568/20251201/de', sr: '235.11' });
    expect(dsv.meta.name).toBe('Verordnung vom 31. August 2022 über den Datenschutz (Datenschutzverordnung, DSV)');
  });
  test('article/paragraph/letter nesting with text', () => {
    const art3 = find(dsv, 'art-3');
    expect(art3.title).toBe('Technische und organisatorische Massnahmen');
    expect(find(dsv, 'art-3.abs-1').text).toBe('Um die Vertraulichkeit zu gewährleisten, müssen der Verantwortliche und der Auftragsbearbeiter geeignete Massnahmen treffen, damit:');
    expect(find(dsv, 'art-3.abs-1.lit-a').text).toBe('berechtigte Personen nur auf diejenigen Personendaten Zugriff haben, die sie zur Erfüllung ihrer Aufgaben benötigen (Zugriffskontrolle);');
  });
  test('footnotes never leak into title or text', () => {
    expect(find(dsv, 'art-41').title).toBe('Zusammenarbeit mit dem Bundesamt für Cybersicherheit');
    const all = flatten(dsv).map((c) => `${c.title ?? ''} ${c.text ?? ''}`).join('\n');
    expect(all).not.toMatch(/Fassung gemäss|Aufgehoben durch|AS \d{4}/);
  });
  test('repealed provision is withdrawn without text', () => {
    const p = find(dsv, 'art-41.abs-1');
    expect(p.status).toBe('withdrawn');
    expect(p.text).toBeUndefined();
  });
  test('nested numbered items and bis paragraphs', () => {
    expect(find(dsg, 'art-5.lit-c').text).toBe('besonders schützenswerte Personendaten:');
    expect(find(dsg, 'art-5.lit-c.ziff-1').text).toBe('Daten über religiöse, weltanschauliche, politische oder gewerkschaftliche Ansichten oder Tätigkeiten,');
    expect(find(dsv, 'art-4.abs-2bis')).toBeDefined();
  });
  test('letter-suffixed and single-paragraph articles', () => {
    expect(find(dsv, 'art-37a')).toBeDefined();
    expect(find(dsg, 'art-1').controls).toHaveLength(0);
    expect(find(dsg, 'art-1').text).toMatch(/^Dieses Gesetz/);
  });
  test('groups', () => {
    expect(dsv.groups.map((g) => g.id)).toEqual(['kap-1', 'kap-2', 'kap-3', 'kap-4', 'kap-5', 'kap-6', 'kap-7']);
    expect(dsv.groups[0].groups[0].id).toBe('kap-1.abschn-1');
  });
  test('counts and whitespace', () => {
    expect(countArticles(dsv)).toBe(48);
    expect(countArticles(dsg)).toBe(77);
    expect(flatten(dsv).every((c) => !c.text || (c.text === c.text.trim() && !/\s{2,}|\u00a0/.test(c.text)))).toBe(true);
  });

  test('adjacent paragraphs are separated by a space', () => {
    expect(find(dsg, 'art-74.abs-2').text).toBe('Der Bundesrat bestimmt das Inkrafttreten. Inkrafttreten: 1. September 2023');
    for (const act of [dsg, dsv]) {
      const glued = flatten(act).filter((c) => /[a-zäöü]\.[A-ZÄÖÜ]/.test(`${c.title ?? ''} ${c.text ?? ''}`));
      expect(glued.map((c) => c.id)).toEqual([]);
    }
  });
});

describe('repealed articles', () => {
  const act = (articles: string): string => `<akomaNtoso><act><meta><identification>
    <FRBRWork><FRBRname xml:lang="de" value="Testerlass" shortForm="TE"/></FRBRWork>
    <FRBRExpression><FRBRuri value="https://example.org/x"/><FRBRdate name="jolux:dateApplicability" date="2025-01-01"/><FRBRdate name="jolux:dateEntryInForce" date="2025-01-01"/></FRBRExpression>
    </identification></meta><body>${articles}</body></act></akomaNtoso>`;
  const note = '<authorialNote><p> Aufgehoben durch Ziff. I des BG vom 1. Jan. 2025.</p></authorialNote>';
  const xml = act(
    `<article eId="art_1"><num><b>Art. 1</b></num><heading>Titel${note}</heading><paragraph eId="art_1/para_1"><num>1</num><content><p>Text</p></content></paragraph></article>` +
      `<article eId="art_2"><num><b>Art. 2</b></num><heading>…</heading><paragraph eId="art_2/para_1"><content><p>…</p></content></paragraph></article>` +
      `<article eId="art_3"><num><b>Art. 3</b></num><heading>Alt</heading>` +
      `<paragraph eId="art_3/para_1"><num>1</num><content><p>…${note}</p></content></paragraph>` +
      `<paragraph eId="art_3/para_2"><num>2</num><content><p>…${note}</p></content></paragraph></article>` +
      `<article eId="art_4"><num><b>Art. 4</b></num><heading>Aktiv</heading><paragraph eId="art_4/para_1"><num>1</num><content><p>Text</p></content></paragraph></article>`,
  );
  const parsed = parseAkn(xml, 'ch-test', '1.1');

  test('heading note, ellipsis title and all-withdrawn paragraphs withdraw the article', () => {
    for (const id of ['art-1', 'art-2', 'art-3']) {
      const a = find(parsed, id);
      expect(a.status, id).toBe('withdrawn');
      expect(a.title, id).toBeUndefined();
      expect(a.text, id).toBeUndefined();
      expect(a.controls.every((c) => c.status === 'withdrawn' && c.text === undefined), id).toBe(true);
    }
  });

  test('an ordinary article stays active', () => {
    expect(find(parsed, 'art-4')).toMatchObject({ status: 'active', title: 'Aktiv' });
    expect(find(parsed, 'art-4.abs-1')).toMatchObject({ status: 'active', text: 'Text' });
  });
});
