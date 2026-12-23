import Link from "next/link";
import { redirect } from "next/navigation";
import { StatusBadge } from "@/components/ui/status-badge";
import { loadAccounts } from "../accounts";
import { NewAccountForm } from "./new-account-form";

const GATE: Record<string, [string, string]> = {
  unconfigured: [
    "Layanan akun belum dikonfigurasi",
    "Supabase lokal belum disiapkan untuk aplikasi ini.",
  ],
  forbidden: ["Kelola pengguna", "Halaman ini hanya untuk Administrator."],
  unavailable: [
    "Data akun belum dapat dimuat",
    "Belum tersambung ke server. Muat ulang halaman untuk mencoba lagi.",
  ],
};

/** Administrator: daftar akun dan pembuatan akun baru. */
export async function AccountsView() {
  const state = await loadAccounts();
  if (state.kind === "signed-out") redirect("/masuk");
  if (state.kind !== "ok") {
    const [title, body] = GATE[state.kind] ?? ["", ""];
    return (
      <section className="rounded-lg border bg-card px-4 py-5">
        <h1 className="text-base font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      </section>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/akun"
        className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        ← Proyek saya
      </Link>
      <h1 className="text-lg font-semibold">Kelola pengguna</h1>
      <section
        aria-labelledby="judul-akun-baru"
        className="rounded-lg border bg-card"
      >
        <h2
          id="judul-akun-baru"
          className="border-b px-4 py-2.5 text-sm font-semibold"
        >
          Akun baru
        </h2>
        <div className="px-4 py-3">
          <NewAccountForm />
        </div>
      </section>
      <section
        aria-labelledby="judul-daftar-akun"
        className="rounded-lg border bg-card"
      >
        <h2
          id="judul-daftar-akun"
          className="border-b px-4 py-2.5 text-sm font-semibold"
        >
          Daftar akun ({state.accounts.length})
        </h2>
        <ul className="divide-y">
          {state.accounts.map((a) => (
            <li key={a.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{a.fullName}</p>
                {a.isAdmin ? (
                  <StatusBadge tone="brand">Administrator</StatusBadge>
                ) : null}
              </div>
              <p className="text-[13px] break-all text-muted-foreground">
                {a.email}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
