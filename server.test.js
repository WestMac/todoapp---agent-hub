'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-'));
process.env.DATA_FILE = path.join(dir, 'todos.json');
const server = require('./server');

let base;
test.before(() => new Promise(r => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
test.after(() => server.close());
const call = (m, p, b) => fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) });

test('health + static', async () => {
  assert.deepStrictEqual(await (await call('GET', '/api/health')).json(), { ok: true });
  assert.strictEqual((await call('GET', '/')).status, 200);
  assert.strictEqual((await call('GET', '/..%2fserver.js')).status, 403);
});
test('crud + persistence', async () => {
  let r = await call('POST', '/api/todos', { title: ' a ' });
  assert.strictEqual(r.status, 201);
  const a = await r.json();
  assert.strictEqual(a.title, 'a'); assert.strictEqual(a.done, false);
  const b = await (await call('POST', '/api/todos', { title: 'b' })).json();
  r = await call('PATCH', `/api/todos/${b.id}`, { done: true, order: 0 });
  assert.strictEqual((await r.json()).done, true);
  assert.deepStrictEqual((await (await call('GET', '/api/todos')).json()).map(t => t.title), ['b', 'a']);
  assert.strictEqual(JSON.parse(fs.readFileSync(process.env.DATA_FILE, 'utf8')).length, 2);
  assert.strictEqual((await call('DELETE', '/api/todos?done=true')).status, 204);
  assert.strictEqual((await (await call('GET', '/api/todos')).json()).length, 1);
  assert.strictEqual((await call('DELETE', `/api/todos/${a.id}`)).status, 204);
});
test('validation', async () => {
  for (const t of ['', '   ', 'x'.repeat(201), 5, undefined]) assert.strictEqual((await call('POST', '/api/todos', { title: t })).status, 400);
  assert.strictEqual((await call('PATCH', '/api/todos/nope', { done: true })).status, 404);
  assert.strictEqual((await call('POST', '/api/todos', { title: 'x'.repeat(20000) })).status, 413);
  const r = await fetch(base + '/api/todos', { method: 'POST', body: '{bad' });
  assert.strictEqual(r.status, 400); assert.ok((await r.json()).error);
});
