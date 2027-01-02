# Rencana T16 • Supabase Cloud dan Vercel

Status: hasil pemeriksaan read-only, 3 Januari 2027. Belum ada yang dijalankan di cloud. Setiap langkah di bagian 4 menunggu persetujuan.

## 1. Yang harus diputuskan dahulu

1. **Batas unggahan Vercel (menghalangi sebagian fungsi).** Vercel menerima paling besar 4,5 MB per permintaan dan mengirim paling besar 4,5 MB per jawaban yang tidak dialirkan. Aplikasi mengizinkan 10 MB untuk Excel RAB dan jadwal, bukti ukur, dan dokumen addendum, semuanya lewat server aplikasi. Berkas di atas ±4 MB akan gagal. Unduhan arsip dan lampiran foto juga perlu diukur. Foto laporan (di bawah 4 MB) aman.
   - Saran: unggah langsung dari peramban ke Supabase Storage dengan alamat bertanda tangan. Sementara itu turunkan batas di aplikasi menjadi 4 MB agar pesannya jelas.
   - Pilihan lain: batas 20 MB Vercel, masih beta dan memerlukan paket Pro serta memori 4 GB.
2. **Cadangan 30 hari (K6.14).** Supabase Pro menyimpan cadangan harian 7 hari, Team 14 hari; paket Free tidak menyediakannya. Berkas Storage tidak pernah ikut. Retensi 30 hari memerlukan pencadangan sendiri untuk database dan berkas.
3. **Isi yang dipindahkan.** Database demo juga memuat proyek draf `SPAM-00-2027` dan 2 akun di luar akun demo. Ikut dipindahkan atau tidak?
4. **Tujuan cloud.** Bila dipakai untuk pekerjaan nyata, sebaiknya data demo tidak dicampur di proyek Supabase yang sama.

## 2. Kunci Supabase

Kunci `sb_publishable_` dan `sb_secret_` **kompatibel tanpa perubahan kode**.

- `supabase-js` 2.121.0 mengenali format baru, dan aplikasi tidak pernah menyusun header kunci sendiri.
- Diuji pada stack uji lokal dengan kedua kunci baru: 34 tes database (akun, tim, dokumen, Storage) dan 6 tes browser (masuk, menerbitkan dokumen) lulus. Belum diuji pada Supabase Cloud.
- Isikan langsung kunci baru. Supabase menyatakan kunci lama `anon` dan `service_role` dihentikan pada awal 2027.
- Nama variabel tetap: kunci publishable di `NEXT_PUBLIC_SUPABASE_ANON_KEY`, kunci secret di `SUPABASE_SERVICE_ROLE_KEY`.

## 3. Environment variable Vercel

| Nama | Wajib | Dibaca saat | Rahasia | Isi |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Ya | berjalan | Tidak | Alamat proyek Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Ya | berjalan | Tidak | `sb_publishable_…` |
| `SUPABASE_SERVICE_ROLE_KEY` | Ya | berjalan | **Ya** | `sb_secret_…`. Tanpa ini akun, logo dan penerbitan dokumen tidak berfungsi |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Ya | build | **Ya** | 32 byte acak dalam base64, dibuat sekali dan tidak diganti. Tanpa ini halaman yang masih terbuka dapat gagal menyimpan setelah versi baru dipasang |
| `NEXT_PUBLIC_BUILD_ID` | Tidak | build | Tidak | Dibuat otomatis; jangan diisi tetap, karena dipakai mendeteksi versi baru |

Isi lewat dasbor Vercel sebelum build pertama. Variabel `E2E_*`, `DEMO_*`, `REVIEW_STAGE` dan `RECOVERY_*` hanya untuk uji lokal. Lingkungan Preview jangan diarahkan ke database produksi.

Pengaturan proyek Vercel: folder `app`, wilayah fungsi `sin1` (Singapura; bawaannya Amerika Serikat), Node.js 24. `engines.node` saat ini `>=24.15`, yang di Vercel akan memilih 26, sedangkan semua tes memakai 24. Ubah menjadi `24.x` sebelum membuat proyek.

## 4. Urutan migrasi

Prinsip: skema dari berkas migrasi, data dari cadangan, berkas lewat Storage API. UUID tidak pernah dibuat ulang.

1. **Persiapan.** Bekukan demo, buat cadangan baru, catat sidik setiap tabel dan berkas. Pastikan cloud masih kosong dan versi utama PostgreSQL 17, sama dengan lokal.
2. **Skema.** Terapkan 19 migrasi berurutan dengan `supabase db push`, didahului `--dry-run`. Langkah ini juga membuat 5 bucket privat, kebijakan akses, dan riwayat migrasi. Jangan memulihkan skema dari cadangan.
3. **Auth.** Atur: pendaftaran mandiri mati, kata sandi minimal 8, alamat situs Vercel. Salin `auth.users` dan `auth.identities` beserta UUID dan hash kata sandi. Jangan salin sesi dan token; semua orang masuk ulang.
4. **Data.** Muat `auth` lalu `public` dalam satu transaksi dengan `session_replication_role = replica`. Tanpa itu trigger `on_auth_user_created` membuat profil ganda dan penjaga arsip menolak data lama. Mode ini juga mematikan pemeriksaan relasi, jadi semua relasi diperiksa ulang pada langkah 6. Samakan nomor urut `audit_events`. Jangan muat isi tabel `storage`.
5. **Berkas.** Unggah 123 berkas lewat Storage API dengan bucket, nama dan jenis berkas yang sama, tanpa menimpa. Tabel aplikasi merujuk berkas lewat nama, bukan ID objek, sehingga relasinya tetap. Metadata pemilik dan waktu unggah objek akan baru.
6. **Verifikasi.** Bandingkan jumlah dan sidik setiap tabel, semua relasi, 123 berkas, dan 70 sidik arsip. Periksa SIM-PIPA-01: 27 laporan, 5 minggu, 1 rekap, 35 dokumen, progres 100%. Uji akses setiap peran, termasuk Owner dan orang luar proyek.
7. **Aplikasi.** Baru setelah itu buat proyek Vercel, lalu uji HP nyata lewat HTTPS.

Bila verifikasi gagal sebelum dipakai: kosongkan proyek cloud dan ulangi. Database lokal tetap menjadi sumber sampai semua pemeriksaan lulus. Gladi penuh dilakukan dahulu pada stack uji lokal.

Keamanan: cadangan memuat hash kata sandi, jadi tetap di luar repository. Kata sandi akun demo diganti sebelum alamat Vercel dibagikan. Kunci dan alamat koneksi diisi pengguna sendiri, tidak lewat percakapan.

## Sumber

- https://supabase.com/docs/guides/api/api-keys
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://vercel.com/docs/functions/limitations
- https://vercel.com/docs/functions/runtimes/node-js/node-js-versions
- https://nextjs.org/docs/app/guides/data-security
