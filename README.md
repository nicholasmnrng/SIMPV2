# SIMP 2.0 • Mulai di sini

Paket kerja untuk Claude Agent di VS Code. Belum ada aplikasi terpasang. Folder app/ disediakan kosong untuk tahap T00. Tidak perlu menyalin final.zip atau mengisi password.

1. Ekstrak ZIP ke lokasi baru, misalnya Documents. Jangan gabungkan dengan proyek lama.
2. Di VS Code pilih File → Open Folder → SIMP-V2. Pastikan CLAUDE.md terlihat di tingkat teratas.
3. Buka PROMPT-T00.md, salin seluruh isinya ke Claude Agent dan jalankan.
4. Periksa laporan akhir dan docs/PROGRESS.md. T00 cukup menyiapkan kerangka lokal. Desain interaktif dibuat pada T01.

## Isi dan keputusan
- docs/PRD.md memuat versi kerja 1.1. Perubahan dari 1.0 terbatas pada arah teknis, instalasi PWA, inisialisasi bersih dan pengujian penggantinya.
- docs/IMPLEMENTATION_PLAN.md mengatur T00–T16. docs/REFERENCES.md menghubungkan setiap rujukan dengan pemeriksaan nyata.
- references/excel/ menyimpan workbook internal asli. Jangan membagikan ZIP ini secara publik. Folder tersebut diabaikan Git dan berada di luar app/. Jangan memperbarui tautan eksternal atau menjalankan konten aktif. Gunakan data sintetis untuk demo.
- Untuk Vercel, arahkan Root Directory ke app/ pada T16. T00 dan T01 tidak memerlukan akun cloud atau kredensial.

## Sesi singkat
Mulai sesi baru setelah satu tahap selesai dan catatan tersimpan. Untuk T01 dan seterusnya, gunakan satu kalimat berikut dengan mengganti nomor tahap.

Kerjakan T01 saja sesuai CLAUDE.md dan tasks/T01.md. Gunakan status terkini di docs/PROGRESS.md. Laporkan hasil ringkas.

Bila ada error, lanjutkan sesi aktif dengan pesan error singkat dan ID tes yang gagal. Hindari mengirim ulang seluruh PRD atau ZIP.
