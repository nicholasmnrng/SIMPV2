/**
 * Kalimat riwayat tim dari audit_events. Nama memakai salinan saat kejadian.
 * Isi changes berasal dari database (Json), jadi dibaca sebagai unknown.
 */
import { PROJECT_ROLE_LABEL } from "@/features/identity/membership";
import { isRoundingMethod, roundingText } from "@/features/rab/rounding";
import { formatDateShortYear } from "@/lib/format";
import { field as jsonField, number } from "@/shared/json";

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

const CHANGE_LABEL: Record<string, string> = {
  cco: "usulan CCO",
  addendum: "addendum",
  jadwal: "revisi jadwal",
};

const DOCUMENT_LABEL: Record<string, string> = {
  harian: "laporan harian",
  mingguan: "laporan mingguan",
  bulanan: "laporan bulanan",
  jadwal: "Time Schedule",
};

/** Bagian yang diubah, bila kejadiannya belum punya kalimat sendiri. */
const AREA_LABEL: Record<string, string> = {
  team: "tim proyek",
  project: "data proyek",
  contract: "kontrak",
  rab: "RAB",
  schedule: "jadwal",
  report: "laporan harian",
  measurement: "hasil ukur mingguan",
  recap: "rekap bulanan",
  document: "dokumen",
};

/** Rincian yang tercatat saja: " (8 pekerjaan, revisi 2)". */
function details(...parts: (string | null)[]): string {
  const known = parts.filter((p) => p !== null);
  return known.length ? ` (${known.join(", ")})` : "";
}
const count = (changes: unknown, key: string, unit: string) => {
  const n = number(jsonField(changes, key));
  return n === null ? null : `${n} ${unit}`;
};
const nth = (changes: unknown, key: string, label: string) => {
  const n = number(jsonField(changes, key));
  return n === null ? null : `${label} ${n}`;
};

/** "addendum ADD-01"; nomor draf boleh kosong. */
function changeName(changes: unknown): string {
  const kind =
    CHANGE_LABEL[field(changes, "kind") ?? ""] ?? "perubahan kontrak";
  const no = field(changes, "number");
  return no ? `${kind} ${no}` : kind;
}

function documentName(changes: unknown): string {
  const period = field(changes, "period") ?? "";
  switch (field(changes, "kind")) {
    case "harian":
      return `Laporan harian ${day(period || null)}`;
    case "mingguan":
      return `Laporan Minggu ${period}`;
    case "bulanan":
      return `Laporan Bulan ${period}`;
    case "jadwal":
      return period === "0"
        ? "Time Schedule sebelum realisasi"
        : `Time Schedule s.d. Minggu ${period}`;
    default:
      return "Dokumen";
  }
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
    case "contract.identity":
      summary = `Identitas kontrak disimpan${details(nth(c, "revision", "revisi"))}`;
      break;
    case "rab.save":
    case "schedule.save": {
      const what = row.operation === "rab.save" ? "RAB" : "Jadwal";
      summary = `${what} disimpan${details(count(c, "items", "pekerjaan"), count(c, "weeks", "minggu"), nth(c, "revision", "revisi"))}`;
      break;
    }
    case "rab.import":
    case "schedule.import": {
      const what = row.operation === "rab.import" ? "RAB" : "Jadwal";
      const file = field(c, "file_name");
      summary = `${what} diimpor dari ${file ?? "Excel"}${details(count(c, "items", "pekerjaan"), count(c, "weeks", "minggu"), nth(c, "revision", "revisi"))}`;
      break;
    }
    case "contract.baseline":
      summary = `Kontrak awal dan jadwal dibekukan sebagai dasar${details(nth(c, "version_no", "versi"), count(c, "items", "pekerjaan"), count(c, "weeks", "minggu"))}`;
      break;
    case "contract.change_create":
      summary = `Draf ${changeName(c)} dibuat`;
      break;
    case "contract.change_record":
      summary = `Dokumen ${changeName(c)} dicatat`;
      break;
    case "contract.change_discard":
      summary = `Draf ${changeName(c)} dibatalkan`;
      break;
    case "contract.activate":
      summary = `Kontrak ${nth(c, "version_no", "versi") ?? "baru"} diaktifkan dari ${changeName(c)}, berlaku ${day(field(c, "effective_date"))}`;
      break;
    case "recap.issue":
      summary = `Rekap ${nth(c, "month_no", "bulan") ?? "bulanan"} diterbitkan${details(nth(c, "version_no", "versi"))}`;
      break;
    case "document.settings": {
      const kind = DOCUMENT_LABEL[field(c, "kind") ?? ""];
      summary = `Kop dan penandatangan ${kind ?? "dokumen"} disimpan${details(nth(c, "revision", "revisi"))}`;
      break;
    }
    case "contract.rounding": {
      const method = field(c, "method");
      const unit = number(jsonField(c, "unit"));
      const what =
        isRoundingMethod(method) && unit !== null
          ? `dicatat: ${roundingText({ method, unit })}`
          : "dicabut";
      summary = `Ketentuan pembulatan ${what}${details(field(c, "label"), field(c, "basis"))}`;
      break;
    }
    case "document.issue":
      summary = `${documentName(c)} diterbitkan${details(nth(c, "revision_no", "revisi"))}`;
      break;
    default: {
      const area = AREA_LABEL[row.operation.split(".")[0] ?? ""];
      summary = `Perubahan pada ${area ?? "proyek"} tercatat`;
    }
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
