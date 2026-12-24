import type { ComponentType, ReactNode } from "react";
import { Tooltip } from "@party-games/ui";

type Props = {
  /** Accessible name of the trigger and of the popover, e.g. "Players: 2". */
  label: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>;
  count: number;
  /** The member list shown in the popover. */
  children: ReactNode;
  id?: string;
};

/** A member count on the room bar line; hover (or a click) shows the members in a popover. */
export function MemberCount({ label, icon: Icon, count, children, id }: Props) {
  return (
    <Tooltip
      label={label}
      interactive
      align="end"
      content={children}
      {...(id ? { id } : {})}
      className="inline-flex min-h-9 shrink-0 items-center gap-0.5 rounded px-0.5 text-muted sm:gap-1 sm:px-1 hover:bg-surface hover:text-fg"
    >
      <Icon aria-hidden="true" className="size-4" />
      {count}
    </Tooltip>
  );
}
