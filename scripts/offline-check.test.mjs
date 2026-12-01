import test from 'node:test';
import assert from 'node:assert/strict';
import { offlineProblems } from './offline-check.mjs';

const shell = Buffer.from('<html>shell</html>');
const site = () => new Map([
  ['index.html', shell], ['table/index.html', shell], ['create/class/index.html', shell], ['sources/index.html', Buffer.from('<p>sources</p>')], ['guide/index.html', Buffer.from('<p>guide</p>')],
  ['_astro/x.js', Buffer.from('x')],
  ['data/1.0.0/catalog.json', Buffer.from('{}')],
  ['sw.js', Buffer.from('precacheAndRoute([{url:"/"},{url:"guide"},{url:"_astro/x.js"},{url:"data/1.0.0/catalog.json"}])')],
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

test('a mention of index.html does not count as a precached builder shell', () => {
  const files = site();
  const worker = files.get('sw.js').toString().replace('{url:"/"},', '');
  files.set('sw.js', Buffer.from(worker + '({directoryIndex:"index.html"})'));
  assert.deepEqual(offlineProblems(files), ['sw.js does not precache the builder shell at /']);
});

test('a guide page missing from the worker is reported', () => {
  const files = site();
  files.set('guide/sync/index.html', Buffer.from('<p>sync</p>'));
  assert.deepEqual(offlineProblems(files), ['not precached: guide/sync/index.html']);
});

test('versioned data missing from the worker is reported', () => {
  const files = site();
  files.set('data/1.0.0/spell-texts.json', Buffer.from('{}'));
  assert.deepEqual(offlineProblems(files), ['not precached: data/1.0.0/spell-texts.json']);
});

test('an oversized builder shell is reported', () => {
  const files = site();
  const oversized = Buffer.alloc(200_001);
  for (const path of ['index.html', 'table/index.html', 'create/class/index.html']) {
    files.set(path, oversized);
  }
  assert.deepEqual(offlineProblems(files), ['builder shell index.html is 200001 bytes, over 200000']);
});

test('catalog YAML in a browser chunk is reported', () => {
  const files = site();
  files.set('_astro/c.js', Buffer.from('var e=`kind: feats\nentries:`'));
  files.set('sw.js', Buffer.from(files.get('sw.js').toString().replace('])', ',{url:"_astro/c.js"}])')));
  assert.deepEqual(offlineProblems(files), ['client bundle _astro/c.js contains catalog YAML']);
});
