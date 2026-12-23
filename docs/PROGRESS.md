# Catatan pengerjaan SIMP 2.0

Status terkini • T01 ditutup dan disetujui reviewer (2026-12-23). Detail: docs/history/T01.md. Belum di-push.

- Bukti minimum T01: alur Inspector → Team Leader → Owner lokal, contoh RAB, laporan dan CCO (hanya baca), manifest/ikon, review empat ukuran.
- Hasil uji: format:check, lint, typecheck, Vitest 138/138, build lulus; Playwright penuh 113/114 (gagal: uji beban 320 × 58 minggu melewati 30 s, kegagalan lama, terisolasi lulus).
- Screenshot: docs/review/T01/ (22 berkas).
- Dapat dipakai ulang: progress/calc, rab/calc+decimal, schedule/engine+calendar, cco/engine (U08), komponen UI dan spec Playwright. Rinci di history T01.
- Pending: database, autentikasi, impor Excel nyata (T04), unduhan (T12), aktivasi CCO (T09), K1–K6 masih usulan. Catatan teknis T05/T14: uji beban 320 × 58 minggu melewati 30 s pada run penuh (rinci di history T01).
- Hambatan: allowlist lean-ctx memblokir set env, Out-File, hapus/pindah berkas; dev server lama port 3000 tetap berjalan; uji beban 320 sensitif beban mesin.
- File kunci: app/src/app/(app)/proyek/[slug]/owner/, app/src/features/owner/, app/src/features/cco/, app/src/config/owner-access.ts, app/e2e/owner.spec.ts, app/e2e/cco.spec.ts.
- Tahap berikut: T02 (Supabase lokal, skema inti, autentikasi) setelah persetujuan.
