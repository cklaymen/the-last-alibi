import type { ReactNode } from "react";
import { GameSlot } from "../features/game-slot/index.js";
import { JoinRoomScreen, JoinScreen, NewGameScreen } from "../features/join/index.js";
import { NicknameButton } from "../features/nickname/index.js";
import { GamePicker, myMember, RoomBar, RoomProvider, useRoom } from "../features/room/index.js";
import { useSession } from "../features/session/index.js";
import { roomPath, routeCode, useRoute } from "../shared/lib/router/index.js";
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
 * `/` → home; `/games/<game>` → create a room with that game; `/room/<code>` with its
 * session → the room (room bar + game picker or game), without → join-by-link.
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
      {route.name === "new-game" ? (
        <NewGameScreen key={route.game} game={route.game} />
      ) : code ? (
        session ? <Loading /> : <JoinRoomScreen key={code} code={code} />
      ) : (
        <JoinScreen />
      )}
    </Frame>
  );
}

/** Game picker without a game, else the game. */
function RoomContent() {
  const { room, myId, gameToken, send } = useRoom();

  if (!room.game) return <GamePicker />;
  const me = myMember(room, myId);
  if (!gameToken || !me) return <Loading />;
  return (
    <GameSlot
      game={room.game}
      token={gameToken.token}
      me={{ id: myId, nick: me.name, role: me.role }}
      basePath={roomPath(room.code)}
      onEvent={async (event) => {
        // role.requested (ADR-25): the room command; a refusal goes back to the game.
        const result = await send("room:set_role", { role: event.role });
        return result.ok ? null : { type: "role.refused", code: result.code };
      }}
    />
  );
}
