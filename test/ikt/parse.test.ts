import { readFileSync } from 'node:fs';
import { beforeAll, expect, test } from 'vitest';
import { extractPdf } from '../../src/finma/extract.js';
import { parseIkt } from '../../src/ikt/parse.js';
import type { ActMeta, Group, ParsedAct } from '../../src/model.js';

const META: ActMeta = {
  key: 'ch-ikt-ms',
  name: 'Minimalstandard zur Verbesserung der IKT-Resilienz',
  shortName: 'IKT-Minimalstandard',
  version: '2023-05-15',
  sourceUrl: 'https://www.bacs.admin.ch/dam/de/sd-web/dJRSfIeFXoTP/ikt-minimalstandard-2023-de.pdf',
  rights:
    'Text: Bundesamt für wirtschaftliche Landesversorgung BWL; «Minimalstandard zur Verbesserung der IKT-Resilienz», Bern, 2018, Revision Mai 2023, NIST SP 800-53 Rev. 5 und ISO 27001:2022. Licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: converted to OSCAL, line breaks and hyphenation removed, only Part 2 included. No endorsement by BWL or BACS is implied.',
};

const COUNTS: Record<string, number> = {
  'ID.AM': 6, 'ID.BE': 5, 'ID.GV': 4, 'ID.RA': 6, 'ID.RM': 3, 'ID.SC': 5,
  'PR.AC': 7, 'PR.AT': 5, 'PR.DS': 8, 'PR.IP': 12, 'PR.MA': 2, 'PR.PT': 5,
  'DE.AE': 5, 'DE.CM': 8, 'DE.DP': 5,
  'RS.RP': 1, 'RS.CO': 5, 'RS.AN': 5, 'RS.MI': 3, 'RS.IM': 2,
  'RC.RP': 1, 'RC.IM': 2, 'RC.CO': 3,
};

const categories = (act: ParsedAct): Group[] => act.groups.flatMap((g) => g.groups);
const group = (act: ParsedAct, id: string): Group => {
  const g = [...act.groups, ...categories(act)].find((x) => x.id === id);
  if (!g) throw new Error(`group not found: ${id}`);
  return g;
};
const counts = (act: ParsedAct): Record<string, number> => Object.fromEntries(categories(act).map((g) => [g.id, g.controls.length]));
const ids = (act: ParsedAct, cat: string): string[] => group(act, cat).controls.map((c) => c.id);
const text = (act: ParsedAct, id: string): string | undefined => categories(act).flatMap((g) => g.controls).find((c) => c.id === id)?.text;
const ref = (act: ParsedAct, cat: string, standard: string): string | undefined => group(act, cat).refs?.find((r) => r.standard === standard)?.text;
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

let act: ParsedAct;
beforeAll(async () => {
  const buf = readFileSync(new URL('../fixtures/ikt/ikt-minimalstandard-2023-de.pdf', import.meta.url));
  act = parseIkt(await extractPdf(new Uint8Array(buf)), META);
});

test('meta passed through, no top-level controls', () => {
  expect(act.meta).toEqual(META);
  expect(act.controls).toEqual([]);
});

test('5 functions, 23 categories, 108 tasks in order', () => {
  expect(act.groups.map((g) => g.id)).toEqual(['ID', 'PR', 'DE', 'RS', 'RC']);
  expect(act.groups.every((g) => g.controls.length === 0)).toBe(true);
  expect(counts(act)).toEqual(COUNTS);
  expect(Object.keys(counts(act))).toEqual(Object.keys(COUNTS));
  for (const [cat, n] of Object.entries(counts(act))) expect(ids(act, cat)).toEqual(range(1, n).map((i) => `${cat}-${i}`));
  const tasks = categories(act).flatMap((g) => g.controls);
  expect(tasks).toHaveLength(108);
  expect(tasks.every((c) => c.status === 'active' && c.title === undefined && c.text && c.controls.length === 0)).toBe(true);
});

test('titles', () => {
  expect(group(act, 'ID').title).toBe('Identifizieren (Identify)');
  expect(group(act, 'PR.AC').title).toBe('Zugriffsmanagement und -steuerung (Access Control)');
  expect(group(act, 'PR.IP').title).toBe('Informationsschutzrichtlinien (Information Protection Processes and Procedures)');
  expect(group(act, 'DE.CM').title).toBe('Überwachung (Security Continous Monitoring)');
  expect(group(act, 'RC.CO').title).toBe('Kommunikation (Communications)');
});

test('task texts verbatim', () => {
  expect(text(act, 'ID.AM-1')).toBe('Erarbeiten Sie einen Inventarisierungsprozess, welcher sicherstellt, dass zu jedem Zeitpunkt ein vollständiges Inventar Ihrer IKT-Betriebsmittel (Assets) vorhanden ist.');
  expect(text(act, 'ID.AM-6')).toBe('Cybersecurity-Rollen und -Verantwortlich-keiten für die gesamte Belegschaft und externe Stakeholder (z. B. Lieferanten, Kunden, Partner) sind festgelegt.');
  expect(text(act, 'ID.BE-1')).toBe('Die Rolle ihres Unternehmens innerhalb der (kritischen) Versorgungskette ist identifiziert, dokumentiert und kommuniziert.');
  expect(text(act, 'PR.IP-11')).toBe('Etablieren Sie Aspekte der Cybersecurity bereits in den Personalrekrutierungsprozess (z.B. durch die Etablierung von Background-Checks/Personensicherheitsprüfungen).');
  expect(text(act, 'DE.CM-1')).toMatch(/^Etablieren Sie ein kontinuierliches Netzwerkmonitoring, um potentielle Cybersecurity-Vorfälle/);
  expect(text(act, 'PR.AC-7')).toContain('Mehr-Faktor-Authentifizierung) erfolgt entsprechend dem Risiko der Transaktion (z. B. Sicherheits- und Datenschutzrisiken');
});

test('category description and references', () => {
  expect(group(act, 'ID.AM').text).toBe('Die Daten, Personen, Geräte, Systeme und Anlagen einer Organisation sind identifiziert, katalogisiert und bewertet. Die Bewertung soll ihrer Kritikalität hinsichtlich der zu erfüllenden Geschäftsprozesse sowie der Risikostrategie der Organisation entsprechen.');
  expect(group(act, 'ID.AM').refs).toEqual([
    { standard: 'CCS CSC 1', text: '1, 2' },
    { standard: 'COBIT 5', text: 'BAI09.01, BAI09.02, BAI09.05, DSS05.02, APO02.02, APO03.03, APO03.04, PO01.02, DSS06.03' },
    { standard: 'ISA 62443-3:2013', text: 'SR 7.8' },
    { standard: 'ISO 27001:2022', text: 'A.5.2, A.5.3, A.5.9, A.7.9, A.5.12, A.5.14 A.5.32, Clause 7.1, Clause 7.2' },
    { standard: 'NIST-SP-800-53 Rev. 5', text: 'AC-4, CA-3, CA-9, PL-8, CM-8, AC-20, SA-9, CP-2, RA-2, SA-20, PS-7, PM-2, PM-5, PM-29, SA-17, SC-6, RA-9' },
    { standard: 'BSI 100-2', text: 'M 2.225, M 2.393, B 2.10, M 2.193' },
  ]);
  expect(ref(act, 'PR.AC', 'NIST-SP-800-53 Rev. 5')).toMatch(/PE-9, SC-7, SC-10, SC-20, PS-3$/);
  expect(group(act, 'PR.IP').refs!.length).toBeGreaterThan(0);
  expect(group(act, 'RC.CO').refs!.map((r) => r.standard)).not.toContain('ISA 62443-3:2013');
  expect(categories(act).every((g) => g.text && g.refs?.length && g.refs.every((r) => r.standard && r.text))).toBe(true);
});

test('no headers, captions or functions as text', () => {
  const all = JSON.stringify(act.groups);
  expect(all).not.toMatch(/Tabelle \d+|IKT Minimalstandard 2023|Bezeichnung  Aufgabe|Standard  Referenz/);
  expect(all).not.toMatch(/ [.,;:)]/);
  // suspended hyphens like "Sicherheits- und" are original text
  expect(all).not.toMatch(/[a-zäöü]- (?!(und|oder|bzw\.|sowie|bis) )[a-zäöü]/);
});

test('rejects a task table that is not numbered 1..n', async () => {
  const buf = readFileSync(new URL('../fixtures/ikt/ikt-minimalstandard-2023-de.pdf', import.meta.url));
  const raw = await extractPdf(new Uint8Array(buf));
  const rename = (t: string): string => t.replace('PR.AC-3', 'PR.AC-4');
  const lines = raw.lines.map((l) => (l.text.startsWith('PR.AC-3') ? { ...l, text: rename(l.text), items: l.items.map((i) => ({ ...i, text: rename(i.text) })) } : l));
  expect(() => parseIkt({ ...raw, lines }, META)).toThrow(/tasks of PR\.AC are not numbered 1\.\.n/);
});
