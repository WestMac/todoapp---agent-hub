import { createStore } from './store.js';

const store = createStore();
const $ = (id) => document.getElementById(id);
const listEl = $('list');
const input = $('new-title');
let editingId = null;

const getFilter = () => {
  const f = location.hash.replace('#/', '');
  return ['active', 'done'].includes(f) ? f : 'all';
};

function el(tag, props = {}, cls) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  if (cls) e.className = cls;
  return e;
}

function renderItem(todo) {
  const li = el('li', {}, todo.done ? 'done' : '');
  const cb = el('input', { type: 'checkbox', checked: todo.done });
  cb.setAttribute('aria-label', `Zrobione: ${todo.title}`);
  cb.addEventListener('change', () => store.toggle(todo.id));
  li.append(cb);

  if (editingId === todo.id) {
    const ed = el('input', { type: 'text', value: todo.title }, 'edit');
    ed.setAttribute('aria-label', 'Edytuj zadanie');
    let finished = false;
    const finish = (save) => {
      if (finished) return;
      finished = true;
      editingId = null;
      if (save && ed.value.trim() !== todo.title) store.edit(todo.id, ed.value.trim());
      else render();
    };
    ed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    ed.addEventListener('blur', () => finish(true));
    li.append(ed);
    queueMicrotask(() => { ed.focus(); ed.select(); });
  } else {
    const t = el('span', { textContent: todo.title, tabIndex: 0 }, 'title');
    t.title = 'Kliknij dwukrotnie (lub Enter), aby edytować';
    const startEdit = () => { editingId = todo.id; render(); };
    t.addEventListener('dblclick', startEdit);
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter') startEdit(); });
    li.append(t);
  }

  const del = el('button', { type: 'button', textContent: '✕' }, 'del');
  del.setAttribute('aria-label', `Usuń: ${todo.title}`);
  del.addEventListener('click', () => store.remove(todo.id));
  li.append(del);
  return li;
}

function render() {
  const filter = getFilter();
  listEl.replaceChildren(...store.list(filter).map(renderItem));
  const c = store.counts();
  $('count').textContent = `${c.active} do zrobienia`;
  $('clear').disabled = c.done === 0;
  document.querySelectorAll('#filters a').forEach((a) =>
    a.setAttribute('aria-current', String(a.dataset.filter === filter)));
}

$('add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  try { store.add(input.value); input.value = ''; } catch { /* pusty tytuł */ }
  input.focus();
});
$('clear').addEventListener('click', () => store.clearCompleted());
window.addEventListener('hashchange', render);
store.subscribe(render);
render();
