import { api } from './api.js';

const $ = (s) => document.querySelector(s);
const listEl = $('#list'), statusEl = $('#status'), counterEl = $('#counter');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const FILTER_KEY = 'todo-filter';

let todos = [];
let filter = localStorage.getItem(FILTER_KEY) || 'all';
let loading = true, loadError = null, tmpN = 0;
const nodes = new Map(); // id -> li

const isTmp = (id) => String(id).startsWith('tmp');
const sortTodos = () => todos.sort((a, b) => a.order - b.order || String(a.createdAt).localeCompare(b.createdAt));
const visible = () => todos.filter((t) => filter === 'all' || (filter === 'done') === t.done);

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, 4000);
}

// --- FLIP ---
function flipMeasure() {
  const m = new Map();
  for (const [id, li] of nodes) if (!li.classList.contains('leaving')) m.set(id, li.getBoundingClientRect().top);
  return m;
}
function flipPlay(before) {
  if (reduce.matches) return;
  for (const [id, top] of before) {
    const li = nodes.get(id);
    if (!li || li.classList.contains('leaving')) continue;
    const dy = top - li.getBoundingClientRect().top;
    if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.3,.8,.3,1)' });
  }
}

// --- render ---
function buildItem() {
  const li = document.createElement('li');
  li.className = 'item';
  li.innerHTML = `<div class="row"><div class="inner">
    <button class="handle" type="button" aria-label="Zmień kolejność (strzałki góra/dół lub przeciągnij)">⠿</button>
    <span class="check"><input type="checkbox"><span class="box"></span>
      <svg viewBox="0 0 24 24"><path d="M6.5 12.5l3.8 3.8 7.2-8"/></svg></span>
    <span class="title"></span>
    <button class="del" type="button">×</button></div></div>`;
  return li;
}
function updateItem(li, t) {
  li.dataset.id = t.id;
  li.classList.toggle('done', t.done);
  li.classList.toggle('pending', isTmp(t.id));
  const cb = li.querySelector('input[type=checkbox]');
  cb.checked = t.done; cb.setAttribute('aria-label', `Ukończone: ${t.title}`);
  li.querySelector('.del').setAttribute('aria-label', `Usuń: ${t.title}`);
  const title = li.querySelector('.title');
  if (title) title.textContent = t.title;
}

function render() {
  const before = flipMeasure();
  const vis = visible();
  const keep = new Set(vis.map((t) => t.id));
  for (const [id, li] of nodes) {
    if (!keep.has(id) && !li.classList.contains('leaving')) {
      li.classList.add('leaving');
      setTimeout(() => { li.remove(); if (nodes.get(id) === li) nodes.delete(id); }, reduce.matches ? 0 : 300);
    }
  }
  let prev = null;
  for (const t of vis) {
    let li = nodes.get(t.id);
    if (!li || li.classList.contains('leaving')) { li = buildItem(); nodes.set(t.id, li); }
    if (!li.querySelector('.edit')) updateItem(li, t); else li.dataset.id = t.id;
    const expected = prev ? prev.nextElementSibling : listEl.firstElementChild;
    if (expected !== li) listEl.insertBefore(li, expected);
    prev = li;
  }
  flipPlay(before);

  const left = todos.filter((t) => !t.done).length;
  counterEl.textContent = loading ? '' : `Pozostało: ${left} z ${todos.length}`;
  $('#clear').disabled = !todos.some((t) => t.done);
  document.querySelectorAll('#filters button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
  statusEl.textContent = loading ? 'Ładowanie…'
    : loadError ? '' : vis.length ? ''
    : todos.length === 0 ? 'Brak zadań — dodaj pierwsze ✨'
    : filter === 'done' ? 'Nic jeszcze nie ukończono.' : 'Wszystko zrobione 🎉';
  if (loadError) {
    statusEl.append(`${loadError} `);
    const b = document.createElement('button');
    b.className = 'link'; b.textContent = 'Spróbuj ponownie'; b.onclick = load;
    statusEl.append(b);
  }
}

// --- actions (optimistic) ---
async function load() {
  loading = true; loadError = null; render();
  try { todos = await api.list(); sortTodos(); }
  catch (e) { loadError = e.message; }
  loading = false; render();
}

async function add(title) {
  const id = `tmp${++tmpN}`;
  const max = todos.reduce((m, t) => Math.max(m, t.order), -1);
  const t = { id, title, done: false, createdAt: new Date().toISOString(), order: max + 1 };
  todos.push(t); render();
  try {
    const real = await api.create(title);
    const i = todos.indexOf(t);
    if (i < 0) return;
    todos[i] = real;
    const li = nodes.get(id);
    if (li) { nodes.delete(id); nodes.set(real.id, li); }
    sortTodos(); render();
  } catch (e) {
    todos = todos.filter((x) => x !== t); render(); toast(`Nie udało się dodać: ${e.message}`);
  }
}

async function patch(t, p) {
  if (isTmp(t.id)) return;
  const old = {}; for (const k in p) old[k] = t[k];
  Object.assign(t, p); render();
  try { Object.assign(t, await api.update(t.id, p)); }
  catch (e) { Object.assign(t, old); render(); toast(`Nie udało się zapisać: ${e.message}`); return; }
  render();
}

async function remove(t) {
  if (isTmp(t.id)) return;
  const idx = todos.indexOf(t);
  todos.splice(idx, 1); render();
  try { await api.remove(t.id); }
  catch (e) { todos.splice(idx, 0, t); sortTodos(); render(); toast(`Nie udało się usunąć: ${e.message}`); }
}

async function clearDone() {
  const snapshot = todos;
  if (!snapshot.some((t) => t.done)) return;
  todos = snapshot.filter((t) => !t.done); render();
  try { await api.clearDone(); }
  catch (e) { todos = snapshot; render(); toast(`Nie udało się wyczyścić: ${e.message}`); }
}

async function commitOrder() {
  const seq = [...listEl.children].filter((li) => !li.classList.contains('leaving')).map((li) => li.dataset.id);
  const byId = new Map(todos.map((t) => [String(t.id), t]));
  const vis = seq.map((id) => byId.get(id)).filter(Boolean);
  const visSet = new Set(vis);
  // sloty (wartości order) zajmowane przez widoczne elementy zostają; zmienia się tylko, kto je zajmuje
  const full = [...todos];
  let k = 0;
  const merged = full.map((t) => (visSet.has(t) ? vis[k++] : t));
  const changes = [];
  merged.forEach((t, i) => { if (t.order !== full[i].order && !isTmp(t.id)) changes.push({ t, from: t.order, to: full[i].order }); });
  if (!changes.length) return;
  changes.forEach((c) => { c.t.order = c.to; });
  sortTodos();
  try { await Promise.all(changes.map((c) => api.update(c.t.id, { order: c.to }))); }
  catch (e) { changes.forEach((c) => { c.t.order = c.from; }); sortTodos(); render(); toast(`Nie udało się zapisać kolejności: ${e.message}`); }
}

// --- events ---
$('#add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#new-title'), title = input.value.trim();
  if (!title) { input.focus(); return; }
  input.value = ''; add(title);
});
$('#clear').onclick = clearDone;
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-filter]'); if (!b) return;
  filter = b.dataset.filter; localStorage.setItem(FILTER_KEY, filter); render();
});

const find = (el) => { const li = el.closest('li.item'); return li && todos.find((t) => String(t.id) === li.dataset.id); };

listEl.addEventListener('change', (e) => {
  if (e.target.matches('input[type=checkbox]')) { const t = find(e.target); if (t) patch(t, { done: e.target.checked }); }
});
listEl.addEventListener('click', (e) => {
  if (e.target.closest('.del')) { const t = find(e.target); if (t) remove(t); }
});
function startEdit(span) {
  const t = find(span); if (!t || isTmp(t.id)) return;
  const input = document.createElement('input');
  input.className = 'edit'; input.value = t.title; input.maxLength = 200;
  input.setAttribute('aria-label', 'Edytuj tytuł');
  let finished = false;
  const finish = (save) => {
    if (finished) return; finished = true;
    const v = input.value.trim();
    input.replaceWith(span);
    if (save && v && v !== t.title) patch(t, { title: v }); else render();
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  span.replaceWith(input); input.focus(); input.select();
}
listEl.addEventListener('dblclick', (e) => { const s = e.target.closest('.title'); if (s) startEdit(s); });
listEl.addEventListener('keydown', (e) => {
  // F2 na checkboksie = edycja tytułu z klawiatury
  if (e.key === 'F2' && e.target.matches('input[type=checkbox]')) startEdit(e.target.closest('li').querySelector('.title'));
  const h = e.target.closest('.handle');
  if (h && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    const li = h.closest('li'), before = flipMeasure();
    const sib = e.key === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling;
    if (!sib || sib.classList.contains('leaving')) return;
    if (e.key === 'ArrowUp') listEl.insertBefore(li, sib); else listEl.insertBefore(sib, li);
    flipPlay(before); h.focus(); commitOrder();
  }
});

// przeciąganie (HTML5 DnD, uchwyt)
let dragLi = null;
listEl.addEventListener('pointerdown', (e) => {
  const li = e.target.closest('.handle') && e.target.closest('li');
  if (li && !isTmp(li.dataset.id)) li.draggable = true;
});
listEl.addEventListener('dragstart', (e) => {
  dragLi = e.target.closest('li.item'); if (!dragLi) return;
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragLi.dataset.id);
  requestAnimationFrame(() => dragLi && dragLi.classList.add('dragging'));
});
listEl.addEventListener('dragover', (e) => {
  if (!dragLi) return; e.preventDefault();
  const others = [...listEl.children].filter((li) => li !== dragLi && !li.classList.contains('leaving'));
  const next = others.find((li) => { const r = li.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }) || null;
  if (next === dragLi.nextElementSibling) return;
  const before = flipMeasure();
  listEl.insertBefore(dragLi, next); flipPlay(before);
});
listEl.addEventListener('drop', (e) => e.preventDefault());
listEl.addEventListener('dragend', () => {
  if (!dragLi) return;
  dragLi.classList.remove('dragging'); dragLi.draggable = false; dragLi = null; commitOrder();
});

load();
