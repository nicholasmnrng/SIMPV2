import Link from "next/link";
import { formatDateWeekday } from "@/lib/format";
import type { ReportTask } from "../tasks";

const TASK_LABEL: Record<ReportTask["kind"], string> = {
  "perlu-revisi": "Perlu revisi",
  "menunggu-persetujuan": "Menunggu persetujuan",
  draf: "Draf belum dikirim",
  "belum-diisi": "Belum diisi",
};
const TASKS_SHOWN = 5;

function TaskList({ tasks, base }: { tasks: ReportTask[]; base: string }) {
  return (
    <ul className="divide-y">
      {tasks.map((t) => (
        <li key={t.date}>
          <Link
            href={`${base}/${t.date}`}
            className="flex min-h-11 flex-col justify-center px-4 py-2 text-sm hover:bg-accent"
          >
            <span>
              <span className="font-medium">{TASK_LABEL[t.kind]}</span> •{" "}
              {formatDateWeekday(t.date)}
            </span>
            {t.reason ? (
              <span className="text-muted-foreground">{t.reason}</span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** LH-12: antrean pengguna ini; tiap baris membuka laporannya. */
export function TaskPanel({
  tasks,
  base,
  title = "Perlu ditindaklanjuti",
  id = "judul-tindak-lanjut",
}: {
  tasks: ReportTask[];
  base: string;
  title?: string;
  id?: string;
}) {
  if (!tasks.length) return null;
  const rest = tasks.slice(TASKS_SHOWN);
  return (
    <section aria-labelledby={id} className="rounded-lg border bg-card">
      <h2 id={id} className="border-b px-4 py-3 text-base font-semibold">
        {title} ({tasks.length})
      </h2>
      <TaskList tasks={tasks.slice(0, TASKS_SHOWN)} base={base} />
      {rest.length ? (
        <details className="border-t">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-primary">
            Tampilkan {rest.length} lainnya
          </summary>
          <TaskList tasks={rest} base={base} />
        </details>
      ) : null}
    </section>
  );
}
