import { useState } from "react";
import { ModalDialog, primaryButtonClass, secondaryButtonClass, useT } from "@party-games/ui";
import { roomMessages } from "./i18n.js";

/** Host only: "Change game" with a confirmation dialog. */
export function ChangeGameButton({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const t = useT(roomMessages);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={secondaryButtonClass} onClick={() => setOpen(true)}>
        {t("change_game")}
      </button>
      {open ? (
        <ModalDialog
          title={t("change_game")}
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
                  void onConfirm();
                }}
              >
                {t("change_game")}
              </button>
            </>
          }
        >
          <p className="m-0">{t("change_game_text")}</p>
        </ModalDialog>
      ) : null}
    </>
  );
}
