import { useId } from "react";
import { Info } from "lucide-react";
import {
  roomVisibilities,
  type RoomSettings,
  type UpdateRoomSettingsRequest,
} from "@party-games/platform-contracts";
import { Tooltip, useT } from "@party-games/ui";
import { roomMessages } from "./i18n.js";

type Props = {
  settings: RoomSettings;
  /** Missing = read-only (only the host edits). */
  onChange?: ((patch: UpdateRoomSettingsRequest) => void) | undefined;
};

/** Room settings (visibility, spectators), each with an explanation button. */
export function RoomSettingsForm({ settings, onChange }: Props) {
  const t = useT(roomMessages);
  const groupId = useId();
  const visibilityId = useId();
  const spectatorsId = useId();
  const disabled = !onChange;

  return (
    <div role="group" aria-labelledby={groupId} className="grid gap-1">
      <h3 id={groupId} className="m-0 text-sm font-bold text-muted">
        {t("settings")}
      </h3>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1">
          <label htmlFor={visibilityId} className="text-sm">
            {t("visibility")}
          </label>
          <InfoButton about={t("about", { setting: t("visibility") })} info={t("info_visibility")} />
        </span>
        <select
          id={visibilityId}
          disabled={disabled}
          value={settings.visibility}
          onChange={(e) => onChange?.({ visibility: e.target.value as RoomSettings["visibility"] })}
          className="min-h-11 rounded border border-line bg-surface px-2 text-sm text-fg disabled:text-muted"
        >
          {roomVisibilities.map((id) => (
            <option key={id} value={id}>
              {t(`visibility_${id}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex min-h-11 items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-1">
          <label htmlFor={spectatorsId}>{t("allow_spectators")}</label>
          <InfoButton
            about={t("about", { setting: t("allow_spectators") })}
            info={t("info_allow_spectators")}
          />
        </span>
        <input
          id={spectatorsId}
          type="checkbox"
          disabled={disabled}
          checked={settings.allowSpectators}
          onChange={(e) => onChange?.({ allowSpectators: e.target.checked })}
          className="size-5 accent-[var(--brand-strong)]"
        />
      </div>
    </div>
  );
}

function InfoButton({ about, info }: { about: string; info: string }) {
  return (
    <Tooltip
      label={about}
      content={info}
      align="start"
      className="inline-flex size-7 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-2 hover:text-fg"
    >
      <Info aria-hidden="true" className="size-4" />
    </Tooltip>
  );
}
