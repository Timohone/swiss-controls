import type { Control, Group, ParsedAct } from '../model.js';

export interface MaesterFramework {
  Framework: string;
  Name: string;
  Version: string;
  Url: string;
  Notes: string;
  Requirements: { Id: string; Section?: string }[];
}

type Requirement = MaesterFramework['Requirements'][number];

function controlReqs(c: Control, Section?: string): Requirement[] {
  if (c.status === 'withdrawn') return [];
  return [{ Id: c.id, ...(Section && { Section }) }, ...c.controls.flatMap((x) => controlReqs(x, Section))];
}

// kap-2.abschn-1 -> 2.1 (Fedlex), kap-iv.b.a -> IV.B.a (FINMA), PR.AC stays.
export function sectionLabel(id: string): string {
  if (!id.startsWith('kap-')) return id;
  const [first, ...rest] = id.slice(4).split('.');
  if (/^\d/.test(first)) return [first, ...rest.map((s) => s.replace(/^abschn-/, ''))].join('.');
  return [first.toUpperCase(), ...rest.map((s, i) => (i === 0 ? s.toUpperCase() : s))].join('.');
}

// Section is the nearest group's label and title.
function groupReqs(g: Group): Requirement[] {
  const Section = `${sectionLabel(g.id)} ${g.title}`;
  return [...g.groups.flatMap(groupReqs), ...g.controls.flatMap((c) => controlReqs(c, Section))];
}

export function toMaesterFramework(act: ParsedAct, oscalUrl: string): MaesterFramework {
  const { meta } = act;
  return {
    Framework: meta.key,
    Name: meta.shortName,
    Version: meta.version,
    Url: meta.sourceUrl,
    Notes: `Requirement ids of ${meta.name}. Full text: ${oscalUrl}${meta.rights ? ` ${meta.rights}` : ''}`,
    Requirements: [...act.groups.flatMap(groupReqs), ...act.controls.flatMap((c) => controlReqs(c))],
  };
}
