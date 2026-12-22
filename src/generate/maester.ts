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

// Section is the nearest group's title; ids of the standard itself (upper case, e.g. PR.AC) are prefixed because their titles carry no number.
function groupReqs(g: Group): Requirement[] {
  const Section = /^[A-Z]/.test(g.id) ? `${g.id} ${g.title}` : g.title;
  return [...g.groups.flatMap(groupReqs), ...g.controls.flatMap((c) => controlReqs(c, Section))];
}

export function toMaesterFramework(act: ParsedAct, oscalUrl: string): MaesterFramework {
  const { meta } = act;
  return {
    Framework: meta.key,
    Name: meta.shortName,
    Version: meta.version,
    Url: meta.sourceUrl,
    Notes: `Requirement ids of ${meta.name}. Full text: ${oscalUrl}`,
    Requirements: [...act.groups.flatMap(groupReqs), ...act.controls.flatMap((c) => controlReqs(c))],
  };
}
