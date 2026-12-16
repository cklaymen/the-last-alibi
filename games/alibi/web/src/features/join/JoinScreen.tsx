import { useState } from "react";
import { useT } from "../../shared/i18n/index.js";
import { ScreenLayout } from "../../shared/ui/ScreenLayout.js";
import { loadNickname } from "../nickname/index.js";
import { PublicRooms, usePublicRooms } from "../public-rooms/index.js";
import { roomsApi, useSession } from "../session/index.js";
import { joinMessages } from "./i18n.js";
import { JoinForm } from "./JoinForm.js";
import { useJoinRoom } from "./useJoinRoom.js";

export function JoinScreen() {
  const t = useT(joinMessages);
  const { errorCode, isLoading, submit } = useJoinRoom();
  const { notice } = useSession();
  const { rooms } = usePublicRooms();
  const [playerName, setPlayerName] = useState(loadNickname);
  const name = playerName.trim();

  return (
    <ScreenLayout
      header={
        <p className="m-0 text-center text-2xl text-brand-strong">{t("tagline")}</p>
      }
      footer={
        <p className="m-0 text-xs text-muted">{t("version", { version: __APP_VERSION__ })}</p>
      }
    >
      <JoinForm
        playerName={playerName}
        onPlayerNameChange={setPlayerName}
        isLoading={isLoading}
        errorCode={errorCode ?? notice}
        onCreate={(name) => void submit(() => roomsApi.create(name))}
        onJoin={(name, code) => void submit(() => roomsApi.join(name, code))}
      />
      <PublicRooms
        rooms={rooms}
        canJoin={name.length >= 2 && !isLoading}
        onJoin={(code, role) => void submit(() => roomsApi.join(name, code, role))}
      />
    </ScreenLayout>
  );
}
