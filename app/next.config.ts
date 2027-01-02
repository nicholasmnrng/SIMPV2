import type { NextConfig } from "next";

// Penanda build untuk service worker. Disimpan di environment agar semua proses
// build memakai nilai yang sama.
process.env.NEXT_PUBLIC_BUILD_ID ??= Date.now().toString(36);

// Batas unggahan sementara di Vercel (src/shared/file-type.ts); lokal tetap 10 MB.
process.env.NEXT_PUBLIC_UPLOAD_MAX_MB ??= process.env.VERCEL ? "4" : "10";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Indikator dev disembunyikan agar screenshot review bersih.
  devIndicators: false,
  // pdfkit membaca metrik huruf dari paketnya sendiri saat berjalan.
  serverExternalPackages: ["pdfkit"],
  experimental: {
    // Impor RAB mengunggah berkas Excel kantor (maks. 10 MB, diperiksa di Server Action).
    serverActions: { bodySizeLimit: "11mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
