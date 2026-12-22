# Catatan pengerjaan SIMP 2.0

Status terkini • T01B-R1 selesai dan lulus pemeriksaan otomatis (2026-12-22), menunggu review. Detail: docs/history/T01B.md. Commit terakhir 6ee42bd; T01B dan R1 belum di-commit.
- R1: jabatan sesuai template Excel, sisa setelah hari ini live (total per item), Dicatat oleh otomatis dari pengguna aktif, istilah disederhanakan, prasyarat mingguan di antrean, scroll-padding untuk fokus di bawah header/action bar.
- Hasil: lint, typecheck, format:check, Vitest 58/58, build, Playwright 32/32 (360, 390, 768, 1366; sticky, keyboard, fokus). Screenshot: docs/review/T01B-R1/.
- Pending: (1) persetujuan harian → progres sementara/Kurva S menunggu mesin perhitungan; (2) database — data laporan masih localStorage simulasi; (3) upload foto nyata ke storage — kini hanya thumbnail lokal dan simulasi gagal/coba lagi.
- Hambatan: dev server lama port 3000 (PID 12088) belum dihentikan; e2e memakai build segar port 3100.
- File kunci: app/src/config/workforce.ts, app/src/features/reports/, app/src/features/inspector/, app/e2e/layout.spec.ts, app/e2e/r1.spec.ts.
- Tahap berikut: T01C setelah review T01B-R1.
