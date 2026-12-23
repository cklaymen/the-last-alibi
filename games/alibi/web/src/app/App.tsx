import { useMemo, useSyncExternalStore } from "react";
import type { GameHostContext } from "@party-games/game-sdk";
import { useErrorText } from "../shared/errors/index.js";
import { ErrorMessage } from "@party-games/ui";
import { GameProvider } from "../features/game/index.js";
import { HostContext } from "../shared/host/index.js";
import { Screens } from "./screens.js";
import { Loading } from "./Loading.js";

type Props = { ctx: Pick<GameHostContext, "session" | "emit" | "events"> & Partial<Pick<GameHostContext, "slots">> };

/**
 * The game for one member: connects with the session's token and shows the screen of the current
 * phase. A new session (e.g. a new role) only reconnects; the tree stays mounted.
 */
export function App({ ctx }: Props) {
  const { session } = ctx;
  const { token, me } = useSyncExternalStore(session.subscribe, session.get);
  const host = useMemo(() => ({ emit: ctx.emit, events: ctx.events, slots: ctx.slots, me }), [ctx, me]);
  return (
    <div className="flex min-h-full flex-1 flex-col bg-bg text-fg">
      <HostContext.Provider value={host}>
        <GameProvider token={token} role={me.role} myId={me.id} fallback={(code) => <Waiting code={code} />}>
          <Screens token={token} />
        </GameProvider>
      </HostContext.Provider>
    </div>
  );
}

function Waiting({ code }: { code: string | null }) {
  const errorText = useErrorText();
  if (!code) return <Loading />;
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <ErrorMessage message={errorText(code)} />
    </main>
  );
}
