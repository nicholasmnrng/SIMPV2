import Link from "next/link";
import { cn } from "@/lib/utils";

/** Laporan → Harian | Mingguan | Bulanan (MG-01). */
export function ReportTabs({
  base,
  current,
}: {
  base: string;
  current: "harian" | "mingguan" | "bulanan";
}) {
  const tabs = [
    { id: "harian", label: "Harian", href: base },
    { id: "mingguan", label: "Mingguan", href: `${base}/mingguan` },
    { id: "bulanan", label: "Bulanan", href: `${base}/bulanan` },
  ] as const;
  return (
    <nav aria-label="Jenis laporan" className="flex gap-2">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={t.id === current ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium",
            t.id === current
              ? "bg-secondary font-semibold text-secondary-foreground"
              : "text-primary hover:bg-accent",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
