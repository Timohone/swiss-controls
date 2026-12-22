# swiss-controls

Swiss regulations as machine-readable [OSCAL](https://pages.nist.gov/OSCAL/) catalogs. They are a foundation for compliance tooling.

Next: the IKT-Minimalstandard.

## Catalogs

| Key | Act | SR | Version | Files |
|---|---|---|---|---|
| `ch-dsg` | Federal Act on Data Protection (DSG) | 235.1 | 2025-07-07 | [OSCAL](dist/oscal/ch-dsg.json), [Maester](dist/maester/ch-dsg.json) |
| `ch-dsv` | Data Protection Ordinance (DSV) | 235.11 | 2025-12-01 | [OSCAL](dist/oscal/ch-dsv.json), [Maester](dist/maester/ch-dsv.json) |
| `ch-finma-rs-2023-1` | FINMA Circular 2023/1 "Operational risks and resilience – banks" (in force 2024-01-01) | – | 2022-12-07 | [OSCAL](dist/oscal/ch-finma-rs-2023-1.json), [Maester](dist/maester/ch-finma-rs-2023-1.json) |

Each article becomes a control. Paragraphs and letters become nested controls. Annexes of the acts are not imported, because they amend other acts. The OSCAL files are validated against the official OSCAL JSON schema. `schemas/oscal_catalog_schema.json` is the unmodified NIST OSCAL v1.2.3 schema (public domain, US government work). The Maester files are frameworks that link back to the OSCAL catalog.

### FINMA circular

The source is the PDF published by FINMA. Each margin number (Rz) becomes a control (`rz-1` to `rz-114`). The numbers are images in the PDF, so they are read from the margin images. Chapters become groups. Footnotes are attached to their margin number as OSCAL `guidance` parts. Annex 1 is a graphic and is not imported.

## Structure

- `sources/<key>/`: the reviewed source of truth, as YAML (`catalog.yaml` for structure, `text.de.yaml` for the German text).
- `dist/`: generated OSCAL and Maester files. Committed, so they can be linked directly.
- `src/`: importer for Fedlex, generators, validation.

CI rebuilds `dist/` and fails if the committed files differ.

## Updating

Requires Node >= 24.

```
npm ci
npm run import:fedlex -- all && npm run import:finma && npm run build
npm test
```

The imports merge new versions into `sources/` and report added, removed and changed articles or margin numbers. `npm run import:finma -- --hyphens` also lists every resolved line-end hyphenation.

## Legal

- Official texts of federal acts are not protected by copyright (Art. 5 URG). The legal wording in this repository comes from Fedlex.
- FINMA circulars are official texts, not protected by copyright (Art. 5 URG). The catalogs do not use the FINMA logo; the test fixture is the unmodified PDF published by FINMA.
- Own content (structure, IDs, mappings) is licensed under [CC BY 4.0](LICENSE-CONTENT).
- Code is licensed under [MIT](LICENSE).

## Disclaimer

The catalogs reproduce the wording of the acts. They are not legal advice. They make no statement about compliance. Only the version published on Fedlex is authoritative.

Author: Timo Haldi
