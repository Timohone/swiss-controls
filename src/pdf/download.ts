const isPdf = (d: Uint8Array): boolean => new TextDecoder('latin1').decode(d.slice(0, 5)) === '%PDF-';

/** Downloads a PDF. Some hosts answer 200 with an empty body, so retry a few times. */
export async function downloadPdf(url: string): Promise<Uint8Array> {
  let data = new Uint8Array();
  for (let attempt = 1; attempt <= 3 && !isPdf(data); attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: '*/*', 'Accept-Encoding': 'identity' } });
    if (!res.ok) throw new Error(`download ${res.status}: ${url}`);
    data = new Uint8Array(await res.arrayBuffer());
  }
  if (!isPdf(data)) throw new Error(`not a PDF (${data.length} bytes): ${url}`);
  return data;
}
