import type { ReactNode } from "react";
import { useT } from "@party-games/ui";
import { LocaleSwitcher } from "../features/locale/index.js";
import { ThemeSwitcher } from "../features/theme/index.js";
import { PLATFORM_TITLE, PlatformLogo } from "../shared/ui/PlatformLogo.js";
import { appMessages } from "./i18n.js";

type Props = {
  /** Room-only controls (the nickname button). */
  roomSlot?: ReactNode;
  /** Replaces the logo's navigation home (in a room: confirm leaving first). */
  onHome?: () => void;
};

/** Shown on every screen: logo (link home, + nickname in a room) and language/theme switchers (fits 375px). */
export function AppHeader({ roomSlot, onHome }: Props) {
  const t = useT(appMessages);
  return (
    <header className="flex items-center justify-between gap-2 border-b border-line bg-surface px-2 py-1 sm:px-4">
      <div className="flex min-w-0 items-center gap-2 sm:gap-4">
        <PlatformLogo label={t("home", { title: PLATFORM_TITLE })} onHome={onHome} />
        {roomSlot}
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <LocaleSwitcher />
        <ThemeSwitcher />
      </div>
    </header>
  );
}
