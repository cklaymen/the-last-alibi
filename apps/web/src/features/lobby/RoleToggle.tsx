import { useId } from "react";
import type { MemberRole } from "@mystery-game/contracts";
import { useT } from "../../shared/i18n/index.js";
import { lobbyMessages } from "./i18n.js";

const roles: readonly MemberRole[] = ["player", "spectator"];

type Props = { role: MemberRole; onChange: (role: MemberRole) => void };

/** "I play / I watch" radio group for my own role in the lobby. */
export function RoleToggle({ role, onChange }: Props) {
  const t = useT(lobbyMessages);
  const name = useId();
  return (
    <div role="radiogroup" aria-label={t("my_role")} className="grid grid-cols-2 gap-2">
      {roles.map((value) => (
        <label
          key={value}
          className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded border border-line bg-surface px-3 text-lg has-[:checked]:border-brand-strong has-[:checked]:font-bold has-[:checked]:text-brand-strong"
        >
          <input
            type="radio"
            name={name}
            value={value}
            checked={role === value}
            onChange={() => onChange(value)}
            className="size-4 accent-[var(--brand-strong)]"
          />
          {t(value === "player" ? "role_player" : "role_spectator")}
        </label>
      ))}
    </div>
  );
}
