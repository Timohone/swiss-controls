import { expect, test } from 'vitest';
import type { ParsedAct } from '../src/model.js';
import { findDuplicateIds } from '../src/validate.js';

const meta = { key: 'k', name: 'n', shortName: 's', version: '2025-01-01', entryIntoForce: '2025-01-01', sourceUrl: 'u', sr: '1' };
const c = (id: string, controls: ParsedAct['controls'] = []) => ({ id, status: 'active' as const, controls });

test('findDuplicateIds finds ids repeated across groups and nesting', () => {
  const act: ParsedAct = {
    meta,
    controls: [c('art-1')],
    groups: [{ id: 'kap-1', title: 'K', groups: [], controls: [c('art-2', [c('art-2.abs-1')]), c('art-1')] }],
  };
  expect(findDuplicateIds(act)).toEqual(['art-1']);
  act.groups[0].controls.pop();
  expect(findDuplicateIds(act)).toEqual([]);
});
