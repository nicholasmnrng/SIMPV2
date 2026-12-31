import { workerSource } from "@/features/pwa/worker";

/** Service worker; isinya berubah setiap build sehingga pembaruan terdeteksi. */
export function GET() {
  return new Response(
    workerSource(process.env.NEXT_PUBLIC_BUILD_ID ?? "lokal"),
    {
      headers: {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": "no-cache",
      },
    },
  );
}
