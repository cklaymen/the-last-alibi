import { useState } from "react";
import { ModalDialog, primaryButtonClass, secondaryButtonClass, useT } from "@party-games/ui";
import { CommandError, useCommand } from "../turn/index.js";
import { useGame } from "./GameContext.js";
import { gameScreenMessages } from "./i18n.js";

/** Host only, while a game is running: "End game" with a confirmation (back to the lobby). */
export function EndGameButton() {
  const t = useT(gameScreenMessages);
  const { room, myId, send } = useGame();
  const end = useCommand(send);
  const [open, setOpen] = useState(false);
  if (room.phase !== "IN_PROGRESS" || room.hostId !== myId) return null;

  return (
    <>
      <button type="button" className={secondaryButtonClass} disabled={end.busy} onClick={() => setOpen(true)}>
        {t("end_game")}
      </button>
      <CommandError message={end.error} />
      {open ? (
        <ModalDialog
          title={t("end_game_title")}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button type="button" className={secondaryButtonClass} onClick={() => setOpen(false)}>
                {t("cancel")}
              </button>
              <button
                type="button"
                className={primaryButtonClass}
                onClick={() => {
                  setOpen(false);
                  void end.run("room:end_game", {});
                }}
              >
                {t("end_game")}
              </button>
            </>
          }
        >
          <p className="m-0">{t("end_game_text")}</p>
        </ModalDialog>
      ) : null}
    </>
  );
}
