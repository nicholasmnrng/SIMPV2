# Catatan pengerjaan SIMP 2.0
Status terkini (2027-01-03): persiapan T16 selesai secara lokal dan gladi migrasi penuh lulus. Belum ada migrasi cloud, deployment atau merge. Semua di branch `t15-review`. Jangan mulai K6.13 atau K4.7 tanpa persetujuan.

- T16: keputusan, urutan migrasi, hasil gladi, ukuran berkas dan rencana proyek demo kedua ada di docs/RENCANA-T16.md; hasil uji di docs/history/T16.md.
- Cloud hanya untuk demo: SIM-PIPA-01 dan enam akun demo. Alat: `app/scripts/migrasi-demo.mjs` (`ekspor`, `muat`, `periksa`). Paket dan cadangan di luar repo (`SIMP/paket-migrasi-sim-pipa-01`, `SIMP/cadangan-demo-*`), memuat hash kata sandi, jangan di-commit atau dihapus.
- Database demo `simp-v2` (553xx): jangan direset; `npm run db:reset` mengosongkannya. `.env.local` mengarah ke sana.
- Stack uji `simp-v2-uji` 563xx, 543xx proyek lain. Kebijakan sementara K1–K6, bukan persetujuan kantor: docs/KEPUTUSAN-KANTOR.md.
- Perintah uji: `npm run test:db` (`test:db:reset` hanya stack uji), `npm run test:recovery`, `npm run test:e2e:uji -- <nama>.spec`. RAM 8 GB: satu berkas Playwright pada satu waktu. Jalankan Vitest dari `C:\`.
- Keterbatasan: di Vercel unggahan dibatasi 4 MB dan lampiran dengan banyak foto asli dapat gagal diunduh (batas 4,5 MB); unggahan langsung dan cadangan 30 hari setelah seminar; U09 dan U10 parsial (printer, format kantor, HP nyata); addendum belum dapat menambah kelompok baru; item pending T03 dan T06.
- Tahap berikut, menunggu persetujuan: migrasi cloud, proyek Vercel, lalu proyek demo kedua.
