> **Archiwum – lista zrealizowana (grudzień 2026).** Wszystkie punkty zostały wdrożone. Doprecyzowania z realizacji (platforma nie zna fazy gry): nieobecny gracz po okresie łaski → platforma prosi grę o usunięcie (`kicked`), w konfiguracji znika z gry i pokoju, w trakcie partii zostaje „away”; dołączanie jako widz po wyborze gry wymaga `allowSpectators`; lista publiczna pokazuje każdy publiczny pokój niezależnie od fazy gry; nieobecny gospodarz jest zastępowany w każdej fazie; nowy kod `GAME_ALREADY_SELECTED`; komenda `room:leave`. Aktualny opis: [`docs/product/features.md`](../../product/features.md) §1–4, 14, 16–18, decyzje [`docs/product/decisions.md`](../../product/decisions.md) `PD-32…38`, [`docs/technical/adr.md`](../../technical/adr.md) `ADR-22…24`, [`docs/technical/architecture.md`](../../technical/architecture.md), [`docs/technical/protocol.md`](../../technical/protocol.md). Bieżący backlog: [`docs/todo.md`](../../todo.md).

# TODO – partia 07

## Partia 07: Party Games – platforma gier (shell + gry jako mikrofrontendy)

**Cel:** platforma gier imprezowych **Party Games**. Pod `/` działa aplikacja platformy (shell), a każda gra jest **osobną, niezależną aplikacją** (własne API i własny front) osadzaną w shellu przez **Module Federation**. Na razie jedna gra: The Last Alibi (`/games/alibi`). Decyzje: ADR-22…24 w `technical/adr.md`. Plan zadań: `todo-plan.md`.

**Zasada: maksymalnie prosto.** Bez nowych funkcji poza opisanymi niżej – przenosimy to, co jest, w nowe miejsca. Czat, konta, rankingi i historia gier przyjdą później, ale ich miejsce to platforma.

**Kolejność:** partia 07 **przed** 06. Partia 06 jest już opisana pod nowy podział (osobny Redis w każdym serwisie).

### 1. Podział odpowiedzialności

- [x] **Platforma (shell + `platform-api`):**
  - nawigacja (pasek u góry),
  - nick, motyw, język,
  - pokoje: tworzenie, dołączanie przez kod/link, role gracz/widz, wyrzucanie, widoczność publiczna, zgoda na widzów,
  - lista publicznych pokoi,
  - obecność: online / offline / away,
  - wybór gry, sesja gry (utworzenie, zamknięcie).
- [x] **Gra (`alibi-api` + `alibi-web`):** wyłącznie mechanika:
  - konfiguracja przed startem (postacie, zasady domowe),
  - rozgrywka,
  - projekcje (co widzi gracz, a co widz),
  - timery,
  - ekran końca, „Nowa gra” z tymi samymi graczami,
  - przegląd partii.
- [x] **Kto gra, decyduje gra.** Platforma prosi grę o dodanie gracza. Gra przyjmuje go albo odmawia: pełny skład albo partia już trwa. Przy odmowie członek zostaje widzem, jeśli pokój na to pozwala.
- [x] **Obecność:** fakt ustala platforma, skutek – gra. Platforma wysyła zdarzenie (`player.presence`), a gra stosuje swoją regułę (pomija turę, pokazuje kartę automatycznie, usuwa gracza w fazie konfiguracji).
- [x] **Widzowie:** platforma decyduje, kto jest widzem (rola w tokenie). Gra decyduje, co widz widzi.

### 2. Pokój i przepływ

- [x] Strona główna (shell): utwórz pokój / dołącz kodem / lista publicznych pokoi.
- [x] **Widok pokoju = pasek pokoju + obszar treści.** Pasek pokoju jest widoczny zawsze, także w trakcie gry:
  - kod pokoju i przycisk **„Kopiuj link zaproszenia”**,
  - członkowie z rolą i obecnością (zmiana roli, wyrzucanie),
  - ustawienia pokoju dla gospodarza (widoczność, widzowie),
  - **„Zmień grę”** (gospodarz).
- [x] **Obszar treści:**
  - bez wybranej gry: **wybór gry** – karty gier z liczbą graczy („Alibi · 2–6 graczy”); gdy w katalogu jest jedna gra, wybiera się sama przy tworzeniu pokoju;
  - po wyborze: front gry (konfiguracja → rozgrywka → koniec). Nie ma osobnego ekranu lobby pokoju ani przycisku „Przejdź do gry”.
- [x] Adresy:
  - `/room/<kod>` – wybór gry,
  - `/games/alibi/<kod>` – gra.

  Oba działają jako link zaproszenia: shell przekierowuje na właściwy zależnie od stanu pokoju. „Kopiuj link zaproszenia” kopiuje `/room/<kod>`.
- [x] **Dołączanie przez link w dowolnym momencie.** Nowa osoba wybiera nick i rolę (domyślnie gracz).
  - Do startu partii, gdy jest miejsce, trafia od razu do konfiguracji gry jako gracz.
  - Gdy gra odmówi (pełny skład albo partia trwa), zostaje widzem, jeśli pokój na to pozwala; inaczej dostaje komunikat.
- [x] **Zmiana roli i wyrzucenie gracza** działają, dopóki gra się zgadza (w Alibi: w fazie konfiguracji). Wyjście gracza z pokoju w trakcie partii gra traktuje jak trwałą nieobecność.
- [x] Po „Nowej grze” (powrót do konfiguracji) widz może znów zostać graczem.
- [x] **Limit graczy:**
  - platforma zna min/max z katalogu gier (pokazuje je przy wyborze gry);
  - pilnuje ich gra: odrzuca nadmiarowych graczy, a start jest możliwy dopiero od minimum.
- [x] **„Zmień grę”** (gospodarz, z potwierdzeniem): sesja gry się zamyka, wszyscy wracają do wyboru gry. Po wyborze nowej gry gracze dochodzą do niej w tej samej kolejności, a nadmiarowi zostają widzami.
- [x] **Lista publicznych pokoi:** gospodarz, gra, liczba graczy (z maksimum gry), liczba widzów i jeden przycisk „Dołącz”. Zasady domowe gry nie są już pokazywane.

### 3. Niezależne gry

- [x] Grę da się uruchomić i testować **bez platformy** (tryb standalone): `alibi-api` + `alibi-web` z prostą stroną testową, która tworzy sesję i daje link dla każdego gracza i widza.
- [x] Gra nie importuje nic z platformy poza `@party-games/game-sdk` (kontrakt) i `@party-games/ui` (wspólny wygląd). Pilnuje tego lint.
- [x] Testy e2e gry działają bez platformy. Testy e2e platformy obejmują przepływ pokój → gra.

### Poza zakresem tej partii

Czat, konta, ranking, historia gier, wynik gry wysyłany do platformy (kontrakt dodamy razem z historią), druga gra, Redis i panel administratora (partia 06), osobne obrazy Docker dla frontów gier, zmiana nazw pakietów `@mystery-game/*`, domena produkcyjna.

### Dokumentacja (ostatnie zadanie planu)

Pliki:
- `overview.md` (Party Games, słownik: pokój, sesja gry, katalog gier),
- `features.md` (shell / pokój / gra),
- `decisions.md` (nowe `PD-*`: o składzie decyduje gra, dołączanie przez link do startu partii, „Zmień grę”, lista publicznych pokoi bez zasad domowych),
- `architecture.md` (nowa struktura, MF, kontrakt, §7 zmienne),
- `protocol.md` (API platformy, API sesji gry, JWT),
- `testing.md` (dwa poziomy e2e, tryb standalone),
- `CLAUDE.md` i root `README.md`.

Na koniec archiwizacja do `history/07-game-platform/`.
