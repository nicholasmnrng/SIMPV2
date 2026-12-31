import { BackLink } from "./back-link";

/** Halaman yang tidak dapat ditampilkan, selalu dengan jalan kembali. */
export function PageNotice({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <BackLink href="/akun" className="lg:hidden">
        Proyek saya
      </BackLink>
      <section className="rounded-lg border bg-card px-4 py-5">
        <h1 className="text-base font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{children}</p>
      </section>
    </div>
  );
}
