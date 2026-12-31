import type { Metadata } from "next";
import { Suspense } from "react";
import { NotificationsView } from "@/features/notifications/components/notifications-view";

export const metadata: Metadata = { title: "Notifikasi" };

export default function NotificationsPage() {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat notifikasi…
        </p>
      }
    >
      <NotificationsView />
    </Suspense>
  );
}
