# Catatan pengerjaan SIMP 2.0

Status terkini • T01C-2AB-R1 diterima; finalisasi visual minor selesai (2026-12-23), disetujui visual. Detail: docs/history/T01C-2AB-R1.md (bagian Finalisasi). T01C-1 s.d. FINAL di-commit dalam 4 commit per milestone setelah 8f9d72f (lihat git log); belum di-push.
- Final: ringkasan aktif rapi (label utuh, badge tidak menumpuk, CCO di baris alat), placeholder tablet pendek, kode bertingkat tablet utuh, minggu terakhir terbukti terlihat penuh.
- Keputusan: kelompok bulan dari konfigurasi periode proyek (fallback empat-minggu); bobot nol opsional; realisasi sementara dari simulasi dashboard per proyek+versi aktif.
- Hasil uji terakhir: lint, typecheck, format:check, Vitest 119/119, build, Playwright 94/95 pada run penuh; uji beban 320 item diulang terisolasi 3/3 lulus (1 worker, timeout 30 s), spec final 7/7.
- Screenshot: docs/review/T01C-2AB-FINAL/ (8 berkas).
- Pending: impor Excel TS, Kurva S, CCO/Addendum/revisi jadwal, periode bulanan resmi (K2), aktivasi jadwal, database, upload foto nyata.
- Hambatan: allowlist lean-ctx memblokir set env dan hapus/pindah berkas; dev server lama port 3000 belum dihentikan; e2e memakai build segar port 3100.
- File kunci: app/src/features/schedule/ (engine.ts, calendar.ts, components/schedule-workspace.tsx, schedule-grid.tsx), app/e2e/schedule-final.spec.ts.
- Tahap berikut: T01C-2C sesuai arahan pengguna.
