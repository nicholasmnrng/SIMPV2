# Catatan pengerjaan SIMP 2.0
Status terkini (2027-01-03): T15 dan K5.9 sudah direview; migrasi K5.9 sudah di database demo; cacat ketikan RAB diperbaiki. Semua di branch `t15-review`, belum di-merge ke `master`. Jangan mulai T16, K6.13 atau K4.7 tanpa persetujuan.

- T15: U01–U08 dan U11 lulus; U09 dan U10 parsial (printer, format kantor, HP nyata). Rincian: docs/history/T15.md.
- K5.9: ketentuan pembulatan per versi kontrak, kecocokan eksak. Vitest 367/367, test:db 112/112, Playwright terdampak lulus. Rincian dan batasan: docs/history/K5.9.md.
- Database demo `simp-v2` (553xx, SIM-PIPA-01, jangan direset; `npm run db:reset` mengosongkannya): semua migrasi sampai `20270105000000` sudah diterapkan. Cadangan terverifikasi di luar repo: `SIMP/cadangan-demo-2027-01-02` dan `SIMP/cadangan-demo-2027-01-03-k59`, jangan di-commit atau dihapus.
- Kebijakan sementara K1–K6, bukan persetujuan kantor: docs/KEPUTUSAN-KANTOR.md. Rencana tersisa: docs/RENCANA-K4-K5-K6.md.
- Lokal: uji `simp-v2-uji` 563xx; 543xx proyek lain. `.env.local` mengarah ke demo.
- Perintah uji: `npm run test:db` (`test:db:reset` hanya stack uji), `npm run test:recovery`, `npm run test:e2e:uji -- <nama>.spec` (tulis `documents.spec`, bukan `documents`). RAM 8 GB: satu berkas Playwright pada satu waktu; laptop pernah menyala ulang. Jalankan Vitest dari `C:\`.
- Keterbatasan: addendum belum dapat menambah kelompok baru; pemetaan kolom manual dan .xls; item pending T03 dan T06; editor Jadwal mungkin kehilangan ketikan saat menyimpan seperti RAB dahulu (belum diuji).
- T16: docs/RENCANA-T16.md (kunci `sb_` kompatibel, variabel Vercel, urutan migrasi cloud). Perlu keputusan: unggahan di atas 4,5 MB gagal di Vercel, cadangan 30 hari, isi data yang dipindahkan. Juga HP nyata, cetak printer, pembaca layar.
- File kunci: app/supabase/migrations/20270105000000_contract_rounding.sql, app/src/features/rab/rounding.ts dan components/contract-values.tsx, app/src/features/documents/context.ts. Tahap berikut: review.
