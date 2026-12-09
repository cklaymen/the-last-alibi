import type { RoomSettings } from "@mystery-game/contracts";
import { useT } from "../../shared/i18n/index.js";
import { roomSettingsMessages } from "./i18n.js";

export type SettingText = { key: keyof RoomSettings; label: string; value: string };

/** Every room setting as a translated `label` + `value` pair, in the order of the settings panel. */
export function useSettingsText(settings: RoomSettings): SettingText[] {
  const t = useT(roomSettingsMessages);
  const onOff = (value: boolean) => t(value ? "on" : "off");
  const seconds = (value: number | null) => (value === null ? t("limit_none") : t("seconds", { n: String(value) }));
  return [
    { key: "accusationPlace", label: t("accusation_place"), value: t(`place_${settings.accusationPlace}`) },
    { key: "accuseAfterSuggestion", label: t("accuse_after_suggestion"), value: onOff(settings.accuseAfterSuggestion) },
    { key: "suggestAfterStaying", label: t("suggest_after_staying"), value: onOff(settings.suggestAfterStaying) },
    { key: "turnTimeLimitSec", label: t("turn_time_limit"), value: seconds(settings.turnTimeLimitSec) },
    { key: "disproveTimeLimitSec", label: t("disprove_time_limit"), value: seconds(settings.disproveTimeLimitSec) },
    { key: "roomCards", label: t("room_cards"), value: String(settings.roomCards) },
    { key: "autoNotes", label: t("auto_notes"), value: onOff(settings.autoNotes) },
    { key: "visibility", label: t("visibility"), value: t(`visibility_${settings.visibility}`) },
    { key: "allowSpectators", label: t("allow_spectators"), value: onOff(settings.allowSpectators) },
  ];
}
