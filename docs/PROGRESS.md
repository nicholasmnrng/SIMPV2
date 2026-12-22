# Catatan pengerjaan SIMP 2.0

Status terkini • T00 lulus (2026-12-22). Detail: docs/history/T00.md.
- Kerangka Next.js 16.5.3 + React 19.3.1 + TypeScript 5.9.3 strict (noUncheckedIndexedAccess) + Tailwind 4.3.3 + ESLint 10 + Prettier 3.10.3 + Vitest 5.1.2 di app/, lockfile npm.
- lint, typecheck, format:check, test (5/5), build lulus; HTTP localhost:3000 → 200, judul "SIMP 2.0".
- Git lokal di root tanpa remote dan belum ada commit. Workbook references/ diabaikan Git.
- Belum ada akun/cloud. app/.env.example hanya berisi nama variabel Supabase kosong.
- Hambatan: belum ada. Belum diuji di peramban nyata atau dengan `npm run dev`.
- File kunci: app/package.json, app/tsconfig.json, app/src/app/page.tsx, app/src/lib/format-volume.ts, app/README.md.
- Perlu konfirmasi: commit awal kapan dilakukan (belum diminta).
- Tahap berikut: T01 sesuai tasks/T01.md.
