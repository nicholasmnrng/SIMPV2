# Catatan pengerjaan SIMP 2.0
Status terkini (2027-01-02): T15 selesai diuji, menunggu review pengguna; di-commit ke branch `t15-review`, belum di-merge ke `master`. Jangan mulai T16 sebelum T15 direview. T14-R1 sudah di-merge dan di-push (`0fcc185`).

- Uji T15: Vitest 363/363, test:db 105/105, U11 lulus, Playwright 201/201 lalu 110 tes diulang setelah aturan K1/K3. Rincian dan batasan: docs/history/T15.md.
- Kebijakan sementara pengguna K1–K6 (bukan persetujuan kantor): docs/KEPUTUSAN-KANTOR.md. Sudah diterapkan: alasan mengesahkan sendiri mingguan dan bukti wajib saat ada selisih, migrasi `20270104000000`, BELUM di database demonstrasi (perlu `migration up`, tanpa reset).
- Menunggu persetujuan rencana: K5.9 pembulatan, K6.13 draf di perangkat, K4.7 addendum terlambat (docs/RENCANA-K4-K5-K6.md).
- Lokal: demo `simp-v2` 553xx (berisi SIM-PIPA-01, jangan direset; `npm run db:reset` mengosongkannya); uji `simp-v2-uji` 563xx; 543xx proyek lain. `.env.local` mengarah ke demo.
- Perintah uji: `npm run test:db` (`test:db:reset` hanya stack uji), `npm run test:recovery`, `npm run test:e2e:uji -- <nama>.spec`. Saringan `documents` saja cocok dengan folder Documents dan menjalankan semuanya. RAM 8 GB: satu worker, satu beban berat pada satu waktu. Jalankan Vitest dari `C:\`.
- Keterbatasan: addendum belum dapat menambah kelompok baru; seleksi seluruh grid 320 × 58 ±0,35 dtk; pemetaan kolom manual dan .xls; item pending T03 dan T06; masalah terbuka digabung berdasarkan teks dan lokasi.
- T16: terapkan migrasi sebelum aplikasi, HP nyata lewat HTTPS (instalasi, pembaruan, koneksi putus, kamera, GPS), cetak printer, pembaca layar, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` tetap, cadangan harian dengan retensi 30 hari.
- File kunci: app/src/features/pwa/use-leave-guard.ts, app/src/instrumentation-client.ts, app/src/features/measurement/, app/scripts/uji-env.mjs, app/e2e/full-cycle.spec.ts. Tahap berikut: review T15.
