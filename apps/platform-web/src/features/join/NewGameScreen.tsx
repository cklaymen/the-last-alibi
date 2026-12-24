import { useEffect, useRef, useState } from "react";
import type { GameId } from "@party-games/platform-contracts";
import { Button, ErrorMessage, ScreenLayout, TextField, useT } from "@party-games/ui";
import { useErrorText } from "../../shared/errors/index.js";
import { homePath, navigate } from "../../shared/lib/router/index.js";
import { loadNickname } from "../nickname/index.js";
import { roomMessages } from "../room/index.js";
import { roomsApi, useSession } from "../session/index.js";
import { joinMessages } from "./i18n.js";
import { useJoinRoom } from "./useJoinRoom.js";

const isValidName = (name: string) => name.trim().length >= 2;

/**
 * `/games/<game>`: creates a room with that game. With a remembered nickname at once,
 * otherwise after the nickname form; the session then opens `/room/<code>`.
 */
export function NewGameScreen({ game }: { game: GameId }) {
  const t = useT(joinMessages);
  const tRoom = useT(roomMessages);
  const errorText = useErrorText();
  const { notice } = useSession();
  const { errorCode, isLoading, submit } = useJoinRoom();
  const [playerName, setPlayerName] = useState(loadNickname);
  const started = useRef(false);
  const name = playerName.trim();
  const canSubmit = isValidName(name) && !isLoading;
  const create = (nick: string) => void submit(() => roomsApi.create(nick, game));

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const remembered = loadNickname().trim();
    if (isValidName(remembered)) create(remembered);
  }, []); // only once, on entering the route

  const shown = errorCode ?? notice;
  return (
    <ScreenLayout
      header={
        <h1 className="m-0 text-center text-3xl font-bold text-brand-strong">
          {t("new_room_heading", { game: tRoom(`game_${game}`) })}
        </h1>
      }
    >
      <form
        className="flex flex-col gap-4.25"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) create(name);
        }}
      >
        <TextField
          aria-label={t("your_nickname")}
          autoComplete="nickname"
          maxLength={24}
          onChange={(event) => setPlayerName(event.target.value)}
          placeholder={t("nickname_placeholder")}
          value={playerName}
        />
        {shown ? <ErrorMessage message={errorText(shown)} /> : null}
        <Button type="submit" disabled={!canSubmit}>
          {t("create_room")}
        </Button>
      </form>
      <Button variant="secondary" onClick={() => navigate(homePath)}>
        {t("back_home")}
      </Button>
    </ScreenLayout>
  );
}
