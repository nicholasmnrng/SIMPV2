# T01C-2A/2B • Time Schedule (2026-12-22)

Lokasi: RAB & Jadwal → tab Time Schedule. Data simulasi lokal (localStorage `simp.sim.schedule.v1`, kunci `slug@versi`). Belum di-commit.

## 2A • Kalender dan mesin
- `app/src/features/schedule/calendar.ts`: tanggal sebagai nomor hari (tanpa Date lokal), akhir inklusif = mulai + durasi − 1, minggu Senin–Minggu dengan minggu awal/akhir parsial. Fixture Excel TS: 16 Jul 2026, 150 hari → 12 Des 2026, 22 minggu.
- Pengelompokan bulan visual (sementara): "empat-minggu" mengikuti sheet TS (Bulan I = Mg 1–5, II 6–9, III 10–13, IV 14–17, V 18–22); alternatif "bulan-kalender". Terpisah dari periode bulanan resmi (PG-07/K2, masih usulan).
- `engine.ts`: representasi tunggal proporsi progres item per minggu (BigInt, 10 desimal; 100% = item penuh). Kontribusi = nilai item × p ÷ nilai pekerjaan, satu pembagian di akhir; residu +1 unit ke minggu awal. Tampilan 4 desimal.
- Mode Bobot Proyek (default) dan Progres Item hanya konversi tampilan/input. Aturan snap: isian yang sama dengan sisa pada presisi tampilan disimpan sebagai sisa tepat. Item bobot 0 hanya dapat diisi lewat mode Progres dan bersifat opsional untuk kesiapan.
- Kelompok hanya agregasi anak. Validasi: kosong/sebagian/lengkap/berlebih, isian tidak sah dipertahankan, sel di luar periode. Sinkron RAB: item baru, dihapus, berubah nilai (proporsi dipertahankan).
- Store: `saveScheduleDraft` menolak kontrak aktif, kesalahan, dan isian tidak sah.

## 2B • Antarmuka
- `components/schedule-workspace.tsx`: 4 kartu ringkasan, status kesiapan + alasan, banner sinkron RAB, kunci kontrak aktif + tautan CCO, toolbar (cari, mode, distribusi, buka/tutup, layar penuh+Esc, undo/redo, mode rentang sentuh, navigasi kesalahan dan belum lengkap, simpan/batal), bar tindakan seleksi bertinggi tetap, bar status sel aktif, peringatan beforeunload. Perubahan belum disimpan bertahan saat pindah tab/proyek.
- `schedule-grid.tsx`: header 3 tingkat, kolom sticky (tablet Kode+Uraian; desktop + Bobot, Total, Sisa), bayangan tepi gulir, keyboard ala Excel, seleksi tarik/Shift, salin/tempel TSV (keluar batas ditolak seluruhnya, baris kelompok dilewati), satu undo per operasi, rekap rencana/kumulatif/realisasi resmi/deviasi.
- `distribute-dialog.tsx` (metode A seleksi, B pilih item+minggu, pratinjau dan konfirmasi timpa), `schedule-mobile.tsx` (daftar + strip mini, lembar detail input per minggu dan distribusi), `use-schedule-editor.ts`.
- Realisasi resmi diambil dari simulasi dashboard (minggu ≤ closedWeek); draf "—".
- RAB minor: hint "menunggu nilai resmi" untuk draf, `title` teks penuh pada sel RAB.

## Uji
lint, typecheck, format:check bersih; Vitest 102/102 (25 jadwal); Playwright 73/73 termasuk build segar (e2e/schedule.spec.ts 14 tes, rab.spec.ts disesuaikan dari placeholder ke tab CCO).
Bug yang ditemukan uji: loop render lembar HP; bar seleksi menggeser tabel sehingga Shift+klik salah baris (kini tinggi tetap); kolom Sisa melebar menutupi Total.
Screenshot (15): app/test-results/shots/T01C-2AB/ — REVIEW_STAGE dan penyalinan diblokir allowlist; salin manual ke docs/review/T01C-2AB/.

## Batas
Belum: impor Excel TS, Kurva S lengkap, CCO/Addendum/revisi jadwal, periode bulanan resmi, aktivasi jadwal, database.
