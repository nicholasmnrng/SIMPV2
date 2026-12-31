import { Download, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrintButton } from "./print-button";

const size = "h-11 px-3 sm:h-10";

/** Pratinjau, unduh dan cetak satu dokumen. `href` tanpa parameter format. */
export function FileLinks({ href, name }: { href: string; name: string }) {
  const join = href.includes("?") ? "&" : "?";
  const pdf = `${href}${join}format=pdf`;
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      <Button asChild variant="outline" className={size}>
        <a
          href={pdf}
          target="_blank"
          rel="noopener"
          aria-label={`Pratinjau ${name}`}
        >
          <Eye aria-hidden />
          Pratinjau
        </a>
      </Button>
      <Button asChild variant="outline" className={size}>
        <a
          href={`${href}${join}format=xlsx`}
          download
          aria-label={`Unduh Excel ${name}`}
        >
          <Download aria-hidden />
          Unduh Excel
        </a>
      </Button>
      <Button asChild variant="outline" className={size}>
        <a href={`${pdf}&unduh=1`} download aria-label={`Unduh PDF ${name}`}>
          <Download aria-hidden />
          Unduh PDF
        </a>
      </Button>
      <PrintButton href={pdf} name={name} className={size} />
    </div>
  );
}
