import type { Control, Group, ParsedAct } from '../model.js';

export interface MaesterFramework {
  Framework: string;
  Name: string;
  Version: string;
  Url: string;
  Notes: string;
  Requirements: { Id: string }[];
}

function controlIds(c: Control): string[] {
  if (c.status === 'withdrawn') return [];
  return [c.id, ...c.controls.flatMap(controlIds)];
}

function groupIds(g: Group): string[] {
  return [...g.groups.flatMap(groupIds), ...g.controls.flatMap(controlIds)];
}

export function toMaesterFramework(act: ParsedAct, oscalUrl: string): MaesterFramework {
  const { meta } = act;
  return {
    Framework: meta.key,
    Name: meta.shortName,
    Version: meta.version,
    Url: meta.sourceUrl,
    Notes: `Requirement ids of ${meta.name}. Full text: ${oscalUrl}`,
    Requirements: [...act.groups.flatMap(groupIds), ...act.controls.flatMap(controlIds)].map((Id) => ({ Id })),
  };
}
