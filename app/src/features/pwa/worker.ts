/** Permintaan yang boleh dilayani dari cache: aset statis publik saja. */
const STATIC_PREFIXES = ["/_next/static/", "/icons/"];
export const OFFLINE_PAGE = "/offline.html";

/**
 * Isi service worker untuk satu build. API, halaman, foto dan dokumen selalu
 * diambil dari jaringan dan tidak pernah disimpan. Versi baru menunggu sampai
 * pengguna memilih Perbarui; tidak ada pengambilalihan otomatis.
 */
export function workerSource(build: string): string {
  return `const BUILD = ${JSON.stringify(build)};
const PREFIX = "simp-statis-";
const CACHE = PREFIX + BUILD;
const OFFLINE = ${JSON.stringify(OFFLINE_PAGE)};
const STATIC = ${JSON.stringify(STATIC_PREFIXES)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Satu versi sebelumnya disimpan untuk tab lain yang belum dimuat ulang.
      const old = (await caches.keys()).filter(
        (k) => k.startsWith(PREFIX) && k !== CACHE,
      );
      await Promise.all(old.slice(0, -1).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "VERSI") event.ports[0]?.postMessage(BUILD);
  if (event.data === "AKTIFKAN") self.skipWaiting();
});

async function fromCache(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.status === 200 && response.type === "basic") {
    const copy = response.clone();
    // Penyimpanan perangkat penuh tidak boleh menggagalkan aset.
    caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
  }
  return response;
}

async function fromNetwork(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const page = await caches.match(OFFLINE);
    if (page) return page;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(fromNetwork(request));
  else if (STATIC.some((p) => url.pathname.startsWith(p)))
    event.respondWith(fromCache(request));
});
`;
}
