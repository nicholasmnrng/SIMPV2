import { ImageIcon, ImageOff } from "lucide-react";
import type { DocView } from "@/features/dashboard/build-dashboard";
import { formatDateShort } from "@/lib/format";

/**
 * Belum ada foto konstruksi lokal yang berizin, jadi pratinjau memakai
 * placeholder netral. Foto gagal hanya muncul pada skenario uji (proyek ketiga).
 */
function Thumb({ failed, url }: { failed?: boolean; url?: string }) {
  if (url)
    return (
      /* eslint-disable-next-line @next/next/no-img-element -- tautan privat bertanda tangan */
      <img
        src={url}
        alt=""
        className="aspect-[4/3] w-full rounded-md bg-muted object-cover"
      />
    );
  if (failed) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-0.5 rounded-md border border-[#efc0c1] bg-danger-soft text-[12px] leading-4 text-danger">
        <ImageOff aria-hidden className="size-5" />
        Gagal dimuat
      </div>
    );
  }
  return (
    <div
      role="img"
      aria-label="Pratinjau foto (data simulasi)"
      className="flex aspect-[4/3] w-full items-center justify-center rounded-md bg-muted text-[#8aa0b4]"
    >
      <ImageIcon aria-hidden className="size-6" strokeWidth={1.5} />
    </div>
  );
}

export function RecentDocs({ docs }: { docs: readonly DocView[] }) {
  if (docs.length === 0) {
    return (
      <p className="px-4 py-5 text-sm text-muted-foreground">
        Belum ada dokumentasi.
      </p>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-1">
      {docs.map((d) => (
        <li
          key={d.id}
          className="grid grid-cols-[88px_minmax(0,1fr)] items-start gap-3"
        >
          <Thumb failed={d.failed} url={d.url} />
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm leading-5 font-medium">
              {d.caption}
            </p>
            <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
              <span>{d.itemCode}</span> • {d.location}
            </p>
            <p className="text-[13px] leading-5 text-muted-foreground">
              {formatDateShort(d.date)} • {d.author}
            </p>
            {d.failed ? (
              <p className="text-[13px] leading-5 text-danger">
                Muat ulang halaman atau hubungi pengunggah.
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
