'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 8080;
const DATA_FILE = path.resolve(process.env.DATA_FILE || path.join(__dirname, 'data', 'todos.json'));
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 16 * 1024;
const MAX_TITLE = 200;

// ---- storage: in-memory + atomic JSON file (tmp write, fsync, rename) ----
let todos = [];
try {
  const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  if (Array.isArray(parsed)) todos = parsed;
} catch (e) {
  if (e.code !== 'ENOENT') console.error('Cannot read data file, starting empty:', e.message);
}
fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });

let saving = Promise.resolve();
function save() {
  const snapshot = JSON.stringify(todos, null, 2);
  saving = saving.then(async () => {
    const tmp = `${DATA_FILE}.${process.pid}.tmp`;
    const fh = await fs.promises.open(tmp, 'w');
    try { await fh.writeFile(snapshot); await fh.sync(); } finally { await fh.close(); }
    await fs.promises.rename(tmp, DATA_FILE);
  });
  return saving;
}

// ---- helpers ----
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function send(res, status, body) {
  if (status === 204) { res.writeHead(204); return res.end(); }
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
}
function readJson(req, res) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) {
        if (size - c.length <= MAX_BODY) { res.setHeader('Connection', 'close'); reject(new HttpError(413, 'Body too large')); }
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (v === null || typeof v !== 'object' || Array.isArray(v)) throw 0;
        resolve(v);
      } catch { reject(new HttpError(400, 'Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}
function validTitle(t) {
  if (typeof t !== 'string') throw new HttpError(400, 'title must be a string');
  t = t.trim();
  if (!t) throw new HttpError(400, 'title must not be empty');
  if (t.length > MAX_TITLE) throw new HttpError(400, `title must be at most ${MAX_TITLE} characters`);
  return t;
}
const sorted = () => [...todos].sort((a, b) => a.order - b.order);

// ---- API ----
async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', 'todos', id?]
  const method = req.method;
  if (parts[1] === 'health' && parts.length === 2) {
    if (method !== 'GET') throw new HttpError(405, 'Method not allowed');
    return send(res, 200, { ok: true });
  }
  if (parts[1] !== 'todos' || parts.length > 3) throw new HttpError(404, 'Not found');

  if (parts.length === 2) {
    if (method === 'GET') return send(res, 200, sorted());
    if (method === 'POST') {
      const body = await readJson(req, res);
      const title = validTitle(body.title);
      const order = todos.reduce((m, t) => Math.max(m, t.order), 0) + 1;
      const todo = { id: crypto.randomUUID(), title, done: false, createdAt: new Date().toISOString(), order };
      todos.push(todo);
      await save();
      return send(res, 201, todo);
    }
    if (method === 'DELETE') {
      if (url.searchParams.get('done') !== 'true') throw new HttpError(400, 'Use ?done=true to delete completed todos');
      todos = todos.filter(t => !t.done);
      await save();
      return send(res, 204);
    }
    throw new HttpError(405, 'Method not allowed');
  }

  const id = decodeURIComponent(parts[2]);
  const idx = todos.findIndex(t => t.id === id);
  if (method === 'PATCH') {
    const body = await readJson(req, res);
    if (idx < 0) throw new HttpError(404, 'Todo not found');
    const patch = {};
    if ('title' in body) patch.title = validTitle(body.title);
    if ('done' in body) {
      if (typeof body.done !== 'boolean') throw new HttpError(400, 'done must be a boolean');
      patch.done = body.done;
    }
    if ('order' in body) {
      if (typeof body.order !== 'number' || !Number.isFinite(body.order)) throw new HttpError(400, 'order must be a number');
      patch.order = body.order;
    }
    Object.assign(todos[idx], patch);
    await save();
    return send(res, 200, todos[idx]);
  }
  if (method === 'DELETE') {
    if (idx >= 0) { todos.splice(idx, 1); await save(); }
    return send(res, 204);
  }
  if (method === 'GET') {
    if (idx < 0) throw new HttpError(404, 'Todo not found');
    return send(res, 200, todos[idx]);
  }
  throw new HttpError(405, 'Method not allowed');
}

// ---- static ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'Bad path'); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) throw new HttpError(403, 'Forbidden');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) await api(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: 'Internal server error' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`todoapp listening on http://127.0.0.1:${PORT} (data: ${DATA_FILE})`));
  const stop = () => saving.finally(() => server.close(() => process.exit(0)));
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
module.exports = server;
