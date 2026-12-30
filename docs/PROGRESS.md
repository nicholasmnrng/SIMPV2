# Catatan pengerjaan SIMP 2.0

Status terkini: T06 selesai, diuji dan di-commit (2026-12-31). Detail: docs/history/T06.md. T05 ditutup (367704b).

- Bukti T06: U02–U04 dengan dua akun (satu laporan, 50 + 35 = 85 m, ganti PIC, draf tanpa foto, unggah ulang). Keputusan Team Leader pada U04 menyusul di T07.
- Uji: Vitest 222/222, test:db 55/55, lint, typecheck, format:check, build lulus; Playwright T06 7/7, terkait 50/50; screenshot docs/review/T06/.
- Lokal: Supabase SIMP port 553xx; stack lain (543xx) tidak disentuh. `.env.local` diisi dari `npx supabase status -o env`.
- Pending: item T06 (lihat riwayat); pengelompokan bulan TS; realisasi (T07/T08); revisi jadwal/CCO (T09); optimasi grid 320 × 58 (T14); pemetaan kolom manual dan .xls; item pending T03.
- Tindak lanjut T06: (1) T07 tombol Setujui dan Minta Revisi; (2) sebelum/di T07 periksa halaman lain untuk isian sebelum hidrasi yang tidak tersimpan (pola perbaikan: `useHydrated`, DbReportForm); (3) T13 simpan isian belum terkirim saat halaman ditutup; (4) T13 uji HP dan kamera nyata; (5) tanyakan kantor (K6) apakah GPS foto diperlukan sebagai bukti, karena kompresi menghapusnya.
- Hambatan: jalankan Vitest dari `C:\` (huruf besar), bukan `c:\`. Uji 320 × 58 sensitif beban, jalankan sendiri.
- File kunci: app/supabase/migrations/20261231000000_daily_reports.sql, app/src/features/reports/{sync,daily,daily-actions}.ts, app/src/features/inspector/use-report-sync.ts, app/src/features/inspector/components/{report-form-view,db-report-form,db-report-views}.tsx, app/e2e/daily-reports.spec.ts.
- Tahap berikut: T07 setelah persetujuan pengguna.
