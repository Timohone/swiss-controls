import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { extractPdf } from '../../src/finma/extract.js';
import { joinLines, parseFinma } from '../../src/finma/parse.js';
import type { ActMeta, Control, Group, ParsedAct } from '../../src/model.js';

const META: ActMeta = {
  key: 'ch-finma-rs-2023-1',
  name: 'FINMA-Rundschreiben 2023/1 „Operationelle Risiken und Resilienz – Banken“',
  shortName: 'FINMA-RS 23/1',
  version: '2022-12-07',
  entryIntoForce: '2024-01-01',
  sourceUrl: 'https://www.finma.ch/de/~/media/finma/dokumente/dokumentencenter/myfinma/rundschreiben/finma-rs-2023-01-20221207.pdf',
};

const TOC: { id: string; title: string; from: number; to: number }[] = [
  { id: 'kap-i', title: 'Gegenstand und Geltungsbereich', from: 1, to: 2 },
  { id: 'kap-ii', title: 'Begriffe', from: 3, to: 18 },
  { id: 'kap-iii', title: 'Proportionalitätsprinzip', from: 19, to: 21 },
  { id: 'kap-iv', title: 'Management der operationellen Risiken', from: 22, to: 100 },
  { id: 'kap-iv.a', title: 'Übergreifendes Management der operationellen Risiken', from: 22, to: 46 },
  { id: 'kap-iv.b', title: 'Management der IKT-Risiken', from: 47, to: 60 },
  { id: 'kap-iv.b.a', title: 'IKT-Strategie und Governance', from: 47, to: 49 },
  { id: 'kap-iv.b.b', title: 'Änderungsmanagement (Change Management)', from: 50, to: 52 },
  { id: 'kap-iv.b.c', title: 'IKT-Betrieb (Run, Maintenance)', from: 53, to: 57 },
  { id: 'kap-iv.b.d', title: 'Vorfallmanagement (Incident Management)', from: 58, to: 60 },
  { id: 'kap-iv.c', title: 'Management der Cyber-Risiken', from: 61, to: 70 },
  { id: 'kap-iv.d', title: 'Management der Risiken kritischer Daten', from: 71, to: 82 },
  { id: 'kap-iv.e', title: 'Business Continuity Management (BCM)', from: 83, to: 96 },
  { id: 'kap-iv.f', title: 'Management der Risiken aus dem grenzüberschreitenden Dienstleistungsgeschäft', from: 97, to: 100 },
  { id: 'kap-v', title: 'Sicherstellung der operationellen Resilienz', from: 101, to: 111 },
  { id: 'kap-vi', title: 'Weiterführung von kritischen Dienstleistungen bei der Abwicklung und Sanierung von systemrelevanten Banken', from: 112, to: 112 },
  { id: 'kap-vii', title: 'Übergangsbestimmungen', from: 113, to: 114 },
  { id: 'kap-vii.a', title: 'Betreffend die Sicherstellung der operationellen Resilienz', from: 113, to: 113 },
  { id: 'kap-vii.b', title: 'Betreffend die Eigenmittelanforderungen für operationelle Risiken', from: 114, to: 114 },
];

const groupControls = (g: Group): Control[] => [...g.controls, ...g.groups.flatMap(groupControls)];
const allControls = (act: ParsedAct): Control[] => [...act.controls, ...act.groups.flatMap(groupControls)];
const allGroups = (gs: Group[]): Group[] => gs.flatMap((g) => [g, ...allGroups(g.groups)]);
const findGroup = (act: ParsedAct, id: string): Group => {
  const g = allGroups(act.groups).find((x) => x.id === id);
  if (!g) throw new Error(`group not found: ${id}`);
  return g;
};
const find = (act: ParsedAct, id: string): Control => {
  const c = allControls(act).find((x) => x.id === id);
  if (!c) throw new Error(`not found: ${id}`);
  return c;
};
const directAndNestedRz = (act: ParsedAct, id: string): string[] => groupControls(findGroup(act, id)).map((c) => c.id);
const range = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => `rz-${from + i}`);

let act: ParsedAct;
beforeAll(async () => {
  const buf = readFileSync(new URL('../fixtures/finma/finma-rs-2023-01-20221207.pdf', import.meta.url));
  act = parseFinma(await extractPdf(new Uint8Array(buf)), META);
});

test('meta passed through', () => {
  expect(act.meta).toEqual(META);
});

test('114 controls rz-1..rz-114 in order', () => {
  expect(allControls(act).map((c) => c.id)).toEqual(range(1, 114));
  expect(allControls(act).every((c) => c.status === 'active' && c.title === undefined && c.controls.length === 0)).toBe(true);
});

test('groups match the table of contents', () => {
  expect(allGroups(act.groups).map((g) => g.id)).toEqual(TOC.map((g) => g.id));
  for (const g of TOC) {
    expect(findGroup(act, g.id).title).toBe(g.title);
    expect(directAndNestedRz(act, g.id)).toEqual(range(g.from, g.to));
  }
});

test('text without footnote markers, hyphenation resolved', () => {
  const t = find(act, 'rz-1').text!;
  expect(t.startsWith('Dieses Rundschreiben bezieht sich auf die Vorschriften über die Funktionentrennung,')).toBe(true);
  expect(t).toContain('Basler Grundsätze zum einwandfreien Management der operationellen Risiken und der operationellen Resilienz.');
  expect(find(act, 'rz-2').text).toContain('Bankengesetz (BankG; SR 952.0)');
  expect(find(act, 'rz-4').text).toBe(
    'Inhärente Risiken sind operationelle Risiken, denen das Institut durch seine Produkte, Aktivitäten, Prozesse und Systeme ausgesetzt ist, ohne Berücksichtigung von Kontroll- und Minderungsmassnahmen.',
  );
});

test('footnotes attached to their Rz', () => {
  expect(find(act, 'rz-1').notes!.map((n) => n.n)).toEqual(['1', '2']);
  expect(find(act, 'rz-1').notes![1]!.text).toBe('BCBS Principles for Operational Resilience (31 March 2021)');
  expect(find(act, 'rz-3').notes![0]).toMatchObject({ n: '3', text: expect.stringMatching(/^Bspw\. negative Auswirkungen auf die Reputation/) });
  const notes = allControls(act).flatMap((c) => c.notes ?? []);
  expect(notes.map((n) => n.n)).toEqual(Array.from({ length: 27 }, (_, i) => String(i + 1)));
  expect(find(act, 'rz-69').notes!.map((n) => n.n)).toEqual(['15', '16']);
  expect(find(act, 'rz-69').notes![0]!.text).toBe(
    'Analyse zur Identifikation von derzeit bestehenden Software-Schwachstellen und Sicherheitslücken in der IT-Infrastruktur gegenüber Cyber-Attacken',
  );
});

test('page break continues the previous Rz', () => {
  expect(find(act, 'rz-7').text).toContain('Jeder dieser drei Aspekte kann ausschlaggebend dafür sein, dass Daten als kritisch klassifiziert werden.');
});

test('no page footers, bullets on own lines', () => {
  const all = allControls(act).map((c) => c.text ?? '').join('\n');
  expect(all).not.toMatch(/\d+\/16/);
  expect(all).toMatch(/\n• /);
  expect(all).not.toMatch(/[^\n]•/);
  expect(all).not.toMatch(/\s{2,}| \n/);
  expect(all).not.toMatch(/ [.,;:)]/);
  expect(all).not.toMatch(/Anhang 1|Erläuternde Graphik/);
});

test('throws when the PDF has no margin-number anchors', () => {
  expect(() => parseFinma({ lines: [], anchors: [] } as any, META)).toThrow(/no margin-number anchors/);
});

test('hyphen before digit joins without space', () => {
  expect(joinLines(['PE-9, SC-7, SC-', '10, SC-20, PS-3'])).toBe('PE-9, SC-7, SC-10, SC-20, PS-3');
});
