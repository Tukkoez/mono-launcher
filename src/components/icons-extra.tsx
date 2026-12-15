import { Icon, type IconName } from "./ui";

const EXTRA = {
  download: <path d="M12 4v12M7 11l5 5 5-5M4 20h16" />,
  minus: <path d="M5 12h14" />,
  square: <rect x="5" y="5" width="14" height="14" rx="2" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />,
  terminal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7.5 10l3 2.2-3 2.2M13 15h3.5" />
    </>
  ),
} as const;

export type ExtraIconName = keyof typeof EXTRA;

/** Renders any icon from the base set or the extras added for the launch and content features. */
export function AnyIcon({ name, size = 18, className }: { name: IconName | ExtraIconName; size?: number; className?: string }) {
  if (name in EXTRA) {
    return (
      <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {EXTRA[name as ExtraIconName]}
      </svg>
    );
  }
  return <Icon name={name as IconName} size={size} className={className} />;
}
