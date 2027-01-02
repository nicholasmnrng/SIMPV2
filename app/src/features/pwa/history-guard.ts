/**
 * Router Next.js memproses `popstate` dengan pendengarnya sendiri, dan pendengar
 * pada window berjalan menurut urutan daftar. Pengaman harus terdaftar lebih dulu
 * agar dapat menahan tombol Kembali, jadi dipasang dari instrumentation-client.ts.
 */
type Guard = (e: PopStateEvent) => void;
let guard: Guard | null = null;

export function installHistoryGuard(): void {
  window.addEventListener("popstate", (e) => guard?.(e), true);
}

export function setHistoryGuard(next: Guard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}
