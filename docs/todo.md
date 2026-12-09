# TODO

Otwarty backlog / wymagania bieżącej partii prac. Cykl życia (todo → plan → aktualizacja dokumentacji → archiwum w `history/NN-<temat>/`): [`docs/README.md` → Work lifecycle](README.md#work-lifecycle-todo--plan--docs--history). Obecny stan aplikacji: [`docs/README.md`](README.md). Zakończone partie: [`history/`](history/README.md).

## Do zrobienia – partia 06: stan w Redisie, panel administratora, logi błędów

**Cel:** (1) deploy (restart API) **nie przerywa trwających gier**; (2) administrator widzi wszystkie pokoje i zakończone partie i może dyskretnie zajrzeć do pokoju; (3) błędy serwera i przeglądarki widać w panelu. Realizacja **po partii 05**.

**Zasada: maksymalnie prosto.** Redis jest zawsze (bez alternatywnej implementacji w pamięci). Panel administratora **reużywa istniejących widoków** (lista pokoi, widok widza, przegląd partii) – dokłada tylko to, czego zwykły użytkownik nie widzi.

### 1. Stan w Redisie

- [ ] **Redis zawsze:** kontener w `docker-compose.yml` (trwałość AOF, wolumen), `REDIS_URL` wymagany przez API (dev, testy API, e2e i CI też używają Redisa z kontenera). Implementacje repozytoriów w pamięci **usuwamy**. Biblioteka: `ioredis`.
- [ ] **W Redisie:** cały `Game` pokoju jako JSON pod kluczem pokoju (z przeglądem ostatniej partii) i sesje (token → pokój + członek). Repozytoria stają się asynchroniczne; zmieniają się tylko one i ich użytkownicy (`GameService`, `RoomsService`, gateway).
- [ ] **Zmiany jednego pokoju po kolei** (prosta kolejka na pokój w API), żeby dwa asynchroniczne odczyt-zapis się nie nadpisały. Jedna instancja API.
- [ ] **Timery:** stan gry trzyma **termin** upływu (tury / pokazania karty); po starcie API odliczanie wraca z pozostałym czasem (termin minął → akcja od razu).
- [ ] **Obecność** zostaje w pamięci (to stan połączeń): po starcie API członkowie dostają zwykły okres łaski na ponowne połączenie.
- [ ] **Wygasanie:** pokój znika z Redisa, gdy wszyscy wyjdą; dodatkowo TTL **24 h** od ostatniej zmiany (porzucone pokoje).
- [ ] **Test:** restart API w trakcie gry → gracze wracają do tej samej gry (karty, tura, timer).

### 2. Panel administratora (reużycie widoków)

- [ ] **Dostęp:** `/admin`, hasło `ADMIN_PASSWORD` z `.env` (bez kont). Przeglądarka trzyma hasło w `sessionStorage` i wysyła je w nagłówku przy zapytaniach administratora. Brak zmiennej → panel wyłączony.
- [ ] **Lista pokoi = ta sama lista co na ekranie głównym (partia 05)** w trybie administratora: dodatkowo pokoje **prywatne**, gry z wyłączonym oglądaniem, ekrany końca gry oraz **zakończone partie** (ostatnie 30 dni) jako kolejna sekcja; przy każdej pozycji **czas utworzenia** i **czas ostatniej aktywności** (= ostatnia zmiana stanu pokoju). Szczegółów trwających gier nie ma.
- [ ] **„Obserwuj” w trybie administratora** = zwykłe dołączenie jako widz (widok widza z partii 05), ale do **każdego** pokoju (także prywatnego / z wyłączonym oglądaniem / na ekranie końca gry) i **incognito**: domyślnie niewidoczny (nie ma go na liście widzów ani w licznikach). Obok nicku przycisk **„Ujawnij się” / „Ukryj się”** – wielokrotnie; ukrycie wygląda dla innych jak wyjście widza.
- [ ] **Zakończone partie:** zapisywane w Redisie w chwili końca gry (TTL **30 dni**); „Przegląd” otwiera **ten sam widok przeglądu** co w partii 05 (wszystko odkryte).

### 3. Logi błędów

- [ ] **Ograniczenie pamięci Redisa (obowiązkowe):** każda lista logów trzyma tylko **ostatnie 2000 wpisów** (po każdym dopisaniu przycięcie listy, np. `LPUSH` + `LTRIM`), a każde pole wpisu jest przycięte (komunikat i stack łącznie do ~4 KB) – więc lista zajmuje najwyżej ~8 MB niezależnie od liczby zgłoszeń. Spam z przeglądarki nie może tego przekroczyć.
- [ ] **Serwer:** domyślny logger Nest zostaje (stdout → `docker logs`); wpisy **warn/error** dodatkowo do listy w Redisie.
- [ ] **Przeglądarka:** `window.onerror`, nieobsłużone `Promise` i `ErrorBoundary` (komunikat + „Odśwież”, EN/PL) → `POST /client-errors` (komunikat, stack, adres, wersja buildu, kod pokoju; pola przycięte) → osobna lista w Redisie (te same limity).
- [ ] **Panel – logi:** prosta lista (najnowsze pierwsze), przełącznik serwer / przeglądarka, rozwinięcie pokazuje stack.
- [ ] **Rotacja `docker logs`** w compose (`json-file`, `max-size`/`max-file`).

### Poza zakresem tej partii

Wiele instancji API, konta / role administratorów, karty w trwających grach dla administratora, wyszukiwanie logów, alerty, metryki.

### Dokumentacja (ostatnie zadanie planu)

`overview.md`, `features.md` (panel administratora, raportowanie błędów), `decisions.md` (nowe `PD-*`: Redis zawsze, admin incognito, retencje 24 h / 30 dni / 2000), `protocol.md` (`/admin/*`, `POST /client-errors`, ukrycie/ujawnienie), `architecture.md` §7 (`REDIS_URL`, `ADMIN_PASSWORD`, compose) + `adr.md` (Redis jako jedyne źródło stanu, kolejka na pokój), `testing.md` (Redis w testach), root `README.md`, archiwizacja do `history/06-<temat>/`.

## Do naprawy

- [ ] **Niestabilny test e2e:** `apps/e2e/tests/game-start.spec.ts` – „players bar sits next to the zoom buttons, which stay visible with 6 players at 360 px” – nie przechodzi w ok. 50% uruchomień, także na czystym `main`. Ustalić przyczynę (najpewniej czekanie na układ/czcionki przy 6 graczach) i ustabilizować test.

## Otwarte z wcześniejszych planów (nieprzypisane, do decyzji)

Punkty, które nie zostały zrobione w `history/02-mvp-vertical-slices/plan.md`. Nie są zobowiązaniem – przed podjęciem warto potwierdzić, czy są nadal potrzebne.

- [ ] **CI:** GitHub Actions: install → build game/contracts → lint → typecheck → test → build → e2e (`playwright install --with-deps`).
- [ ] **Prettier** w repo (formatowanie, spójne z ESLint).
- [ ] **Dostępność:** testy `@axe-core/playwright` na każdym ekranie w obu motywach; focus trap w dialogach i obsługa planszy z klawiatury (sprawdzić stan obecny).
- [ ] **Testy wizualne:** zrzuty ekranu planszy i głównych widoków w obu motywach (`toHaveScreenshot`).
- [ ] **Pełne gry w e2e:** scenariusz 2- i 6-osobowy od lobby do zwycięzcy.
- [ ] **Projekt w Figmie:** eksport ekranów (mobile/desktop, oba motywy) i planszy jako SVG.
- [x] ~~**Trwałość (opcjonalnie):** PostgreSQL + Prisma …~~ → zastąpione przez partię 06 (Redis).

## Poza zakresem (świadomie)

Konta, czat, boty, ranking, gra offline, karty wskazówek, dołączanie **jako gracz** w trakcie gry, ręczne przekazanie roli gospodarza. (Pokoje publiczne i widzowie – zrealizowane w partii 05, [`history/05-public-rooms-spectators-replay/`](history/05-public-rooms-spectators-replay/).) Uzasadnienia: `docs/product/overview.md`, `docs/product/decisions.md`.
