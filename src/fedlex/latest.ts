const ENDPOINT = 'https://fedlex.data.admin.ch/sparqlendpoint';

const query = (eli: string): string => `PREFIX jolux: <http://data.legilux.public.lu/resource/ontology/jolux#>
SELECT ?expr ?file WHERE {
  ?cons jolux:isMemberOf <${eli}> ; jolux:isRealizedBy ?expr .
  ?expr jolux:language <http://publications.europa.eu/resource/authority/language/DEU> ; jolux:isEmbodiedBy ?m .
  ?m jolux:userFormat <https://fedlex.data.admin.ch/vocabulary/user-format/xml> ; jolux:isExemplifiedBy ?file .
}`;

/** URL of the newest XML file whose version date (YYYYMMDD in the path) is <= today (YYYY-MM-DD). */
export function pickLatestXml(csv: string, today: string): string {
  const limit = today.replaceAll('-', '');
  let best: { date: string; n: number; url: string } | undefined;
  for (const url of csv.match(/https:\/\/[^",\s]+\.xml/g) ?? []) {
    const m = /\/(\d{8})\/de\/.*-xml-(\d+)\.xml$/.exec(url);
    if (!m || m[1]! > limit) continue;
    const c = { date: m[1]!, n: Number(m[2]), url };
    if (!best || c.date > best.date || (c.date === best.date && c.n > best.n)) best = c;
  }
  if (!best) throw new Error(`no XML version in force on ${today}`);
  return best.url;
}

export async function fetchLatestXmlUrl(eli: string, today: string): Promise<string> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'text/csv', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ query: query(eli) }),
  });
  if (!res.ok) throw new Error(`SPARQL ${res.status} for ${eli}`);
  return pickLatestXml(await res.text(), today);
}
