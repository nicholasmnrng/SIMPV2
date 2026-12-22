# SIMP 2.0 • Aplikasi (app/)

Kerangka Next.js (App Router, TypeScript strict, Tailwind CSS) untuk SIMP 2.0. Tahap T00: hanya halaman lokal "SIMP 2.0" tanpa koneksi cloud.

## Prasyarat

- Node.js 24.15 atau lebih baru (diuji dengan 24.19.0) dan npm 11.
- Tidak perlu variabel lingkungan untuk T00. `.env.example` hanya mencatat nama variabel Supabase untuk tahap berikutnya.

## Perintah (Windows PowerShell)

Jalankan dari folder `app`:

```powershell
cd .\app
npm ci                 # pasang dependensi sesuai package-lock.json
npm run dev            # server pengembangan di http://localhost:3000
npm run lint           # ESLint
npm run typecheck      # tsc --noEmit
npm run format:check   # Prettier (cek saja); npm run format untuk merapikan
npm test               # Vitest, sekali jalan
npm run build          # build produksi
npm run start          # jalankan hasil build di http://localhost:3000
```

## Melihat hasil lokal

1. `npm run dev` (atau `npm run build` lalu `npm run start`).
2. Buka http://localhost:3000 di peramban. Halaman menampilkan judul "SIMP 2.0" dan keterangan tahap persiapan.
3. Pemeriksaan cepat dari PowerShell lain:

```powershell
(Invoke-WebRequest http://localhost:3000 -UseBasicParsing).Content -match "SIMP 2.0"
```

Hentikan server dengan `Ctrl+C`.

## Uji browser (Playwright)

```powershell
npx playwright install chromium   # sekali, mengunduh browser uji
npm run test:e2e                  # memakai dev server port 3000 (dijalankan otomatis bila belum aktif)
npm run icons                     # membuat ulang ikon PWA dari src/app/icon.svg
```

Screenshot review tersimpan di `docs/review/T01A/`. Prototipe T01A memakai data simulasi di `src/features/projects/sim-data.ts`; buka http://localhost:3000 (dialihkan ke dashboard proyek pertama).
