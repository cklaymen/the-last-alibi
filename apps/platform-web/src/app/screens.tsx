import { useEffect, type ReactNode } from "react";
import { GameSlot } from "../features/game-slot/index.js";
import { JoinRoomScreen, JoinScreen } from "../features/join/index.js";
import { NicknameButton } from "../features/nickname/index.js";
import { GamePicker, myMember, RoomBar, RoomProvider, useRoom } from "../features/room/index.js";
import { useSession } from "../features/session/index.js";
import { gamePath, navigate, roomStatePath, routeCode, useRoute } from "../shared/lib/router/index.js";
import { AppHeader } from "./AppHeader.js";
import { Loading } from "./Loading.js";

function Frame({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      {header}
      {children}
    </div>
  );
}

/**
 * Picks the screen from the URL and the session:
 * `/` → home; `/room/<code>` or `/games/<game>/<code>` with its session → the room
 * (room bar + game picker or game), without → join-by-link.
 */
export function Screens() {
  const route = useRoute();
  const code = routeCode(route);
  const { status, session } = useSession();

  if (status === "restoring") return <Frame header={<AppHeader />}><Loading /></Frame>;

  if (code && session?.roomCode === code) {
    return (
      <RoomProvider>
        <Frame header={<AppHeader roomSlot={<NicknameButton />} />}>
          <RoomBar />
          <RoomContent />
        </Frame>
      </RoomProvider>
    );
  }

  return (
    <Frame header={<AppHeader />}>
      {code ? (
        session ? <Loading /> : <JoinRoomScreen key={code} code={code} />
      ) : (
        <JoinScreen />
      )}
    </Frame>
  );
}

/** Game picker without a game, else the game; keeps the URL in line with the room state. */
function RoomContent() {
  const { room, myId, gameToken } = useRoom();
  const path = roomStatePath(room.code, room.game);

  useEffect(() => navigate(path, { replace: true }), [path]);

  if (!room.game) return <GamePicker />;
  const me = myMember(room, myId);
  if (!gameToken || !me) return <Loading />;
  return (
    <GameSlot
      game={room.game}
      token={gameToken.token}
      me={{ id: myId, nick: me.name, role: me.role }}
      basePath={gamePath(room.game, room.code)}
    />
  );
}
