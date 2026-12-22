import {
  CircleCheck,
  FilePen,
  FilePlus2,
  History,
  Hourglass,
} from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import type { DailyStatus } from "@/features/reports/types";

export type ReportState = DailyStatus | "belum-dibuat";

export const REPORT_STATUS: Record<
  ReportState,
  { label: string; tone: StatusTone; icon: typeof Hourglass }
> = {
  "belum-dibuat": { label: "Belum dibuat", tone: "neutral", icon: FilePlus2 },
  draf: { label: "Draf", tone: "info", icon: FilePen },
  "menunggu-persetujuan": {
    label: "Menunggu persetujuan",
    tone: "brand",
    icon: Hourglass,
  },
  "perlu-revisi": { label: "Perlu revisi", tone: "danger", icon: History },
  disetujui: { label: "Disetujui", tone: "success", icon: CircleCheck },
};

export function ReportStatusBadge({ status }: { status: ReportState }) {
  const s = REPORT_STATUS[status];
  return (
    <StatusBadge tone={s.tone} icon={s.icon}>
      {s.label}
    </StatusBadge>
  );
}
