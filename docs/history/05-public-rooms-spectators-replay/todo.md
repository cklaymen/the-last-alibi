> **Archiwum – lista zrealizowana (grudzień 2026).** Wszystkie punkty zostały wdrożone (przegląd partii serwowany na żądanie, nie wysyłany – `PD-29`); aktualny opis funkcji: [`docs/product/features.md`](../../product/features.md) §16–19, decyzje: [`docs/product/decisions.md`](../../product/decisions.md) `PD-26…31`. Bieżący backlog: [`docs/todo.md`](../../todo.md).

# TODO – partia 05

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

- [x] **Ekran końca gry na planszy:** po wygranej pokój **zostaje w fazie `FINISHED`** (już bez automatycznego powrotu do lobby). Wszyscy (gracze i widzowie) widzą planszę w stanie końcowym; sekcja akcji pokazuje wynik (zwycięzca / „Ostatni detektyw”, rozwiązanie z koperty) oraz przyciski **„Przegląd partii”** i – tylko host – **„Nowa gra”**. Inni widzą „Czekamy, aż host zacznie nową grę”.
- [x] **„Nowa gra”** (nowa komenda hosta, np. `room:new_game`): powrót do lobby tego samego pokoju (dzisiejsze `returnToLobby`: te same osoby, postacie zachowane, ale **można je zmieniać**, ustawienia zachowane, gracze nieobecni usuwani, nowe id gry). W lobby można też zmienić rolę gracz ⇄ widz. Podsumowanie „Ostatnia gra” w lobby zostaje. **„Nowa gra” nie startuje partii** – to osobny krok przez lobby, żeby przed kolejną grą mogli dołączyć nowi gracze: pokój publiczny wraca wtedy na listę („Czekają na graczy”), a grę uruchamia zwykły „Start” w lobby. Na ekranie końca gry nikt nowy nie dołącza (pokój nie jest na liście).
- [x] **Host nieobecny na ekranie końca gry:** jeśli host stanie się „away”, rolę hosta przejmuje następny obecny gracz (żeby pokój nie utknął). _(Decyzja projektowa.)_
- [x] **Dane do przeglądu:** domena zachowuje zakończoną partię (`play`) do startu kolejnej i zapamiętuje **stan początkowy** (pozycje pionków i broni – broń jest rozkładana losowo i nie ma jej w zdarzeniach). Czysta funkcja domeny wylicza **klatki**: klatka 0 = stan początkowy, klatka _n_ = stan po zdarzeniu _n_ z dziennika. Klatka zawiera: pionki, broń, odpadniętych graczy, aktywnego gracza, ostatni rzut, dla `card_shown` – **którą kartę pokazano** (z `reveals`, w tej samej kolejności co zdarzenia), oraz dla każdego gracza **zbiór kart, które znał w tym momencie** (własna ręka + karty pokazane jemu do tej pory + zajrzane karty w pokojach). Scenariusz testowy (`POST /testing/.../scenario`) ustawia stan początkowy przeglądu na stan po jego zastosowaniu.
- [x] **Wysyłka:** _(wdrożone na żądanie: `GET /rooms/:code/replay` – patrz odstępstwo w `todo-plan.md`)_ po zakończeniu gry serwer wysyła wszystkim w pokoju (także widzom i osobom, które dołączą później) jedno zdarzenie z pełnym przeglądem (np. `game:replay`: ręce wszystkich, koperta, karty w pokojach, klatki). Po zakończeniu gry **wszystko jest odkryte dla wszystkich** – to jedyny wyjątek od reguł prywatności i dotyczy wyłącznie zakończonej partii. Test API: przegląd nie jest wysyłany, dopóki gra trwa.
- [x] **Tryb przeglądu (UI):** ten sam układ ekranu gry; sekcja akcji zamienia się w pasek nawigacji: **⏮ Początek, ◀ Wstecz, „Krok n / N”, Dalej ▶, Koniec ⏭** (+ strzałki ←/→ na klawiaturze) oraz **„Zakończ przegląd”** (powrót do ekranu końca gry). Plansza rysuje pionki i broń z bieżącej klatki (bez animacji przy skokach o wiele kroków). Każdy przegląda we własnym tempie (stan lokalny w przeglądarce).
- [x] **Dziennik w przeglądzie:** wpisy są **numerowane** (numer = krok; numeracja widoczna zawsze, także w trakcie gry). W trybie przeglądu każdy wpis jest przyciskiem „Przejdź do kroku n”, bieżący wpis jest wyróżniony, a późniejsze przygaszone. Wpis „X pokazał kartę Y” pokazuje w przeglądzie także samą kartę.
- [x] **Odkryte karty + „co wiedział gracz”:** w przeglądzie sekcja „Karty” pokazuje tabelę wszystkich kart z właścicielem (ręce wszystkich, karty w pokojach, koperta). Selektor **„Wiedza gracza: [gracz]”** (domyślnie ja; dla widza – pierwszy gracz) zaznacza karty, które wybrany gracz **znał w bieżącym kroku** (np. ikona oka / wyróżnienie), a pozostałe są przygaszone. W dzienniku wpisy dotyczące wybranego gracza (karta pokazana jemu / przez niego) są wyróżnione.
- [x] **Przegląd z lobby:** do startu kolejnej gry w podsumowaniu „Ostatnia gra” jest przycisk „Przejrzyj partię” – otwiera ten sam tryb przeglądu. Po starcie nowej gry poprzedni przegląd znika (trzymamy tylko ostatnią partię, tylko w pamięci).

### Poza zakresem tej partii

Przegląd starszych partii niż ostatnia, trwałe zapisywanie przeglądów, wspólna (synchronizowana) nawigacja przeglądu dla wszystkich, czat widzów, dołączanie jako gracz do trwającej gry, wyszukiwanie/filtrowanie listy pokoi, nazwy pokoi.

### Dokumentacja (ostatnie zadanie planu)

`overview.md` (zakres, słownik: widz, przegląd, pokój publiczny), `features.md` (nowe sekcje: lista pokoi, widz, ekran końca gry, przegląd; zmiany w FR-HOME-*, FR-LOBBY-*, FR-LOG-*, tabela ustawień §4.1), `decisions.md` (`PD-16`, `PD-17` → *superseded*; nowe `PD-*` dla: widz tylko z widokiem publicznym, wszystko odkryte w przeglądzie, tylko ostatnia partia, domyślnie prywatny pokój), `protocol.md` (nowe pola, komendy, zdarzenia, kody błędów, przestrzeń `/rooms`), `architecture.md` + `adr.md` (publiczny kanał bez tokenu, klatki przeglądu w domenie), `testing.md` (prywatność widza i przeglądu), archiwizacja do `history/05-<temat>/`.

