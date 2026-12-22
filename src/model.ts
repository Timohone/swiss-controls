export type Status = 'active' | 'withdrawn';
export interface Note { n: string; text: string }
export interface Control { id: string; status: Status; title?: string; text?: string; notes?: Note[]; controls: Control[] }
export interface Reference { standard: string; text: string }
export interface Group { id: string; title: string; text?: string; refs?: Reference[]; groups: Group[]; controls: Control[] }
export interface ActMeta { key: string; name: string; shortName: string; version: string; entryIntoForce?: string; sourceUrl: string; sr?: string; rights?: string }
export interface ParsedAct { meta: ActMeta; groups: Group[]; controls: Control[] }
