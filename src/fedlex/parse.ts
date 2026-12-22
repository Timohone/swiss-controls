import { DOMParser } from '@xmldom/xmldom';
import { eIdToId, groupEIdToId } from '../ids.js';
import type { Control, Group, ParsedAct } from '../model.js';

const elements = (el: Element): Element[] =>
  Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
const named = (el: Element, name: string): Element[] => elements(el).filter((c) => c.localName === name);
const clean = (s: string): string => s.replace(/[\s\u00a0]+/g, ' ').trim();

// Footnotes, numbering and nested structure are not part of an element's own text.
const SKIP = new Set(['authorialNote', 'num', 'heading', 'blockList', 'paragraph', 'item']);

function rawText(node: Node): string {
  if (node.nodeType === 3) return node.nodeValue ?? '';
  if (node.nodeType !== 1) return '';
  const name = (node as Element).localName;
  if (name === 'br') return ' ';
  const inner = Array.from(node.childNodes)
    .map((c) => (c.nodeType === 1 && SKIP.has((c as Element).localName) ? '' : rawText(c)))
    .join('');
  // Adjacent block elements must not run together; clean() collapses the extra space.
  return name === 'p' ? ` ${inner} ` : inner;
}
const textOf = (el: Element): string => clean(rawText(el));

const blockListOf = (el: Element): Element | undefined =>
  named(el, 'blockList')[0] ?? named(el, 'content').flatMap((c) => named(c, 'blockList'))[0];

const isRepealed = (el: Element): boolean =>
  Array.from(el.getElementsByTagName('authorialNote')).some((n) => clean(n.textContent ?? '').startsWith('Aufgehoben'));

// `src` holds the text and blockList; `subs` are paragraph children to nest.
function build(id: string, title: string | undefined, src: Element, subs: Element[]): Control {
  const bl = blockListOf(src);
  const intro = bl ? named(bl, 'listIntroduction')[0] : undefined;
  const text = clean(`${textOf(src)} ${intro ? textOf(intro) : ''}`);
  const withdrawn = text === '…' && isRepealed(src);
  const controls = [...subs, ...(bl ? named(bl, 'item') : [])].map((e) =>
    build(eIdToId(e.getAttribute('eId') ?? ''), undefined, e, []),
  );
  const c: Control = { id, status: withdrawn ? 'withdrawn' : 'active', controls };
  if (title) c.title = title;
  if (text && !withdrawn) c.text = text;
  return c;
}

const withdrawAll = (c: Control): Control => ({ id: c.id, status: 'withdrawn', controls: c.controls.map(withdrawAll) });

function article(el: Element): Control {
  const heading = named(el, 'heading')[0];
  const title = textOf(heading ?? el) || undefined;
  const paras = named(el, 'paragraph');
  const single = paras.length === 1 && paras[0].getAttribute('eId')?.endsWith('/para');
  const id = eIdToId(el.getAttribute('eId')!);
  const c = single ? build(id, title, paras[0], []) : build(id, title, el, paras);
  const repealed =
    [...named(el, 'num'), ...(heading ? [heading] : [])].some(isRepealed) ||
    title === '…' ||
    c.text === '…' ||
    (!c.text && c.controls.length > 0 && c.controls.every((x) => x.status === 'withdrawn'));
  return repealed ? withdrawAll(c) : c;
}

function walk(el: Element, groups: Group[], controls: Control[]): void {
  for (const c of elements(el)) {
    if (c.localName === 'article') controls.push(article(c));
    else if (c.localName === 'chapter' || c.localName === 'section') {
      const g: Group = {
        id: groupEIdToId(c.getAttribute('eId')!),
        title: textOf(named(c, 'heading')[0]),
        groups: [],
        controls: [],
      };
      walk(c, g.groups, g.controls);
      groups.push(g);
    }
  }
}

export function parseAkn(xml: string, key: string, sr: string): ParsedAct {
  const doc = new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document;
  const one = (name: string): Element => doc.getElementsByTagName(name)[0];
  const work = one('FRBRWork');
  const expr = one('FRBRExpression');
  const date = (el: Element, n: string): string =>
    Array.from(el.getElementsByTagName('FRBRdate')).find((d) => d.getAttribute('name') === n)!.getAttribute('date')!;
  const de = Array.from(work.getElementsByTagName('FRBRname')).find((n) => n.getAttribute('xml:lang') === 'de')!;
  const act: ParsedAct = {
    meta: {
      key,
      name: de.getAttribute('value')!,
      shortName: de.getAttribute('shortForm')!,
      version: date(expr, 'jolux:dateApplicability'),
      entryIntoForce: date(expr, 'jolux:dateEntryInForce'),
      sourceUrl: expr.getElementsByTagName('FRBRuri')[0].getAttribute('value')!,
      sr,
    },
    groups: [],
    controls: [],
  };
  walk(one('body'), act.groups, act.controls);
  return act;
}
