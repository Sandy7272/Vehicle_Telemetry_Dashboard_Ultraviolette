import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ArrowRightLeft } from "lucide-react";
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
  Tag,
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

/** Ride A is the neutral reference; ride B is the selected ride, in red. */
const COLOR_A = "var(--series-a)";
const COLOR_B = "var(--primary)";

function RidePicker(props: {
  label: string;
  color: string;
  value: string;
  onChange: (v: string) => void;
  rides: Ride[];
}) {
  return (
    <Select value={props.value} onValueChange={props.onChange}>
      <SelectTrigger className="w-[230px]" aria-label={props.label}>
        <span className="!flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: props.color }}
            aria-hidden="true"
          />
          <span className="text-dim">{props.label}</span>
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
    <div className="space-y-4">
      <PageHeader
        title="Compare rides"
        sub="Metrics side by side and signals overlaid on elapsed time. Deltas use unrounded values."
      />
      <div className="flex flex-wrap items-center gap-2">
        <RidePicker label="A" color={COLOR_A} value={aId} onChange={setA} rides={rides} />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Swap rides"
          title="Swap A and B"
          onClick={() => {
            setA(bId);
            setB(aId);
          }}
        >
          <ArrowRightLeft />
        </Button>
        <RidePicker label="B" color={COLOR_B} value={bId} onChange={setB} rides={rides} />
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
        <Panel title="Metrics" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="border-y border-border text-left text-[12px] text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Metric</th>
                  <th className="px-4 py-2 text-right font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <LineKey color={COLOR_A} /> {a.label}
                    </span>
                  </th>
                  <th className="px-4 py-2 text-right font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <LineKey color={COLOR_B} /> {b.label}
                    </span>
                  </th>
                  <th className="px-4 py-2 text-right font-medium">B − A</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const top = r.key === largest;
                  return (
                    <tr
                      key={r.key}
                      className={cn("border-b border-grid last:border-0", top && "bg-surface-2")}
                    >
                      <td className="px-4 py-2 text-foreground">
                        {r.label}
                        {top && (
                          <Tag className="ml-2 bg-accent text-foreground">Largest difference</Tag>
                        )}
                      </td>
                      <td className="num px-4 py-2 text-right text-muted-foreground">
                        {fmtMetric(r.def, r.a)}
                      </td>
                      <td className="num px-4 py-2 text-right text-muted-foreground">
                        {fmtMetric(r.def, r.b)}
                      </td>
                      <td
                        className={cn(
                          "num px-4 py-2 text-right text-foreground",
                          top && "font-semibold",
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
          <p className="border-t border-grid px-4 py-2 text-[12px] text-dim">
            Largest difference: the biggest change relative to the larger of the two values. Mean
            speed is distance ÷ integrated time.
          </p>
        </Panel>

        <Panel title="Notable differences">
          {insights.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">
              No differences above display precision.
            </p>
          ) : (
            <ul className="divide-y divide-grid">
              {insights.map((ins) => (
                <li key={ins.text} className="py-2.5 first:pt-0">
                  <p className="text-[13px] text-foreground">{ins.text}</p>
                  <button
                    type="button"
                    onClick={() => {
                      applyView({ rideId: ins.rideId, window: ins.window, hidden: [] });
                      void navigate({ to: "/" });
                    }}
                    className="mt-1 inline-flex items-center gap-1 rounded text-[12px] text-dim transition-colors hover:text-foreground"
                  >
                    Open {a.id === ins.rideId ? a.label : b.label} ·{" "}
                    <span className="num">
                      {fmtTime(ins.window.startS)}–{fmtTime(ins.window.endS)}
                    </span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[12px] text-dim">
            Differences between two rides do not establish causes.
          </p>
        </Panel>
      </div>
      <OverlayCharts a={a} b={b} />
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
      title={
        <div className="flex items-center gap-3">
          <h2 className="font-wordmark text-[10px] leading-4 text-foreground">Overlaid signals</h2>
          <span className="text-[12px] text-dim">aligned by elapsed time</span>
        </div>
      }
      bodyClassName="px-0 pb-2"
      actions={
        <>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <LineKey color={COLOR_A} /> {a.label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <LineKey color={COLOR_B} /> {b.label}
          </span>
          <Segmented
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
            <div key={k} className={cn("px-2", i > 0 && "border-t border-grid")}>
              <div className="flex h-5 items-center gap-2 pl-10 pr-2 pt-1 text-[12px]">
                <span className="font-medium text-foreground">{d.label}</span>
                <span className="text-dim">· {d.unit}</span>
                {cursorT !== null && (
                  <span className="num ml-auto text-[12px] text-muted-foreground">
                    A {fmtOrDash(valueAt(a, k), d.digits)} · B {fmtOrDash(valueAt(b, k), d.digits)}
                  </span>
                )}
              </div>
              <TimeChart
                series={series[k]}
                window={window}
                height={112}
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
            className="pointer-events-none absolute top-7 z-10 w-[240px] rounded-md border border-border bg-surface-2/95 px-3 py-2 shadow-xl backdrop-blur-sm"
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
