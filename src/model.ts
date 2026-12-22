export type Status = 'active' | 'withdrawn';
export interface Note { n: string; text: string }
export interface Control { id: string; status: Status; title?: string; text?: string; notes?: Note[]; controls: Control[] }
export interface Group { id: string; title: string; groups: Group[]; controls: Control[] }
export interface ActMeta { key: string; name: string; shortName: string; version: string; entryIntoForce: string; sourceUrl: string; sr?: string }
export interface ParsedAct { meta: ActMeta; groups: Group[]; controls: Control[] }
