import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ArrowRightLeft } from "lucide-react";
import { SIGNALS } from "@/config/signals";
import { THRESHOLDS } from "@/config/thresholds";
import { TimeChart, cursorLeftCss, type ChartSeries } from "@/components/charts/time-chart";
import { DataGate, EmptyState, LineKey, PageHeader, Panel, Unit } from "@/components/common/ui-kit";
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

const COLOR_A = "var(--foreground)";
const COLOR_B = "var(--primary)";

function RidePicker(props: {
  label: string;
  color: string;
  value: string;
  onChange: (v: string) => void;
  rides: Ride[];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-center gap-2 font-display-caps text-[9px] text-dim">
        <span
          className="inline-block h-2.5 w-2.5"
          style={{ background: props.color }}
          aria-hidden="true"
        />
        {props.label}
      </span>
      <Select value={props.value} onValueChange={props.onChange}>
        <SelectTrigger className="h-9 w-[220px] rounded-sm" aria-label={props.label}>
          <SelectValue />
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
    </label>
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
    <div className="space-y-6">
      <PageHeader
        white="Compare"
        red="Rides"
        sub="Ride metrics side by side, signals overlaid on elapsed time. Deltas are computed from unrounded values."
      />
      <div className="flex flex-wrap items-end gap-3">
        <RidePicker label="Ride A" color={COLOR_A} value={aId} onChange={setA} rides={rides} />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Swap rides"
          onClick={() => {
            setA(bId);
            setB(aId);
          }}
        >
          <ArrowRightLeft />
        </Button>
        <RidePicker label="Ride B" color={COLOR_B} value={bId} onChange={setB} rides={rides} />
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

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel title="Side-by-side metrics" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-4 py-2.5 font-display-caps text-[9px] font-normal text-muted-foreground">
                    Metric
                  </th>
                  <th className="px-4 py-2.5 text-right font-display-caps text-[9px] font-normal text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <LineKey color={COLOR_A} /> {a.label}
                    </span>
                  </th>
                  <th className="px-4 py-2.5 text-right font-display-caps text-[9px] font-normal text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <LineKey color={COLOR_B} /> {b.label}
                    </span>
                  </th>
                  <th className="px-4 py-2.5 text-right font-display-caps text-[9px] font-normal text-muted-foreground">
                    B minus A
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const top = r.key === largest;
                  return (
                    <tr
                      key={r.key}
                      className={cn("border-b border-border/60", top && "bg-primary/[0.07]")}
                    >
                      <td className="relative px-4 py-2.5 text-foreground">
                        {top && (
                          <span
                            className="absolute inset-y-0 left-0 w-[3px] bg-primary"
                            aria-hidden="true"
                          />
                        )}
                        {r.label}
                        {top && (
                          <span className="ml-2 font-display-caps text-[8px] text-primary">
                            Largest difference
                          </span>
                        )}
                      </td>
                      <td className="num px-4 py-2.5 text-right">{fmtMetric(r.def, r.a)}</td>
                      <td className="num px-4 py-2.5 text-right">{fmtMetric(r.def, r.b)}</td>
                      <td
                        className={cn(
                          "num px-4 py-2.5 text-right",
                          top ? "text-primary" : "text-foreground",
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
          <p className="px-4 py-2 text-[11px] text-dim">
            "Largest difference" = the biggest change relative to the larger of the two values. Mean
            speed is distance ÷ integrated time.
          </p>
        </Panel>

        <Panel title="Notable differences" active>
          {insights.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">
              No differences above display precision.
            </p>
          ) : (
            <ul className="space-y-3">
              {insights.map((ins) => (
                <li key={ins.text} className="border-l-2 border-border pl-3">
                  <p className="text-[13px] text-foreground">{ins.text}</p>
                  <button
                    type="button"
                    onClick={() => {
                      applyView({ rideId: ins.rideId, window: ins.window, hidden: [] });
                      void navigate({ to: "/" });
                    }}
                    className="num mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground underline decoration-primary underline-offset-4 hover:text-foreground"
                  >
                    Open {a.id === ins.rideId ? a.label : b.label} · {fmtTime(ins.window.startS)}–
                    {fmtTime(ins.window.endS)}
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 border-t border-border pt-3 text-[11px] text-muted-foreground">
            Differences between two rides do not establish causes.
          </p>
        </Panel>
      </div>
      <OverlayCharts a={a} b={b} />
    </div>
  );
}

const EXTRA: SignalKey[] = ["powerKw", "socPct"];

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
      thresholds: [{ value: THRESHOLDS.tempHighC, label: `DEMO LIMIT ${THRESHOLDS.tempHighC} °C` }],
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
      title="Overlaid signals · aligned by elapsed time"
      bodyClassName="px-2 py-3"
      actions={
        <>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-foreground">
            <LineKey color={COLOR_A} /> {a.label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-foreground">
            <LineKey color={COLOR_B} /> {b.label}
          </span>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
          {EXTRA.map((k) => {
            const on = extra.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => setExtra(on ? extra.filter((x) => x !== k) : [...extra, k])}
                className={cn(
                  "h-7 border px-2 text-[11px] transition-colors",
                  on
                    ? "border-foreground text-foreground"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {on ? "− " : "+ "}
                {SIGNALS[k].label}
              </button>
            );
          })}
        </>
      }
    >
      <div className="relative" onPointerLeave={() => setCursorT(null)}>
        {signals.map((k, i) => {
          const d = SIGNALS[k];
          return (
            <div key={k} className={i > 0 ? "mt-2" : ""}>
              <div className="pl-12 font-display-caps text-[9px] text-muted-foreground">
                {d.label} <Unit>{d.unit}</Unit>
              </div>
              <TimeChart
                series={series[k]}
                window={window}
                height={120}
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
            className="pointer-events-none absolute top-6 z-10 w-[240px] border border-border bg-background/95 px-3 py-2"
            style={{
              left: cursorLeftCss(cursorT, window),
              transform: f > 0.6 ? "translateX(calc(-100% - 14px))" : "translateX(14px)",
            }}
          >
            <div className="num border-b border-border pb-1 text-[12px] text-foreground">
              {fmtTime(cursorT)}
            </div>
            <table className="mt-1 w-full text-[11px]">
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
                        {SIGNALS[k].label} ({SIGNALS[k].unit})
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
