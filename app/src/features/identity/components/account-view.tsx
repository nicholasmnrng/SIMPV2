import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { loadAccount, type AccountProject } from "../account";
import { signOut } from "../actions";
import { PROJECT_ROLE_LABEL } from "../membership";

const STATUS: Record<AccountProject["status"], [string, StatusTone]> = {
  draf: ["Draf", "info"],
  aktif: ["Aktif", "success"],
  arsip: ["Arsip", "neutral"],
};

function Notice({ title, children }: { title: string; children: string }) {
  return (
    <section className="rounded-lg border bg-card px-4 py-5">
      <h1 className="text-base font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </section>
  );
}

/** Akun yang sedang masuk dan proyek yang boleh dilihatnya (dibatasi RLS). */
export async function AccountView() {
  const state = await loadAccount();
  if (state.kind === "signed-out") redirect("/masuk");
  if (state.kind === "unconfigured")
    return (
      <Notice title="Layanan akun belum dikonfigurasi">
        Supabase lokal belum disiapkan untuk aplikasi ini.
      </Notice>
    );
  if (state.kind === "unavailable")
    return (
      <Notice title="Data akun belum dapat dimuat">
        Belum tersambung ke server. Muat ulang halaman untuk mencoba lagi.
      </Notice>
    );

  const { account } = state;
  return (
    <div className="flex flex-col gap-4">
      <section
        aria-labelledby="judul-akun"
        className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3"
      >
        <div className="min-w-0 flex-1">
          <h1 id="judul-akun" className="text-xl font-semibold tracking-tight">
            {account.fullName}
          </h1>
          <p className="text-sm break-all text-muted-foreground">
            {account.email}
            {account.isAdmin ? " • Administrator" : ""}
          </p>
        </div>
        <form action={signOut}>
          <Button type="submit" variant="outline">
            Keluar
          </Button>
        </form>
      </section>

      {account.isAdmin ? (
        <nav aria-label="Administrasi" className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/akun/pengguna">Kelola pengguna</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/akun/proyek/baru">Tambah proyek</Link>
          </Button>
        </nav>
      ) : null}

      <section
        aria-labelledby="judul-proyek"
        className="rounded-lg border bg-card"
      >
        <h2
          id="judul-proyek"
          className="border-b px-4 py-2.5 text-sm font-semibold"
        >
          Proyek saya
        </h2>
        {account.projects.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Belum ada proyek yang ditugaskan kepada Anda.
          </p>
        ) : (
          <ul className="divide-y">
            {account.projects.map((p) => {
              const [label, tone] = STATUS[p.status];
              return (
                <li key={p.id} data-project={p.code} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/akun/proyek/${encodeURIComponent(p.code)}/dashboard`}
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {p.name}
                    </Link>
                    <StatusBadge tone={tone}>{label}</StatusBadge>
                  </div>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    {p.code} •{" "}
                    {p.roles.length
                      ? p.roles
                          .map(
                            (r) =>
                              `${PROJECT_ROLE_LABEL[r.role]}${r.isPic ? " (PIC)" : ""}`,
                          )
                          .join(", ")
                      : "Akses Administrator"}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-x-4">
                    {account.isAdmin ||
                    p.roles.some((r) => r.role === "team_leader") ? (
                      <Link
                        href={`/akun/proyek/${encodeURIComponent(p.code)}`}
                        aria-label={`Kelola tim ${p.code}`}
                        className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                      >
                        Kelola tim
                      </Link>
                    ) : null}
                    {/* Kontrak dan RAB untuk tim internal (bukan Owner, sesuai RLS T04). */}
                    {account.isAdmin ||
                    p.roles.some((r) => r.role !== "owner") ? (
                      <Link
                        href={`/akun/proyek/${encodeURIComponent(p.code)}/rab`}
                        aria-label={`Kontrak dan RAB ${p.code}`}
                        className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                      >
                        Kontrak dan RAB
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
