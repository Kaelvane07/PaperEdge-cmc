import {
  Ban,
  BarChart3,
  Brain,
  CalendarDays,
  ClipboardCheck,
  ClipboardX,
  Clock,
  Dices,
  Filter,
  Flame,
  Maximize2,
  Plus,
  Repeat,
  Ruler,
  Scissors,
  ShieldOff,
  TrendingDown,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { FlagId } from "../lib/stats";

const FLAG_ICON: Record<FlagId, LucideIcon> = {
  revenge: Flame,
  noStop: ShieldOff,
  oversized: Maximize2,
  overtrading: Repeat,
  pastLimit: Ban,
  brokePlan: ClipboardX,
  tilt: Dices,
};

const INSIGHT_ICON: Record<string, LucideIcon> = {
  "clean-vs-dirty": Filter,
  leak: TrendingDown,
  "best-strat": Trophy,
  "worst-strat": TrendingDown,
  plan: ClipboardCheck,
  emotion: Brain,
  weekday: CalendarDays,
  session: Clock,
  payoff: Scissors,
  r: Ruler,
  start: Plus,
};

export function InsightIcon({ id }: { id: string }) {
  const I = INSIGHT_ICON[id] ?? BarChart3;
  return <I />;
}

export function FlagIcon({ id, size = 14 }: { id: FlagId; size?: number }) {
  const I = FLAG_ICON[id];
  return <I size={size} />;
}
