> **Archiwum – lista zrealizowana (grudzień 2026).** Wszystkie punkty zostały wdrożone. Doprecyzowania z realizacji: bez `game` tworzenie pokoju nadal od razu wybiera jedyną grę katalogu; zamiast `ctx.setRole` są eventy ADR-25 (`ctx.emit({ type: "role.requested" })`, `ctx.events` → `role.refused`); w Alibi „Zrezygnuj” to EN „Give up my seat”; dev host obsługuje `role.requested` przez nowe testowe API gry `POST /testing/sessions/:id/role` i podmienia grę bez przeładowania strony; postać czekająca na nowy token jest wybierana tylko w montażu z tokenem gracza (stary montaż widza mógł już widzieć siebie na liście graczy). Aktualny opis: [`docs/product/features.md`](../../product/features.md) FR-APP-1, FR-HOME-1/2/4/5, FR-ROOM-1/2/4, FR-LOBBY-2/8, FR-SPEC-1/2, FR-ROOMS-4; decyzje [`docs/product/decisions.md`](../../product/decisions.md) `PD-39…41`; [`docs/technical/adr.md`](../../technical/adr.md) `ADR-25`, `ADR-26`; [`docs/technical/protocol.md`](../../technical/protocol.md) A.1, A.2, B.3, B.4; [`docs/technical/architecture.md`](../../technical/architecture.md) §3, §4. Bieżący backlog: [`docs/todo.md`](../../todo.md).

# TODO – partia 08

## Partia 08: adres pokoju, role przez postacie, zwijany pasek pokoju

**Zasada: maksymalnie prosto**, realizacja po kolei w jednym wątku (bez agentów), pełny zestaw testów na końcu.

### 1. Jeden adres pokoju
- [x] Pokój ma zawsze adres `/room/<kod>` (także z wybraną grą); znika trasa `/games/<gra>/<kod>`, `roomStatePath` i podmiana adresu w `RoomContent`; `basePath` gry = `/room/<kod>`.
- [x] `/games/<gra>` (trasa shella): zapamiętany nick → od razu tworzy pokój z tą grą, bez nicku → formularz nicku; potem `/room/<kod>`. `createRoomSchema` dostaje opcjonalne `game`.
- [x] `docker/nginx.conf` + proxy Vite: dokładnie `/games/<gra>` → shell; reguła `/games/alibi/<cyfry>` znika.

### 2. Bez zbędnej pustej przestrzeni
- [x] Przyczyna: `ScreenLayout` (`pt-[max(16px,calc(40dvh-192px))]` + `mt-auto`) – układ strony głównej użyty też w wyborze gry i lobby Alibi.
- [x] `ScreenLayout` dostaje prop `top` (bez odstępu 40dvh i `mt-auto`) – używają go `GamePicker` i `LobbyScreen`: nagłówek u góry, treść zaraz pod nim, standardowy odstęp.

### 3. Role wynikają z wyboru postaci
- [x] Każdy wchodzi do pokoju jako widz (także twórca); `role` znika z `POST /rooms/join`, znika `RoleToggle`; na ekranie linku jeden przycisk „Dołącz”.
- [x] Komunikacja eventami przez `ctx` (ADR-25): gra wysyła `ctx.emit({ type: "role.requested", role })` → shell wysyła istniejące `room:set_role`; odmowa wraca do gry jako event `role.refused { code }`. Typy eventów w game-sdk.
- [x] Lobby Alibi: widz klika wolną postać → `role.requested` (player) → po przeładowaniu gry z nowym tokenem postać wybiera się sama (zapamiętana w module); gracz ma „Zrezygnuj” → `role.requested` (spectator). Odmowa gry (`GAME_FULL`) widoczna w lobby.
- [x] Usunąć ustawienie `allowSpectators` (i `SPECTATORS_DISABLED`): oglądanie zawsze dozwolone – pokój publiczny z listy, prywatny przez link, także w trakcie gry.

### 4. Zwijany pasek pokoju na górze
- [x] Zwinięty pasek = jedna linia: `#<kod>`, nazwa gry (albo „Wybór gry”), ikonka gracza + liczba graczy, strzałka rozwinięcia.
- [x] Rozwinięty: akcje (kopiuj link, zmień grę, opuść), członkowie, ustawienia (tylko „Widoczność”).
- [x] Domyślnie zwinięty, gdy gra jest wybrana; rozwinięty przy wyborze gry.
- [x] Desktop: `lg:grid-cols-[2fr_1fr]` (członkowie | akcje + ustawienia), ustawienia jako zwarte wiersze etykieta–kontrolka.

### 5. Testy i dokumentacja (ostatnie zadanie)
- [x] e2e: `apps/e2e` (adresy, `joinByLink`, rozwijanie paska, brak przełącznika roli) i `games/alibi/e2e` (widz wybiera postać → gracz).
- [x] `features.md`, `protocol.md` (join bez `role`, `ctx.setRole`, `game` przy tworzeniu, brak `allowSpectators`), `decisions.md` + `adr.md` (adres pokoju, role przez postacie), `architecture.md` (routing nginx); archiwizacja do `history/NN-<temat>/`.
