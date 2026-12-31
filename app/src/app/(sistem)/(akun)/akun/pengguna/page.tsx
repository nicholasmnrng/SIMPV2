import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountsView } from "@/features/identity/components/accounts-view";

export const metadata: Metadata = { title: "Kelola pengguna" };

export default function UsersPage() {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat akun…
        </p>
      }
    >
      <AccountsView />
    </Suspense>
  );
}
