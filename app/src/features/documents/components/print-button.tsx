"use client";

import { Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * Mencetak PDF yang sama dengan unduhan. Peramban HP tidak dapat mencetak PDF
 * dari bingkai, sehingga PDF dibuka dan dicetak dari penampilnya.
 */
export function PrintButton({
  href,
  name,
  className,
}: {
  href: string;
  name: string;
  className?: string;
}) {
  const hydrated = useHydrated();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => frame.current?.remove(), []);

  const print = () => {
    if (
      window.matchMedia("(pointer: coarse)").matches ||
      !navigator.pdfViewerEnabled
    ) {
      window.open(href, "_blank", "noopener");
      return;
    }
    setBusy(true);
    frame.current?.remove();
    const el = document.createElement("iframe");
    el.hidden = true;
    el.title = `Cetak ${name}`;
    el.onload = () => {
      setBusy(false);
      el.contentWindow?.focus();
      el.contentWindow?.print();
    };
    el.src = href;
    frame.current = el;
    document.body.append(el);
  };

  return (
    <Button
      variant="outline"
      className={className}
      disabled={!hydrated || busy}
      onClick={print}
      aria-label={`Cetak ${name}`}
    >
      <Printer aria-hidden />
      {busy ? "Menyiapkan…" : "Cetak"}
    </Button>
  );
}
