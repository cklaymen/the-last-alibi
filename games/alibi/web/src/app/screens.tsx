import { GameScreen, ReplayScreen, useGame } from "../features/game/index.js";
import { LobbyScreen } from "../features/lobby/index.js";
import { ReplayProvider, useReplay } from "../features/replay/index.js";
import { HostSlots } from "./HostSlots.js";
import { Loading } from "./Loading.js";

/** The screen of the current phase; rules and "End game" go to the shell's room bar (ADR-27). */
export function Screens({ token }: { token: string }) {
  const { room, myId } = useGame();
  return (
    <ReplayProvider phase={room.phase} sessionId={room.code} token={token} myId={myId}>
      <HostSlots />
      <PhaseScreen />
    </ReplayProvider>
  );
}

/** An open replay wins over the phase (it is opened from the end screen or the lobby). */
function PhaseScreen() {
  const { room, game } = useGame();
  const { replay } = useReplay();
  if (replay && room.phase !== "IN_PROGRESS") return <ReplayScreen />;
  switch (room.phase) {
    case "LOBBY":
      return <LobbyScreen />;
    case "IN_PROGRESS":
    case "FINISHED":
      return game ? <GameScreen /> : <Loading />;
  }
}
