import { eIdToId, groupEIdToId } from '../src/ids.js';
test('article ids', () => {
  expect(eIdToId('art_3')).toBe('art-3');
  expect(eIdToId('art_44_a')).toBe('art-44a');
  expect(eIdToId('art_3/para_1')).toBe('art-3.abs-1');
  expect(eIdToId('art_3/para_1/lbl_a')).toBe('art-3.abs-1.lit-a');
  expect(eIdToId('art_1/para')).toBe('art-1');
  expect(eIdToId('art_24/para_5_bis')).toBe('art-24.abs-5bis');
  expect(eIdToId('art_5/para/lbl_c/lbl_1')).toBe('art-5.lit-c.ziff-1');
});
test('group ids', () => {
  expect(groupEIdToId('chap_2')).toBe('kap-2');
  expect(groupEIdToId('chap_2/sec_1')).toBe('kap-2.abschn-1');
});
test('unknown segment throws', () => {
  expect(() => eIdToId('art_3/foo_1')).toThrow(/foo_1/);
});
