# Contoh pengujian untuk mesin hitung

PRD bagian 5–10 menjadi rujukan utama. Contoh berikut adalah data sintetis untuk tes otomatis.

| Masukan | Keluaran wajib |
| --- | --- |
| Dua petugas membuka proyek dan tanggal sama, 50 m dan 35 m pada lokasi berbeda | Satu laporan, total 85 m, dua penulis. Kirim ulang tetap 85 m. |
| Harian disetujui 400 m, hasil ukur 390 m dari 1.000 m | Simpan selisih −10 m dan alasan. Progres fisik resmi 39%. Setelah 30 m harian baru, sementara 42%. |
| Item tadi berbobot 10% | Kontribusi resmi ke progres proyek 3,9 poin. Kelompok induk tidak ikut menambah total. |
| Minggu batas bulan 390 m | Alokasi 250 + 140 diterima. 250 + 150 ditolak. |
| Total aktual 42%, target 45% pada dasar dan tanggal sama | Deviasi −3 poin persentase. |
| Realisasi 500 m, awal 1.000 m, addendum 1.200 m | Dasar lama 50%, baru 41,67%. Volume 450 m sebagai kontrak baru memerlukan penyelesaian konflik. |
| Belum ada hasil ukur, atau total nilai nol | Bedakan belum tersedia dari 0%. Jangan membagi dengan nol. |
| RAB: item 0,333333 × Rp3 dan 0,1 × Rp0,2 | Nilai item = volume × harga presisi penuh (0,999999 dan 0,02). Nilai pekerjaan = jumlah item saja; kelompok hanya agregasi anak, tidak dihitung dua kali. |
| Nilai pekerjaan Rp1.000.000, PPN 11% kontrak | Pajak Rp110.000, hasil hitung Rp1.110.000 tanpa pembulatan otomatis. Tarif pajak data kontrak. |
| Nilai kontrak resmi dokumen 1.110.000 / 1.110.250,5 / 1.109.000 / kosong | Selisih rekonsiliasi = resmi − hasil hitung: 0 / +250,5 / −1.000 / "Belum ditetapkan" (bukan nol). Selisih hanya informasi; tidak menormalisasi bobot dan tidak mengubah item terakhir. |
| Nilai resmi atau tarif pajak berubah | Volume, nilai item, bobot dan progres fisik tetap. Bobot = nilai item / nilai pekerjaan × 100% sebelum pajak. |
| Volume atau harga kosong/tidak sah | Nilai "—" (bukan 0), kelompok induk "—", ringkasan sementara, bobot belum valid; simpan draf diblokir. Volume 0 sah: nilai 0 dengan peringatan. |
| Jadwal: mulai 16 Jul 2026, 150 hari | Akhir = mulai + durasi − 1 = 12 Des 2026 (inklusif). Minggu Senin–Minggu: Mg 1 16–19 Jul (parsial), Mg 22 7–12 Des; 22 minggu. Tanggal kalender murni, tidak bergeser zona waktu. |
| Item bobot 12% dijadwalkan 25% progres item | Kontribusi bobot proyek 3% (= 12% × 25%). Sumber tunggal: proporsi progres item; mode Bobot Proyek/Progres Item hanya tampilan dan input. Bolak-balik mode tidak mengubah data. |
| Distribusi merata 12% pada Mg 3–8 kosong / item dengan Mg 1 = 3%, rentang Mg 3–5 | 2% per minggu / sisa 9% → 3% per minggu. Sisa dihitung ulang termasuk isian rentang (tidak dikurangi dua kali); residu presisi ke minggu awal, total tepat. |
| Isian jadwal "abc", negatif, formula, atau total item > 100% | Isian tidak sah dipertahankan dan ditandai (bukan 0); berlebih ditandai. Simpan draf diblokir di UI dan store. Kurang dari 100% boleh disimpan sebagai draf, tetapi belum siap diaktivasi. |
| Realisasi jadwal belum ada hasil ukur disahkan | Realisasi dan deviasi "—" (bukan 0). Deviasi = kumulatif realisasi resmi − kumulatif rencana, dalam poin. Realisasi resmi 0 yang disahkan tetap tampil 0. |
| Item Mg 3 = 50%, Mg 4 = "abc" (tidak sah) | Input mentah dipertahankan; total dan sisa item "—"; kelompok induk "—" pada minggu/total terdampak; total proyek dan rekap ditandai sementara (*); deviasi minggu terdampak dan sesudahnya tidak ditampilkan; simpan diblokir; tidak siap aktivasi. |
| Item 50% + 70% | Dapat dihitung: total 120%, "Lebih 20%", simpan diblokir (UI dan store). Item 60%: total 60%, sisa 40%, boleh disimpan sebagai draf, belum siap aktivasi. |
| RAB berubah setelah jadwal disimpan (nilai satu item naik) | Item itu "nilai berubah"; item lain "bobot ikut berubah" (penyebut berubah). Proporsi progres item dipertahankan, kontribusi dihitung ulang. Hasil sinkronisasi dapat disimpan tanpa mengedit sel; simpan memperbarui referensi RAB. Pekerjaan baru = belum dijadwalkan; pekerjaan dihapus = kontribusi tidak dihitung, jadwal lama disimpan untuk ditinjau sampai dibuang. Pajak/nilai resmi saja tidak memicu sinkronisasi. Batalkan di Time Schedule tidak mengubah RAB. |
| Item bobot nol / bobot sangat kecil | Bobot nol: opsional untuk kesiapan, hanya dapat diisi lewat Progres Item, tanpa kontribusi. Bobot > 0 yang tampil 0,0000 ditulis "< 0,0001" dan tetap wajib dijadwalkan. Kewajiban item bobot nol dapat ditetapkan kontrak pada tahap lanjut. |
| Hasil ukur minggu: pengisi terakhir = pengesah (kebijakan sementara K1, 2027-01-02) | Alasan mengesahkan sendiri wajib (3–500 huruf), tersimpan pada pengesahan dan riwayat aktivitas. Draf rekan yang disahkan tanpa diubah tidak memerlukan alasan. |
| Hasil ukur berbeda dari harian (kebijakan sementara K3, 2027-01-02) | Alasan per pekerjaan dan paling sedikit satu berkas bukti pada pengesahan itu; tanpa keduanya ditahan. Pengesahan ulang membuat versi baru yang membutuhkan buktinya sendiri. Pengesahan sebelum aturan ini tetap sah. |
| Total hitung 55.500.388,50, nilai resmi 55.500.000 (kebijakan sementara K5.9, 2027-01-02) | Tanpa ketentuan: dokumen mingguan, bulanan dan Time Schedule ditahan. Ketentuan "ke bawah, Rp1.000": penyesuaian −388,50, boleh terbit. "Terdekat, Rp100" menghasilkan 55.500.400: tetap ditahan. Tidak ada ketentuan bawaan. |
| Selisih nilai resmi dan total hitung: 0,0099 / −0,00499999 / 0,01 | Di bawah Rp0,01 (`abs(selisih) < 0.01`) dianggap sama: dokumen terbit tanpa ketentuan, dan baris penyesuaian tidak dicetak. Tepat Rp0,01 atau lebih memerlukan ketentuan yang hasilnya tepat sama dengan nilai resmi. Batas ini ada karena nilai resmi hanya menyimpan dua desimal, sedangkan total hitung lebih teliti; bukan toleransi pembulatan kontrak. |
| Ketentuan pembulatan | Berlaku untuk satu versi kontrak, pada total termasuk pajak, kelipatan Rp1 sampai Rp1.000.000 (pangkat sepuluh), wajib menyebut pasal. Perubahan dan pencabutan beralasan dan menambah riwayat. Versi baru tidak mewarisi. Volume, harga, bobot dan dokumen terbit tidak berubah. |

Prinsip nilai kontrak berlaku juga untuk CCO/Addendum (dikerjakan pada tahapnya): setiap versi kontrak menyimpan tarif pajak dan nilai kontrak resmi dokumen sendiri; bobot versi dihitung dari nilai pekerjaan versi tersebut sebelum pajak; selisih rekonsiliasi per versi hanya informasi; tidak ada pembulatan atau normalisasi paksa. Pembulatan hanya untuk format tampilan.

Setiap koreksi berlaku sebagai pengganti versi aktif. Jangan menambah seluruh rekaman versi. Jangan merata-ratakan persentase mingguan untuk memperoleh progres bulanan.
