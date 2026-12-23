/**
 * Kalimat riwayat tim dari audit_events. Nama memakai salinan saat kejadian.
 * Isi changes berasal dari database (Json), jadi dibaca sebagai unknown.
 */
import { PROJECT_ROLE_LABEL } from "@/features/identity/membership";
import { formatDateShortYear } from "@/lib/format";

export interface AuditRow {
  id: number;
  operation: string;
  reason: string | null;
  occurred_at: string;
  changes: unknown;
}

export interface TeamEvent {
  id: number;
  summary: string;
  reason: string | null;
  actor: string;
  occurredAt: string;
}

const STATUS_LABEL: Record<string, string> = {
  draf: "Draf",
  aktif: "Aktif",
  arsip: "Arsip",
};

function field(changes: unknown, key: string): string | null {
  if (typeof changes !== "object" || changes === null) return null;
  const v: unknown = Reflect.get(changes, key);
  return typeof v === "string" && v ? v : null;
}

function roleLabel(role: string | null): string {
  const entry = Object.entries(PROJECT_ROLE_LABEL).find(
    ([key]) => key === role,
  );
  return entry?.[1] ?? "anggota";
}

function day(iso: string | null): string {
  return iso ? formatDateShortYear(iso) : "—";
}

export function describeEvent(row: AuditRow): TeamEvent {
  const c = row.changes;
  const name = field(c, "user_name") ?? "Anggota";
  let summary: string;
  switch (row.operation) {
    case "team.pic_transfer": {
      const previous = field(c, "previous_name");
      const next = field(c, "new_name") ?? "Inspector";
      summary = previous
        ? `PIC berpindah dari ${previous} ke ${next} mulai ${day(field(c, "start"))}`
        : `${next} ditetapkan sebagai PIC mulai ${day(field(c, "start"))}`;
      break;
    }
    case "team.member_added": {
      const until = field(c, "active_until");
      summary = `${name} ditugaskan sebagai ${roleLabel(field(c, "role"))} mulai ${day(field(c, "active_from"))}${until ? ` sampai ${day(until)}` : ""}`;
      break;
    }
    case "team.member_changed": {
      const until = field(c, "active_until");
      summary = until
        ? `Penugasan ${name} (${roleLabel(field(c, "role"))}) berakhir ${day(until)}`
        : `Penugasan ${name} (${roleLabel(field(c, "role"))}) diubah`;
      break;
    }
    case "team.member_removed":
      summary = `Penugasan ${name} (${roleLabel(field(c, "role"))}) dibatalkan sebelum mulai`;
      break;
    case "project.status": {
      const from = STATUS_LABEL[field(c, "from") ?? ""] ?? "—";
      const to = STATUS_LABEL[field(c, "to") ?? ""] ?? "—";
      summary = `Status proyek ${from} → ${to}`;
      break;
    }
    default:
      summary = "Perubahan lain";
  }
  return {
    id: row.id,
    summary,
    reason: row.reason,
    actor: field(c, "actor_name") ?? "Sistem",
    occurredAt: row.occurred_at,
  };
}

/** Waktu kejadian menurut zona proyek: "23 Des 2026 14.05 WIB". */
export function formatEventTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}
