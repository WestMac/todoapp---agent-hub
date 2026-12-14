
# Todo

Prosta lista zadań (vanilla JS, ES modules, zapis w `localStorage`).

## Uruchomienie

Moduły ES nie działają z `file://`, więc uruchom statyczny serwer w katalogu projektu:

```
npx serve .
# albo
python -m http.server 8000
```

i otwórz podany adres (np. http://localhost:8000).

## Testy

```
npm test
```

Używa wbudowanego `node:test`, bez zależności (Node 18+).
