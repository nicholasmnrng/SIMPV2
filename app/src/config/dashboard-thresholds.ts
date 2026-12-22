/**
 * Ambang tampilan dashboard. Nilai ini USULAN untuk uji coba (lihat K1–K6 PRD),
 * bukan aturan bisnis permanen. Kelak dapat dipindah ke Pengaturan proyek.
 */
export interface DashboardThresholds {
  /** Deviasi proyek (poin) di bawah nilai ini dianggap "di bawah target". */
  deviationWarning: number;
  /** Deviasi proyek (poin) pada atau di bawah nilai ini dianggap "terlambat". */
  deviationCritical: number;
  /** Selisih fisik item (poin) yang membuat item masuk daftar terlambat. */
  itemDelayPoints: number;
}

export const DEFAULT_THRESHOLDS: DashboardThresholds = {
  deviationWarning: 0,
  deviationCritical: -5,
  itemDelayPoints: 5,
};
