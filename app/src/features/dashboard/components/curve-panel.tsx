import { InfoPopover } from "@/components/ui/info-popover";
import { Panel } from "@/components/ui/panel";
import type { DashboardModel } from "../build-dashboard";
import { formatDateShortYear } from "@/lib/format";
import { SCurveChart } from "./s-curve-chart";

/** Kurva S dengan penjelasan seri; dipakai juga oleh Owner. */
export function CurvePanel({
  model,
  officialOnly = false,
}: {
  model: DashboardModel;
  officialOnly?: boolean;
}) {
  const revised = Boolean(model.contractChanges?.length);
  return (
    <Panel
      title="Kurva S"
      titleId="judul-kurva-s"
      titleAddon={
        <InfoPopover subject="Kurva S">
          <p>
            Garis navy adalah rencana kumulatif jadwal aktif. Garis oranye
            adalah realisasi resmi dari hasil ukur mingguan yang sudah disahkan.
          </p>
          {revised ? (
            <p className="mt-2">
              Garis titik-titik adalah jadwal awal. Garis tegak menandai tanggal
              kontrak atau jadwal baru berlaku.
            </p>
          ) : null}
          {officialOnly ? null : (
            <p className="mt-2">
              Garis putus-putus adalah progres sementara dari laporan harian
              yang disetujui setelah minggu terakhir disahkan. Angkanya dapat
              berubah setelah validasi mingguan.
            </p>
          )}
        </InfoPopover>
      }
    >
      <SCurveChart model={model} officialOnly={officialOnly} />
      {model.referenceDate > model.endDate ? (
        <p role="note" className="px-4 pb-3 text-[13px] text-muted-foreground">
          Periode kontrak berakhir {formatDateShortYear(model.endDate)}.
        </p>
      ) : null}
      {model.basisNotes?.map((note) => (
        <p
          key={note}
          role="note"
          className="px-4 pb-3 text-[13px] text-muted-foreground"
        >
          {note}
        </p>
      ))}
    </Panel>
  );
}
