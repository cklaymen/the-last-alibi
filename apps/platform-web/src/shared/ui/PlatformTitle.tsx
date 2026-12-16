/** Name of the platform (placeholder identity – change here only). */
export const PLATFORM_TITLE = "Party Games";

export function PlatformTitle({ className = "" }: { className?: string }) {
  return (
    <span className={`font-bold tracking-[1.5px] text-brand-strong ${className}`}>
      {PLATFORM_TITLE}
    </span>
  );
}
