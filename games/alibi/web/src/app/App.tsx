import type { GameHostContext } from "@party-games/game-sdk";
import { useErrorText } from "../shared/errors/index.js";
import { ErrorMessage } from "@party-games/ui";
import { GameProvider } from "../features/game/index.js";
import { HostContext } from "../shared/host/index.js";
import { Screens } from "./screens.js";
import { Loading } from "./Loading.js";

type Props = { ctx: Pick<GameHostContext, "token" | "me" | "emit" | "events"> & Partial<Pick<GameHostContext, "slots">> };

/** The game for one member: connects with the host's token and shows the screen of the current phase. */
export function App({ ctx }: Props) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-bg text-fg">
      <HostContext.Provider value={ctx}>
        <GameProvider token={ctx.token} myId={ctx.me.id} fallback={(code) => <Waiting code={code} />}>
          <Screens token={ctx.token} />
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
