// Wszystkie wywołania HTTP w jednym miejscu.
async function req(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Brak połączenia z serwerem');
  }
  if (res.status === 204) return null;
  let data = null;
  try { data = await res.json(); } catch { /* brak treści */ }
  if (!res.ok) throw new Error((data && data.error) || `Błąd serwera (${res.status})`);
  return data;
}

export const api = {
  list: () => req('GET', '/api/todos'),
  create: (title) => req('POST', '/api/todos', { title }),
  update: (id, patch) => req('PATCH', `/api/todos/${id}`, patch),
  remove: (id) => req('DELETE', `/api/todos/${id}`),
  clearDone: () => req('DELETE', '/api/todos?done=true'),
};
