# Catatan pengerjaan SIMP 2.0

Status terkini • T02 siap ditutup (2026-12-23), menunggu review. Detail: docs/history/T02.md. T01 ditutup (commit 2e31273). T02 belum di-commit.

- Bukti T02: migrasi dari nol dua kali identik, login/logout Supabase Auth, RLS per proyek (Owner, keanggotaan kedaluwarsa, dua proyek).
- Hasil uji: test:db 11/11, Vitest 146/146, lint, typecheck, format:check, build lulus; Playwright penuh 112/118 (2 selektor auth diperbaiki, 4 batas waktu saat beban Docker), ulang terarah 8/8; auth.spec 4/4.
- Screenshot: docs/review/T02/ (5 berkas).
- Lokal: Supabase SIMP port 553xx (stack lain pengguna di 543xx tetap berjalan); kunci lokal di app/.env.local (diabaikan Git).
- Catatan teknis T05/T14: uji beban 320 sensitif beban mesin (gagal saat run penuh, lulus terarah).
- Hambatan: allowlist lean-ctx memblokir variabel PowerShell, Out-File, hapus/pindah berkas; dev server lama port 3000 tetap berjalan.
- File kunci: app/supabase/, app/src/shared/supabase/, app/src/features/identity/, app/src/proxy.ts, app/e2e/auth.spec.ts.
- Tahap berikut: T03 (pengguna, tim dan proyek) setelah persetujuan.
