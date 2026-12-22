import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-3 px-6">
      <h1 className="text-2xl font-semibold">Halaman tidak ditemukan</h1>
      <p className="text-muted-foreground">
        Proyek atau halaman yang Anda buka tidak tersedia pada prototipe ini.
      </p>
      <Link
        href="/"
        className="font-medium text-primary underline underline-offset-4"
      >
        Kembali ke dashboard
      </Link>
    </main>
  );
}
