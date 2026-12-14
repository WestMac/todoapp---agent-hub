const uuid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function createStore(storage = globalThis.localStorage, key = 'todos') {
  const listeners = new Set();
  let todos = [];
  try {
    const parsed = JSON.parse(storage.getItem(key));
    if (Array.isArray(parsed)) todos = parsed;
  } catch {}

  const commit = () => {
    try { storage.setItem(key, JSON.stringify(todos)); } catch {}
    listeners.forEach((fn) => fn());
  };
  const find = (id) => todos.find((t) => t.id === id);

  return {
    list(filter = 'all') {
      const f = filter === 'active' ? (t) => !t.done : filter === 'done' ? (t) => t.done : () => true;
      return todos.filter(f).map((t) => ({ ...t }));
    },
    add(title) {
      title = String(title ?? '').trim();
      if (!title) throw new Error('Title must not be empty');
      const todo = { id: uuid(), title, done: false, createdAt: Date.now() };
      todos.push(todo);
      commit();
      return { ...todo };
    },
    toggle(id) {
      const t = find(id);
      if (!t) return;
      t.done = !t.done;
      commit();
    },
    edit(id, title) {
      const t = find(id);
      if (!t) return;
      title = String(title ?? '').trim();
      if (title) t.title = title;
      else todos = todos.filter((x) => x !== t);
      commit();
    },
    remove(id) {
      if (!find(id)) return;
      todos = todos.filter((t) => t.id !== id);
      commit();
    },
    clearCompleted() {
      if (!todos.some((t) => t.done)) return;
      todos = todos.filter((t) => !t.done);
      commit();
    },
    counts() {
      const done = todos.filter((t) => t.done).length;
      return { all: todos.length, active: todos.length - done, done };
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
