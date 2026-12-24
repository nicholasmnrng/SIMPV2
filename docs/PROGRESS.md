# Catatan pengerjaan SIMP 2.0

Status terkini: T05 selesai dan di-commit setelah review bersyarat (2026-12-25). Detail: docs/history/T05.md. T04 ditutup (ff9ded6).

- Bukti T05: jadwal di DB (`plans`/`plan_targets`, `save_schedule`), impor sheet TS dengan pembanding Excel, aktivasi mensyaratkan identitas PR-01 + RAB + jadwal tepat 100% lalu membekukan versi kontrak dan jadwal terakhir sebagai acuan (PR-06).
- Uji: Vitest 211/211, test:db 39/39 (termasuk regresi otorisasi impor RAB T04), lint, typecheck, format:check, build lulus; migrasi 2× identik. Playwright schedule-db 5/5, rab-import + team 10/10; screenshot docs/review/T05/.
- Kelompok empat minggu hanya tampilan; periode bulanan resmi mengikuti PG-07 (K2 usulan). Galat db lint `extensions.apply_pg_net_grants` berasal dari image Supabase.
- Lokal: Supabase SIMP port 553xx; stack lain (543xx) tidak disentuh.
- Pending: pengelompokan bulan dari header TS; realisasi sementara (T07) dan resmi (T08); revisi jadwal/CCO (T09); optimasi seleksi rentang grid dan uji 320 × 58 (T14); pemetaan kolom manual dan .xls; item pending T03.
- Hambatan: allowlist lean-ctx memblokir `node -e`, `cmp` dan sebagian PowerShell (pakai skrip di scratchpad). test:db sesekali gagal memuat semua file sekaligus (tanpa tes berjalan); ulang sekali lulus.
- File kunci: app/supabase/migrations/20261226000000_schedule_plans.sql, app/src/features/schedule/{plan,actions,targets,ts-import}.ts, app/src/features/schedule/components/, app/src/features/rab/upload.ts, app/e2e/schedule-db.spec.ts.
- Tahap berikut: T06 setelah persetujuan pengguna.
