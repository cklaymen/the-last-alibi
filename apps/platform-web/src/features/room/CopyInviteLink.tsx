import { useState } from "react";
import { Link } from "lucide-react";
import { secondaryButtonClass, useT } from "@party-games/ui";
import { roomPath } from "../../shared/lib/router/index.js";
import { roomMessages } from "./i18n.js";

/** Copies `<origin>/room/<code>` (the shell redirects it to the game when one is selected). */
export function CopyInviteLink({ code }: { code: string }) {
  const t = useT(roomMessages);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${roomPath(code)}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <button type="button" className={secondaryButtonClass} onClick={() => void copy()}>
        <Link aria-hidden="true" className="size-4" />
        {t("copy_link")}
      </button>
      {copied ? (
        <span role="status" className="text-sm text-muted">
          {t("link_copied")}
        </span>
      ) : null}
    </>
  );
}
