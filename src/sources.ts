import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import type { ActMeta, Control, Group, Note, ParsedAct, Reference } from './model.js';

export interface ChangeReport { added: string[]; removed: string[]; textChanged: string[]; newlyWithdrawn: string[]; moved: string[] }

type TextMap = Record<string, { title?: string; text?: string; notes?: Note[]; refs?: Reference[] }>;
interface CatControl { id: string; status: Control['status']; controls: CatControl[] }
interface CatGroup { id: string; groups: CatGroup[]; controls: CatControl[] }
interface Catalog { meta: ActMeta; groups: CatGroup[]; controls: CatControl[] }

const YAML_OPTS = { lineWidth: 0 };

function splitControl(c: Control, texts: TextMap): CatControl {
  if (c.title !== undefined || c.text !== undefined || c.notes?.length) {
    texts[c.id] = {};
    if (c.title !== undefined) texts[c.id].title = c.title;
    if (c.text !== undefined) texts[c.id].text = c.text;
    if (c.notes?.length) texts[c.id].notes = c.notes;
  }
  return { id: c.id, status: c.status, controls: c.controls.map((x) => splitControl(x, texts)) };
}

function splitGroup(g: Group, texts: TextMap): CatGroup {
  texts[g.id] = { title: g.title };
  if (g.text !== undefined) texts[g.id].text = g.text;
  if (g.refs?.length) texts[g.id].refs = g.refs;
  return { id: g.id, groups: g.groups.map((x) => splitGroup(x, texts)), controls: g.controls.map((x) => splitControl(x, texts)) };
}

function joinControl(c: CatControl, texts: TextMap): Control {
  const t = texts[c.id] ?? {};
  const out: Control = { id: c.id, status: c.status, controls: c.controls.map((x) => joinControl(x, texts)) };
  if (t.title !== undefined) out.title = t.title;
  if (t.text !== undefined) out.text = t.text;
  if (t.notes) out.notes = t.notes;
  return out;
}

function joinGroup(g: CatGroup, texts: TextMap): Group {
  const t = texts[g.id];
  const out: Group = { id: g.id, title: t?.title ?? '', groups: g.groups.map((x) => joinGroup(x, texts)), controls: g.controls.map((x) => joinControl(x, texts)) };
  if (t?.text !== undefined) out.text = t.text;
  if (t?.refs) out.refs = t.refs;
  return out;
}

export function writeSource(dir: string, act: ParsedAct, lang: 'de' = 'de'): void {
  const texts: TextMap = {};
  const catalog: Catalog = {
    meta: { key: act.meta.key, name: act.meta.name, shortName: act.meta.shortName, version: act.meta.version,
      ...(act.meta.entryIntoForce !== undefined && { entryIntoForce: act.meta.entryIntoForce }), sourceUrl: act.meta.sourceUrl,
      ...(act.meta.sr !== undefined && { sr: act.meta.sr }), ...(act.meta.rights !== undefined && { rights: act.meta.rights }) },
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

function parents(act: ParsedAct): Map<string, string> {
  const m = new Map<string, string>();
  const cs = (l: Control[], parent: string): void => l.forEach((c) => { m.set(c.id, parent); cs(c.controls, c.id); });
  const gs = (l: Group[], parent: string): void => l.forEach((g) => { m.set(g.id, parent); cs(g.controls, g.id); gs(g.groups, g.id); });
  cs(act.controls, '');
  gs(act.groups, '');
  return m;
}

// Ids present anywhere in the new act are never withdrawn or kept in their old place.
interface Ctx { prev: Map<string, Control | Group>; next: Map<string, Control | Group> }

function withdraw(c: Control, ctx: Ctx): Control {
  return { id: c.id, status: 'withdrawn', controls: c.controls.filter((x) => !ctx.next.has(x.id)).map((x) => withdraw(x, ctx)) };
}

// Keeps every previous sibling that vanished, placed right after the sibling that preceded it.
function mergeList<T extends { id: string }>(prev: T[], next: T[], ctx: Ctx, keep: (p: T) => T): T[] {
  const out = [...next];
  prev.forEach((p, i) => {
    if (ctx.next.has(p.id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const k = out.findIndex((o) => o.id === prev[j].id);
      if (k >= 0) { at = k + 1; break; }
    }
    out.splice(at, 0, keep(p));
  });
  return out;
}

function mergeControls(prev: Control[], next: Control[], ctx: Ctx): Control[] {
  const merged = mergeList(prev, next, ctx, (c) => withdraw(c, ctx));
  return merged.map((c) => {
    const p = ctx.prev.get(c.id);
    const n = next.find((x) => x.id === c.id);
    return p && n && isControl(p) ? { ...n, controls: mergeControls(p.controls, n.controls, ctx) } : c;
  });
}

function mergeGroups(prev: Group[], next: Group[], ctx: Ctx): Group[] {
  const merged = mergeList(prev, next, ctx, (g) => ({ ...g, groups: mergeGroups(g.groups, [], ctx), controls: mergeControls(g.controls, [], ctx) }));
  return merged.map((g) => {
    const p = ctx.prev.get(g.id);
    const n = next.find((x) => x.id === g.id);
    return p && n && !isControl(p) ? { ...n, groups: mergeGroups(p.groups, n.groups, ctx), controls: mergeControls(p.controls, n.controls, ctx) } : g;
  });
}

export function mergeReimport(previous: ParsedAct, next: ParsedAct): { act: ParsedAct; report: ChangeReport } {
  const prevIdx = index(previous);
  const nextIdx = index(next);
  const prevParent = parents(previous);
  const nextParent = parents(next);
  const ctx: Ctx = { prev: prevIdx, next: nextIdx };
  const report: ChangeReport = { added: [], removed: [], textChanged: [], newlyWithdrawn: [], moved: [] };

  for (const [id, n] of nextIdx) {
    const p = prevIdx.get(id);
    if (!p) { report.added.push(id); continue; }
    if (prevParent.get(id) !== nextParent.get(id)) report.moved.push(id);
    const changed = isControl(n) && isControl(p)
      ? n.title !== p.title || n.text !== p.text || JSON.stringify(n.notes ?? []) !== JSON.stringify(p.notes ?? [])
      : !isControl(n) && !isControl(p) && (n.title !== p.title || n.text !== p.text || JSON.stringify(n.refs ?? []) !== JSON.stringify(p.refs ?? []));
    if (changed) report.textChanged.push(id);
    if (isControl(n) && isControl(p) && n.status === 'withdrawn' && p.status === 'active') report.newlyWithdrawn.push(id);
  }
  for (const [id, p] of prevIdx) {
    if (!nextIdx.has(id) && isControl(p) && p.status === 'active') report.removed.push(id);
  }

  const act: ParsedAct = {
    meta: next.meta,
    groups: mergeGroups(previous.groups, next.groups, ctx),
    controls: mergeControls(previous.controls, next.controls, ctx),
  };
  return { act, report };
}
