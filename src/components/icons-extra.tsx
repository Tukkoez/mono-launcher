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
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2.5" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11.5 12.5 20 4M16 8l3 3M13.5 10.5l2 2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z" />
    </>
  ),
  bolt: <path d="M13 2 4.5 13H11l-1 9L19.5 10H13l0-8z" />,
  shield: (
    <>
      <path d="M12 3 4.5 6v6c0 4.4 3.1 7.6 7.5 9 4.4-1.4 7.5-4.6 7.5-9V6L12 3z" />
      <path d="M9 12.2l2.2 2.2 4-4.2" />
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
