import test from 'node:test';
import assert from 'node:assert/strict';
import { offlineProblems } from './offline-check.mjs';

const shell = Buffer.from('<html>shell</html>');
const site = () => new Map([
  ['index.html', shell], ['table/index.html', shell], ['create/class/index.html', shell], ['sources/index.html', Buffer.from('<p>sources</p>')], ['guide/index.html', Buffer.from('<p>guide</p>')],
  ['_astro/x.js', Buffer.from('x')],
  ['sw.js', Buffer.from('precacheAndRoute([{url:"index.html"},{url:"guide/index.html"},{url:"_astro/x.js"}])')],
]);

test('a consistent build has no problems', () => {
  assert.deepEqual(offlineProblems(site()), []);
});

test('a builder page that differs from the shell is reported', () => {
  const files = site();
  files.set('table/index.html', Buffer.from('<html>other</html>'));
  assert.deepEqual(offlineProblems(files), ['builder page table/index.html differs from index.html']);
});

test('an asset missing from the worker is reported', () => {
  const files = site();
  files.set('_astro/y.js', Buffer.from('y'));
  assert.deepEqual(offlineProblems(files), ['not precached: _astro/y.js']);
});

test('a missing worker is reported', () => {
  const files = site();
  files.delete('sw.js');
  assert.deepEqual(offlineProblems(files), ['missing sw.js']);
});

test('a guide page missing from the worker is reported', () => {
  const files = site();
  files.set('guide/sync/index.html', Buffer.from('<p>sync</p>'));
  assert.deepEqual(offlineProblems(files), ['not precached: guide/sync/index.html']);
});
