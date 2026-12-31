# Data demonstrasi SIM-PIPA-01 (2027-01-01)

- Acuan: `references/SIMP-Demo-500m.xlsx` (diimpor lewat layar RAB dan Jadwal). 8 pekerjaan, Rp100.000.000 + PPN 11% = Rp111.000.000, 1–31 Oktober 2026.
- Seed: `cd app && npm run demo:seed` (Supabase lokal 55321 saja, port aplikasi 3200; `DEMO_TANPA_BUILD=1` memakai build terakhir). Tiap langkah memeriksa database dahulu; pengulangan tidak mengubah data. Screenshot hanya dibuat bila berkasnya belum ada.
- Kredensial: `app/.env.demo.local` (diabaikan Git). Bila hilang, akun yang sudah ada tidak dapat dipakai seed.
- Realisasi kumulatif: 14,50 / 35,80 / 68,70 / 90,20 / 100%; rencana 15 / 45 / 75 / 93 / 100%; deviasi −0,50 / −9,20 / −6,30 / −2,80 / 0,00 poin.
- Alur: 27 laporan harian disetujui (1 nihil, 1 melalui revisi), 5 minggu disahkan (minggu 2: harian 94 m, hasil ukur 90 m beralasan dan berbukti), 1 rekap bulanan, 34 dokumen terbit R1.
- Laporan 2 Oktober diisi lewat layar; hari lain lewat fungsi database dengan akun Inspector, PIC dan Team Leader (RLS berlaku). Kunci layanan hanya membuat Administrator pertama dan membaca status. PIC sejak 1 Oktober ditetapkan akun Administrator lewat API saat proyek draf, karena formulir PIC tidak menerima tanggal lampau.
- Waktu kirim, setuju dan terbit adalah waktu seed sebenarnya (1 Januari 2027).
- Temuan awal, sudah diperbaiki di kode pada T14-R1: blok kanan kop PDF Time Schedule terpotong pada kontrak 5 minggu; riwayat Tim proyek menulis "Perubahan lain". Arsip R1 tetap terpotong; Time Schedule R2 terbit dengan kop utuh (kini 35 dokumen).
- Pengulangan alur: `DEMO_ULANG=1` memakai stack terpisah 573xx dan `app/.env.demo-ulang.local` (diabaikan Git); demo utama tidak disentuh.
- Screenshot final (docs/review/DEMO, 1366 × 768): 01–49b alur draf sampai R2 dari stack ulang; 50–74 hasil akhir tiap peran dari demo utama; 75–77 PDF R1 harian, mingguan, bulanan; 78 PDF Time Schedule R2. Nomor 02 (login HP) tidak dipakai. Nomor 38 diambil sebelum lencana status dirapikan; tampilan akhirnya di nomor 62–63.
- `npm run demo:seed` menulis screenshot yang namanya belum ada, sehingga pada demo utama dapat menambah gambar lama 390 px ke folder ini.
