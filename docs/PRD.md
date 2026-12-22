# SIMP 2.0 • PRD implementasi 1.1

Versi kerja turunan PRD 1.0 yang diterima sementara. Keputusan terbaru mengganti AR-01, rencana migrasi dan U11. PWA yang bisa dipasang termasuk P0. Draf luring persisten tetap P1. K1–K6 masih usulan. Nomor bagian mengikuti dokumen awal.

## 01 · SIMP 2.0

> Sistem Informasi Monitoring Proyek untuk konsultan pengawas konstruksi dan engineering

Inspector mencatat pekerjaan di HP. Team Leader memeriksa laporan, mencocokkan volume dengan hasil ukur bersama, lalu mengesahkan realisasi mingguan. Kantor menggunakan data yang sama untuk membuat laporan sesuai format Excel perusahaan.

### Keputusan produk

|Kebutuhan|Ketentuan utama|
| --- | --- |
|Satu laporan harian|Satu proyek dan satu tanggal memiliki satu laporan. Satu Inspector menjadi penanggung jawab (PIC). Inspector lain dapat berkontribusi jika diizinkan.|
|Dua angka progres|Harian menunjukkan kondisi sementara. Hasil pengukuran yang disahkan mingguan menjadi dasar progres resmi.|
|Perubahan kontrak|CCO dan addendum menyimpan perbandingan volume, biaya dan jadwal. Laporan yang sudah terbit tetap dapat ditelusuri.|
|Hasil untuk kantor|Excel mengikuti format baku. PDF siap dicetak atau dibagikan melalui WhatsApp. Owner dapat melihat hasil yang sudah disetujui.|

### Cara menggunakan dokumen ini

Bagian 2–4 membahas persiapan. Bagian 5–9 membahas operasi dan kontrak. Bagian 10–15 membahas keluaran, desain, arsitektur, pengujian dan keputusan.

### Status dan acuan

PRD kerja 1.1. Angka contoh untuk pengujian. Ketentuan berlabel usulan perlu ditinjau sebelum dipakai pada data resmi.

Acuan internal meliputi diskusi kebutuhan, prd.md dan kode dalam final.zip, serta LAPORAN PROYEK contoh.xlsx. Dokumen ini menjelaskan perilaku yang dituju. Kesesuaian hasil cetak dan uji pengguna masih perlu dibuktikan.

## 02 · Batas rilis dan ukuran keberhasilan

> Rilis A mencakup pekerjaan sejak proyek disiapkan sampai kantor menyerahkan laporan. Setiap data lapangan cukup dimasukkan sekali.

|Menu proyek|Kebutuhan rilis A|
| --- | --- |
|Dashboard|Progres resmi dan sementara, target, deviasi, sisa hari, Kurva S, laporan yang perlu diperiksa dan masalah terbuka.|
|RAB & Jadwal|Rencana Anggaran Biaya (RAB), impor pekerjaan, Time Schedule, target, revisi jadwal, perubahan pekerjaan (CCO) dan addendum.|
|Laporan|Harian, mingguan, bulanan, validasi volume, riwayat revisi, rekap tenaga kerja, material, masalah, cetak dan unduh.|
|Dokumentasi|Foto menurut tanggal, pekerjaan dan lokasi. Dokumen kontrak, perubahan dan bukti pengukuran sesuai hak pengguna.|
|Pengaturan|Identitas proyek, tim, PIC, kolaborasi, format laporan, penandatangan dan aturan periode. Admin mengelola akun di luar menu proyek.|

### Urutan pengembangan

P0 mencakup seluruh alur resmi, termasuk impor format perusahaan, draf otomatis saat terhubung, foto, riwayat, CCO, ekspor serta pemberitahuan di aplikasi. Setiap fungsi P0 harus lulus uji sebelum beralih dari sistem lama.

P1 mencakup draf saat luring, unduh beberapa laporan sekaligus dan tombol berbagi langsung bila perangkat mendukung. Pengguna tetap dapat mengunduh PDF lalu melampirkannya di WhatsApp.

### Di luar rilis A

MC-0, MC-100, Monthly Certificate, permintaan pekerjaan, instruksi lapangan, pemeriksaan mutu, pengelolaan gambar teknis, PHO dan FHO ditunda. Tim tidak membuat menu kosong atau tabel khusus untuk modul tersebut.

### Ukuran keberhasilan yang diusulkan

Dalam uji coba, sedikitnya 4 dari 5 pengguna menyelesaikan tugas sesuai perannya tanpa panduan lisan. Target data adalah nol laporan utama ganda, nol volume terhitung dua kali dan seluruh dokumen uji lolos pemeriksaan kantor.

## 03 · Siapa yang boleh melakukan apa?

Hak berlaku selama penugasan pada proyek masih aktif. PIC merupakan penunjukan bagi satu Inspector per proyek. Satu orang dapat menjadi PIC di proyek A dan kontributor di proyek B.

|Peran|Tugas utama|Batas tindakan|
| --- | --- | --- |
|Administrator|Kelola akun, proyek, Team Leader dan akses Owner. Bantu pemindahan penugasan.|Tidak mengesahkan volume teknis melalui peran Admin.|
|Team Leader|Kelola RAB, jadwal, tim dan PIC. Buat atau ambil alih laporan, minta revisi, setujui harian dan sahkan mingguan.|Aktivasi addendum mengikuti dokumen yang telah disahkan. Lihat keputusan K1 dan K4.|
|Inspector PIC|Isi dan periksa seluruh bagian laporan harian, gabungkan kontribusi, kirim dan perbaiki laporan.|Tidak mengesahkan volume mingguan.|
|Inspector lain|Jika kolaborasi aktif, tambahkan pekerjaan, lokasi, volume, foto dan catatan sendiri.|Hanya mengubah kontribusi sendiri selama draf atau revisi dibuka.|
|Engineer|Lihat data teknis dan berikan catatan pada laporan yang menunggu pemeriksaan.|Catatan bersifat opsional. Tidak memutuskan persetujuan akhir.|
|Owner|Lihat proyek yang ditugaskan, kontrak, Kurva S, laporan dan dokumentasi yang telah disetujui. Unduh hasil resmi.|Tidak mengubah data, melihat draf atau membaca catatan internal.|

### AK-01   Pergantian petugas

Team Leader memilih pengganti, tanggal mulai dan alasan. Sistem menampilkan draf dan revisi yang harus dialihkan, menjaga nama pembuat asli dan mencatat petugas baru. Pengalihan tidak menghasilkan nomor laporan baru.

### AK-02   Batas akses

Server memeriksa peran, proyek, status dan penugasan untuk setiap tindakan, termasuk foto dan unduhan. Proyek yang diarsipkan hanya dapat dibaca. Penugasan yang berakhir tidak menghapus kontribusi lama.

## 04 · Dari kontrak ke laporan pertama

> Administrator atau Team Leader membuka Tambah Proyek. Sistem menyimpan kemajuan dan menunjukkan bagian mana yang masih perlu dilengkapi.

|Tahap|Data dan syarat penyelesaian|
| --- | --- |
|PR-01  Identitas|Kode unik, nama, lokasi, zona waktu, tahun anggaran, nomor dan tanggal kontrak, mulai, selesai, nilai awal, instansi, konsultan dan kontraktor. Hitung durasi termasuk hari pertama dan terakhir.|
|PR-02  RAB|Unggah Excel atau isi tabel. Baca kelompok, kode, uraian, satuan, volume dan harga satuan. Baris kelompok hanya menjumlahkan anak. Hitung bobot dari nilai item.|
|PR-03  Jadwal|Petakan kolom minggu ke rentang tanggal. Periksa target setiap item, total per periode dan kurva kumulatif. Tampilkan selisih dengan angka Excel sebelum menyimpan.|
|PR-04  Tim|Pilih Team Leader, satu PIC, anggota, periode penugasan dan akses Owner. Kolaborasi awal nonaktif sebagai usulan. Dapat diubah tanpa mengganti laporan.|
|PR-05  Dokumen|Isi kop, logo, nama instansi, pejabat, jabatan, NIP bila ada dan urutan tanda tangan untuk tiap jenis laporan. Periksa pratinjau.|
|PR-06  Aktivasi|Tampilkan ringkasan dan masalah yang belum selesai. Saat dikonfirmasi, simpan kontrak dan jadwal awal sebagai acuan tetap. Buka laporan pertama pada tanggal yang berlaku.|

### IM-01   Impor yang dapat diperiksa

Dukung format Excel kantor terlebih dahulu. Bedakan berkas berisi volume dan harga dari sheet TS yang hanya memuat jadwal. Jika data kurang, minta file RAB pendamping atau input manual. Jangan mengisi dari data contoh bawaan.

### IM-02   Bila ada kesalahan

Tampilkan sheet, alamat sel, nilai bermasalah dan petunjuk koreksi. Tolak kode ganda, induk hilang, satuan kosong, angka negatif dan target tidak lengkap. Batalkan seluruh impor jika gagal. Mengunggah ulang berkas yang sama tidak menggandakan item.

## 05 · Satu proyek, satu laporan per hari

> LH-01   Tombol Laporan Hari Ini membuka laporan yang sudah ada. Jika belum ada, sistem membuat satu draf berdasarkan tanggal setempat proyek.

Gunakan satu identitas untuk setiap pasangan proyek dan tanggal. Dua petugas yang membuka tanggal yang sama secara bersamaan harus memperoleh laporan yang sama. Nomor tetap saat petugas berganti atau revisi dibuat.

|Bagian|Perilaku formulir|
| --- | --- |
|LH-02  Identitas|Isi otomatis nomor, kontrak, tanggal, hari ke-, minggu ke- dan sisa hari. Cegah tanggal masa depan dan di luar jadwal berlaku. Turunkan tanggal material dan masalah dari tanggal laporan.|
|LH-03  Kegiatan|Cari kode atau nama item. Tampilkan satuan, volume kontrak, realisasi sampai kemarin dan sisa. Isi lokasi atau STA, uraian dan volume hari ini. Kegiatan tanpa volume boleh dicatat dengan uraian.|
|LH-04  Foto|Ambil foto atau pilih dari galeri pada kartu kegiatan. Tampilkan pratinjau, keterangan, status unggah dan Coba Lagi. Kegiatan dengan volume positif memerlukan minimal satu foto sebelum dikirim.|
|LH-05  Tenaga kerja|Isi jumlah per jabatan dan jam kerja. Hitung subtotal manajemen, lapangan dan total. Salin Data Kemarin hanya menyalin isian yang dipilih. Kosongkan volume, foto dan hasil pemeriksaan.|
|LH-06  Cuaca|Catat pagi, siang, sore dan malam. Pilih baik, gerimis atau hujan. Periksa jam selesai sesudah jam mulai untuk rentang yang diisi.|
|LH-07  Material|Jika ada barang datang, isi nama, jumlah, satuan dan status diterima atau ditolak. Minta alasan jika ditolak.|
|LH-08  Kendala|Jika ada, catat masalah, lokasi, dampak, penyelesaian dan status. Catat masalah yang berlanjut dengan rujukan ke catatan sebelumnya.|

### LH-09   Hari tanpa pekerjaan

Pilih libur, tidak ada kegiatan atau dihentikan sementara dan isi alasan. Lewati volume dan foto pekerjaan. Jangan membuat realisasi fiktif. Kalender membedakan laporan nihil, hari tanpa kewajiban dan tanggal yang belum diisi.

## 06 · Dari draf ke laporan yang disetujui

### LH-10   Kontribusi beberapa Inspector

Dalam mode individual, PIC merekap seluruh pekerjaan. Dalam mode bersama, setiap kontribusi menyimpan penulis, waktu, lokasi, item dan foto. PIC memeriksa entri serupa sebelum mengirim. Cuaca dan tenaga kerja direkap sekali oleh PIC agar data lintas lokasi tidak terhitung ganda.

Jika dua pengguna mengubah baris yang sama, simpan isian lokal sementara dan tampilkan versi terbaru untuk dibandingkan. Jangan menimpa perubahan pengguna lain secara diam-diam.

|Status|Tindakan|Hasil|
| --- | --- | --- |
|Draf|PIC atau Team Leader melengkapi dan membuka Pratinjau.|Simpan isian parsial. Saat dikirim, cek kelengkapan, volume dan foto.|
|Menunggu persetujuan|Engineer boleh memberi catatan. Team Leader langsung memutuskan.|Isian terkunci. Setujui atau Minta Revisi dengan alasan.|
|Perlu revisi|PIC atau pengganti melihat alasan, memperbaiki lalu mengirim ulang.|Kembali ke antrean yang sama. Catatan lama tetap tersedia.|
|Disetujui|Team Leader menyelesaikan pemeriksaan harian.|Masuk rekap sementara. Revisi resmi memerlukan alasan dan versi baru.|

### LH-11   Koreksi setelah persetujuan

Versi terakhir yang disetujui tetap digunakan sampai penggantinya disetujui. Tampilkan satu baris pada daftar dengan label revisi dan tombol Riwayat. Hanya satu revisi terbuka per laporan. Usulan untuk pembatalan revisi adalah menutup draf dengan alasan tanpa mengubah versi aktif.

### LH-12   Notifikasi dan pengingat

Tampilkan laporan yang belum diisi kepada PIC, antrean persetujuan kepada Team Leader dan alasan revisi kepada penanggung jawab. Setiap pemberitahuan membuka laporan terkait. Hilangkan dari antrean ketika sudah ditindaklanjuti.

> Uji kunci • Dua Inspector mencatat 50 m dan 35 m pada lokasi berbeda. PIC melihat total 85 m dalam satu laporan. Persetujuan ulang tidak menambah 85 m lagi.

## 07 · Hasil ukur menjadi progres resmi

> MG-01   Team Leader membuka Laporan → Mingguan. Sistem menampilkan tanggal periode, rekap harian, hari yang belum lengkap dan kontrak yang digunakan.

### MG-02   Pemeriksaan per item

Hanya versi harian aktif yang telah disetujui masuk rekap. Awali kolom Hasil Ukur dengan jumlah harian. Team Leader mengonfirmasi hasil pengukuran bersama kontraktor dan pengawas. Perbedaan wajib disertai alasan. Bukti ukur dapat dilampirkan.

|Contoh pekerjaan|Sat.|Harian|Hasil ukur|Selisih|
| --- | --- | --- | --- | --- |
|Galian tanah|m³|250|250|0|
|Pemasangan pipa|m|400|390|−10|
|Timbunan|m³|150|155|+5|

Jangan menjumlahkan volume berlainan satuan. Untuk pipa dengan kontrak 1.000 m, hasil ukur 390 m berarti progres fisik resmi 39%. Catatan harian tetap 400 m. Hasil ukur 390 m menggantikan rekap 400 m dalam perhitungan resmi minggu itu.

### MG-03   Syarat pengesahan

Usulan awal mengharuskan semua hari wajib lengkap, minggu sebelumnya sudah disahkan, selisih dijelaskan dan volume kumulatif tidak melebihi kontrak aktif. Tampilkan tanggal atau item yang menghambat. Volume berlebih perlu pemeriksaan atau addendum.

Saat Team Leader memilih Sahkan Minggu, simpan versi hasil ukur, daftar sumber, kontrak, jadwal, pengguna dan waktu dalam satu transaksi. Klik berulang harus menghasilkan satu pengesahan aktif.

### MG-04   Koreksi setelah minggu ditutup

Jika ada koreksi harian, tandai periode terkait Perlu Ditinjau. Tampilkan dampak terhadap minggu berikutnya dan bulan terkait. Pertahankan dokumen resmi lama sampai Team Leader mengesahkan revisi. Hitung ulang periode terdampak dan terbitkan versi pengganti melalui persetujuan eksplisit.

## 08 · Aturan angka dan batas periode

|Kode dan ukuran|Rumus atau aturan|
| --- | --- |
|PG-01  Nilai dan bobot|Nilai item = volume kontrak × harga satuan. Bobot (%) = 100 × nilai item ÷ total nilai seluruh item pada versi kontrak yang sama. Kelompok tidak dihitung ulang.|
|PG-02  Progres fisik|Fisik (%) = 100 × volume kumulatif ÷ volume kontrak item. Jika pembagi nol, tampilkan tanda pisah dan minta pemeriksaan. Jangan menghasilkan nilai tak terhingga.|
|PG-03  Progres proyek|Jumlahkan bobot (%) × fisik (%) ÷ 100 untuk setiap item. Gunakan presisi penuh saat menghitung. Bulatkan hanya saat menyajikan angka sesuai template.|
|PG-04  Resmi|Jumlah hasil ukur per item dari versi aktif setiap periode yang sudah disahkan. Tanpa pengesahan, tampilkan “Belum ada progres resmi”.|
|PG-05  Sementara|Volume resmi sampai tanggal tutup terakhir + volume harian yang disetujui setelahnya. Contoh 390 m resmi + 30 m baru = 420 m sementara.|
|PG-06  Target dan deviasi|Target kumulatif proyek = jumlah bobot item × target fisik kumulatif item ÷ 100. Deviasi = realisasi − target pada tanggal dan dasar yang sama. 42% − 45% = −3 poin persentase.|

### PG-07   Minggu dan bulan

Usulan K2 menggunakan Senin–Minggu untuk proyek baru, dengan minggu awal dan akhir parsial. Periode bulan mengikuti tanggal kontrak hingga sehari sebelum tanggal yang sama pada bulan berikutnya. Sesuaikan tanggal akhir bulan pendek dan pertahankan aturan lama per proyek.

### PG-08   Periode yang melintasi batas bulan

Jika 390 m hasil ukur melintasi dua bulan, Team Leader mengalokasikan bagian yang disahkan, misalnya 250 m dan 140 m. Jumlah wajib tepat 390 m. Jangan membagi rata secara otomatis. Tunda penerbitan final bila alokasi belum sah. Rekap bulanan memakai alokasi per item dan hanya menghitung setiap bagian sekali.

Kurva S menampilkan jadwal awal, revisi aktif dan realisasi resmi. Bedakan titik sementara dengan garis putus-putus. Beri penanda saat dasar kontrak berubah.

## 09 · CCO, addendum dan revisi jadwal

> CC-01   Buka RAB & Jadwal → Buat Perubahan. Sistem menyalin kontrak aktif sebagai draf dan menampilkan selisih sebelum perubahan diberlakukan.

|Tahap|Persyaratan|
| --- | --- |
|CC-02  Perubahan|Catat nomor, tanggal dokumen, tanggal berlaku, alasan dan berkas pendukung. Bedakan usulan perubahan pekerjaan (CCO), addendum yang disahkan dan revisi jadwal saja.|
|CC-03  Tabel CCO|Sediakan input manual dan impor format kantor. Tampilkan volume lama, tambah, kurang, volume akhir, satuan, harga lama dan baru, nilai serta bobot. Volume akhir = lama + tambah − kurang.|
|CC-04  Pemeriksaan|Hitung nilai perubahan, total baru dan durasi. Pastikan seluruh item terpetakan. Pertahankan identitas item lama. Item baru mulai dengan realisasi nol kecuali ada pemetaan yang disetujui.|
|CC-05  Jadwal|Simpan versi target baru dan tanggal berlaku. Total target fisik setiap item aktif harus 100%. Revisi waktu saja tidak mengubah harga atau volume.|
|CC-06  Aktivasi|Periksa dokumen pengesahan dan kewenangan aktivator. Cegah dua versi aktif pada tanggal yang sama. Pertahankan kontrak lama dan hasil laporan yang telah diterbitkan.|

### CC-07   Ketika volume berkurang

Jika volume baru lebih kecil daripada volume resmi, atau item yang sudah terealisasi akan dihapus, hentikan aktivasi. Tampilkan selisih dan minta keputusan terdokumentasi. Jangan memotong realisasi otomatis atau menghapus sejarah pekerjaan.

### CC-08   Peralihan di tengah minggu

Usulan K4 memisahkan hasil ukur sebelum dan sesudah tanggal berlaku dalam satu laporan mingguan. Tautkan setiap bagian ke versi kontraknya. Untuk ringkasan akhir, petakan volume ke kontrak penutup dan hitung ulang bobot. Tahan pengesahan bila pemetaan belum lengkap.

> Contoh • Volume 500 m dari 1.000 m setara 50%. Setelah kontrak menjadi 1.200 m, progres fisik pada dasar baru menjadi 41,67%. Laporan lama tetap menunjukkan 50%.

## 10 · Dokumen siap dikirim dan dicetak

> EX-01   Gunakan LAPORAN PROYEK contoh.xlsx sebagai acuan baku untuk 13 sheet. Salin struktur dan rumus yang relevan. Bersihkan nama, angka, logo dan tanda tangan contoh sebelum mengisi data proyek.

|Keluaran|Sumber data|Pemeriksaan wajib|
| --- | --- | --- |
|TS|RAB, jadwal dan realisasi yang disahkan.|Periode, rencana dan realisasi kumulatif, deviasi, grafik serta identitas kontrak.|
|H0–H5|Versi harian yang disetujui atau draf bertanda jelas.|Kegiatan, pekerja, jam, cuaca, material, masalah, catatan dan tanda tangan.|
|M1–M5|Hasil ukur mingguan dan riwayat resmi.|Periode sebelumnya, minggu ini, kumulatif, nilai realisasi, bobot, target dan deviasi.|
|B1|Alokasi hasil ukur bulan terkait.|Total bulanan dan kumulatif sesuai minggu. Periksa batas bulan dan selisih pengukuran.|
|Rekap lainnya|Tenaga kerja, material, kendala dan foto.|Tampilkan rentang tanggal dan sumber. Pisahkan lampiran dari formulir baku.|

### EX-02   Kesetiaan format

Periksa kop, logo, font, garis, sel gabungan, tinggi baris, lebar kolom, area cetak, margin, kertas, orientasi dan posisi tanda tangan. Uji periode lebih panjang dari contoh dengan menyalin pola sheet. Jika baris penuh, buat halaman lanjutan tanpa kehilangan data.

Simpan nilai sebelum pajak, PPN, pembulatan dan total sesuai ketentuan kontrak yang dikonfigurasi. Jangan mengasumsikan persentase contoh berlaku untuk semua proyek. Tahan keluaran resmi bila perhitungan belum cocok dengan angka kontrak.

### EX-03   Distribusi

Sediakan Pratinjau, Unduh Excel, Unduh PDF dan Cetak. Pengguna memilih penerima sendiri saat membagikan dokumen. Nama berkas memuat kode proyek, jenis, periode dan revisi. Arsipkan salinan saat terbit agar perubahan kop atau pejabat tidak mengubah keluaran lama.

## 11 · Bahasa kantor dan tampilan per peran

### UX-01   HP Inspector

Tampilkan proyek aktif, tanggal dan satu tombol utama sesuai status, misalnya Buat Laporan, Lanjutkan Draf atau Perbaiki Laporan. Gunakan kartu kegiatan, angka dengan satuan, foto di baris pekerjaan dan bagian yang dapat ditutup. Hindari indikator langkah bertingkat.

Simpan draf otomatis saat terhubung. Perlihatkan waktu simpan terakhir. Bila koneksi putus, tampilkan “Belum tersimpan. Coba lagi.” Pertahankan isian selama halaman terbuka. Minta konfirmasi sebelum meninggalkan isian yang belum tersimpan.

### UX-02   Laptop Team Leader

Tampilkan progres resmi beserta tanggalnya, progres sementara, target, deviasi, sisa hari dan jumlah laporan yang perlu diperiksa. Prioritaskan antrean dan Kurva S. Tabel pengukuran mendukung perpindahan dengan keyboard dan header tetap terlihat.

### UX-03   Owner dan Engineer

Owner membuka ringkasan resmi, grafik, dokumentasi yang boleh dilihat dan unduhan. Engineer dapat membuka laporan yang menunggu pemeriksaan untuk memberi catatan. Sembunyikan tombol yang tidak relevan bagi pengguna.

|Istilah lama|Teks yang digunakan|
| --- | --- |
|Rencana berlaku pada tanggal|Jadwal aktif per tanggal|
|Kemajuan aktual|Progres resmi atau Progres sementara|
|Capaian berkala|Realisasi per minggu atau per bulan|
|Workbook TS|Excel Time Schedule|
|Simpan sementara|Simpan Draf|
|Versi sah|Versi aktif|
|Rekap dan unduhan|Laporan|

### UX-04   Keterbacaan

Uji HP lebar 360 dan 390 piksel, tablet 768 piksel serta laptop 1366 piksel. Pastikan tombol tetap terjangkau tanpa menutupi kolom. Gunakan teks dan ikon untuk status, label tanggal seperti 16 Juli 2026 dan angka seperti 1.250,50 m³. Terima koma desimal pada input.

## 12 · Satu aplikasi dengan modul terpisah

>  AR-01  Bangun aplikasi baru dengan target Vercel, Supabase dan PWA. Usulan teknis awal menggunakan Next.js App Router dan TypeScript strict. Pertahankan batas modul dan satu mesin hitung.

|Modul|Data yang dikelola|Hasil untuk modul lain|
| --- | --- | --- |
|Identitas dan tim|Akun, proyek, penugasan, periode, PIC dan mode kolaborasi.|Konteks pengguna, proyek dan kewenangan tindakan.|
|Kontrak dan jadwal|Versi kontrak, item tetap, volume, harga, tanggal berlaku dan deret target.|Dasar hitung menurut tanggal dan riwayat perubahan.|
|Lapangan|Identitas laporan, revisi, kontribusi, cuaca, pekerja, material, masalah dan foto.|Versi harian yang disetujui beserta rincian sumber.|
|Pengukuran|Periode, hasil ukur per item, alasan, bukti, alokasi dan versi pengesahan.|Satu sumber realisasi resmi untuk setiap item dan periode.|
|Progres|Perhitungan bersama untuk progres, deviasi dan Kurva S.|Hasil menurut tanggal, versi kontrak dan status resmi atau sementara.|
|Dokumen|Template, pejabat, foto, ekspor dan arsip terbit.|Berkas beserta periode, revisi dan tautan sumber data.|

### AR-02   Konsistensi data

Pisahkan identitas laporan dari revisi. Terapkan keunikan proyek dan tanggal pada identitas, serta keunikan nomor revisi per laporan. Gunakan transaksi saat mengganti versi aktif. Simpan siapa, kapan, alasan, nilai sebelum dan sesudah untuk perubahan penting.

Dashboard, PDF dan Excel memanggil perhitungan yang sama. Sediakan hasil per item dan tautan ke bukti. Hindari menghitung ulang seluruh progres untuk setiap komponen halaman. Filter dan batasi daftar di server.

### AR-03   Perluasan ke tahap B

Sediakan fungsi baca internal untuk proyek, kontrak sesuai tanggal, hasil ukur sah dan dokumen. Modul baru kelak merujuk ID dan versi yang sama. Perubahan kontrak dan pengesahan tetap melalui modul pemiliknya.

## 13 · Mulai dari database kosong

Gunakan proyek baru. Jangan salin data uji lama, riwayat Git, kredensial, berkas foto atau isi database SIMP lama. Migrasi skema baru harus dapat dijalankan berurutan dari nol.

Uji dua kali pada database lokal kosong yang terpisah. Bandingkan struktur dan pastikan tabel bisnis kosong sebelum data simulasi dimuat secara eksplisit. Siapkan uji pemulihan database dan foto untuk data baru sebelum rilis.

## 14 · Skenario yang harus lulus

Gunakan proyek uji dengan dua Inspector, satu Team Leader, Engineer dan Owner. Catat hasil aktual, bukti tampilan atau dokumen, penguji dan tanggal. Daftar ini merupakan rencana uji untuk versi baru.

|ID|Tindakan penguji|Hasil yang diharapkan|
| --- | --- | --- |
|U01|Impor berkas baru, lalu coba kode ganda dan target 95%.|Berkas valid dipetakan benar. Kesalahan menunjuk sel. Tidak ada data parsial atau data contoh.|
|U02|PIC dan Team Leader membuka tanggal kosong bersamaan.|Satu nomor dan satu identitas laporan. Klik ulang atau kirim ulang tidak menggandakan data.|
|U03|Dua Inspector memasukkan 50 m dan 35 m. Pindahkan PIC.|Total 85 m. Pengganti dapat melanjutkan. Nama kontributor dan riwayat tetap ada.|
|U04|Simpan draf tanpa foto, kirim kegiatan bervolume lalu lengkapi foto.|Draf tersimpan. Pengiriman ditahan sampai foto tersedia. Team Leader dapat memutuskan tanpa Engineer.|
|U05|Minta revisi lalu setujui versi perbaikan.|Satu laporan aktif di kalender. Versi sebelumnya dapat dibuka dan tidak dihitung ulang.|
|U06|Sahkan 390 m dari rekap 400 m. Tambahkan 30 m setelah tutup minggu.|Resmi 390 m, sementara 420 m. Rekap asli 400 m tetap tersedia. Selisih −10 m beralasan.|
|U07|Bagi hasil ukur 390 m ke dua bulan, lalu koreksi laporan sumber.|Alokasi 250 m + 140 m diterima. Total lain ditolak. Periode terdampak ditandai untuk diperiksa.|
|U08|Ubah volume kontrak 1.000 ke 1.200 m setelah realisasi 500 m.|Versi lama 50%, dasar baru 41,67%. Kontrak 450 m ditahan sampai selisih selesai.|
|U09|Cetak TS, H, M dan B dengan isi panjang serta halaman tambahan.|Excel dapat dihitung ulang. PDF cocok dengan format kantor. Tidak ada data terpotong atau identitas contoh.|
|U10|Uji akses Owner, HP sempit, koneksi terputus dan pergantian proyek.|Owner hanya melihat keluaran yang diperbolehkan. Draf gagal tersimpan ditandai. Isian tidak berpindah proyek.|
|U11|Buat skema dari nol dan pulihkan cadangan uji terpisah.|Tabel bisnis awal kosong. Data uji baru dan referensi foto dapat dipulihkan.|

## 15 · Hal yang perlu disepakati kantor

> Enam keputusan berikut memengaruhi implementasi. Usulan di bawah belum menjadi SOP perusahaan. Tim dapat menguji rancangan dengan data simulasi sebelum menetapkannya.

|Keputusan|Usulan awal|Penanggung jawab usulan|
| --- | --- | --- |
|K1  Team Leader sebagai pembuat|Catat pelaksana dan pengesah secara terpisah. Jika orangnya sama, tandai dan minta alasan. Kantor menentukan apakah perlu pengesah pengganti.|Pimpinan teknis dan Team Leader|
|K2  Periode|Konfirmasi hari awal minggu, tanggal tutup bulan, hari libur dan hari wajib lapor sesuai kontrak serta Excel. Uji minggu pertama dan terakhir.|Team Leader dan administrasi|
|K3  Hasil ukur|Konfirmasi bukti wajib, alokasi lintas bulan dan cara mengesahkan ulang minggu tertutup. Usulan memakai volume per bagian periode yang disetujui.|Tim pengukuran dan Team Leader|
|K4  Addendum|Tetapkan siapa yang mengaktifkan, aturan tanggal berlaku surut dan pemetaan item lama. Usulan menahan konflik sampai ada persetujuan terdokumentasi.|Pimpinan proyek dan administrasi kontrak|
|K5  Format kantor|Sahkan berkas master per jenis laporan, angka pembulatan, PPN, nama penandatangan, ukuran kertas dan cara menangani halaman lanjutan.|Administrasi dan Team Leader|
|K6  Layanan|Tetapkan target waktu pemuatan berdasarkan data proyek percontohan, kebutuhan luring, jadwal pencadangan dan lama penyimpanan foto.|Pengelola aplikasi dan tim lapangan|

### Urutan serah terima

1. Tinjau K1–K6 dan simpan keputusan beserta tanggalnya. Buat prototipe HP untuk Inspector dan laptop untuk Team Leader menggunakan data simulasi.

2. Uji satu siklus dari impor hingga terbit laporan bulanan, termasuk satu addendum dan satu penggantian PIC. Lampirkan bukti U01–U11 dan catatan selisih.

3. Beralih setelah penanggung jawab kantor menyetujui hasil cetak, angka resmi, akses peran dan pemulihan. Tunda rilis jika data hilang, terhitung ganda atau keluaran resmi berbeda tanpa penjelasan.
