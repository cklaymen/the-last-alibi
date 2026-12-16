import { GameScreen, ReplayScreen, useGame } from "../features/game/index.js";
import { LobbyScreen } from "../features/lobby/index.js";
import { ReplayProvider, useReplay } from "../features/replay/index.js";
import { RulesButton } from "../features/rules-help/index.js";
import { GameTitle } from "../shared/ui/GameTitle.js";
import { Loading } from "./Loading.js";

/** Game bar (title + rules help) above the screen of the current phase. */
export function Screens({ token }: { token: string }) {
  const { room, myId } = useGame();
  return (
    <ReplayProvider phase={room.phase} sessionId={room.code} token={token} myId={myId}>
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-2 py-1 sm:px-4">
        <GameTitle className="min-w-0 truncate text-base sm:text-xl" />
        <RulesButton />
      </div>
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
