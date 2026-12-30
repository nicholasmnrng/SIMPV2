# Catatan pengerjaan SIMP 2.0

Status terkini: T07 selesai, diuji dan di-commit (2026-12-31). Detail: docs/history/T07.md. T06 ditutup (7ad5d71).

- Bukti T07: U05, akhir U04, catatan Engineer opsional, K1, LH-11; GPS foto dari berkas atau HP; bug isian sebelum hidrasi di PicForm diperbaiki.
- Uji: Vitest 230/230, test:db 66/66, lint, typecheck, format:check, build lulus; Playwright T07 5/5, terkait 81/81; screenshot docs/review/T07/.
- Lokal: Supabase SIMP port 553xx; stack lain (543xx) tidak disentuh. `.env.local` diisi dari `npx supabase status -o env`.
- Pending: pengelompokan bulan TS; realisasi mingguan (T08); revisi jadwal/CCO (T09); keluaran Owner (T10); optimasi grid 320 × 58 (T14); pemetaan kolom manual dan .xls; item pending T03 dan T06.
- Tindak lanjut: T13 simpan isian belum terkirim saat halaman ditutup; T13 uji HP, kamera dan GPS nyata (perlu HTTPS); kantor memutuskan K1 dan hari tanpa kewajiban (K2).
- Hambatan: jalankan Vitest dari `C:\` (huruf besar), bukan `c:\`. Uji 320 × 58 sensitif beban, jalankan sendiri.
- File kunci: app/supabase/migrations/20261231120000_report_approval.sql, app/src/features/reports/{daily,daily-actions,versions}.ts, app/src/features/inspector/photo-location.ts, app/src/features/inspector/components/{db-report-views,report-decisions}.tsx, app/e2e/{report-approval,hydration}.spec.ts.
- Tahap berikut: T08 setelah persetujuan pengguna.
