# Catatan pengerjaan SIMP 2.0

Status terkini • T01A-R1 lulus pemeriksaan otomatis (2026-12-22), menunggu review visual. Detail: docs/history/T01A.md. T00 di-commit (4740449); T01A dan R1 belum di-commit.
- R1: Inter lokal, header ringkas + Detail proyek, KPI sejajar (subgrid), Kurva S 300 px utuh di 1366 × 768, antrean dan pekerjaan terlambat maksimal 3 + perluas, urutan HP sesuai, placeholder foto netral, keterangan validasi tertunda, ambang konfigurabel.
- Hasil: lint, typecheck, format:check, Vitest 34/34, Playwright 15/15 (360, 390, 768, 1366, zoom 200%, keyboard), build lulus. Screenshot: docs/review/T01A-R1/.
- Hambatan: dev server lama di port 3000 (PID 12088) tidak dapat dihentikan dari sesi karena allowlist shell; e2e memakai build segar di port 3100.
- Belum diuji: jaringan terputus, perangkat nyata/instalasi PWA, foto konstruksi asli (belum ada sumber berizin).
- File kunci: app/src/config/dashboard-thresholds.ts, app/src/features/dashboard/, app/src/app/fonts/, app/e2e/dashboard.spec.ts.
- Perlu konfirmasi: nilai ambang (−5 poin proyek, 5 poin item) dan arah visual sebelum T01B.
- Tahap berikut: T01B setelah review visual.
