import { useEffect, useState } from "react";
import type { MemberRole, RoomInfo } from "@mystery-game/contracts";
import { useErrorText } from "../../shared/errors/index.js";
import { useT } from "../../shared/i18n/index.js";
import { homePath, navigate } from "../../shared/lib/router/index.js";
import { Button } from "../../shared/ui/Button.js";
import { ErrorMessage } from "../../shared/ui/ErrorMessage.js";
import { ScreenLayout } from "../../shared/ui/ScreenLayout.js";
import { TextField } from "../../shared/ui/TextField.js";
import { loadNickname } from "../nickname/index.js";
import { ApiError, roomsApi, useSession } from "../session/index.js";
import { joinMessages } from "./i18n.js";
import { useJoinRoom } from "./useJoinRoom.js";

/**
 * `/room/<code>` without a session (an invite link): heading "Join room <code>",
 * nickname pre-filled with the remembered one. Loads the room info up front and offers
 * "Join" (lobby with a free seat) and/or "Watch" (lobby, or a running game that allows spectators).
 */
export function JoinRoomScreen({ code }: { code: string }) {
  const t = useT(joinMessages);
  const errorText = useErrorText();
  const { notice } = useSession();
  const { errorCode, setErrorCode, isLoading, submit } = useJoinRoom();
  const [playerName, setPlayerName] = useState(loadNickname);
  /** undefined = loading, null = unknown (request failed, the server decides on join). */
  const [info, setInfo] = useState<RoomInfo | null | undefined>(undefined);
  const [missing, setMissing] = useState(false);
  const name = playerName.trim();
  const canSubmit = name.length >= 2 && !isLoading;

  useEffect(() => {
    let active = true;
    roomsApi.info(code).then(
      (next) => {
        if (active) setInfo(next);
      },
      (error: unknown) => {
        if (!active) return;
        // Only a definite "no such room" blocks joining; anything else is retried by Join.
        if (error instanceof ApiError && error.code === "ROOM_NOT_FOUND") {
          setMissing(true);
          setErrorCode("ROOM_NOT_FOUND");
        } else setInfo(null);
      },
    );
    return () => {
      active = false;
    };
  }, [code, setErrorCode]);

  const roles = missing || info === undefined ? [] : availableRoles(info);
  const closedReason = info && roles.length === 0 ? (info.phase === "IN_PROGRESS" ? "SPECTATORS_DISABLED" : "GAME_NOT_IN_LOBBY") : null;
  const shown = errorCode ?? closedReason ?? notice;
  const join = (role: MemberRole) => {
    if (canSubmit) void submit(() => roomsApi.join(name, code, role));
  };

  return (
    <ScreenLayout
      header={
        <h1 className="m-0 text-center text-3xl font-bold text-brand-strong">
          {t("join_room_heading", { code })}
        </h1>
      }
    >
      <form
        className="flex flex-col gap-4.25"
        onSubmit={(event) => {
          event.preventDefault();
          if (roles[0]) join(roles[0]);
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
        {roles.map((role) => (
          <Button key={role} disabled={!canSubmit} onClick={() => join(role)}>
            {t(role === "player" ? "join" : "watch")}
          </Button>
        ))}
      </form>
      <Button variant="secondary" onClick={() => navigate(homePath)}>
        {t("create_instead")}
      </Button>
    </ScreenLayout>
  );
}

/** Roles the link screen offers; both when the room info is unknown. */
function availableRoles(info: RoomInfo | null): MemberRole[] {
  if (!info) return ["player", "spectator"];
  if (info.phase === "LOBBY")
    return info.playerCount < info.maxPlayers ? ["player", "spectator"] : ["spectator"];
  return info.phase === "IN_PROGRESS" && info.allowSpectators ? ["spectator"] : [];
}
