import { Gavel, Hourglass, Layers, NotebookPen, Timer, type LucideIcon } from "lucide-react";
import type { RoomSettings } from "@mystery-game/contracts";
import { Tooltip } from "../../shared/ui/Tooltip.js";
import { useSettingsText } from "../room-settings/index.js";

const icons: { key: keyof RoomSettings; Icon: LucideIcon; showValue: boolean }[] = [
  { key: "turnTimeLimitSec", Icon: Timer, showValue: true },
  { key: "disproveTimeLimitSec", Icon: Hourglass, showValue: true },
  { key: "roomCards", Icon: Layers, showValue: true },
  { key: "autoNotes", Icon: NotebookPen, showValue: false },
  { key: "accusationPlace", Icon: Gavel, showValue: false },
];

/** A row of small setting icons; the tooltip (and the accessible name) lists every setting as text. */
export function SettingsSummary({ settings }: { settings: RoomSettings }) {
  const lines = useSettingsText(settings);
  const text = (key: keyof RoomSettings) => lines.find((line) => line.key === key)?.value ?? "";
  const muted = (key: keyof RoomSettings) => key === "autoNotes" && !settings.autoNotes;

  return (
    <Tooltip
      label={lines.map((line) => `${line.label}: ${line.value}`).join("; ")}
      content={lines.map((line) => (
        <span key={line.key} className="block">
          {line.label}: {line.value}
        </span>
      ))}
      align="start"
      className="inline-flex min-h-8 items-center gap-2 rounded px-1 text-xs text-muted hover:bg-surface-2 hover:text-fg"
    >
      {icons.map(({ key, Icon, showValue }) => (
        <span key={key} className={`inline-flex items-center gap-0.5 ${muted(key) ? "opacity-40" : ""}`}>
          <Icon aria-hidden="true" className="size-4" />
          {showValue ? <span aria-hidden="true">{text(key)}</span> : null}
        </span>
      ))}
    </Tooltip>
  );
}
