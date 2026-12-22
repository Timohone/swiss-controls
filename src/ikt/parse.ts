import type { ActMeta, Control, Group, ParsedAct, Reference } from '../model.js';
import type { PdfLine, RawPdf } from '../finma/extract.js';
import { joinLines } from '../finma/parse.js';

const FUNCTION = /^2\.\d (.+)$/;
const CATEGORY = /^2\.\d\.\d+ (.+)$/;
const CAPTION = /^Tabelle \d+: (Aufgaben|Referenzen) ((ID|PR|DE|RS|RC)\.[A-Z]{2})$/;
const TASK_ID = /^(ID|PR|DE|RS|RC)\.[A-Z]{2}-\d+$/;
const COLUMN = 150; // x of the second table column is 155.9

interface Category {
  group: Group;
  desc: string[];
  tasks: { id: string; lines: string[] }[];
  refs: { standard: string; lines: string[] }[];
}

/** Text of the items right of the column boundary, taken from the line text so intra-line spacing is kept. */
function rightColumn(l: PdfLine): string {
  const left = l.items.filter((i) => i.x < COLUMN);
  const first = l.items.find((i) => i.x >= COLUMN);
  if (!first) return '';
  const from = l.text.indexOf(first.text, left.reduce((n, i) => n + i.text.length, 0));
  return l.text.slice(from).trim();
}

/** Parses Part 2 (function groups, categories, tasks) of the IKT minimum standard. */
export function parseIkt(raw: RawPdf, meta: ActMeta, onJoin?: (where: string, left: string, right: string) => void): ParsedAct {
  const act: ParsedAct = { meta, groups: [], controls: [] };
  const cats: Category[] = [];
  let fn: Group | undefined;
  let cat: Category | undefined;
  let mode: 'desc' | 'tasks' | 'refs' | 'none' = 'none';
  let started = false;
  const fail = (l: PdfLine, why: string): never => {
    throw new Error(`${why} on page ${l.page}: ${l.text}`);
  };

  for (const l of raw.lines) {
    if (!started) {
      if (l.text !== '2.2 Identifizieren (Identify)') continue;
      started = true;
    }
    if (/^3 Teil 3/.test(l.text) || l.page > 36) break;
    if (l.height > 12) continue; // running page header

    const caption = CAPTION.exec(l.text);
    if (caption) {
      const [, kind, id] = caption;
      if (!cat) fail(l, 'caption without category');
      if (kind === 'Aufgaben') {
        if (mode !== 'tasks' || cat!.group.id) fail(l, 'unexpected task caption');
        const bad = cat!.tasks.find((t) => !t.id.startsWith(`${id}-`));
        if (bad) fail(l, `task ${bad.id} does not belong to`);
        const ids = cat!.tasks.map((t) => t.id);
        if (ids.some((x, i) => x !== `${id}-${i + 1}`)) fail(l, `tasks of ${id} are not numbered 1..n: ${ids.join(', ')}`);
        cat!.group.id = id!;
        const fnId = id!.slice(0, 2);
        if (fn!.id && fn!.id !== fnId) fail(l, `category ${id} in function ${fn!.id}`);
        fn!.id = fnId;
      } else if (mode !== 'refs' || cat!.group.id !== id) fail(l, 'unexpected reference caption');
      mode = 'none';
      continue;
    }
    if (l.height !== 9) fail(l, `unexpected line height ${l.height}`);

    if (l.x < COLUMN - 100 && mode !== 'tasks' && mode !== 'refs') {
      const c = CATEGORY.exec(l.text);
      const f = c ? null : FUNCTION.exec(l.text);
      if (f) {
        fn = { id: '', title: f[1]!, groups: [], controls: [] };
        act.groups.push(fn);
        cat = undefined;
        mode = 'none';
        continue;
      }
      if (c) {
        if (!fn) fail(l, 'category before function');
        if (cat && !cat.group.id) fail(l, 'previous category has no task table');
        cat = { group: { id: '', title: c[1]!, groups: [], controls: [] }, desc: [], tasks: [], refs: [] };
        fn!.groups.push(cat.group);
        cats.push(cat);
        mode = 'desc';
        continue;
      }
    }

    if (l.text === 'Bezeichnung  Aufgabe') {
      if (mode !== 'desc') fail(l, 'task table outside a category');
      mode = 'tasks';
      continue;
    }
    if (l.text === 'Standard  Referenz') {
      if (mode !== 'none' || !cat?.group.id || cat.refs.length) fail(l, 'unexpected reference table');
      mode = 'refs';
      continue;
    }

    const first = l.items[0]!;
    if (mode === 'desc') cat!.desc.push(l.text);
    else if (mode === 'tasks') {
      if (TASK_ID.test(first.text) && first.x < COLUMN) cat!.tasks.push({ id: first.text, lines: [rightColumn(l)] });
      else if (first.x >= COLUMN && cat!.tasks.length) cat!.tasks.at(-1)!.lines.push(l.text);
      else fail(l, 'unexpected line in task table');
    } else if (mode === 'refs') {
      if (first.x < COLUMN) {
        const standard = l.items.filter((i) => i.x < COLUMN).map((i) => i.text.trim()).join(' ');
        const text = rightColumn(l);
        cat!.refs.push({ standard, lines: text ? [text] : [] });
      } else if (cat!.refs.length) cat!.refs.at(-1)!.lines.push(l.text);
      else fail(l, 'reference continuation without reference');
    } else fail(l, 'text outside a table or description');
  }
  if (!started) throw new Error('start of part 2 not found');
  if (mode !== 'none') throw new Error(`part 2 ended inside a ${mode} block`);

  for (const c of cats) {
    const g = c.group;
    if (!g.id || !c.refs.length) throw new Error(`category ${g.title} incomplete`);
    g.text = joinLines(c.desc, (l, r) => onJoin?.(g.id, l, r));
    g.controls = c.tasks.map(
      (t): Control => ({ id: t.id, status: 'active', text: joinLines(t.lines, (l, r) => onJoin?.(t.id, l, r)), controls: [] }),
    );
    g.refs = c.refs
      .filter((r) => r.lines.length)
      .map((r): Reference => ({ standard: r.standard, text: joinLines(r.lines, (l, rt) => onJoin?.(`${g.id} ${r.standard}`, l, rt)) }));
  }
  return act;
}
