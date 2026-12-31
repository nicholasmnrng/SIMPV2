# Model logis awal PostgreSQL

Rancangan T02. Konfirmasi melalui diagram relasi, migrasi SQL dan tes pada database uji lokal. Mulai kosong. Buat tabel per tahap.

| Data | Kunci dan aturan |
| --- | --- |
| profiles, projects, project_members | Profil mengacu identitas Auth. Keanggotaan mencatat peran, periode aktif dan penugasan PIC. Cegah periode PIC tumpang tindih. Periksa tepat satu PIC pada aktivasi. |
| contracts, contract_versions, work_items, item_versions | Identitas item stabil. Versi kontrak per proyek dan rentang berlaku tanpa tumpang tindih untuk versi berlaku. Harga, satuan dan volume mengikuti versi. Versi kontrak menyimpan tarif pajak dan nilai kontrak resmi dokumen (nullable = belum ditetapkan) terpisah dari hasil hitung; tanpa konfigurasi pembulatan. |
| plans, plan_targets | Versi jadwal terkait versi kontrak (tanggal mulai, durasi/tanggal akhir inklusif, awal minggu Senin). Satu baris per item stabil dan minggu kontrak; nilai = proporsi progres item numeric(14,10) (100 = item penuh), bukan bobot proyek. Bobot proyek dihitung dari nilai item sebelum pajak saat dibaca. Draf boleh belum lengkap; aktivasi mensyaratkan setiap item wajib tepat 100% dan tidak ada sel di luar periode. Versi jadwal menyimpan referensi RAB saat disimpan (nilai pekerjaan, nilai item sebelum pajak, kode, uraian) untuk sinkronisasi; jadwal item terhapus tetap tersimpan dengan penanda sampai dibuang. Kelompok bulan visual (ukuran minggu per bulan) adalah konfigurasi periode proyek, terpisah dari periode laporan bulanan resmi. |
| daily_reports, daily_revisions | UNIQUE(project_id, report_date) pada induk dan UNIQUE(report_id, revision_no) pada revisi. Satu revisi terbuka, pointer versi disetujui mengacu anak dari induk yang sama. |
| contributions, photos, workforce, weather, materials, issues | Kontribusi milik revisi dan penulis. Foto terkait kontribusi. Tenaga kerja direkap per revisi. Hindari referensi silang proyek dengan kunci relasi gabungan. |
| measurement_periods, approvals, measured_items, allocations | Pengesahan berversi per periode. Simpan versi harian sumber dan dasar kontrak. Satu versi sah. Alokasi per batas periode harus sama dengan volume yang disahkan untuk tiap item. |
| contract_changes, contract_change_files, measurement_version_parts | Dokumen CCO, addendum dan revisi jadwal terhadap versi dasar; terkunci setelah dicatat. Aktivasi membuat versi kontrak bertanggal (satu per tanggal) dan jadwalnya dalam satu transaksi. Laporan menunjuk versi yang berlaku pada tanggalnya. Hasil ukur minggu peralihan dibagi eksplisit per versi (K4 usulan). |
| monthly_recaps, monthly_recap_sources | Rekap bulanan terbit, berversi dan tidak diubah. Menyimpan rentang, kontrak penutup dan daftar pengesahan mingguan sumber, bukan angka; angka dihitung dari alokasi sumber itu. Versi pengganti wajib beralasan. Owner membaca lewat fungsi tanpa alasan koreksi. |
| document_settings | Kop, logo, pejabat dan urutan tanda tangan per proyek dan jenis dokumen, dengan nomor revisi. Hanya tim internal yang membaca. |
| publications | Dokumen terbit per jenis, periode dan revisi: sumber, versi kontrak, salinan pengaturan, sidik berkas dan alasan. Tidak pernah diubah. Berkas di bucket dokumen-terbit hanya ditulis server. |
| publications, audit_events | Arsip keluaran menyimpan sumber, versi template dan berkas. Catat pelaku, operasi, waktu, alasan, perubahan penting dan ID operasi unik. |

Volume dan target memakai numeric dengan 6 desimal, harga 2, hasil kali minimal 8. Tetapkan presisi total dari nilai maksimum uji. Tanggal laporan memakai date menurut zona proyek. Waktu kejadian memakai timestamptz.
Gunakan transaksi dan pemeriksaan versi untuk pengesahan, pergantian PIC dan aktivasi addendum. Tolak penulisan usang dengan pesan muat ulang tanpa menghilangkan input. Cegah volume ganda saat permintaan diulang.
Aktifkan kebijakan akses per baris untuk tabel yang dijangkau klien. Uji tiap peran pada dua proyek sintetis termasuk Owner dan keanggotaan kedaluwarsa. Gunakan bucket privat, simpan path dan metadata. Jangan kirim kunci istimewa ke browser.
Periksa indeks untuk daftar laporan per proyek/tanggal, revisi, keanggotaan dan hasil ukur. Validasi rencana query pada data simulasi sebelum menambah indeks. Tes migrasi bersih, transaksi batal, dua input bersamaan dan pemulihan cadangan terpisah.
