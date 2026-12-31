import type { NextConfig } from "next";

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
