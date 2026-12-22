"use client";

import { UserRound } from "lucide-react";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { isDraftProject } from "@/features/rab/data";
import { ROLE_LABEL, roleFromPath, type SimRole } from "./nav-config";

/** Pemilih peran simulasi. Peran ditentukan oleh URL sehingga dapat dibagikan dan dimuat ulang. */
export function RoleSwitcher() {
  const params = useParams<{ slug?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const role = roleFromPath(pathname);
  // Proyek draf belum memiliki Inspector; peran tetap Team Leader.
  if (!params.slug || isDraftProject(params.slug)) return null;
  const slug = params.slug;

  return (
    <Select
      value={role}
      onValueChange={(next) =>
        router.push(
          next === "inspector"
            ? `/proyek/${slug}/inspector`
            : `/proyek/${slug}`,
        )
      }
    >
      <SelectTrigger
        aria-label="Peran simulasi"
        className="h-9 gap-1.5 border-transparent bg-transparent px-2 text-sm font-medium hover:bg-accent pointer-coarse:h-11"
      >
        <UserRound aria-hidden className="size-4 text-muted-foreground" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" position="popper">
        {(Object.keys(ROLE_LABEL) as SimRole[]).map((r) => (
          <SelectItem key={r} value={r} className="min-h-10">
            {ROLE_LABEL[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
