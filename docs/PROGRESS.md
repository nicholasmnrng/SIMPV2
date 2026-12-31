# Catatan pengerjaan SIMP 2.0
Status terkini: T10 dan T11 selesai dan lulus review akhir pengguna (2026-12-31), di-commit terpisah ke master. Detail: docs/history/T10.md dan T11.md.

- T10: `/` mengikuti sesi, Proyek Saya → dashboard sesuai peran dari Supabase. Simulasi tetap di `/proyek/...`. T11: rekap mingguan per versi, rekap bulanan terbit berversi, koreksi setelah terbit.
- Uji: Vitest 278/278, test:db:reset 95/95, lint, typecheck, format:check, build lulus; Playwright terkait 105/105. Screenshot docs/review/T10/ dan T11/.
- Lokal: Supabase SIMP port 553xx; stack lain (543xx) tidak disentuh. `.env.local` diisi dari `npx supabase status -o env`. Tes database memakai stack uji terpisah `simp-v2-uji` (563xx): `npm run test:db` tanpa reset, `npm run test:db:reset` membangun ulang database uji saja. `npm run db:reset` mengosongkan database demonstrasi.
- Keputusan sementara pengguna: Team Leader menerbitkan rekap bulanan; target dan deviasi "—" dengan keterangan bila bulan berakhir di tengah minggu. Menunggu kantor: K1 mingguan; laporan hari Minggu; K4 (Team Leader mengaktifkan, berlaku surut ditahan, minggu peralihan dibagi eksplisit); K5 contoh Excel CCO.
- Keterbatasan: addendum belum dapat menambah kelompok baru; optimasi grid 320 × 58 (T14); pemetaan kolom manual dan .xls; item pending T03 dan T06; masalah terbuka digabung berdasarkan teks dan lokasi.
- Tindak lanjut: T13 simpan isian belum terkirim, uji HP, kamera dan GPS nyata (HTTPS). T14 zoom 200%, pembaca layar, RAB ratusan pekerjaan. T15 peringatan keluar halaman, U06–U07 menyeluruh, tinjau K1–K2 dengan kantor.
- Keputusan pengguna K2 (2026-12-31): minggu Senin–Minggu; Senin–Sabtu wajib lengkap dan disetujui sebelum minggu disahkan (MG-03), boleh diisi belakangan; hari Minggu opsional; hari libur diisi laporan nihil (LH-09). Bulan mengikuti PG-07.
- Hambatan: jalankan Vitest dari `C:\` (huruf besar), bukan `c:\`. Uji 320 × 58 dan foto GPS sensitif beban, jalankan sendiri.
- File kunci: app/supabase/migrations/20261231230000 dan 233000, app/src/features/dashboard/, owner/, recap/, measurement/official.ts, app/e2e/project-dashboard.spec.ts dan recap.spec.ts. Tahap berikut: T12, menunggu permintaan pengguna.
