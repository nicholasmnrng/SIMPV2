import { CircleCheck, TrendingDown, TriangleAlert } from "lucide-react";
import { formatPoints } from "@/lib/format";
import { StatusBadge, type StatusTone } from "./status-badge";

import {
  DEFAULT_THRESHOLDS,
  type DashboardThresholds,
} from "@/config/dashboard-thresholds";

export function deviationTone(
  value: number,
  t: DashboardThresholds = DEFAULT_THRESHOLDS,
): {
  tone: StatusTone;
  label: string;
  icon: typeof CircleCheck;
} {
  if (value >= t.deviationWarning) {
    return { tone: "success", label: "Sesuai target", icon: CircleCheck };
  }
  if (value > t.deviationCritical) {
    return { tone: "warning", label: "Di bawah target", icon: TrendingDown };
  }
  return { tone: "danger", label: "Terlambat", icon: TriangleAlert };
}

export function DeviationIndicator({
  value,
  thresholds,
}: {
  value: number;
  thresholds?: DashboardThresholds;
}) {
  const { tone, label, icon } = deviationTone(value, thresholds);
  return (
    <StatusBadge tone={tone} icon={icon}>
      <span className="tabular">{formatPoints(value)}</span>
      <span className="sr-only">, </span>
      <span className="font-normal">{label}</span>
    </StatusBadge>
  );
}
