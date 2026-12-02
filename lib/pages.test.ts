import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageLabel } from './pages.ts';

test('one page reads "p."', () => {
  assert.equal(pageLabel(4, 4), 'p. 4');
});

test('a passage across pages reads "pp." with a range', () => {
  assert.equal(pageLabel(4, 5), 'pp. 4–5');
});

test('no label without both pages', () => {
  assert.equal(pageLabel(undefined, undefined), null);
  assert.equal(pageLabel(4, undefined), null);
  assert.equal(pageLabel(null, 4), null);
});

test('no label for impossible pages', () => {
  assert.equal(pageLabel(0, 0), null);
  assert.equal(pageLabel(5, 4), null);
  assert.equal(pageLabel(1.5, 2), null);
});
