# Catatan pengerjaan SIMP 2.0
Status terkini (2027-01-03): T15 dan K5.9 selesai diuji, menunggu review. Keduanya di branch `t15-review` (sudah di-push), belum di-merge ke `master`. Jangan mulai K6.13, K4.7 atau T16 sebelum review.

- T15: U01–U08 dan U11 lulus; U09 dan U10 parsial (printer, format kantor, HP nyata). Rincian: docs/history/T15.md.
- K5.9: ketentuan pembulatan per versi kontrak, kecocokan eksak. Vitest 367/367, test:db 112/112, Playwright terdampak lulus. Rincian dan batasan: docs/history/K5.9.md.
- Database demo `simp-v2` (553xx, SIM-PIPA-01, jangan direset; `npm run db:reset` mengosongkannya): migrasi sampai `20270104000000`. `20270105000000` BELUM diterapkan, tunggu persetujuan. Cadangan terverifikasi sebelum migrasi: `SIMP/cadangan-demo-2027-01-02` di luar repo, jangan di-commit.
- Kebijakan sementara K1–K6, bukan persetujuan kantor: docs/KEPUTUSAN-KANTOR.md. Rencana tersisa: docs/RENCANA-K4-K5-K6.md.
- Lokal: uji `simp-v2-uji` 563xx; 543xx proyek lain. `.env.local` mengarah ke demo.
- Perintah uji: `npm run test:db` (`test:db:reset` hanya stack uji), `npm run test:recovery`, `npm run test:e2e:uji -- <nama>.spec` (tulis `documents.spec`, bukan `documents`). RAM 8 GB: satu berkas Playwright pada satu waktu; laptop pernah menyala ulang. Jalankan Vitest dari `C:\`.
- Keterbatasan: addendum belum dapat menambah kelompok baru; pemetaan kolom manual dan .xls; item pending T03 dan T06; suntingan RAB tepat saat muat ulang setelah Simpan dapat tidak tercatat (dugaan).
- T16: migrasi sebelum aplikasi, HP nyata lewat HTTPS, cetak printer, pembaca layar, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` tetap, cadangan harian retensi 30 hari.
- File kunci: app/supabase/migrations/20270105000000_contract_rounding.sql, app/src/features/rab/rounding.ts dan components/contract-values.tsx, app/src/features/documents/context.ts. Tahap berikut: review.
