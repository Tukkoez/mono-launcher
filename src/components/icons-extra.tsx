import {
  Download,
  Globe,
  KeyRound,
  Lock,
  Mic,
  Minus,
  RefreshCw,
  ShieldCheck,
  Square,
  SquareTerminal,
  Users,
  Zap,
} from "lucide-react";
import { Icon, type IconName } from "./ui";

const EXTRA = {
  download: Download,
  minus: Minus,
  square: Square,
  stop: Square,
  terminal: SquareTerminal,
  lock: Lock,
  key: KeyRound,
  globe: Globe,
  bolt: Zap,
  shield: ShieldCheck,
  users: Users,
  refresh: RefreshCw,
  mic: Mic,
} as const;

export type ExtraIconName = keyof typeof EXTRA;

export function AnyIcon({ name, size = 18, className }: { name: IconName | ExtraIconName; size?: number; className?: string }) {
  if (name in EXTRA) {
    const Cmp = EXTRA[name as ExtraIconName];
    const filled = name === "stop";
    return (
      <Cmp
        className={className}
        size={size}
        strokeWidth={1.8}
        fill={filled ? "currentColor" : "none"}
        aria-hidden="true"
      />
    );
  }
  return <Icon name={name as IconName} size={size} className={className} />;
}
