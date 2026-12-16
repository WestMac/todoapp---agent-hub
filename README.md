# todoapp

Prosty serwer REST (Node ≥ 18, bez zależności) z trwałym zapisem w pliku JSON i statycznym frontendem z `public/`.

## Uruchomienie

```
npm start            # http://127.0.0.1:8080
PORT=8099 npm start  # inny port
npm test             # testy (node --test)
```

Zmienne: `PORT` (domyślnie 8080), `DATA_FILE` (domyślnie `data/todos.json`).
Zapis jest atomowy (plik tymczasowy + fsync + rename), dane przeżywają restart.

## API

Todo: `{id: string, title: string, done: boolean, createdAt: ISO string, order: number}`

| Metoda | Ścieżka | Odpowiedź |
|---|---|---|
| GET | `/api/todos` | 200 `[Todo]` posortowane po `order` |
| POST | `/api/todos` `{title}` | 201 `Todo`; pusty/ponad 200 znaków → 400 |
| PATCH | `/api/todos/:id` `{title?, done?, order?}` | 200 `Todo`; brak id → 404 |
| DELETE | `/api/todos/:id` | 204 |
| DELETE | `/api/todos?done=true` | 204 (usuwa ukończone) |
| GET | `/api/health` | 200 `{ok:true}` |

Błędy mają postać `{error: string}`; body JSON ograniczone do 16 KB (413).
