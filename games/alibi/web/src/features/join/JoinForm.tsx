import { useState } from "react";
import { useErrorText } from "../../shared/errors/index.js";
import { useT } from "@party-games/ui";
import { Button } from "@party-games/ui";
import { ErrorMessage } from "@party-games/ui";
import { TextField } from "@party-games/ui";
import { joinMessages } from "./i18n.js";
import { RoomCodeRow } from "./RoomCodeRow.js";

type Props = {
  playerName: string;
  onPlayerNameChange: (value: string) => void;
  isLoading: boolean;
  errorCode: string | null;
  onCreate: (playerName: string) => void;
  onJoin: (playerName: string, roomCode: string) => void;
};

export function JoinForm({ playerName, onPlayerNameChange, isLoading, errorCode, onCreate, onJoin }: Props) {
  const t = useT(joinMessages);
  const errorText = useErrorText();
  const [isJoining, setIsJoining] = useState(false);
  const name = playerName.trim();
  const hasName = name.length >= 2;

  return (
    <>
      <TextField
        aria-label={t("your_nickname")}
        autoComplete="nickname"
        maxLength={24}
        onChange={(event) => onPlayerNameChange(event.target.value)}
        placeholder={t("nickname_placeholder")}
        value={playerName}
      />
      {errorCode ? <ErrorMessage message={errorText(errorCode)} /> : null}
      <Button disabled={!hasName || isLoading} onClick={() => onCreate(name)}>
        {t("create_room")}
      </Button>
      {isJoining ? (
        <RoomCodeRow
          canJoin={hasName && !isLoading}
          onJoin={(code) => onJoin(name, code)}
        />
      ) : (
        <Button onClick={() => setIsJoining(true)}>{t("join_room")}</Button>
      )}
    </>
  );
}
