import type { MemberSummary } from "@party-games/platform-contracts";
import { UserMinus, WifiOff } from "lucide-react";
import { useT } from "@party-games/ui";
import { roomMessages } from "./i18n.js";

type Props = {
  player: MemberSummary;
  isMe: boolean;
  isHost: boolean;
  /** Present when I may remove this member (I am the host, it is not me). */
  onKick?: (() => void) | undefined;
  kickDisabled?: boolean;
};

/** One room member: nick, "(you)", "host", presence and (for the host) a remove button. */
export function PlayerRow({ player, isMe, isHost, onKick, kickDisabled = false }: Props) {
  const t = useT(roomMessages);
  const offline = player.presence !== "online";
  return (
    <li className="flex min-h-11 min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className={`size-2.5 shrink-0 rounded-full ${offline ? "border border-line" : "bg-brand"}`}
      />
      <span className={`truncate ${isMe ? "font-bold" : ""} ${offline ? "text-muted" : ""}`}>
        {player.name}
      </span>
      {isMe ? <span className="text-sm text-muted">{t("you")}</span> : null}
      {isHost ? <span className="text-sm text-brand-strong">{t("host")}</span> : null}
      {offline ? (
        <span className="inline-flex items-center gap-1 text-sm text-muted">
          <WifiOff aria-hidden="true" className="size-4 shrink-0" />
          {t(player.presence === "away" ? "away" : "offline")}
        </span>
      ) : null}
      {onKick ? (
        <button
          type="button"
          aria-label={t("remove", { name: player.name })}
          title={t("remove", { name: player.name })}
          disabled={kickDisabled}
          onClick={onKick}
          className="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded border border-line bg-surface text-danger hover:bg-surface-2 disabled:cursor-not-allowed disabled:text-muted"
        >
          <UserMinus aria-hidden="true" className="size-5" />
        </button>
      ) : null}
    </li>
  );
}
