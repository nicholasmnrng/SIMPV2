# Rencana T16 • Supabase Cloud dan Vercel

Status 3 Januari 2027: gladi penuh lulus di stack uji lokal. Belum ada yang dijalankan di cloud. Langkah di bagian 4 menunggu persetujuan.

## 1. Keputusan pengguna, 3 Januari 2027

1. **Tujuan cloud:** hanya demonstrasi dan pengujian. Data proyek nyata tidak dimasukkan.
2. **Isi:** hanya SIM-PIPA-01 dan enam akun demo. `SPAM-00-2027` dan dua akun lain tetap di laptop.
3. **Unggahan:** rancangan di bagian 6 disetujui, dikerjakan setelah seminar. Sementara ini batas di Vercel 4 MB; di lokal tetap 10 MB.
4. **Cadangan 30 hari:** rancangan di bagian 7 disetujui, otomatisasi setelah seminar.
5. **SIM-PIPA-01** tetap proyek historis berstatus aktif. Aplikasi sudah memiliki status `arsip`: hanya baca, diubah Administrator dengan alasan, dan dapat dipulihkan. Status tidak diubah.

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

Pengaturan proyek Vercel: folder `app`, wilayah fungsi `sin1` (Singapura; bawaannya Amerika Serikat), Node.js 24. Wilayah sudah ditulis di `app/vercel.json`, dan `engines.node` sekarang `>=24.15 <25`. Batas unggahan 4 MB aktif sendiri karena Vercel mengisi `VERCEL=1` saat build; tidak perlu variabel tambahan.

Kunci `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` sudah dibuat di laptop, terenkripsi untuk akun Windows ini di `%LOCALAPPDATA%\SIMP-rahasia`. Menyalin ke clipboard tanpa menampilkannya:

```powershell
$s = Get-Content "$env:LOCALAPPDATA\SIMP-rahasia\next-server-actions-key.dpapi" | ConvertTo-SecureString
[Net.NetworkCredential]::new('', $s).Password | Set-Clipboard; Remove-Variable s
```

## 4. Migrasi SIM-PIPA-01 ke cloud

Prinsip: skema dari berkas migrasi, data dari paket, berkas lewat Storage API. UUID, hash kata sandi dan riwayat tidak dibuat ulang. Alatnya `app/scripts/migrasi-demo.mjs`.

1. **Siapkan proyek Supabase** PostgreSQL 17, wilayah Singapura, masih kosong. Atur pendaftaran mandiri mati, kata sandi minimal 8, dan alamat situs Vercel.
2. **Skema:** `npx supabase link`, lalu `npx supabase db push --dry-run`, lalu `npx supabase db push`. Ada 19 migrasi, termasuk 5 bucket privat. Jalankan dari `app`.
3. **Paket baru** bila demo berubah sejak paket terakhir: `node scripts/migrasi-demo.mjs ekspor`. Database demo hanya dibaca.
4. **Muat:** isi `MIGRASI_DB_URL` (Session pooler, port 5432), `MIGRASI_API_URL` dan `MIGRASI_SECRET_KEY` di terminal sendiri, lalu `node scripts/migrasi-demo.mjs muat`.
5. **Periksa** kapan saja sebelum dipakai: `node scripts/migrasi-demo.mjs periksa`. Setelah ada yang masuk ke aplikasi, perintah ini melaporkan selisih pada tabel akun karena waktu masuk berubah.
6. **Aplikasi:** baru buat proyek Vercel, lalu uji HP nyata lewat HTTPS. Ganti kata sandi akun demo sebelum alamatnya dibagikan.

Semua data masuk dalam satu transaksi dengan `session_replication_role = replica`. Mode ini mematikan pemeriksaan relasi, jadi sebelum commit skrip membandingkan isi setiap tabel dengan paket dan memeriksa semua relasi dari katalog. Satu selisih membatalkan semuanya. Skrip menolak tujuan yang tidak kosong, migrasi yang berbeda, dan database demo.

Berkas diunggah setelah commit. Bila unggahan atau pemeriksaan sesudahnya gagal, kosongkan proyek cloud dan ulangi.

### Dependensi yang diperiksa

- Semua baris dan berkas SIM-PIPA-01 hanya merujuk enam akun demo. Tidak ada yang menyebut `SPAM-00-2027` atau dua akun lain.
- Riwayat: 138 baris proyek dan 5 baris pembuatan akun demo ikut. Delapan baris lain tetap di laptop: 2 milik SPAM, 1 pembuatan akun nonproyek, 5 sisa akun uji lama.
- Akun `demo.admin` tidak memiliki riwayat pembuatan karena dibuat lewat skrip. Keadaan ini sama di sumber.
- Penanda tangan tersimpan sebagai teks rekaan, tidak terikat akun. 50 foto dan 1 bukti ukur memiliki pemilik akun demo; di tujuan, pemilik objek Storage kosong karena diunggah skrip. Hak akses aplikasi tidak memakai kolom itu, dan pengunggah tetap tercatat di tabel aplikasi.
- Sesi dan token masuk tidak dipindahkan; semua orang masuk ulang.

### Hasil gladi di stack uji, 3 Januari 2027

| Pemeriksaan | Hasil |
| --- | --- |
| Tabel dan baris | 35 tabel (31 terisi), 716 baris, sama dengan sumber |
| Relasi | 75 dari 75 valid sebelum commit |
| Berkas | 123 berkas, 6,1 MB, isi dan jenisnya sama |
| Sidik arsip | 70 dari 70 cocok |
| Proyek | SIM-PIPA-01, 6 akun, 8 pekerjaan, 27 laporan disetujui, 5 minggu disahkan, 1 rekap, 35 dokumen, progres 100% |
| Relasi sengaja dirusak | transaksi batal, tujuan tetap kosong |
| Muat kedua kali | ditolak |
| Aplikasi | enam akun masuk dengan kata sandi lama; orang luar proyek tidak melihat isi proyek dan unduhannya ditolak |
| Lama | sekitar 11 detik di lokal; cloud akan lebih lama |

Yang belum terbukti: sambungan Supabase Cloud, versi layanan Auth di sana, dan kunci `sb_` pada proyek cloud.

## 5. Ukuran berkas

Batas Vercel 4,5 MB berlaku untuk unggahan dan untuk jawaban yang tidak dialirkan.

| Berkas | Terbesar |
| --- | --- |
| Arsip PDF | 55 KB |
| Arsip Excel | 205 KB |
| Pratinjau | 55 KB |
| Lampiran Oktober, 31 hari dan 52 foto, PDF | 2,5 MB |
| Lampiran yang sama, Excel | 1,9 MB |
| Excel acuan kantor (hanya lokal) | 6,4 MB, **melebihi batas** |
| Excel demo 500 m | 8 KB |

Data demo aman. Lampiran dengan foto HP asli dapat melewati 4,5 MB: foto dikecilkan ke 1600 px, umumnya di bawah 1 MB, sehingga sekitar 5–10 foto sudah mendekati batas. Saat seminar pilih rentang tanggal pendek. Setelah seminar, unduhan dialirkan atau diarahkan ke alamat bertanda tangan.

## 6. Rancangan unggahan langsung (setelah seminar)

1. Peramban meminta izin unggah. Server memeriksa peran, proyek, status, jenis dan ukuran yang dinyatakan, lalu membuat signed upload URL untuk satu nama berkas acak.
2. Peramban mengunggah ke bucket privat. Bucket menolak jenis dan ukuran di luar ketentuannya.
3. Peramban melapor selesai. Server membaca ukuran dan byte awal berkas, memeriksa hak lagi, lalu mencatatnya. Berkas yang tidak sah dihapus.
4. Excel impor memakai bucket sementara dan dibaca server dari sana. Berkas yang tidak jadi dipakai dibersihkan berkala.

## 7. Rancangan cadangan 30 hari (setelah seminar)

- Tugas harian di luar Supabase dan Vercel: `pg_dump` untuk database dan salinan semua berkas Storage, dengan daftar sidik SHA-256.
- Disimpan terenkripsi di tempat terpisah, dihapus otomatis setelah 30 hari, dan memberi tahu bila gagal.
- Pemulihan dicoba setiap bulan pada database terpisah. Dasarnya `npm run test:recovery`.

## 8. Rencana proyek demo kedua (belum dibuat)

Tujuan: memperagakan input langsung pada 4 Januari 2027 tanpa menyentuh SIM-PIPA-01.

| Hal | Usulan |
| --- | --- |
| Kode dan nama | `SIM-PIPA-02`, Pemasangan Jaringan Pipa Air Bersih 300 m (rekaan) |
| Masa kontrak | Senin 21 Desember 2026 – Minggu 17 Januari 2027, 4 minggu |
| Tim | enam akun demo yang sama, dengan peran yang sama |
| RAB dan jadwal | 5 pekerjaan, diimpor dari satu Excel rekaan di bawah 1 MB |
| Sudah terisi | 12 laporan Senin–Sabtu disetujui; minggu 1 dan 2 disahkan; realisasi sedikit di bawah rencana agar deviasi terlihat |
| Dibiarkan kosong | laporan 4 Januari |

Alur di panggung, sekitar 5 menit: PIC membuat laporan 4 Januari di HP, mengisi volume dan satu foto; Inspector menambah satu pekerjaan; PIC mengirim; Team Leader meminta revisi atau menyetujui; dokumen harian diterbitkan; dashboard Team Leader dan Owner dibuka. Progres resmi tidak berubah sampai minggu 3 disahkan. Itu perlu dijelaskan, bukan kesalahan.

Pembuatan: lewat aplikasi atau skrip yang memakai jalur aplikasi, diuji dahulu di stack uji. Yang perlu diputuskan: dibuat di cloud setelah SIM-PIPA-01 lulus pemeriksaan (disarankan, sumber lokal tetap bersih), atau di database demo lokal sebagai cadangan bila internet bermasalah.

## Sumber

- https://supabase.com/docs/guides/api/api-keys
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- https://vercel.com/docs/functions/limitations
- https://vercel.com/docs/functions/runtimes/node-js/node-js-versions
- https://nextjs.org/docs/app/guides/data-security
