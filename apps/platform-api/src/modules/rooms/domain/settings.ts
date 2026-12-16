// Copied in batch 07 / P3 from games/alibi/game (room rules removed from the game domain).
// Not compiled yet: P6 adapts it to the platform room model (imports, types, error codes).
import {
  MAX_ROOM_CARDS,
  accusationPlaces,
  disproveTimeLimits,
  roomVisibilities,
  turnTimeLimits,
  type RoomSettings,
} from "../shared/types.js";

const includes = (list: readonly unknown[], v: unknown) => list.includes(v);

/** True if every field holds one of the allowed option values. */
export function isValidSettings(s: RoomSettings): boolean {
  return (
    includes(accusationPlaces, s.accusationPlace) &&
    typeof s.accuseAfterSuggestion === "boolean" &&
    typeof s.suggestAfterStaying === "boolean" &&
    includes(turnTimeLimits, s.turnTimeLimitSec) &&
    includes(disproveTimeLimits, s.disproveTimeLimitSec) &&
    Number.isInteger(s.roomCards) &&
    s.roomCards >= 0 &&
    s.roomCards <= MAX_ROOM_CARDS &&
    typeof s.autoNotes === "boolean" &&
    includes(roomVisibilities, s.visibility) &&
    typeof s.allowSpectators === "boolean"
  );
}
