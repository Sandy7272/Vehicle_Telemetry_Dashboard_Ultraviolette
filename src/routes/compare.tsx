import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Activity, ArrowRight, ArrowRightLeft, Lightbulb, Table2 } from "lucide-react";
import { SIGNALS } from "@/config/signals";
import { THRESHOLDS } from "@/config/thresholds";
import { TimeChart, cursorLeftCss, type ChartSeries } from "@/components/charts/time-chart";
import {
  DataGate,
  EmptyState,
  LineKey,
  PageHeader,
  Panel,
  Segmented,
  StatusBadge,
} from "@/components/common/ui-kit";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  compareRides,
  largestDifferenceKey,
  notableDifferences,
  type CompareRow,
  type RideSummary,
} from "@/lib/compare";
import { fmtMetric, fmtMetricDelta } from "@/lib/metric-defs";
import { computeRideMetrics, type SignalKey } from "@/lib/metrics";
import { fmtNum, fmtTime } from "@/lib/format";
import { seriesPoints } from "@/lib/series";
import { nearestSample } from "@/lib/telemetry/lookup";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";

export const Route = createFileRoute("/compare")({
  head: () => ({ meta: [{ title: "Compare rides · Motor Lab · Telemetry Explorer" }] }),
  component: () => (
    <DataGate>
      <ComparePage />
    </DataGate>
  ),
});

/** Ride A blue, ride B pink: a validated pair that stays apart for colour-blind readers. */
const COLOR_A = "var(--series-a)";
const COLOR_B = "var(--series-b)";

/** The metrics shown as cards above the table. */
const CARD_KEYS = [
  "distance_km",
  "avg_speed_kmh",
  "net_energy_kwh",
  "energy_intensity_wh_km",
  "max_temp_c",
  "event_count",
];

function RidePicker(props: {
  label: string;
  color: string;
  value: string;
  onChange: (v: string) => void;
  rides: Ride[];
}) {
  return (
    <Select value={props.value} onValueChange={props.onChange}>
      <SelectTrigger className="h-10 w-full sm:w-[260px]" aria-label={`Ride ${props.label}`}>
        <span className="!flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold text-background"
            style={{ background: props.color }}
            aria-hidden="true"
          >
            {props.label}
          </span>
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent>
        {props.rides.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.label}
            {r.scenario ? <span className="text-muted-foreground"> · {r.scenario}</span> : null}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ComparePage() {
  const rides = useTelemetry((s) => s.rides);
  const eventsByRide = useTelemetry((s) => s.eventsByRide);
  const [aId, setA] = useState(
    () => rides.find((r) => r.id === "ride_a")?.id ?? rides[0]?.id ?? "",
  );
  const [bId, setB] = useState(
    () => rides.find((r) => r.id === "ride_c")?.id ?? rides[1]?.id ?? rides[0]?.id ?? "",
  );
  const a = rides.find((r) => r.id === aId) ?? null;
  const b = rides.find((r) => r.id === bId) ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Compare Rides"
        description="Two rides side by side, aligned on elapsed time. Differences are B − A from unrounded values."
      />
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <RidePicker label="A" color={COLOR_A} value={aId} onChange={setA} rides={rides} />
        <Button
          variant="outline"
          size="icon"
          className="self-center"
          aria-label="Swap ride A and ride B"
          title="Swap A and B"
          onClick={() => {
            setA(bId);
            setB(aId);
          }}
        >
          <ArrowRightLeft />
        </Button>
        <RidePicker label="B" color={COLOR_B} value={bId} onChange={setB} rides={rides} />
        <span className="text-[12px] text-dim sm:ml-auto">
          Shared time alignment: both rides start at 00:00
        </span>
      </div>
      {rides.length < 2 ? (
        <EmptyState
          title="Only one ride loaded"
          message="Comparison needs at least two rides. Upload a file with more rides or load the demo data."
        />
      ) : !a || !b ? (
        <EmptyState title="Pick two rides" message="Select Ride A and Ride B above." />
      ) : a.id === b.id ? (
        <EmptyState
          title="Same ride selected twice"
          message={`Ride A and Ride B are both ${a.label}. Pick a different ride for one side to see differences.`}
        />
      ) : (
        <Comparison
          a={a}
          b={b}
          eventsA={eventsByRide[a.id] ?? []}
          eventsB={eventsByRide[b.id] ?? []}
        />
      )}
    </div>
  );
}

function Comparison({
  a,
  b,
  eventsA,
  eventsB,
}: {
  a: Ride;
  b: Ride;
  eventsA: RideSummary["events"];
  eventsB: RideSummary["events"];
}) {
  const navigate = useNavigate();
  const applyView = useTelemetry((s) => s.applyView);
  const sa = useMemo<RideSummary>(
    () => ({ ride: a, metrics: computeRideMetrics(a.samples), events: eventsA }),
    [a, eventsA],
  );
  const sb = useMemo<RideSummary>(
    () => ({ ride: b, metrics: computeRideMetrics(b.samples), events: eventsB }),
    [b, eventsB],
  );
  const rows = useMemo(() => compareRides(sa, sb), [sa, sb]);
  const largest = useMemo(() => largestDifferenceKey(rows), [rows]);
  const insights = useMemo(() => notableDifferences(sa, sb), [sa, sb]);

  const cards = CARD_KEYS.map((k) => rows.find((r) => r.key === k)).filter(
    (r): r is CompareRow => !!r,
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((r) => (
          <DeltaCard key={r.key} row={r} top={r.key === largest} />
        ))}
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Panel
          icon={Table2}
          title="Side-by-side metrics"
          description="Whole rides · largest difference is relative to the larger value"
          bodyClassName="p-0"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="border-b border-border bg-surface-2/60 text-left text-[12px] text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Metric</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <LineKey color={COLOR_A} /> {a.label}
                    </span>
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <LineKey color={COLOR_B} /> {b.label}
                    </span>
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">B − A</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const top = r.key === largest;
                  return (
                    <tr
                      key={r.key}
                      className={cn(
                        "border-b border-border/70 transition-colors last:border-0 hover:bg-surface-2/50",
                        top && "bg-primary/[0.05]",
                      )}
                    >
                      <td className="px-4 py-2.5 text-foreground">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {r.label}
                          {top && <StatusBadge tone="accent">Largest difference</StatusBadge>}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                        {fmtMetric(r.def, r.a)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                        {fmtMetric(r.def, r.b)}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-2.5 text-right font-medium tabular-nums text-foreground",
                          top && "text-primary",
                        )}
                      >
                        {fmtMetricDelta(r.def, r.delta)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-border px-4 py-2.5 text-[12px] text-dim">
            Mean speed is distance ÷ integrated time. Energy intensity is net energy ÷ distance.
          </p>
        </Panel>

        <Panel
          icon={Lightbulb}
          title="Notable differences"
          description="Computed observations, not causes"
          bodyClassName="p-3"
        >
          {insights.length === 0 ? (
            <p className="px-1 py-2 text-[13px] text-muted-foreground">
              No differences above display precision.
            </p>
          ) : (
            <ul className="space-y-2">
              {insights.map((ins) => (
                <li
                  key={ins.text}
                  className="rounded-lg border border-border bg-background/40 px-3 py-2.5"
                >
                  <p className="text-[13px] leading-5 text-foreground">{ins.text}</p>
                  <button
                    type="button"
                    onClick={() => {
                      applyView({ rideId: ins.rideId, window: ins.window, hidden: [] });
                      void navigate({ to: "/" });
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 rounded text-[12px] font-medium text-primary transition-colors hover:text-primary-hover"
                  >
                    Open in telemetry · {a.id === ins.rideId ? a.label : b.label}{" "}
                    <span className="tabular-nums">
                      {fmtTime(ins.window.startS)}–{fmtTime(ins.window.endS)}
                    </span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 px-1 text-[12px] text-dim">
            A difference between two rides does not establish its cause.
          </p>
        </Panel>
      </div>
      <OverlayCharts a={a} b={b} />
    </div>
  );
}

/** One metric for both rides with the signed difference. No good/bad colouring: a change is not a verdict. */
function DeltaCard({ row, top }: { row: CompareRow; top: boolean }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-xl border bg-surface px-4 py-3.5",
        top ? "border-primary/45" : "border-border",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
          {row.label}
        </span>
        {top && (
          <span className="h-2 w-2 shrink-0 rounded-full bg-primary" title="Largest difference" />
        )}
      </div>
      <dl className="mt-2.5 space-y-1">
        {(
          [
            ["A", COLOR_A, row.a],
            ["B", COLOR_B, row.b],
          ] as const
        ).map(([k, color, v]) => (
          <div key={k} className="flex items-center gap-2">
            <dt className="flex items-center gap-1.5 text-[12px] text-dim">
              <LineKey color={color} /> {k}
            </dt>
            <dd className="figure ml-auto truncate text-[16px] font-semibold text-foreground">
              {fmtMetric(row.def, v)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-[12px]">
        <span className="text-dim">B − A</span>
        <span
          className={cn("font-semibold tabular-nums", top ? "text-primary" : "text-foreground")}
        >
          {fmtMetricDelta(row.def, row.delta)}
        </span>
      </div>
    </div>
  );
}

const EXTRA: SignalKey[] = ["powerKw", "socPct"];

const fmtOrDash = (v: number | null, digits: number) => (v === null ? "—" : fmtNum(v, digits));

function OverlayCharts({ a, b }: { a: Ride; b: Ride }) {
  const [extra, setExtra] = useState<SignalKey[]>([]);
  const [cursorT, setCursorT] = useState<number | null>(null);
  const window = useMemo<TimeWindow>(
    () => ({
      startS: 0,
      endS: Math.max(
        a.samples[a.samples.length - 1]?.t ?? 0,
        b.samples[b.samples.length - 1]?.t ?? 0,
      ),
    }),
    [a, b],
  );
  const signals: SignalKey[] = [
    "batteryTempC",
    "speedKmh",
    ...EXTRA.filter((k) => extra.includes(k)),
  ];
  const series = useMemo(() => {
    const out = {} as Record<SignalKey, ChartSeries[]>;
    for (const k of ["batteryTempC", "speedKmh", ...EXTRA] as SignalKey[]) {
      out[k] = [
        {
          id: `a-${k}`,
          label: a.label,
          color: COLOR_A,
          points: seriesPoints(a.samples, k, window),
        },
        {
          id: `b-${k}`,
          label: b.label,
          color: COLOR_B,
          points: seriesPoints(b.samples, k, window),
        },
      ];
    }
    return out;
  }, [a, b, window]);
  const tempOpts = useMemo(
    () => ({
      include: [THRESHOLDS.tempHighC],
      thresholds: [{ value: THRESHOLDS.tempHighC, label: `Demo limit ${THRESHOLDS.tempHighC} °C` }],
    }),
    [],
  );
  const powerOpts = useMemo(() => ({ include: [0], zeroLine: true }), []);
  const gapS = THRESHOLDS.gapFactor * Math.max(a.medianDtS, b.medianDtS);

  const valueAt = (ride: Ride, k: SignalKey) => {
    if (cursorT === null) return null;
    const s = nearestSample(ride.samples, cursorT);
    return s && Math.abs(s.t - cursorT) <= 1.5 * ride.medianDtS ? s[k] : null;
  };
  const f =
    cursorT === null ? 0 : (cursorT - window.startS) / Math.max(1e-9, window.endS - window.startS);

  return (
    <Panel
      icon={Activity}
      title="Overlaid telemetry"
      description="Both rides on one elapsed-time axis"
      bodyClassName="px-0 pb-2"
      actions={
        <>
          <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <LineKey color={COLOR_A} /> {a.label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <LineKey color={COLOR_B} /> {b.label}
          </span>
          <Segmented
            size="sm"
            ariaLabel="Extra signals"
            options={EXTRA.map((k) => ({ value: k, label: `+ ${SIGNALS[k].short}` }))}
            values={extra}
            onToggle={(k) =>
              setExtra(extra.includes(k) ? extra.filter((x) => x !== k) : [...extra, k])
            }
          />
        </>
      }
    >
      <div className="relative" onPointerLeave={() => setCursorT(null)}>
        {signals.map((k, i) => {
          const d = SIGNALS[k];
          return (
            <div key={k} className={cn("px-2 pt-2", i > 0 && "border-t border-border/60")}>
              <div className="flex h-6 items-center gap-2 pl-[52px] pr-4 text-[13px]">
                <span className="font-medium text-foreground">{d.label}</span>
                <span className="text-dim">{d.unit}</span>
                {cursorT !== null && (
                  <span className="num ml-auto text-[12.5px] text-muted-foreground">
                    A {fmtOrDash(valueAt(a, k), d.digits)} · B {fmtOrDash(valueAt(b, k), d.digits)}
                  </span>
                )}
              </div>
              <TimeChart
                series={series[k]}
                window={window}
                height={140}
                digits={d.digits}
                ariaLabel={`${d.label} of ${a.label} and ${b.label}, overlaid on elapsed time`}
                xAxis={i === signals.length - 1}
                {...(k === "batteryTempC" ? tempOpts : k === "powerKw" ? powerOpts : {})}
                gapS={gapS}
                cursorT={cursorT}
                onCursor={setCursorT}
              />
            </div>
          );
        })}
        {cursorT !== null && (
          <div
            className="pointer-events-none absolute top-9 z-10 w-[250px] rounded-lg border border-border-strong bg-surface-2/95 px-3 py-2.5 shadow-[var(--shadow-pop)] backdrop-blur-sm"
            style={{
              left: cursorLeftCss(cursorT, window),
              transform: f > 0.6 ? "translateX(calc(-100% - 14px))" : "translateX(14px)",
            }}
          >
            <div className="num pb-1 text-[12px] text-foreground">{fmtTime(cursorT)}</div>
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="text-left font-normal" />
                  <th className="text-right font-normal">
                    <span className="inline-flex items-center gap-1">
                      <LineKey color={COLOR_A} /> A
                    </span>
                  </th>
                  <th className="text-right font-normal">
                    <span className="inline-flex items-center gap-1">
                      <LineKey color={COLOR_B} /> B
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="num">
                {signals.map((k) => {
                  const va = valueAt(a, k);
                  const vb = valueAt(b, k);
                  return (
                    <tr key={k}>
                      <td className="pr-2 font-sans text-muted-foreground">
                        {SIGNALS[k].short} <span className="text-dim">{SIGNALS[k].unit}</span>
                      </td>
                      <td className="text-right text-[12px] text-foreground">
                        {va === null ? "—" : fmtNum(va, SIGNALS[k].digits)}
                      </td>
                      <td className="text-right text-[12px] text-foreground">
                        {vb === null ? "—" : fmtNum(vb, SIGNALS[k].digits)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}
