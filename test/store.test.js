import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

const memory = (init = {}) => {
  const m = { ...init };
  return {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    data: m,
  };
};

test('add trims, returns todo, rejects empty', () => {
  const s = createStore(memory());
  const t = s.add('  milk ');
  assert.equal(t.title, 'milk');
  assert.equal(t.done, false);
  assert.equal(typeof t.id, 'string');
  assert.equal(typeof t.createdAt, 'number');
  assert.throws(() => s.add('   '), Error);
  assert.equal(s.list().length, 1);
});

test('toggle, filters and counts', () => {
  const s = createStore(memory());
  const a = s.add('a'); s.add('b');
  s.toggle(a.id);
  assert.deepEqual(s.counts(), { all: 2, active: 1, done: 1 });
  assert.deepEqual(s.list('done').map((t) => t.title), ['a']);
  assert.deepEqual(s.list('active').map((t) => t.title), ['b']);
  assert.equal(s.list('all').length, 2);
});

test('list returns copies', () => {
  const s = createStore(memory());
  s.add('a');
  const l = s.list();
  l[0].title = 'x'; l.pop();
  assert.equal(s.list()[0].title, 'a');
});

test('edit changes title; empty title removes', () => {
  const s = createStore(memory());
  const a = s.add('a');
  s.edit(a.id, ' new ');
  assert.equal(s.list()[0].title, 'new');
  s.edit(a.id, '  ');
  assert.equal(s.list().length, 0);
});

test('remove and clearCompleted', () => {
  const s = createStore(memory());
  const a = s.add('a'), b = s.add('b'); s.add('c');
  s.remove(a.id);
  s.toggle(b.id);
  s.clearCompleted();
  assert.deepEqual(s.list().map((t) => t.title), ['c']);
});

test('subscribe notifies after changes and unsubscribes', () => {
  const s = createStore(memory());
  let n = 0;
  const off = s.subscribe(() => n++);
  const a = s.add('a'); s.toggle(a.id); s.edit(a.id, 'b'); s.remove(a.id);
  assert.equal(n, 4);
  off();
  s.add('x');
  assert.equal(n, 4);
});

test('persists to storage and reloads', () => {
  const st = memory();
  createStore(st, 'k').add('a');
  assert.equal(JSON.parse(st.data.k)[0].title, 'a');
  assert.equal(createStore(st, 'k').list()[0].title, 'a');
});

test('corrupt JSON yields empty list', () => {
  assert.deepEqual(createStore(memory({ todos: '{oops' })).list(), []);
  assert.deepEqual(createStore(memory({ todos: '{"a":1}' })).list(), []);
});

test('id fallback without crypto.randomUUID', () => {
  const orig = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
  try {
    const s = createStore(memory());
    assert.notEqual(s.add('a').id, s.add('b').id);
  } finally {
    Object.defineProperty(globalThis, 'crypto', orig);
  }
});
