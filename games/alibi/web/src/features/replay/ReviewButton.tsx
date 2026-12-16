import { useState } from "react";
import { History } from "lucide-react";
import { ApiError } from "../session/index.js";
import { useErrorText } from "../../shared/errors/index.js";
import { useT } from "../../shared/i18n/index.js";
import { ErrorMessage } from "../../shared/ui/ErrorMessage.js";
import { secondaryButtonClass } from "../../shared/ui/ModalDialog.js";
import { useReplay } from "./ReplayContext.js";
import { replayMessages } from "./i18n.js";

/** "Review game": fetches and opens the replay of the last finished game. */
export function ReviewButton() {
  const t = useT(replayMessages);
  const errorText = useErrorText();
  const { open } = useReplay();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const click = async () => {
    setBusy(true);
    setError(null);
    try {
      await open();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : "INTERNAL");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={secondaryButtonClass} disabled={busy} onClick={() => void click()}>
        <History aria-hidden="true" className="size-5" />
        {t("review")}
      </button>
      {error && <ErrorMessage message={errorText(error)} />}
    </>
  );
}
