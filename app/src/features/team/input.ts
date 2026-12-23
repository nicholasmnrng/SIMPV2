/**
 * Validasi isian tim dan proyek. Input luar diterima sebagai unknown lalu
 * diperiksa (CODE_QUALITY 1). Database tetap memeriksa ulang hak dan aturan.
 */
import type { ProjectRole } from "@/features/identity/membership";
import { isIsoDate, isUuid, type Parsed, text } from "@/shared/form-state";

export const PROJECT_TIMEZONES = [
  { value: "Asia/Jakarta", label: "WIB (Asia/Jakarta)" },
  { value: "Asia/Makassar", label: "WITA (Asia/Makassar)" },
  { value: "Asia/Jayapura", label: "WIT (Asia/Jayapura)" },
] as const;

export type ProjectTimezone = (typeof PROJECT_TIMEZONES)[number]["value"];
export type ProjectStatus = "draf" | "aktif" | "arsip";
export const PROJECT_STATUSES: readonly ProjectStatus[] = [
  "draf",
  "aktif",
  "arsip",
];

const ROLES: readonly ProjectRole[] = [
  "team_leader",
  "inspector",
  "engineer",
  "owner",
];
/** Team Leader hanya menugaskan Inspector dan Engineer (RLS T02). */
export const TEAM_LEADER_ROLES: readonly ProjectRole[] = [
  "inspector",
  "engineer",
];
export const ADMIN_ROLES = ROLES;

const CODE = /^[A-Z0-9][A-Z0-9-]{1,39}$/;

function result<T>(errors: Record<string, string>, value: T): Parsed<T> {
  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, value };
}

export interface NewProject {
  code: string;
  name: string;
  timezone: ProjectTimezone;
}

export function parseNewProject(input: {
  code?: unknown;
  name?: unknown;
  timezone?: unknown;
}): Parsed<NewProject> {
  const code = text(input.code).toUpperCase();
  const name = text(input.name);
  const timezone = PROJECT_TIMEZONES.find((z) => z.value === input.timezone);
  const errors: Record<string, string> = {};
  if (!code) errors.code = "Isi kode proyek.";
  else if (!CODE.test(code))
    errors.code =
      "Kode 2–40 karakter: huruf besar, angka dan tanda hubung, diawali huruf atau angka.";
  if (!name) errors.name = "Isi nama proyek.";
  else if (name.length > 200)
    errors.name = "Nama proyek maksimal 200 karakter.";
  if (!timezone) errors.timezone = "Pilih zona waktu proyek.";
  return result(errors, {
    code,
    name,
    timezone: timezone?.value ?? "Asia/Jakarta",
  });
}

export interface NewMember {
  projectId: string;
  userId: string;
  role: ProjectRole;
  activeFrom: string;
  activeUntil: string | null;
}

export function parseNewMember(
  input: {
    projectId?: unknown;
    userId?: unknown;
    role?: unknown;
    activeFrom?: unknown;
    activeUntil?: unknown;
  },
  allowedRoles: readonly ProjectRole[] = ROLES,
): Parsed<NewMember> {
  const errors: Record<string, string> = {};
  const role = allowedRoles.find((r) => r === input.role);
  const until = text(input.activeUntil);
  if (!isUuid(input.projectId)) errors.projectId = "Proyek tidak dikenal.";
  if (!isUuid(input.userId)) errors.userId = "Pilih orang yang ditugaskan.";
  if (!role) errors.role = "Pilih peran.";
  if (!isIsoDate(input.activeFrom)) errors.activeFrom = "Isi tanggal mulai.";
  if (until && !isIsoDate(until))
    errors.activeUntil = "Tanggal akhir tidak valid.";
  else if (until && isIsoDate(input.activeFrom) && until < input.activeFrom)
    errors.activeUntil = "Tanggal akhir tidak boleh sebelum tanggal mulai.";
  return result(errors, {
    projectId: String(input.projectId),
    userId: String(input.userId),
    role: role ?? "inspector",
    activeFrom: String(input.activeFrom),
    activeUntil: until || null,
  });
}

export interface EndMember {
  memberId: string;
  activeUntil: string;
}

export function parseEndMember(input: {
  memberId?: unknown;
  activeUntil?: unknown;
}): Parsed<EndMember> {
  const errors: Record<string, string> = {};
  if (!isUuid(input.memberId)) errors.memberId = "Penugasan tidak dikenal.";
  if (!isIsoDate(input.activeUntil))
    errors.activeUntil = "Isi tanggal terakhir bertugas.";
  return result(errors, {
    memberId: String(input.memberId),
    activeUntil: String(input.activeUntil),
  });
}

export interface PicTransfer {
  projectId: string;
  newUserId: string;
  start: string;
  reason: string;
  expectedMemberId: string | null;
  operationId: string;
  keepPrevious: boolean;
}

export function parsePicTransfer(input: {
  projectId?: unknown;
  newUserId?: unknown;
  start?: unknown;
  reason?: unknown;
  expectedMemberId?: unknown;
  operationId?: unknown;
  keepPrevious?: unknown;
}): Parsed<PicTransfer> {
  const errors: Record<string, string> = {};
  const reason = text(input.reason);
  const expected = text(input.expectedMemberId);
  if (!isUuid(input.projectId)) errors.projectId = "Proyek tidak dikenal.";
  if (!isUuid(input.operationId))
    errors.operationId = "Formulir kedaluwarsa. Muat ulang halaman.";
  if (!isUuid(input.newUserId)) errors.newUserId = "Pilih Inspector pengganti.";
  if (!isIsoDate(input.start)) errors.start = "Isi tanggal mulai PIC baru.";
  if (reason.length < 3) errors.reason = "Isi alasan pergantian.";
  else if (reason.length > 500) errors.reason = "Alasan maksimal 500 karakter.";
  if (expected && !isUuid(expected))
    errors.expectedMemberId = "Formulir kedaluwarsa. Muat ulang halaman.";
  return result(errors, {
    projectId: String(input.projectId),
    newUserId: String(input.newUserId),
    start: String(input.start),
    reason,
    expectedMemberId: expected || null,
    operationId: String(input.operationId),
    keepPrevious: input.keepPrevious === "on",
  });
}

export interface StatusChange {
  projectId: string;
  status: ProjectStatus;
  reason: string;
  operationId: string;
}

/** Perpindahan status yang ditawarkan antarmuka; database menolak selain ini. */
export const NEXT_STATUS: Record<ProjectStatus, readonly ProjectStatus[]> = {
  draf: ["aktif", "arsip"],
  aktif: ["arsip"],
  arsip: ["aktif"],
};

/** Arsip dan pemulihan dari arsip wajib beralasan. */
export function statusNeedsReason(
  from: ProjectStatus,
  to: ProjectStatus,
): boolean {
  return to === "arsip" || from === "arsip";
}

export function parseStatusChange(
  input: {
    projectId?: unknown;
    status?: unknown;
    reason?: unknown;
    operationId?: unknown;
  },
  current: ProjectStatus,
): Parsed<StatusChange> {
  const errors: Record<string, string> = {};
  const status = NEXT_STATUS[current].find((s) => s === input.status);
  const reason = text(input.reason);
  if (!isUuid(input.projectId)) errors.projectId = "Proyek tidak dikenal.";
  if (!isUuid(input.operationId))
    errors.operationId = "Formulir kedaluwarsa. Muat ulang halaman.";
  if (!status) errors.status = "Perubahan status tidak diizinkan.";
  else if (statusNeedsReason(current, status) && reason.length < 3)
    errors.reason = "Isi alasan perubahan status.";
  if (reason.length > 500) errors.reason = "Alasan maksimal 500 karakter.";
  return result(errors, {
    projectId: String(input.projectId),
    status: status ?? current,
    reason,
    operationId: String(input.operationId),
  });
}
