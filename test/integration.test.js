import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStore } from '../src/store.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test('app.js uses only existing store API and DOM ids from index.html', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const store = createStore(memStorage());
  for (const [, m] of app.matchAll(/\bstore\.(\w+)\(/g)) {
    assert.equal(typeof store[m], 'function', `store.${m} missing`);
  }
  for (const [, id] of app.matchAll(/\$\('([\w-]+)'\)/g)) {
    assert.ok(html.includes(`id="${id}"`), `#${id} missing in index.html`);
  }
});

test('flow used by the UI: add, toggle, filter, counts, persist', () => {
  const storage = memStorage();
  const s = createStore(storage);
  let renders = 0;
  s.subscribe(() => renders++);
  const a = s.add('A');
  s.add('B');
  s.toggle(a.id);
  assert.deepEqual(s.counts(), { all: 2, active: 1, done: 1 });
  assert.equal(s.list('done')[0].title, 'A');
  s.clearCompleted();
  assert.equal(renders, 4);
  assert.equal(createStore(storage).list().length, 1);
});
