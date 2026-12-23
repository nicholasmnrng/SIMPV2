# Catatan pengerjaan SIMP 2.0

Status terkini • T03 ditutup (2026-12-23, disetujui pengguna). Detail: docs/history/T03.md. T02 ditutup (commit 91896eb). T01 ditutup (commit 2e31273).

- Bukti T03: ganti PIC satu transaksi (alasan, cek versi 40001, ID operasi anti-ganda, audit), penugasan diakhiri tanpa dihapus, proyek arsip hanya baca lalu dapat dipulihkan.
- Hasil uji: test:db 19/19, Vitest 166/166, lint, typecheck, format:check, build; migrasi 2× identik, db lint bersih; Playwright penuh 122/122. Screenshot: docs/review/T03/.
- Lokal: Supabase SIMP port 553xx; stack ncsm-finance (543xx) tidak disentuh. Kunci di app/.env.local (diabaikan Git); kunci layanan dipakai server-only untuk kelola akun Admin.
- Pending (rinci di T03.md): TL membuat proyek berbeda dengan PRD 04 (kini hanya Admin, perlu keputusan); pengalihan draf/revisi saat ganti PIC (T06); identitas kontrak PR-01; penanda kolaborasi PR-04; ubah/nonaktifkan akun; audit buat/ubah proyek; zona proyek aktif masih dapat diubah.
- Hambatan: allowlist lean-ctx memblokir variabel PowerShell, netstat, cmp (pakai Bash `VAR=x cmd`, diff). Halaman lama tersembunyi di DOM (Activity): selektor e2e dipersempit ke region.
- File kunci: app/supabase/migrations/20261224000000_team_projects.sql, app/src/features/team/, app/src/features/identity/account*.ts, app/src/shared/supabase/admin.ts, app/src/app/(akun)/akun/, app/e2e/team.spec.ts.
- Tahap berikut: T04 (impor Excel dan RAB) setelah persetujuan.
