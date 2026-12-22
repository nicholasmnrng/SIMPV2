import { cn } from "@/lib/utils";

/** Tanda SIMP: kurva S oranye di atas bidang navy. Sama dengan ikon aplikasi. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden
      className={cn("size-8 shrink-0", className)}
    >
      <rect width="64" height="64" rx="14" fill="#123B58" />
      <path
        d="M14 49H50"
        stroke="#4F7495"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M14 46C27 46 29 19 49 17"
        fill="none"
        stroke="#EE7A3A"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="49" cy="17" r="4.5" fill="#FFFFFF" />
    </svg>
  );
}
