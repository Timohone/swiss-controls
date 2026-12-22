const PREFIX: Record<string, string> = {
  art: 'art',
  para: 'abs',
  chap: 'kap',
  sec: 'abschn',
};

function segmentToId(seg: string): string | null {
  if (seg === 'para') return null;
  let m = /^(art|para|chap|sec)_(\d+)(?:_([a-z]+))?$/.exec(seg);
  if (m) return `${PREFIX[m[1]]}-${m[2]}${m[3] ?? ''}`;
  m = /^lbl_(?:([a-z]+)|(\d+))$/.exec(seg);
  if (m) return m[1] ? `lit-${m[1]}` : `ziff-${m[2]}`;
  throw new Error(`Unknown eId segment: ${seg}`);
}

function toId(eId: string): string {
  return eId
    .split('/')
    .map(segmentToId)
    .filter((s): s is string => s !== null)
    .join('.');
}

export const eIdToId = toId;
export const groupEIdToId = toId;
