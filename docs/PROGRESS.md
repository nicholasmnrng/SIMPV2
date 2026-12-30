# Catatan pengerjaan SIMP 2.0
Status terkini: T09 disetujui pengguna dan ditutup (2026-12-31). Perbaikan review: pembagian kontrak lama ditolak saat hasil ukur 0. Detail: docs/history/T09.md.

- Bukti T09: U08, CC-01–CC-08 di database, perbandingan dua versi, minggu peralihan, laporan lama tetap pada kontraknya; temuan alokasi bulan T08 diperbaiki. Time Schedule dan progres mingguan sama untuk versi kontrak yang sama; bila dasarnya berbeda, jadwal menyebut kedua versi dan angkanya.
- Uji: Vitest 261/261, test:db 83/83, lint, typecheck, format:check, build lulus; Playwright terkait 114/114, setelah keterangan dasar jadwal diulang 17/17 (T09, jadwal, mingguan); screenshot docs/review/T09/.
- Lokal: Supabase SIMP port 553xx; stack lain (543xx) tidak disentuh. `.env.local` diisi dari `npx supabase status -o env`.
- Keterbatasan T09: addendum belum dapat menambah kelompok pekerjaan baru (pekerjaan baru masuk kelompok yang ada). K4 masih usulan menunggu kantor: Team Leader mengaktifkan, berlaku surut ke minggu yang sudah disahkan ditahan, minggu peralihan dibagi eksplisit. K5: contoh Excel CCO kantor belum ada, impor baru diuji dengan berkas sintetis. Pending lain: keluaran Owner (T10); rekap bulanan; optimasi grid 320 × 58 (T14); pemetaan kolom manual dan .xls; item pending T03 dan T06.
- Tindak lanjut: T13 simpan isian belum terkirim, uji HP, kamera dan GPS nyata (HTTPS). T14 zoom 200%, pembaca layar, RAB ratusan pekerjaan. T15 peringatan keluar halaman, U06–U07 menyeluruh, tinjau K1–K2 dengan kantor.
- Keputusan pengguna K2 (2026-12-31): minggu laporan Senin–Minggu; hari tanpa laporan boleh dan dapat diisi belakangan saat rekap; hari Minggu opsional. Senin–Sabtu wajib lengkap dan disetujui sebelum minggu disahkan (MG-03); hari libur diisi laporan nihil Libur (LH-09). Bulan mengikuti PG-07. Sementara, menunggu konfirmasi kantor: laporan hari Minggu yang sudah dibuat harus disetujui sebelum minggu disahkan; K1 mingguan mencatat pengisi dan pengesah tanpa meminta alasan.
- Hambatan: jalankan Vitest dari `C:\` (huruf besar), bukan `c:\`. Uji 320 × 58 dan foto GPS sensitif beban, jalankan sendiri.
- File kunci: app/supabase/migrations/20261231190000–220000, app/src/features/cco/, app/src/features/measurement/, app/e2e/contract-change.spec.ts.
- Tahap berikut: T10, menunggu permintaan pengguna.
