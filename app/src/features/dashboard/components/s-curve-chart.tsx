"use client";

import { useId, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  CurvePoint,
  DashboardModel,
} from "@/features/dashboard/build-dashboard";
import { formatDateShortYear, formatPercent, formatPoints } from "@/lib/format";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

type View = "kumulatif" | "mingguan" | "tabel";
type Series = "plan" | "initial" | "official" | "temporary";

const VIEWS: { id: View; label: string }[] = [
  { id: "kumulatif", label: "Kumulatif" },
  { id: "mingguan", label: "Per minggu" },
  { id: "tabel", label: "Tabel" },
];

const SERIES: { id: Series; label: string; dashed?: boolean; color: string }[] =
  [
    { id: "plan", label: "Rencana", color: "var(--chart-plan)" },
    {
      id: "initial",
      label: "Jadwal awal",
      dashed: true,
      color: "var(--chart-weekly)",
    },
    {
      id: "official",
      label: "Resmi",
      color: "var(--chart-official)",
    },
    {
      id: "temporary",
      label: "Sementara",
      dashed: true,
      color: "var(--chart-official)",
    },
  ];

const axisTick = { fill: "var(--muted-foreground)", fontSize: 13 };

function pointTitle(p: CurvePoint): string {
  if (p.week == null && p.x > 0)
    return `Sementara s.d. ${formatDateShortYear(p.endDate)}`;
  if (p.week == null) return "Awal kontrak";
  return `Minggu ${p.week} • s.d. ${formatDateShortYear(p.endDate)}`;
}

/** Pembanding realisasi pada dasar kontrak yang sama (PG-06). */
const targetOf = (p: CurvePoint) => p.officialTarget ?? p.plan;

interface TooltipProps {
  active?: boolean;
  payload?: readonly { payload?: CurvePoint }[];
  weekly?: boolean;
}

function ChartTooltip({ active, payload, weekly }: TooltipProps) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  const rows: [string, string][] = weekly
    ? [
        [
          "Rencana minggu ini",
          p.planWeekly == null ? "—" : formatPercent(p.planWeekly),
        ],
        [
          "Realisasi resmi",
          p.officialWeekly == null
            ? "Belum disahkan"
            : formatPercent(p.officialWeekly),
        ],
      ]
    : [
        ...(p.plan != null
          ? ([["Rencana", formatPercent(p.plan)]] as [string, string][])
          : []),
        ...(p.initial != null
          ? ([["Jadwal awal", formatPercent(p.initial)]] as [string, string][])
          : []),
        ...(p.official != null
          ? ([["Resmi", formatPercent(p.official)]] as [string, string][])
          : []),
        ...(p.temporary != null && p.official == null
          ? ([["Sementara", formatPercent(p.temporary)]] as [string, string][])
          : []),
      ];
  const actual = p.official ?? (p.week == null ? p.temporary : null);
  const target = targetOf(p);
  return (
    <div className="min-w-48 rounded-md border bg-popover px-3 py-2 text-sm shadow-md">
      <p className="mb-1 font-medium">{pointTitle(p)}</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="tabular text-right font-medium">{v}</dd>
          </div>
        ))}
        {!weekly && actual != null && target != null && p.x > 0 ? (
          <div className="contents">
            <dt className="text-muted-foreground">Deviasi</dt>
            <dd className="tabular text-right font-medium">
              {formatPoints(actual - target)}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

function deviationText(p: CurvePoint): string {
  const target = targetOf(p);
  return p.official == null || target == null
    ? "—"
    : formatPoints(p.official - target, false);
}

function LegendSwatch({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <svg width="18" height="10" aria-hidden className="shrink-0">
      <line
        x1="1"
        y1="5"
        x2="17"
        y2="5"
        stroke={color}
        strokeWidth="3"
        strokeDasharray={dashed ? "5 3" : undefined}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** officialOnly: tanpa seri sementara (tampilan Owner, hanya angka resmi). */
export function SCurveChart({
  model,
  officialOnly = false,
}: {
  model: DashboardModel;
  officialOnly?: boolean;
}) {
  const curve = useMemo(
    () =>
      officialOnly
        ? model.curve
            .filter((p) => p.week != null || p.x === 0)
            .map((p) => ({ ...p, temporary: null }))
        : model.curve,
    [model.curve, officialOnly],
  );
  const [view, setView] = useState<View>("kumulatif");
  const [hidden, setHidden] = useState<ReadonlySet<Series>>(new Set());
  const compact = useMediaQuery("(max-width: 639px)");
  const groupId = useId();

  const weeks = model.durationWeeks;
  const step = compact ? (weeks > 16 ? 6 : 3) : weeks > 20 ? 2 : 1;
  const ticks = useMemo(() => {
    const t: number[] = [];
    for (let w = 0; w <= weeks; w += step) t.push(w);
    if (t.at(-1) !== weeks) t.push(weeks);
    return t;
  }, [weeks, step]);
  const weeklyData = useMemo(
    () => curve.filter((p) => p.week != null),
    [curve],
  );
  const height = compact ? 240 : 300;
  const revised = curve.some((p) => p.initial != null);
  const series = SERIES.filter(
    (s) =>
      (s.id !== "temporary" || !officialOnly) &&
      (s.id !== "initial" || revised),
  );

  const lastOfficial = model.official;
  const summary = `Kurva S ${model.name}. Rencana kumulatif mencapai 100% pada minggu ${weeks}. ${
    lastOfficial
      ? `Realisasi resmi ${formatPercent(lastOfficial.progress)} pada minggu ${lastOfficial.week}, target ${lastOfficial.target === null ? "belum tersedia" : formatPercent(lastOfficial.target)}.`
      : "Belum ada realisasi resmi."
  }${officialOnly || !model.temporary ? "" : ` Sementara ${formatPercent(model.temporary.progress)}.`}`;

  const toggle = (s: Series) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  return (
    <div className="flex flex-col gap-3 px-4 pt-3 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Tampilan Kurva S"
          className="inline-flex rounded-md border bg-muted p-0.5"
        >
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => setView(v.id)}
              className={cn(
                "min-h-8 rounded-[5px] px-3 text-sm font-medium text-muted-foreground transition-colors pointer-coarse:min-h-11",
                view === v.id
                  ? "bg-card text-foreground shadow-xs"
                  : "hover:text-foreground",
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
        {view === "kumulatif" ? (
          <div
            role="group"
            aria-labelledby={`${groupId}-legend`}
            className="flex flex-wrap gap-1"
          >
            <span id={`${groupId}-legend`} className="sr-only">
              Tampilkan seri
            </span>
            {series.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={!hidden.has(s.id)}
                onClick={() => toggle(s.id)}
                className={cn(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 text-[13px] sm:gap-2 sm:px-2 sm:text-sm transition-colors hover:bg-accent pointer-coarse:min-h-11",
                  hidden.has(s.id) &&
                    "text-muted-foreground line-through decoration-1",
                )}
              >
                <LegendSwatch color={s.color} dashed={s.dashed} />
                {s.label}
              </button>
            ))}
          </div>
        ) : view === "mingguan" ? (
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden className="size-3 rounded-sm bg-chart-weekly" />{" "}
              Rencana per minggu
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden
                className="size-3 rounded-sm bg-chart-official"
              />{" "}
              Realisasi resmi
            </span>
          </div>
        ) : null}
      </div>

      {view === "tabel" ? (
        <div
          className="max-h-[320px] overflow-auto rounded-md border"
          tabIndex={0}
          aria-label="Tabel Kurva S"
        >
          <table className="w-full text-sm">
            <caption className="sr-only">Data Kurva S per minggu</caption>
            <thead className="sticky top-0 bg-muted text-left text-[13px] text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Minggu
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Sampai
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Rencana
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Resmi
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Deviasi
                </th>
              </tr>
            </thead>
            <tbody className="tabular">
              {weeklyData.map((p) => (
                <tr key={p.x} className="border-t">
                  <th scope="row" className="px-3 py-1.5 text-left font-medium">
                    {p.week}
                  </th>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    {formatDateShortYear(p.endDate)}
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    {p.plan == null ? "—" : formatPercent(p.plan)}
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    {p.official == null ? (
                      <span className="text-muted-foreground">
                        Belum disahkan
                      </span>
                    ) : (
                      formatPercent(p.official)
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right">{deviationText(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          role="img"
          aria-label={summary}
          style={{ height }}
          className="w-full"
        >
          <ResponsiveContainer width="100%" height="100%">
            {view === "kumulatif" ? (
              <ComposedChart
                data={curve}
                margin={{ top: 16, right: 12, bottom: 4, left: -8 }}
              >
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="x"
                  type="number"
                  domain={[0, weeks]}
                  ticks={ticks}
                  tickFormatter={(w: number) => `M${w}`}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                />
                {model.todayX === null ? null : (
                  <ReferenceLine
                    x={model.todayX}
                    stroke="var(--muted-foreground)"
                    strokeDasharray="2 3"
                    label={{
                      value: "Hari ini",
                      position: "insideTopRight",
                      fill: "var(--muted-foreground)",
                      fontSize: 12,
                    }}
                  />
                )}
                {(model.contractChanges ?? []).map((c) => (
                  <ReferenceLine
                    key={`${c.x}-${c.label}`}
                    x={c.x}
                    stroke="var(--chart-plan)"
                    strokeDasharray="1 3"
                    label={{
                      value: c.label,
                      position: "insideBottomRight",
                      fill: "var(--chart-plan)",
                      fontSize: 12,
                    }}
                  />
                ))}
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ stroke: "var(--input)" }}
                  isAnimationActive={false}
                />
                {revised && !hidden.has("initial") ? (
                  <Line
                    type="linear"
                    dataKey="initial"
                    name="Jadwal awal"
                    stroke="var(--chart-weekly)"
                    strokeWidth={2}
                    strokeDasharray="2 4"
                    connectNulls
                    dot={false}
                    activeDot={{ r: 4 }}
                    isAnimationActive={false}
                  />
                ) : null}
                {!hidden.has("plan") ? (
                  <Line
                    type="linear"
                    dataKey="plan"
                    name="Rencana"
                    stroke="var(--chart-plan)"
                    strokeWidth={2}
                    connectNulls
                    dot={false}
                    activeDot={{ r: 4 }}
                    isAnimationActive={false}
                  />
                ) : null}
                {!hidden.has("official") ? (
                  <Line
                    type="linear"
                    dataKey="official"
                    name="Resmi"
                    stroke="var(--chart-official)"
                    strokeWidth={2.5}
                    dot={{
                      r: compact ? 0 : 2.5,
                      fill: "var(--chart-official)",
                      strokeWidth: 0,
                    }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                ) : null}
                {!officialOnly && !hidden.has("temporary") ? (
                  <Line
                    type="linear"
                    dataKey="temporary"
                    name="Sementara"
                    stroke="var(--chart-official)"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    connectNulls
                    dot={(props: {
                      cx?: number;
                      cy?: number;
                      index?: number;
                      payload?: CurvePoint;
                    }) =>
                      props.payload?.x === model.temporary?.weekPos &&
                      props.cx != null &&
                      props.cy != null ? (
                        <circle
                          key={`tmp-${props.index}`}
                          cx={props.cx}
                          cy={props.cy}
                          r={4.5}
                          fill="var(--card)"
                          stroke="var(--chart-official)"
                          strokeWidth={2}
                        />
                      ) : (
                        <g key={`tmp-${props.index}`} />
                      )
                    }
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                ) : null}
              </ComposedChart>
            ) : (
              <BarChart
                data={weeklyData}
                margin={{ top: 16, right: 12, bottom: 4, left: -8 }}
                barGap={1}
              >
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="week"
                  ticks={ticks.filter((t) => t > 0)}
                  interval={0}
                  tickFormatter={(w: number) => `M${w}`}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border)" }}
                />
                <YAxis
                  tickFormatter={(v: number) => `${v}%`}
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                />
                <Tooltip
                  content={<ChartTooltip weekly />}
                  cursor={{ fill: "var(--muted)" }}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="planWeekly"
                  name="Rencana"
                  fill="var(--chart-weekly)"
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="officialWeekly"
                  name="Resmi"
                  fill="var(--chart-official)"
                  isAnimationActive={false}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
