# SIMP 2.0 • Petunjuk tetap

Proyek baru, database kosong, Vercel + Supabase, PWA. Rilis A saja. Folder app/ untuk Next.js TypeScript. K1–K6 masih usulan. Jangan mengubah proyek lama, mengirim rahasia, membuat cloud, commit, push atau deploy tanpa permintaan pengguna.

## Hemat konteks
- Baca docs/PROGRESS.md dan satu berkas tasks/Txx.md sesuai permintaan. T00 cukup PROMPT-T00.md dan PROGRESS.md. Jangan memuat semua dokumen, histori atau seluruh repo.
- Baca hanya bagian terkait dari docs/PRD.md melalui pencarian judul atau ID. Gunakan pencarian file dan potongan baris. Perluas bila dependensi atau kesalahan membutuhkan bukti. Hindari membaca ulang file yang belum berubah.
- Rujukan GitHub sudah diringkas. Jangan mengunduh repo atau membuka tautan setiap sesi. Excel hanya untuk tahap impor dan cetak. Periksa sel relevan dengan skrip, jangan tampilkan file biner, seluruh XML, lockfile, build, cache atau log penuh.
- Jalankan tes relevan dan pemeriksaan akhir. Simpan log panjang lokal, tampilkan ringkasan dan potongan error pertama yang relevan. Jangan ulangi percobaan identik. Jangan memangkas validasi demi token.
- Kerjakan satu tahap. Rencana maksimal 3 butir. Jawaban akhir sekitar 150 kata, tanpa menyalin kode atau diff kecuali diminta. Catat hasil singkat di docs/history/Txx.md dan timpa PROGRESS.md dengan status terkini, hambatan, file kunci serta tahap berikut (maksimal 12 baris). Jangan baca semua arsip.
- Bahasa Indonesia natural. Gunakan data sintetis. Jangan mengklaim lulus bila tes belum berjalan. Hentikan setelah tahap yang diminta.

## Konvensi teknis (lanjutan sesi)
- Status, keputusan dan pending terbaru ada di docs/PROGRESS.md; detail per tahap di docs/history/.
- E2E: build segar port 3100. Screenshot review hanya ditulis bila `REVIEW_STAGE=<tahap>` (app/e2e/shots.ts); tahap lama tidak ditimpa.
- Shell: `node -e` diblokir; gunakan file skrip di scratchpad. Hapus tsconfig.tsbuildinfo bila typecheck tampak usang.
