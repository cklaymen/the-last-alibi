import { ModalDialog, primaryButtonClass, secondaryButtonClass, useT } from "@party-games/ui";
import { roomMessages } from "./i18n.js";
import { useRoom } from "./RoomContext.js";

/** Confirms leaving the room (the header logo in a room); confirming is the same as "Leave room". */
export function LeaveRoomDialog({ onClose }: { onClose: () => void }) {
  const t = useT(roomMessages);
  const { leave } = useRoom();
  return (
    <ModalDialog
      title={t("leave_room")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={secondaryButtonClass} onClick={onClose}>
            {t("cancel")}
          </button>
          <button type="button" className={primaryButtonClass} onClick={leave}>
            {t("leave_room")}
          </button>
        </>
      }
    >
      <p className="m-0">{t("leave_room_text")}</p>
    </ModalDialog>
  );
}
