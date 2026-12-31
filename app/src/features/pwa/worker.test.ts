import { describe, expect, it, vi } from "vitest";
import { workerSource } from "./worker";

type Handler = (event: Record<string, unknown>) => void;

/** Jalankan service worker dengan cache tiruan untuk melihat apa yang ditangani. */
function boot() {
  const handlers: Record<string, Handler> = {};
  const stored: string[] = [];
  const cache = {
    add: vi.fn(),
    put: (r: { url: string }) => {
      stored.push(r.url);
      return Promise.resolve();
    },
  };
  const self = {
    location: { origin: "https://simp.test" },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    addEventListener: (name: string, h: Handler) => (handlers[name] = h),
  };
  const caches = {
    open: async () => cache,
    keys: async () => [],
    match: async () => undefined,
  };
  const fetcher = async () => ({
    status: 200,
    type: "basic",
    clone: () => ({}),
  });
  new Function("self", "caches", "fetch", workerSource("b1"))(
    self,
    caches,
    fetcher,
  );
  const request = async (path: string, mode = "cors", method = "GET") => {
    const url = new URL(path, "https://simp.test").href;
    let answer: unknown;
    handlers.fetch!({
      request: { url, mode, method },
      respondWith: (r: unknown) => (answer = r),
    });
    await answer;
    await new Promise((r) => setTimeout(r));
    return answer !== undefined;
  };
  return { self, stored, request };
}

describe("service worker", () => {
  it("hanya menyimpan aset statis publik", async () => {
    const sw = boot();
    await sw.request("/_next/static/chunks/a.js");
    await sw.request("/icons/icon-192.png");
    expect(sw.stored).toEqual([
      "https://simp.test/_next/static/chunks/a.js",
      "https://simp.test/icons/icon-192.png",
    ]);
  });

  it("tidak menyimpan halaman, API, foto atau dokumen", async () => {
    const sw = boot();
    // Halaman dilewatkan ke jaringan agar layar tanpa koneksi dapat tampil.
    expect(await sw.request("/akun/proyek/A/laporan", "navigate")).toBe(true);
    for (const path of [
      "/akun/notifikasi/jumlah",
      "/akun/proyek/A/laporan?_rsc=x",
      "/akun/proyek/A/dokumen/harian/2026-12-31?format=pdf",
      "/_next/image?url=x",
      "https://db.test/storage/v1/object/sign/laporan-foto/a.jpg",
    ])
      expect(await sw.request(path), path).toBe(false);
    expect(await sw.request("/_next/static/x", "cors", "POST")).toBe(false);
    expect(sw.stored).toEqual([]);
  });

  it("tidak mengambil alih tanpa pilihan pengguna", () => {
    expect(boot().self.skipWaiting).not.toHaveBeenCalled();
  });
});
