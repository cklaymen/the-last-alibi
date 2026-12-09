# TODO

Otwarty backlog / wymagania bieżącej partii prac. Cykl życia (todo → plan → aktualizacja dokumentacji → archiwum w `history/NN-<temat>/`): [`docs/README.md` → Work lifecycle](README.md#work-lifecycle-todo--plan--docs--history). Obecny stan aplikacji: [`docs/README.md`](README.md). Zakończone partie: [`history/`](history/README.md).

## Do zrobienia – partia 05: pokoje publiczne, widzowie, koniec gry i przegląd partii

**Cel:** dać możliwość grania z nieznajomymi (publiczna lista pokoi), oglądania cudzych gier i nauki z rozegranej partii (przegląd krok po kroku z odkrytymi kartami). Zasada nadrzędna: **możliwie proste rozwiązania** – bez trwałości, bez nagrań wielu partii, bez nowych bibliotek.

**Zmienia wcześniejsze decyzje:** `PD-16` (brak ekranu końca gry) i `PD-17` (brak widzów) – do oznaczenia jako *superseded* i zastąpienia nowymi `PD-*`; w `overview.md` usunąć z „Out of scope” publiczne wyszukiwanie pokoi i widzów (dołączanie **jako gracz** w trakcie gry nadal poza zakresem).

**Kolejność wdrażania:** 1 → 2 → 3 (lista pokoi korzysta z ustawień i roli widza; ekran końca gry jest niezależny, ale dotyka tych samych plików lobby).

**Wybrane podejście (z uzasadnieniem):**
- Widzowie jako **członkowie pokoju w domenie** (`packages/game`), nie tylko w API – reguły ról testowane w domenie, warstwy zgodne z architekturą.
- Lista pokoi przez **publiczny kanał Socket.IO** (bez tokenu), aktualizowany na żywo – zamiast odpytywania HTTP.
- Przegląd partii: serwer **zachowuje zakończoną partię** i czysta funkcja domeny wylicza z niej **listę klatek**; klient tylko przełącza klatki. Bez zapisu migawek w trakcie gry, bez logiki gry w przeglądarce.

### 1. Ustawienia pokoju + widzowie

- [x] **Nowe ustawienia pokoju** (host, tylko w lobby, jak pozostałe – `PD-13`):
  - `visibility`: `private` / `public`, **domyślnie `private`**.
  - `allowSpectators`: wł. / wył., **domyślnie wł.** – czy można dołączyć jako widz **do trwającej gry**.
  - W panelu ustawień osobna grupa „Pokój” (EN „Room”) z wyjaśnieniami (FR-LOBBY-5). Nie trafiają do sekcji „W tym pokoju” w ściądze zasad (to nie są zasady gry). Widoczne też w sekcji ustawień na ekranie gry (FR-LAYOUT-6).
- [x] **Rola w pokoju:** każdy członek pokoju jest **graczem** albo **widzem**. Pokój ma listę widzów obok listy graczy (domena: `Game.spectators`). Nicki unikalne w całym pokoju (gracze + widzowie, `NAME_TAKEN`).
- [x] **Dołączanie:** `POST /rooms/join` przyjmuje rolę (`player` domyślnie / `spectator`).
  - Lobby: można dołączyć jako gracz (jeśli jest miejsce, inaczej `GAME_FULL`) albo jako widz – **zawsze**, niezależnie od `allowSpectators`.
  - Trwająca gra: tylko jako widz i tylko gdy `allowSpectators` = wł. (nowy kod błędu np. `SPECTATORS_DISABLED`); jako gracz – nadal `GAME_NOT_IN_LOBBY`.
  - Ekran linku do pokoju (FR-HOME-4) pokazuje odpowiednie przyciski: „Dołącz” / „Obserwuj” zależnie od fazy i ustawień (`GET /rooms/:code` zwraca dodatkowo to, czego ekran potrzebuje: `allowSpectators`, liczba miejsc).
- [x] **Zmiana roli – tylko w lobby:** nowa komenda (np. `room:set_role { role }`). Gracz → widz zwalnia postać. Widz → gracz tylko przy wolnym miejscu (`GAME_FULL`). W trakcie gry i na ekranie końca gry – `GAME_NOT_IN_LOBBY`. Lobby pokazuje przełącznik „Gram / Oglądam” dla mnie i listę widzów pod listą graczy.
- [x] **Host a widz:** host może być widzem (zarządza pokojem, nie musi grać). Start gry wymaga ≥ 2 graczy z postaciami – widzowie się nie liczą. Gdy host opuszcza pokój, hostem zostaje następny **gracz**, a gdy graczy brak – następny widz. _(Decyzja projektowa – do potwierdzenia przy przeglądzie.)_
- [x] **Usuwanie:** host może usunąć widza **w każdej fazie** (ochrona przed trollami); graczy – jak dziś, tylko w lobby.
- [x] **Widz w trakcie gry widzi wyłącznie stan publiczny:** dostaje `room:state` i `game:state`, **nigdy** `game:private` (brak ręki, kart pokazanych, kart w pokojach, `reachable`). Test API: socket widza nie otrzymuje żadnych prywatnych danych (jak przy innych danych prywatnych). Komendy gry od widza → nowy kod (np. `NOT_A_PLAYER`).
- [x] **UI widza w grze:** baner „Oglądasz grę” w sekcji akcji (bez przycisków, bez podświetlenia „twoja kolej”), plansza, gracze, dziennik, ustawienia. Sekcja „Karty” (notatnik) ukryta – widz nie ma ręki ani notatek.
- [x] **Obecność widza:** jak gracz w lobby – po okresie łaski (`PRESENCE_GRACE_MS`) rozłączony widz jest usuwany z pokoju (w każdej fazie). Widz nie wpływa na tury ani timery.
- [x] **Limit widzów:** stała w domenie (np. `MAX_SPECTATORS = 20`); powyżej – `GAME_FULL` (lub osobny kod).

### 2. Lista publicznych pokoi

- [x] **Publiczny kanał Socket.IO bez tokenu** (osobna przestrzeń nazw, np. `/rooms`): po połączeniu serwer wysyła pełną listę (`rooms:list`), potem pełną listę ponownie po każdej zmianie publicznego pokoju (utworzenie, dołączenie/wyjście, zmiana ustawień, start/koniec gry, usunięcie), z ograniczeniem częstotliwości (np. max 1×/s). Żadnych komend od klienta. Uwierzytelniona przestrzeń gry bez zmian. _(Nowy wzorzec – dopisać ADR.)_
- [x] **Na liście tylko pokoje `public`.** Pozycja: kod, nick hosta, gracze `n/6`, liczba widzów, faza, skrót ustawień. Nigdy nicki pozostałych osób ani nic z gry.
- [x] **Dwie sekcje na ekranie głównym** (pod formularzem nicku):
  - „Czekają na graczy” – pokoje w lobby; przyciski **Dołącz** (gdy jest miejsce) i **Obserwuj**.
  - „Trwające gry” – gry w toku z `allowSpectators` = wł.; przycisk **Obserwuj**. Gry z wyłączonym oglądaniem i pokoje na ekranie końca gry nie są pokazywane.
  - Pusty stan: „Brak publicznych pokoi – utwórz własny”.
- [x] **Dołączanie z listy** używa nicku z pola na ekranie głównym (walidacja jak dziś, 2–24 znaki); błędy (`GAME_FULL`, `NAME_TAKEN`, `SPECTATORS_DISABLED`, pokój zniknął) pokazywane po przetłumaczeniu.
- [x] **Skrót konfiguracji:** rząd małych ikon (limit tury, limit pokazania karty, karty w pokojach, automatyczne notatki, miejsce oskarżenia, …) z tooltipem (wspólny `Tooltip`, FR-APP-9) wyliczającym wszystkie ustawienia słownie; pełna nazwa w `aria-label`.

### 3. Ekran końca gry, nowa gra i przegląd partii

- [ ] **Ekran końca gry na planszy:** po wygranej pokój **zostaje w fazie `FINISHED`** (już bez automatycznego powrotu do lobby). Wszyscy (gracze i widzowie) widzą planszę w stanie końcowym; sekcja akcji pokazuje wynik (zwycięzca / „Ostatni detektyw”, rozwiązanie z koperty) oraz przyciski **„Przegląd partii”** i – tylko host – **„Nowa gra”**. Inni widzą „Czekamy, aż host zacznie nową grę”.
- [x] **„Nowa gra”** (nowa komenda hosta, np. `room:new_game`): powrót do lobby tego samego pokoju (dzisiejsze `returnToLobby`: te same osoby, postacie zachowane, ale **można je zmieniać**, ustawienia zachowane, gracze nieobecni usuwani, nowe id gry). W lobby można też zmienić rolę gracz ⇄ widz. Podsumowanie „Ostatnia gra” w lobby zostaje. **„Nowa gra” nie startuje partii** – to osobny krok przez lobby, żeby przed kolejną grą mogli dołączyć nowi gracze: pokój publiczny wraca wtedy na listę („Czekają na graczy”), a grę uruchamia zwykły „Start” w lobby. Na ekranie końca gry nikt nowy nie dołącza (pokój nie jest na liście).
- [x] **Host nieobecny na ekranie końca gry:** jeśli host stanie się „away”, rolę hosta przejmuje następny obecny gracz (żeby pokój nie utknął). _(Decyzja projektowa.)_
- [x] **Dane do przeglądu:** domena zachowuje zakończoną partię (`play`) do startu kolejnej i zapamiętuje **stan początkowy** (pozycje pionków i broni – broń jest rozkładana losowo i nie ma jej w zdarzeniach). Czysta funkcja domeny wylicza **klatki**: klatka 0 = stan początkowy, klatka _n_ = stan po zdarzeniu _n_ z dziennika. Klatka zawiera: pionki, broń, odpadniętych graczy, aktywnego gracza, ostatni rzut, dla `card_shown` – **którą kartę pokazano** (z `reveals`, w tej samej kolejności co zdarzenia), oraz dla każdego gracza **zbiór kart, które znał w tym momencie** (własna ręka + karty pokazane jemu do tej pory + zajrzane karty w pokojach). Scenariusz testowy (`POST /testing/.../scenario`) ustawia stan początkowy przeglądu na stan po jego zastosowaniu.
- [x] **Wysyłka:** _(wdrożone na żądanie: `GET /rooms/:code/replay` – patrz odstępstwo w `todo-plan.md`)_ po zakończeniu gry serwer wysyła wszystkim w pokoju (także widzom i osobom, które dołączą później) jedno zdarzenie z pełnym przeglądem (np. `game:replay`: ręce wszystkich, koperta, karty w pokojach, klatki). Po zakończeniu gry **wszystko jest odkryte dla wszystkich** – to jedyny wyjątek od reguł prywatności i dotyczy wyłącznie zakończonej partii. Test API: przegląd nie jest wysyłany, dopóki gra trwa.
- [ ] **Tryb przeglądu (UI):** ten sam układ ekranu gry; sekcja akcji zamienia się w pasek nawigacji: **⏮ Początek, ◀ Wstecz, „Krok n / N”, Dalej ▶, Koniec ⏭** (+ strzałki ←/→ na klawiaturze) oraz **„Zakończ przegląd”** (powrót do ekranu końca gry). Plansza rysuje pionki i broń z bieżącej klatki (bez animacji przy skokach o wiele kroków). Każdy przegląda we własnym tempie (stan lokalny w przeglądarce).
- [ ] **Dziennik w przeglądzie:** wpisy są **numerowane** (numer = krok; numeracja widoczna zawsze, także w trakcie gry). W trybie przeglądu każdy wpis jest przyciskiem „Przejdź do kroku n”, bieżący wpis jest wyróżniony, a późniejsze przygaszone. Wpis „X pokazał kartę Y” pokazuje w przeglądzie także samą kartę.
- [ ] **Odkryte karty + „co wiedział gracz”:** w przeglądzie sekcja „Karty” pokazuje tabelę wszystkich kart z właścicielem (ręce wszystkich, karty w pokojach, koperta). Selektor **„Wiedza gracza: [gracz]”** (domyślnie ja; dla widza – pierwszy gracz) zaznacza karty, które wybrany gracz **znał w bieżącym kroku** (np. ikona oka / wyróżnienie), a pozostałe są przygaszone. W dzienniku wpisy dotyczące wybranego gracza (karta pokazana jemu / przez niego) są wyróżnione.
- [ ] **Przegląd z lobby:** do startu kolejnej gry w podsumowaniu „Ostatnia gra” jest przycisk „Przejrzyj partię” – otwiera ten sam tryb przeglądu. Po starcie nowej gry poprzedni przegląd znika (trzymamy tylko ostatnią partię, tylko w pamięci).

### Poza zakresem tej partii

Przegląd starszych partii niż ostatnia, trwałe zapisywanie przeglądów, wspólna (synchronizowana) nawigacja przeglądu dla wszystkich, czat widzów, dołączanie jako gracz do trwającej gry, wyszukiwanie/filtrowanie listy pokoi, nazwy pokoi.

### Dokumentacja (ostatnie zadanie planu)

`overview.md` (zakres, słownik: widz, przegląd, pokój publiczny), `features.md` (nowe sekcje: lista pokoi, widz, ekran końca gry, przegląd; zmiany w FR-HOME-*, FR-LOBBY-*, FR-LOG-*, tabela ustawień §4.1), `decisions.md` (`PD-16`, `PD-17` → *superseded*; nowe `PD-*` dla: widz tylko z widokiem publicznym, wszystko odkryte w przeglądzie, tylko ostatnia partia, domyślnie prywatny pokój), `protocol.md` (nowe pola, komendy, zdarzenia, kody błędów, przestrzeń `/rooms`), `architecture.md` + `adr.md` (publiczny kanał bez tokenu, klatki przeglądu w domenie), `testing.md` (prywatność widza i przeglądu), archiwizacja do `history/05-<temat>/`.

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

Konta, czat, boty, ranking, gra offline, karty wskazówek, dołączanie **jako gracz** w trakcie gry, ręczne przekazanie roli gospodarza. (Pokoje publiczne i widzowie – partia 05 powyżej.) Uzasadnienia: `docs/product/overview.md`, `docs/product/decisions.md`.
