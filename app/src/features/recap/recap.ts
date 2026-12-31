import { physical } from "@/features/measurement/entry";
import {
  basisOfRows,
  planNumber,
  type VersionBasis,
  versionRecap,
} from "@/features/measurement/official";
import { contractMonth } from "@/features/measurement/periods";
import {
  addVolumes,
  projectPercent,
  type Volumes,
} from "@/features/measurement/progress";
import { contractVolumes } from "@/features/measurement/contract-basis";
import { itemPaths } from "@/features/rab/paths";
import { type VersionInfo, versionOn } from "@/features/rab/versions";
import type { ContractWeek } from "@/features/schedule/calendar";
import { itemWeight } from "@/features/schedule/engine";

/*
 * Rekap mingguan dan bulanan (PRD 07 MG-04, PRD 08 PG-02–PG-08). Volume selalu
 * dijumlahkan dari pengesahan; persentase mingguan tidak pernah dirata-ratakan.
 */

/** Satu versi hasil ukur mingguan yang pernah disahkan. */
export interface Approval {
  id: string;
  week: number;
  versionNo: number;
  approvedAt: string;
  approvedBy: string | null;
  contractVersionId: string;
  active: boolean;
}

/** Bagian hasil ukur satu pekerjaan pada satu bulan kontrak (PG-08). */
export interface VolumePart {
  approval: string;
  item: string;
  month: number;
  volume: bigint;
}

export interface IssuedRecap {
  id: string;
  month: number;
  versionNo: number;
  periodStart: string;
  periodEnd: string;
  contractVersionId: string;
  issuedAt: string;
  issuedBy: string | null;
  /** Alasan versi pengganti; tidak dikirim kepada Owner. */
  reason: string | null;
  sources: string[];
}

export const sumParts = (parts: Iterable<VolumePart>): Volumes => {
  const out = new Map<string, bigint>();
  for (const p of parts) out.set(p.item, (out.get(p.item) ?? 0n) + p.volume);
  return out;
};

/**
 * Pengesahan yang menjadi dasar satu versi minggu: versi minggu itu sendiri dan
 * versi minggu sebelumnya yang berlaku saat minggu itu disahkan. Waktu berasal
 * dari database dengan zona dan format yang sama sehingga dapat dibandingkan
 * sebagai teks.
 */
export function weekSources(
  approvals: readonly Approval[],
  target: Approval,
): Approval[] {
  const latest = new Map<number, Approval>();
  for (const a of approvals) {
    if (a.week >= target.week || a.approvedAt > target.approvedAt) continue;
    const at = latest.get(a.week);
    if (!at || at.versionNo < a.versionNo) latest.set(a.week, a);
  }
  return [...latest.values(), target].sort((a, b) => a.week - b.week);
}

/** Pengesahan aktif untuk minggu yang dimulai paling lambat `until`. */
export function activeUntil(
  approvals: readonly Approval[],
  weeks: readonly ContractWeek[],
  until: string,
): Approval[] {
  return approvals.filter(
    (a) => a.active && (weeks[a.week - 1]?.start ?? "9999") <= until,
  );
}

export const sameSources = (
  a: Iterable<string>,
  b: Iterable<string>,
): boolean => [...a].sort().join() === [...b].sort().join();

/** Volume per minggu dari sekumpulan pengesahan. */
export function volumesByWeek(
  sources: readonly Approval[],
  parts: readonly VolumePart[],
): Map<number, Volumes> {
  return new Map(
    sources.map((s) => [
      s.week,
      sumParts(parts.filter((p) => p.approval === s.id)),
    ]),
  );
}

/** Volume sebelum bulan ini dan pada bulan ini; setiap bagian dihitung sekali. */
export function splitMonth(
  parts: readonly VolumePart[],
  month: number,
): { before: Volumes; during: Volumes } {
  return {
    before: sumParts(parts.filter((p) => p.month < month)),
    during: sumParts(parts.filter((p) => p.month === month)),
  };
}

export interface MonthScope<T extends VersionInfo> {
  no: number;
  start: string;
  end: string;
  /** Kontrak penutup: berlaku pada akhir bulan, paling lambat hari ini. */
  version: T;
}

/**
 * PG-07 • Rentang bulan kontrak ke-n dan kontrak penutupnya, sama dengan
 * contract_month_scope di database. null bila di luar masa pelaksanaan.
 */
export function monthScope<
  T extends VersionInfo & { startDate: string; endDate: string },
>(versions: readonly T[], no: number, today: string): MonthScope<T> | null {
  const start = versions[0]?.startDate;
  if (!start || !Number.isInteger(no) || no < 1 || no > 600) return null;
  const full = contractMonth(start, "9999-12-31", no);
  const at = full.end < today ? full.end : today;
  const version = versionOn(versions, at > start ? at : start);
  if (!version || full.start > version.endDate) return null;
  return { no, ...contractMonth(start, version.endDate, no), version };
}

export interface RecapRow {
  id: string;
  code: string;
  description: string;
  unit: string;
  contract: bigint;
  before: bigint;
  during: bigint;
  cumulative: bigint;
  /** PG-02; null bila volume kontrak nol. */
  physical: number | null;
  /** PG-01, persen proyek. */
  weight: number | null;
}

export interface Recap {
  rows: RecapRow[];
  /** PG-03, persen proyek pada kontrak yang sama. */
  before: number | null;
  during: number | null;
  cumulative: number | null;
  /** Pekerjaan bervolume yang tidak ada di kontrak dasar rekap. */
  outside: number;
}

export function buildRecap(
  basis: Pick<VersionBasis, "rows">,
  before: Volumes,
  during: Volumes,
): Recap {
  const { rows } = basis;
  const b = basisOfRows(rows);
  const paths = itemPaths(rows);
  const contract = contractVolumes(rows);
  const total = addVolumes(before, during);
  const previous = projectPercent(rows, b.work, before);
  const cumulative = projectPercent(rows, b.work, total);
  return {
    rows: rows
      .filter((r) => r.kind === "item")
      .map((r) => {
        const done = total.get(r.id) ?? 0n;
        const volume = contract.get(r.id) ?? 0n;
        const weight = itemWeight(b, r.id);
        return {
          id: r.id,
          code: paths.get(r.id) ?? r.code,
          description: r.description,
          unit: r.unit,
          contract: volume,
          before: before.get(r.id) ?? 0n,
          during: during.get(r.id) ?? 0n,
          cumulative: done,
          physical: physical(done, volume),
          weight: weight === null ? null : planNumber(weight),
        };
      }),
    before: previous,
    during:
      previous === null || cumulative === null ? null : cumulative - previous,
    cumulative,
    outside: [...total].filter(([id, v]) => v > 0n && !contract.has(id)).length,
  };
}

/**
 * PG-06 • Target dan deviasi pada tanggal tutup. Jadwal hanya memuat target per
 * akhir minggu, jadi null bila tanggal tutup bukan akhir minggu kontrak.
 */
export function targetAt(
  basis: Pick<VersionBasis, "rows" | "entries">,
  weeks: readonly ContractWeek[],
  approved: ReadonlyMap<number, Volumes>,
  end: string,
): { target: number | null; deviation: number | null } | null {
  const i = weeks.findIndex((w) => w.end === end);
  if (i < 0) return null;
  const at = versionRecap(basis, approved, weeks.length)[i];
  return {
    target: at?.planCum == null ? null : planNumber(at.planCum),
    deviation: at?.dev ?? null,
  };
}
