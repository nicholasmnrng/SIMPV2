import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountView } from "@/features/identity/components/account-view";

export const metadata: Metadata = { title: "Proyek saya" };

export default function AccountPage() {
  return (
    // Sesi dibaca per permintaan, sehingga berada di balik Suspense (cacheComponents).
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat akun…
        </p>
      }
    >
      <AccountView />
    </Suspense>
  );
}
