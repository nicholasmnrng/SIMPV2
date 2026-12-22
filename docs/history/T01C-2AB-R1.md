# T01C-2AB-R1 • Penyempurnaan Time Schedule (2026-12-22)

Revisi atas review T01C-2A/2B. Data simulasi lokal. Belum di-commit. Riwayat sebelumnya: docs/history/T01C-2AB.md.

## Temuan dan penyelesaian
- **R1-01 ruang kerja desktop:** ringkasan menjadi satu baris padat (150 hari • 16 Jul – 12 Des 2026 • 22 minggu • total), keterangan sekunder dipindah ke tooltip, tombol Ringkas/Tampilkan ringkasan, toolbar 2 baris (baris 2 bertinggi tetap: seleksi + undo/redo + simpan), petunjuk keyboard dipindah ke popover Bantuan. 1366×768: 9 baris terlihat penuh (target 7–8), 10 baris saat diringkas.
- **R1-02 informasi berulang:** jumlah belum lengkap hanya di indikator toolbar; kesiapan menjadi badge dengan popover alasan; banner hanya untuk sinkronisasi RAB dan isian di luar periode; kontrak aktif: badge terkunci + tautan CCO & Addendum.
- **R1-03 HP:** ringkasan 2+1+1 tanpa sel kosong (penyebab: urutan grid 2 kolom dengan kartu periode col-span-2 di posisi kedua), tombol ringkas di pojok, label mode pendek (nama aksesibel tetap lengkap), tindakan sekunder di menu "Tindakan lainnya", bar Simpan/Batalkan bawah hanya saat ada perubahan (safe area, spacer agar item terakhir tidak tertutup). 360: 2 item, 390: 3 item terlihat.
- **R1-04 detail HP:** dropdown "Minggu n" dengan rentang tanggal lengkap di bawahnya (lintas bulan/tahun, parsial + jumlah hari); status pekerjaan dan pratinjau dipisah: "Sisa belum terjadwal" vs "Alokasi yang dibagi ulang", alokasi di luar rentang, sel yang diganti, residu presisi; istilah mengikuti mode; navigasi kesalahan membuka lembar dan memfokus minggu bermasalah.
- **R1-05 sinkronisasi RAB:** penyebab kontradiksi: tombol Simpan hanya aktif bila isian berubah (dirty), padahal referensi RAB berbeda. Kini `needsSave = dirty || sync.pending`; status "Hasil sinkronisasi RAB belum disimpan"; dialog "Lihat perubahan" (A nilai, B bobot ikut berubah, C baru, D dihapus, E tanpa dampak bobot; nilai & bobot sebelum → sesudah; dampak). Snapshot v2 (nilai pekerjaan + item, kode, uraian; format lama tetap dibaca). Simpan memperbarui referensi; item terhapus dibawa dengan penanda. Batalkan tidak mengubah RAB dan menjelaskannya.
- **R1-06 validasi:** isian tidak sah → total/sisa "—", kelompok "—", total proyek "sementara", rekap minggu terdampak bertanda *, deviasi tidak final; berlebih tetap menampilkan total dan "Lebih"; store juga menolak berlebih. Navigasi kesalahan membuka kelompok, membersihkan pencarian, menjaga sel terlihat (desktop/tablet/HP).
- **R1-07 pratinjau distribusi:** ringkasan jumlah pekerjaan, minggu, tanggal, mode; satuan mengikuti mode (bobot proyek tidak lagi menampilkan 100%); item gagal ditandai "Tidak diproses" dan tombol "(n dari m)"; daftar bergulir internal, dialog ≤ 92dvh.
- **R1-08 tablet:** toolbar 2 baris (menu lainnya + bantuan, indikator angka), status simpan ringkas, sticky Kode+Uraian, kode panjang ber-title; uji sel aktif tetap terlihat setelah navigasi dan Shift+klik setelah perubahan bar seleksi.
- Bug tambahan: deviasi negatif tidak pernah merah (format Intl memakai "-" bukan "−"); diperbaiki dengan formatter bertanda.

## Keputusan bisnis
- Kelompok bulan visual dari konfigurasi periode proyek (`monthGrouping: { weeks: [5,4,4,4,5] }` untuk fixture Excel); alternatif "bulan-kalender" (proyek 320); fallback "empat-minggu". Terpisah dari periode laporan bulanan resmi (K2) dan kalender mingguan.
- Bobot nol: opsional, hanya mode Progres, tanpa kontribusi; bobot sangat kecil tampil "< 0,0001" dan tetap wajib.
- Realisasi: sementara dari simulasi dashboard, hanya untuk proyek+versi kontrak aktif yang sama dan minggu yang sudah ditutup; kelak sumber resmi bersama dari pengesahan mingguan.

## Uji
lint, typecheck, format:check bersih; Vitest 119/119 (jadwal 42, +17 R1); build; Playwright 88/88 (schedule-r1.spec.ts 15 tes baru; schedule.spec.ts 5 asersi disesuaikan untuk teks/tata letak baru dengan tujuan sama).
Uji 320 item × 58 minggu (Date.now di Playwright, build produksi, mesin lokal): buka tab ±2,3 s, input+commit ±1,0 s (termasuk klik/ketik/asersi), distribusi 20×10 ±1,4 s, pencarian ±0,3 s; gulir ke akhir, tempel 2×3, undo/redo, buka/tutup, simpan-muat ulang tanpa kesalahan pemetaan.
Zoom 200% diuji sebagai viewport 683×384 CSS px (tata letak HP).
Screenshot (25): app/test-results/shots/T01C-2AB-R1/ — REVIEW_STAGE/penyalinan diblokir allowlist; salin manual ke docs/review/T01C-2AB-R1/.

## Finalisasi visual minor (T01C-2AB-FINAL, 2026-12-23)
R1 diterima secara substansi; tanpa R2. Hanya perbaikan tata letak, tanpa mengubah engine, presisi, distribusi, sinkronisasi, aturan simpan/validasi, data simulasi atau pengelompokan bulan.
- Ringkasan kontrak aktif: penyebabnya, label Total ada di flex item `min-w-0 flex-1` di samping badge + tautan CCO yang tidak boleh menyusut, sehingga label terjepit menjadi 3 baris. Kini label penuh satu baris, nilai + badge berbagi baris kedua, tautan "Buka CCO & Addendum" pindah ke baris alat tabel (tablet/HP: "CCO & Addendum", nama aksesibel tetap). Tablet: kolom ringkasan mengikuti isi, padding/huruf nilai sedikit lebih kecil. Tinggi ringkasan aktif = draf (56 px desktop/tablet).
- Pencarian: placeholder "Cari pekerjaan" di 768–1023 px; nama aksesibel "Cari pekerjaan berdasarkan kode atau uraian".
- Kode bertingkat tablet: kolom Kode 100 px di semua lebar desktop (Uraian 192 px di tablet), indentasi 8 px/level dan chevron 24 px di bawah lg; IV.A.1 utuh. Teks penuh: title (mouse) dan bilah status saat sel diketuk (sentuh).
- Minggu terakhir: terbukti sudah benar (desktop, layar penuh, tablet, kontrak aktif); implementasi gulir tidak diubah.
- Uji: app/e2e/schedule-final.spec.ts (7 tes). lint, typecheck, format:check, Vitest 119/119, build OK; Playwright 94/95. Gagal: "Uji 320 pekerjaan × 58 minggu" (schedule-r1) melewati batas 30 s tanpa asersi salah; mesin sedang lambat (suite 5,6–11,9 menit vs 3,6). Uji A/B versi R1 sama lambatnya (klik 1–2 s vs 0,5–0,7 s versi final), jadi bukan regresi. Batas waktu tidak dinaikkan. Ulang terisolasi (1 worker, 3×): 3/3 lulus; open 3,1–3,7 s, input 1,2–1,6 s, distribusi 1,4–1,8 s, pencarian 0,3–0,45 s.
- Screenshot (8): docs/review/T01C-2AB-FINAL/.

## Batas dan dampak ke Import Excel
Belum: impor Excel TS, Kurva S, CCO/Addendum, aktivasi, database. Import nanti: membaca kelompok bulan dari struktur sheet ke konfigurasi periode, memetakan baris ke ID item stabil, mengonversi bobot proyek per minggu ke proporsi item, dan memakai validasi/sinkronisasi yang sama.
