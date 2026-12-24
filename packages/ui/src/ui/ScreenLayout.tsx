import type { ReactNode } from "react";
import { contentColumnClass } from "./ContentColumn.js";

type Props = {
  header?: ReactNode;
  footer?: ReactNode;
  /** Content right below the header at the top (no centring gap, actions not pushed down). */
  top?: boolean;
  children: ReactNode;
};

/**
 * Mobile column below the app header. Default: screen header near the centre, actions at the
 * bottom (home, join screens). `top`: header at the top, content right under it (game picker, lobby).
 */
export function ScreenLayout({ header, footer, top = false, children }: Props) {
  return (
    <main
      className={`${contentColumnClass} flex flex-1 flex-col px-4.25 pb-[max(17px,env(safe-area-inset-bottom))] ${
        top ? "pt-4" : "pt-[max(16px,calc(40dvh-192px))]"
      }`}
    >
      {header ? <header>{header}</header> : null}
      <div className={`flex min-w-0 flex-col gap-4.25 ${top ? (header ? "pt-4" : "") : "mt-auto pt-6"}`}>
        {children}
      </div>
      {footer ? <footer className="pt-4 text-center">{footer}</footer> : null}
    </main>
  );
}
