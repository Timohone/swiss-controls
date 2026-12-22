import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import type { ActMeta, Control, Group, ParsedAct } from './model.js';

export interface ChangeReport { added: string[]; removed: string[]; textChanged: string[]; newlyWithdrawn: string[] }

type TextMap = Record<string, { title?: string; text?: string }>;
interface CatControl { id: string; status: Control['status']; controls: CatControl[] }
interface CatGroup { id: string; groups: CatGroup[]; controls: CatControl[] }
interface Catalog { meta: ActMeta; groups: CatGroup[]; controls: CatControl[] }

const YAML_OPTS = { lineWidth: 0 };

function splitControl(c: Control, texts: TextMap): CatControl {
  if (c.title !== undefined || c.text !== undefined) {
    texts[c.id] = {};
    if (c.title !== undefined) texts[c.id].title = c.title;
    if (c.text !== undefined) texts[c.id].text = c.text;
  }
  return { id: c.id, status: c.status, controls: c.controls.map((x) => splitControl(x, texts)) };
}

function splitGroup(g: Group, texts: TextMap): CatGroup {
  texts[g.id] = { title: g.title };
  return { id: g.id, groups: g.groups.map((x) => splitGroup(x, texts)), controls: g.controls.map((x) => splitControl(x, texts)) };
}

function joinControl(c: CatControl, texts: TextMap): Control {
  const t = texts[c.id] ?? {};
  const out: Control = { id: c.id, status: c.status, controls: c.controls.map((x) => joinControl(x, texts)) };
  if (t.title !== undefined) out.title = t.title;
  if (t.text !== undefined) out.text = t.text;
  return out;
}

function joinGroup(g: CatGroup, texts: TextMap): Group {
  return { id: g.id, title: texts[g.id]?.title ?? '', groups: g.groups.map((x) => joinGroup(x, texts)), controls: g.controls.map((x) => joinControl(x, texts)) };
}

export function writeSource(dir: string, act: ParsedAct, lang: 'de' = 'de'): void {
  const texts: TextMap = {};
  const catalog: Catalog = {
    meta: { key: act.meta.key, name: act.meta.name, shortName: act.meta.shortName, version: act.meta.version,
      entryIntoForce: act.meta.entryIntoForce, sourceUrl: act.meta.sourceUrl, sr: act.meta.sr },
    groups: act.groups.map((g) => splitGroup(g, texts)),
    controls: act.controls.map((c) => splitControl(c, texts)),
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'catalog.yaml'), stringify(catalog, YAML_OPTS));
  writeFileSync(join(dir, `text.${lang}.yaml`), stringify(texts, YAML_OPTS));
}

export function readSource(dir: string, lang: 'de' = 'de'): ParsedAct {
  const catalog = parse(readFileSync(join(dir, 'catalog.yaml'), 'utf8')) as Catalog;
  const texts = (parse(readFileSync(join(dir, `text.${lang}.yaml`), 'utf8')) ?? {}) as TextMap;
  return {
    meta: catalog.meta,
    groups: catalog.groups.map((g) => joinGroup(g, texts)),
    controls: catalog.controls.map((c) => joinControl(c, texts)),
  };
}

// --- merge ---

function index(act: ParsedAct): Map<string, Control | Group> {
  const m = new Map<string, Control | Group>();
  const cs = (l: Control[]): void => l.forEach((c) => { m.set(c.id, c); cs(c.controls); });
  const gs = (l: Group[]): void => l.forEach((g) => { m.set(g.id, g); cs(g.controls); gs(g.groups); });
  cs(act.controls);
  gs(act.groups);
  return m;
}

const isControl = (n: Control | Group): n is Control => 'status' in n;

function withdraw(c: Control): Control {
  return { id: c.id, status: 'withdrawn', controls: c.controls.map(withdraw) };
}

// Keeps every previous sibling that vanished, placed right after the sibling that preceded it.
function mergeList<T extends { id: string }>(prev: T[], next: T[], keep: (p: T) => T): T[] {
  const nextIds = new Set(next.map((n) => n.id));
  const out = [...next];
  prev.forEach((p, i) => {
    if (nextIds.has(p.id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = out.findIndex((o) => o.id === prev[j].id);
      if (k >= 0) { at = k + 1; break; }
    }
    out.splice(at, 0, keep(p));
  });
  return out;
}

function mergeControls(prev: Control[], next: Control[]): Control[] {
  const merged = mergeList(prev, next, withdraw);
  const prevById = new Map(prev.map((p) => [p.id, p]));
  return merged.map((c) => {
    const p = prevById.get(c.id);
    const n = next.find((x) => x.id === c.id);
    return p && n ? { ...n, controls: mergeControls(p.controls, n.controls) } : c;
  });
}

function mergeGroups(prev: Group[], next: Group[]): Group[] {
  const merged = mergeList(prev, next, (g) => ({ ...g, groups: mergeGroups(g.groups, []), controls: mergeControls(g.controls, []) }));
  const prevById = new Map(prev.map((p) => [p.id, p]));
  return merged.map((g) => {
    const p = prevById.get(g.id);
    const n = next.find((x) => x.id === g.id);
    return p && n ? { ...n, groups: mergeGroups(p.groups, n.groups), controls: mergeControls(p.controls, n.controls) } : g;
  });
}

export function mergeReimport(previous: ParsedAct, next: ParsedAct): { act: ParsedAct; report: ChangeReport } {
  const prevIdx = index(previous);
  const nextIdx = index(next);
  const report: ChangeReport = { added: [], removed: [], textChanged: [], newlyWithdrawn: [] };

  for (const [id, n] of nextIdx) {
    const p = prevIdx.get(id);
    if (!p) { report.added.push(id); continue; }
    const changed = isControl(n) && isControl(p)
      ? n.title !== p.title || n.text !== p.text
      : !isControl(n) && !isControl(p) && n.title !== p.title;
    if (changed) report.textChanged.push(id);
    if (isControl(n) && isControl(p) && n.status === 'withdrawn' && p.status === 'active') report.newlyWithdrawn.push(id);
  }
  for (const [id, p] of prevIdx) {
    if (!nextIdx.has(id) && isControl(p) && p.status === 'active') report.removed.push(id);
  }

  const act: ParsedAct = {
    meta: next.meta,
    groups: mergeGroups(previous.groups, next.groups),
    controls: mergeControls(previous.controls, next.controls),
  };
  return { act, report };
}
