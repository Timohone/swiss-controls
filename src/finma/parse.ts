import type { ActMeta, Control, Group, Note, ParsedAct } from '../model.js';
import type { PdfLine, RawPdf } from './extract.js';

const KEEP_HYPHEN_WORDS = new Set(['und', 'oder', 'bzw.', 'sowie', 'bis']);

/** Joins PDF lines into running text, resolving end-of-line hyphenation. Bullet lines start a new line. */
export function joinLines(lines: string[], onJoin?: (left: string, right: string) => void): string {
  let out = '';
  for (const line of lines) {
    if (!out) out = line;
    else if (line.startsWith('•')) out += `\n${line}`;
    else if (out.endsWith('-') && /^\d/.test(line)) out += line;
    else if (out.endsWith('-') && !KEEP_HYPHEN_WORDS.has(line.split(' ')[0]!)) {
      const left = out.split(/\s/).at(-1)!;
      const right = line.split(' ')[0]!;
      if (/^\p{Ll}/u.test(line)) {
        onJoin?.(left, right);
        out = out.slice(0, -1) + line;
      } else if (/^\p{Lu}/u.test(line)) {
        onJoin?.(left, right);
        out += line;
      } else out += ` ${line}`;
    } else out += ` ${line}`;
  }
  return out
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/ ([.,;:)])/g, '$1')
    .trim();
}

const HEADINGS: { re: RegExp; level: 1 | 2 | 3 }[] = [
  { re: /^(VII|VI|V|IV|III|II|I)\.\s+(.+)$/, level: 1 },
  { re: /^([A-F])\.\s+(.+)$/, level: 2 },
  { re: /^([a-d])\)\s+(.+)$/, level: 3 },
];

interface Draft {
  group: Group;
  titleLines: string[];
}

export function parseFinma(raw: RawPdf, meta: ActMeta, onJoin?: (where: string, left: string, right: string) => void): ParsedAct {
  if (raw.anchors.length === 0) throw new Error('no margin-number anchors found in PDF');
  const anchorPages = raw.anchors.map((a) => a.page);
  const first = Math.min(...anchorPages);
  const last = Math.max(...anchorPages);
  // global Rz number = position of the anchor in reading order
  const anchors = raw.anchors
    .slice()
    .sort((a, b) => a.page - b.page || b.y - a.y)
    .map((a, i) => ({ ...a, rz: i + 1 }));

  const act: ParsedAct = { meta, groups: [], controls: [] };
  const drafts: Draft[] = [];
  const path: Draft[] = []; // open headings, index = level - 1
  let headingOpen = false;
  const rzLines = new Map<number, string[]>();
  const controls = new Map<number, Control>();
  const noteRz = new Map<string, number>();
  const notes: { n: string; lines: string[] }[] = [];
  let rz = 0;

  const rzOf = (l: PdfLine): number => {
    const candidates = anchors.filter((a) => a.page === l.page && a.y >= l.y - 3);
    return candidates.length ? candidates.at(-1)!.rz : rz;
  };

  for (const l of raw.lines) {
    if (l.page < first || l.page > last) continue;

    if (l.height < 9.5) {
      const m = /^(\d+) (.*)$/.exec(l.text);
      if (m) notes.push({ n: m[1]!, lines: [m[2]!] });
      else if (notes.length) notes.at(-1)!.lines.push(l.text);
      else throw new Error(`footnote continuation without footnote on page ${l.page}: ${l.text}`);
      continue;
    }

    // chapter headings are 12pt (A.–F. not bold), sub-headings a)–d) are bold body size
    if (l.bold || l.height >= 11) {
      const h = HEADINGS.map(({ re, level }) => ({ m: re.exec(l.text), level })).find((x) => x.m);
      if (h) {
        const [, num, title] = h.m!;
        const parent = path[h.level - 2];
        const id = h.level === 1 ? `kap-${num!.toLowerCase()}` : `${parent!.group.id}.${num!.toLowerCase()}`;
        const group: Group = { id, title: '', groups: [], controls: [] };
        (parent ? parent.group.groups : act.groups).push(group);
        path.length = h.level - 1;
        const draft = { group, titleLines: [title!] };
        drafts.push(draft);
        path.push(draft);
        headingOpen = true;
        continue;
      }
      if (!headingOpen) throw new Error(`heading line without prefix on page ${l.page}: ${l.text}`);
      path.at(-1)!.titleLines.push(l.text);
      continue;
    }
    headingOpen = false;

    const n = rzOf(l);
    if (n === 0) throw new Error(`text before first margin number on page ${l.page}: ${l.text}`);
    if (!controls.has(n)) {
      const control: Control = { id: `rz-${n}`, status: 'active', controls: [] };
      controls.set(n, control);
      (path.at(-1)?.group.controls ?? act.controls).push(control);
      rzLines.set(n, []);
    }
    rz = n;
    rzLines.get(n)!.push(l.text);
    for (const s of l.superscripts) noteRz.set(s.text, n);
  }

  for (const d of drafts) d.group.title = joinLines(d.titleLines, (l, r) => onJoin?.(d.group.id, l, r));
  for (const [n, c] of controls) c.text = joinLines(rzLines.get(n)!, (l, r) => onJoin?.(c.id, l, r));
  for (const note of notes) {
    const target = noteRz.get(note.n);
    if (target === undefined) throw new Error(`footnote ${note.n} has no marker`);
    const c = controls.get(target)!;
    (c.notes ??= []).push({ n: note.n, text: joinLines(note.lines, (l, r) => onJoin?.(`${c.id} fn${note.n}`, l, r)) } satisfies Note);
  }
  return act;
}
