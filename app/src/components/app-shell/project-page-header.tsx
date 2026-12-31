import { BackLink } from "./back-link";

/** Kepala halaman proyek untuk semua peran. Bagian proyek ada di sidebar. */
export function ProjectPageHeader({
  name,
  badge,
  meta,
}: {
  name: string;
  badge?: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col">
      <BackLink href="/akun" className="lg:hidden">
        Proyek saya
      </BackLink>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
        {badge}
      </div>
      {meta ? (
        <p className="mt-1 text-sm text-muted-foreground">{meta}</p>
      ) : null}
    </header>
  );
}
