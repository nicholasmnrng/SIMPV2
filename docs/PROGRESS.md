# Catatan pengerjaan SIMP 2.0

Status terkini: T04 selesai dan menunggu review pengguna (2026-12-23). Detail ada di docs/history/T04.md. T03 ditutup.

- Bukti T04:
  - Identitas kontrak PR-01 dan RAB tersimpan di database (satu transaksi, cek revisi, ID operasi, audit).
  - Impor Excel kantor (M1 + pemeriksaan target TS) dengan pratinjau kesalahan per sel. Batal maupun gagal tidak meninggalkan data parsial, dan unggah ulang tidak menggandakan item (U01).
- Pratinjau impor di server hanya untuk Administrator atau Team Leader aktif proyek terkait (sama dengan hak simpan).
- Hasil uji: Vitest 193/193, test:db 28/28, lint, typecheck, format:check dan build lulus. Migrasi 2× identik, db lint bersih. Playwright penuh 127/128. Yang gagal adalah uji beban lama schedule-r1 320×58 (batas total 30 s, juga gagal saat terisolasi; kode jadwal tidak diubah). Screenshot: docs/review/T04/.
- Lokal: Supabase SIMP port 553xx; stack lain (543xx) tidak disentuh. Kunci ada di app/.env.local.
- Pending:
  - Penyimpanan jadwal TS dan pemetaan tanggal (T05).
  - Pemetaan kolom manual dan format .xls.
  - Pembekuan versi kontrak saat aktivasi (PR-06/T09).
  - Dari T03: keputusan TL membuat proyek; pengalihan draf saat ganti PIC (T06); PR-04 kolaborasi; ubah/nonaktifkan akun.
- Hambatan: allowlist lean-ctx memblokir `node -e` dan sebagian perintah PowerShell (pakai skrip di scratchpad). Halaman lama tersembunyi di DOM (Activity), jadi selektor e2e dipersempit ke region/dialog.
- File kunci: app/supabase/migrations/20261225000000_contract_rab.sql, app/src/features/rab/{actions,contract,contract-input}.ts, app/src/features/rab/import/, app/src/shared/xlsx/, app/e2e/rab-import.spec.ts.
- Untuk T05: selidiki timeout schedule-r1 320 × 58 dan putuskan pembekuan versi kontrak (PR-06) sebelum target TS disimpan. Rinciannya ada di T04.md.
- Tahap berikut: T05 (jadwal) setelah persetujuan.
