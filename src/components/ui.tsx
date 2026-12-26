import type { ReactNode, SelectHTMLAttributes } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Box,
  Check,
  ChevronDown,
  Clock,
  Coffee,
  Copy,
  Folder,
  House,
  Info,
  Layers,
  MemoryStick,
  Monitor,
  Moon,
  Pencil,
  Play,
  Plus,
  Puzzle,
  RotateCcw,
  Search,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  TriangleAlert,
  Upload,
  User,
  X,
} from "lucide-react";

const ICONS = {
  home: House,
  box: Box,
  shirt: Shirt,
  user: User,
  sliders: SlidersHorizontal,
  chevron: ChevronDown,
  arrowRight: ArrowRight,
  plus: Plus,
  upload: Upload,
  check: Check,
  play: Play,
  search: Search,
  trash: Trash2,
  copy: Copy,
  x: X,
  clock: Clock,
  memory: MemoryStick,
  java: Coffee,
  folder: Folder,
  alert: TriangleAlert,
  info: Info,
  monitor: Monitor,
  sun: Sun,
  moon: Moon,
  edit: Pencil,
  reset: RotateCcw,
  sparkles: Sparkles,
  layers: Layers,
  puzzle: Puzzle,
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  const Cmp = ICONS[name];
  const filled = name === "play";
  return (
    <Cmp
      className={className}
      size={size}
      strokeWidth={filled ? 1.5 : 1.8}
      fill={filled ? "currentColor" : "none"}
      aria-hidden="true"
    />
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value}
          className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Select({ children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  return (
    <div className="select">
      <select {...rest}>{children}</select>
      <Icon name="chevron" size={16} />
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      className={checked ? "toggle on" : "toggle"} onClick={() => onChange(!checked)}>
      <span className="toggle-label">{checked ? "On" : "Off"}</span>
      <span className="toggle-track">
        <motion.span
          className="toggle-knob"
          animate={{ x: checked ? 17 : 0 }}
          transition={{ type: "spring", stiffness: 620, damping: 34, mass: 0.6 }}
        />
      </span>
    </button>
  );
}

export function PageHeader({ title, sub, kicker, actions }: {
  title: string; sub: string; kicker?: string; actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        {kicker && <p className="kicker">{kicker}</p>}
        <h1>{title}</h1>
        <p className="muted">{sub}</p>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({ icon, title, children, action }: {
  icon: IconName; title: string; children: ReactNode; action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={24} /></span>
      <strong>{title}</strong>
      <span>{children}</span>
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}
