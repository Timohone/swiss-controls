import { v5 as uuidv5 } from 'uuid';
import type { Control, Group, ParsedAct } from '../model.js';

const NAMESPACE = 'c33cfc4c-9626-4907-85de-db65986dceb5';
const OSCAL_VERSION = '1.2.3';

function labelFor(id: string): string {
  const seg = id.split('.').pop() ?? id;
  const m = /^([a-z]+)-(.+)$/.exec(seg);
  if (!m) return id;
  const prefix = { art: 'Art.', abs: 'Abs.', lit: 'lit.', ziff: 'Ziff.', rz: 'Rz' }[m[1]];
  return prefix ? `${prefix} ${m[2]}` : id;
}

function control(c: Control): object {
  const out: Record<string, unknown> = { id: c.id, title: c.title ?? labelFor(c.id) };
  if (c.status === 'withdrawn') out.props = [{ name: 'status', value: 'withdrawn' }];
  else {
    const parts: object[] = [];
    if (c.text !== undefined) parts.push({ id: `${c.id}_smt`, name: 'statement', prose: c.text });
    for (const note of c.notes ?? []) parts.push({ id: `${c.id}_fn-${note.n}`, name: 'guidance', prose: note.text });
    if (parts.length) out.parts = parts;
  }
  if (c.controls.length) out.controls = c.controls.map(control);
  return out;
}

function group(g: Group): object {
  const out: Record<string, unknown> = { id: g.id, title: g.title };
  const parts: object[] = [];
  if (g.text !== undefined) parts.push({ id: `${g.id}_ovw`, name: 'overview', prose: g.text });
  if (g.refs?.length) {
    parts.push({
      id: `${g.id}_refs`, name: 'references',
      parts: g.refs.map((r, i) => ({ id: `${g.id}_ref-${i + 1}`, name: 'reference', title: r.standard, prose: r.text })),
    });
  }
  if (parts.length) out.parts = parts;
  if (g.groups.length) out.groups = g.groups.map(group);
  if (g.controls.length) out.controls = g.controls.map(control);
  return out;
}

export function toOscal(act: ParsedAct): object {
  const { meta } = act;
  const catalog: Record<string, unknown> = {
    uuid: uuidv5(`catalog:${meta.key}:${meta.version}`, NAMESPACE),
    metadata: {
      title: meta.name,
      'last-modified': `${meta.version}T00:00:00Z`,
      version: meta.version,
      'oscal-version': OSCAL_VERSION,
      remarks: `${meta.rights ?? 'Official text: not protected by copyright under Art. 5 URG.'} Source: ${meta.sourceUrl}. Structure, identifiers and annotations: CC BY 4.0.`,
    },
  };
  if (act.groups.length) catalog.groups = act.groups.map(group);
  if (act.controls.length) catalog.controls = act.controls.map(control);
  catalog['back-matter'] = {
    resources: [{ uuid: uuidv5(`source:${meta.key}:${meta.version}`, NAMESPACE), title: meta.name, rlinks: [{ href: meta.sourceUrl }] }],
  };
  return { catalog };
}
