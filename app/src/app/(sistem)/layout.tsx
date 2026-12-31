import { WorkShell } from "@/components/app-shell/work-shell";

/** Satu kerangka untuk semua halaman setelah masuk, agar menu tidak dimuat ulang. */
export default function SystemLayout({ children }: LayoutProps<"/">) {
  return <WorkShell>{children}</WorkShell>;
}
