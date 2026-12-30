# Catatan pengerjaan SIMP 2.0
Status terkini: T08 disetujui dan ditutup (2026-12-31). Detail: docs/history/T08.md. T07 ditutup (08875de).

- Bukti T08: U06, U07, MG-01–MG-04, alokasi bulan, koreksi dan Perlu Ditinjau; rekap Time Schedule memakai realisasi resmi.
- Uji: Vitest 243/243, test:db 75/75, lint, typecheck, format:check, build lulus; Playwright 153 tes lulus setelah satu spec sensitif beban diulang; screenshot docs/review/T08/.
- Lokal: Supabase SIMP port 553xx; stack lain (543xx) tidak disentuh. `.env.local` diisi dari `npx supabase status -o env`.
- Pending: pengelompokan bulan TS; revisi jadwal/CCO (T09); keluaran Owner (T10); rekap bulanan; optimasi grid 320 × 58 (T14); pemetaan kolom manual dan .xls; item pending T03 dan T06.
- Tindak lanjut: T13 simpan isian belum terkirim, uji HP, kamera dan GPS nyata (HTTPS). T14 zoom 200%, pembaca layar, RAB ratusan pekerjaan. T15 peringatan keluar halaman, U06–U07 menyeluruh, tinjau K1–K2 dengan kantor.
- Keputusan pengguna K2 (2026-12-31): minggu laporan Senin–Minggu; hari tanpa laporan boleh dan dapat diisi belakangan saat rekap; hari Minggu opsional. Senin–Sabtu wajib lengkap dan disetujui sebelum minggu disahkan (MG-03); hari libur diisi laporan nihil Libur (LH-09). Bulan mengikuti PG-07. Sementara, menunggu konfirmasi kantor: laporan hari Minggu yang sudah dibuat harus disetujui sebelum minggu disahkan; K1 mingguan mencatat pengisi dan pengesah tanpa meminta alasan.
- Hambatan: jalankan Vitest dari `C:\` (huruf besar), bukan `c:\`. Uji 320 × 58 dan foto GPS sensitif beban, jalankan sendiri.
- File kunci: app/supabase/migrations/20261231180000_weekly_measurements.sql, app/src/features/measurement/, app/e2e/weekly-measurement.spec.ts.
- Tahap berikut: T09 setelah persetujuan pengguna.
