# Rencana K4.7, K5.9 dan K6.13

Status: menunggu persetujuan, belum ada kode. Dasar: kebijakan sementara 2 Januari 2027 (`KEPUTUSAN-KANTOR.md`). Setiap rencana dikerjakan sebagai tahap sendiri. Urutan yang disarankan: K5.9, K6.13, K4.7.

## K5.9 • Penyesuaian pembulatan

Sekarang: `publish_document` menahan dokumen mingguan, bulanan dan Time Schedule bila nilai resmi berbeda Rp0,01 atau lebih dari volume × harga + pajak.

- **Database:** satu tabel baru, hanya bertambah, berisi ketentuan pembulatan per versi kontrak: kelipatan rupiah, arah (ke bawah, terdekat, ke atas), pasal atau nomor dokumen, pencatat dan waktu. Versi kontrak yang terkunci tidak diubah.
- **Aturan:** penyesuaian = nilai resmi − hasil hitung. Dokumen boleh terbit hanya bila hasil hitung yang dibulatkan menurut ketentuan itu **sama persis** dengan nilai resmi. Tanpa ketentuan, aturan sekarang tetap berlaku.
- **Aplikasi:** isian di Identitas kontrak; tiga angka terpisah di layar dan dokumen cetak; sumber dokumen mencatat ketentuan yang dipakai.
- **Tidak berubah:** harga, volume, bobot, progres dan dokumen yang sudah terbit.
- **Risiko:** rendah. Perlu dijawab kantor: pembulatan dikenakan sebelum atau sesudah PPN. Usulan awal: sesudah PPN.

## K6.13 • Draf harian bertahan saat aplikasi ditutup

Sekarang: isian yang belum terkirim hanya ada di memori halaman (`use-report-sync.ts`).

- **Arsitektur:** penyimpanan di perangkat (IndexedDB) untuk isian dan foto yang belum terkirim. Database server tidak berubah.
- **Akun:** draf disimpan per akun, proyek dan tanggal, dan hanya dibuka oleh akun yang sama. Dihapus setelah server menerima. Saat keluar akun dengan draf tertunda, aplikasi bertanya dahulu.
- **Duplikasi:** kirim ulang memakai ID kegiatan dan foto yang sama; server sudah menolak pengulangan. Bila laporan di server sudah berubah, pengguna memilih; tidak ada penimpaan otomatis.
- **Lingkup:** tahap pertama memulihkan draf saat aplikasi dibuka lagi dengan sinyal. Membuka dan mengisi laporan tanpa sinyal dari awal adalah pekerjaan lain yang lebih besar.
- **Risiko:** sedang. Data di HP tidak terenkripsi oleh aplikasi, dan peramban dapat menghapusnya bila memori penuh. Perlu diputuskan: batas simpan draf di HP (usulan 7 hari). Perlu uji di HP nyata.

## K4.7 • Addendum terlambat

Sekarang: tanggal berlaku yang jatuh pada minggu yang sudah disahkan ditolak (`contract_change_issues`). Perpanjangan juga ditolak bila minggu terakhir kontrak sudah disahkan dan harinya akan bertambah.

- **Database:** alasan berlaku surut pada `contract_changes`, daftar minggu terdampak per addendum, dan rentang tanggal yang disimpan pada setiap versi pengesahan agar versi lama tidak ikut berubah saat minggu terakhir memanjang.
- **Alur:** Team Leader melihat minggu, rekap dan dokumen terdampak, menulis alasan, lalu mengaktifkan. Minggu terdampak ditandai "perlu ditinjau" dan disahkan ulang berurutan dengan pembagian kontrak lama dan baru (mekanisme K4.8). Rekap dan dokumen terbit diganti lewat revisi.
- **Selama peninjauan:** pengesahan lama tetap menjadi angka resmi. Pengesahan minggu baru dan penerbitan dokumen ditahan sampai semua minggu terdampak selesai, supaya dua dasar kontrak tidak bercampur.
- **Tetap ditahan:** volume baru di bawah realisasi, tanggal berlaku sebelum versi kontrak lain, dan addendum tanpa dokumen pengesahan.
- **Risiko:** tinggi, karena menyentuh angka resmi, dashboard, rekap dan dokumen sekaligus. Perlu uji berlapis: addendum surut satu dan beberapa minggu, lintas bulan, dan perpanjangan masa.
- **Sementara ini:** addendum terlambat tetap ditolak dengan pesan yang jelas; data tidak rusak.
