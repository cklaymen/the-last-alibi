import { useState, type ReactNode } from "react";
import { GameSlot, type GameSlots } from "../features/game-slot/index.js";
import { JoinRoomScreen, JoinScreen, NewGameScreen } from "../features/join/index.js";
import { NicknameButton } from "../features/nickname/index.js";
import { GamePicker, LeaveRoomDialog, myMember, RoomBar, RoomProvider, useRoom } from "../features/room/index.js";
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
        <RoomScreen />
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

/**
 * Room bar + content. Holds what the game reports and gets (ADR-27): `playing` (reset when the
 * game changes) collapses the bar; the bar's slot containers go to the game.
 */
function RoomScreen() {
  const { room } = useRoom();
  const [playing, setPlaying] = useState(false);
  const [shownGame, setShownGame] = useState(room.game);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [leaving, setLeaving] = useState(false);
  if (shownGame !== room.game) {
    setShownGame(room.game);
    setPlaying(false);
  }
  return (
    <Frame header={<AppHeader roomSlot={<NicknameButton />} onHome={() => setLeaving(true)} />}>
      {leaving ? <LeaveRoomDialog onClose={() => setLeaving(false)} /> : null}
      <RoomBar playing={playing} slotRefs={{ bar: setBar, panel: setPanel }} />
      <RoomContent slots={bar && panel ? { bar, panel } : null} onPlaying={setPlaying} />
    </Frame>
  );
}

/** Game picker without a game, else the game (once the bar's slots exist). */
function RoomContent({ slots, onPlaying }: { slots: GameSlots | null; onPlaying: (playing: boolean) => void }) {
  const { room, myId, gameToken, send } = useRoom();

  if (!room.game) return <GamePicker />;
  const me = myMember(room, myId);
  if (!gameToken || !me || !slots) return <Loading />;
  return (
    <GameSlot
      game={room.game}
      token={gameToken.token}
      me={{ id: myId, nick: me.name, role: gameToken.role }}
      basePath={roomPath(room.code)}
      slots={slots}
      onEvent={async (event) => {
        if (event.type === "game.status") {
          onPlaying(event.playing);
          return null;
        }
        if (event.type === "member.kick.requested") {
          const result = await send("room:kick", { playerId: event.memberId });
          return result.ok ? null : { type: "member.kick.refused", code: result.code };
        }
        // role.requested (ADR-25): the room command; a refusal goes back to the game.
        const result = await send("room:set_role", { role: event.role });
        return result.ok ? null : { type: "role.refused", code: result.code };
      }}
    />
  );
}
