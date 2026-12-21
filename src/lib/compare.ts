import { eventFocusWindow, type DetectedEvent } from "@/lib/events";
import { METRIC_DEFS, fmtMetric, fmtMetricDelta, type MetricDef } from "@/lib/metric-defs";
import type { RideMetrics } from "@/lib/metrics";
import { fullWindow } from "@/lib/telemetry/lookup";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";

export interface RideSummary {
  ride: Ride;
  metrics: RideMetrics;
  events: DetectedEvent[];
}

export interface CompareRow {
  key: string;
  label: string;
  def: Pick<MetricDef, "kind" | "digits" | "unit">;
  a: number | null;
  b: number | null;
  /** b − a, from unrounded values. */
  delta: number | null;
}

const COMPARE_KEYS = [
  "distance_km",
  "duration_s",
  "net_energy_kwh",
  "energy_intensity_wh_km",
  "max_temp_c",
  "avg_speed_kmh",
  "max_speed_kmh",
  "delta_soc_pp",
];
const EVENT_DEF = { kind: "number", digits: 0, unit: "events" } as const;

export function compareRides(
  a: RideSummary,
  b: RideSummary,
  keys?: readonly string[],
): CompareRow[] {
  const wanted = keys && keys.length > 0 ? keys : [...COMPARE_KEYS, "event_count"];
  const rows: CompareRow[] = [];
  for (const key of wanted) {
    if (key === "event_count") {
      rows.push({
        key,
        label: "Event count",
        def: EVENT_DEF,
        a: a.events.length,
        b: b.events.length,
        delta: b.events.length - a.events.length,
      });
      continue;
    }
    const def = METRIC_DEFS.find((d) => d.key === key);
    if (!def) continue;
    const va = def.get(a.metrics);
    const vb = def.get(b.metrics);
    rows.push({
      key,
      label: def.label,
      def,
      a: va,
      b: vb,
      delta: va !== null && vb !== null ? vb - va : null,
    });
  }
  return rows;
}

function roundsToZero(row: CompareRow): boolean {
  if (row.delta === null) return true;
  return Math.abs(row.delta) < 0.5 * 10 ** -row.def.digits;
}

/**
 * The row whose difference is largest relative to the bigger of the two values.
 * The event count is left out: any change from zero events reads as a 100 % change,
 * which would win every time without saying much about the ride.
 */
export function largestDifferenceKey(rows: readonly CompareRow[]): string | null {
  let best: string | null = null;
  let bestRel = 0;
  for (const row of rows) {
    if (row.key === "event_count") continue;
    if (row.a === null || row.b === null || row.delta === null || roundsToZero(row)) continue;
    const scale = Math.max(Math.abs(row.a), Math.abs(row.b));
    if (scale < 1e-9) continue;
    const rel = Math.abs(row.delta) / scale;
    if (rel > bestRel) {
      bestRel = rel;
      best = row.key;
    }
  }
  return best;
}

export interface Insight {
  text: string;
  /** Where the link jumps to. */
  rideId: string;
  window: TimeWindow;
}

/** Deterministic statements about how ride B differs from ride A. Observations only, no causes. */
export function notableDifferences(a: RideSummary, b: RideSummary): Insight[] {
  const rows = compareRides(a, b);
  const row = (key: string) => rows.find((r) => r.key === key);
  const out: Insight[] = [];
  const fullB = fullWindow(b.ride);
  const fullA = fullWindow(a.ride);

  const temp = row("max_temp_c");
  if (temp && temp.delta !== null && !roundsToZero(temp)) {
    const hot = temp.delta > 0 ? b : a;
    const cool = temp.delta > 0 ? a : b;
    const at = hot.metrics.maxTempAtS ?? 0;
    const full = fullWindow(hot.ride);
    out.push({
      text: `${hot.ride.label} peak temperature is ${fmtMetric(temp.def, Math.abs(temp.delta))} higher than ${cool.ride.label} (${fmtMetric(temp.def, hot.metrics.maxTempC)} vs ${fmtMetric(temp.def, cool.metrics.maxTempC)}).`,
      rideId: hot.ride.id,
      window: { startS: Math.max(full.startS, at - 60), endS: Math.min(full.endS, at + 60) },
    });
  }
  for (const key of ["energy_intensity_wh_km", "net_energy_kwh", "avg_speed_kmh"]) {
    const r = row(key);
    if (!r || r.delta === null || roundsToZero(r)) continue;
    out.push({
      text: `${r.label}: ${b.ride.label} is ${fmtMetricDelta(r.def, r.delta)} relative to ${a.ride.label} (${fmtMetric(r.def, r.b)} vs ${fmtMetric(r.def, r.a)}).`,
      rideId: b.ride.id,
      window: fullB,
    });
  }
  if (a.events.length !== b.events.length) {
    const more = b.events.length > a.events.length ? b : a;
    const less = more === b ? a : b;
    const first = more.events[0];
    out.push({
      text: `${more.ride.label} has ${more.events.length} detected event${more.events.length === 1 ? "" : "s"}; ${less.ride.label} has ${less.events.length}.`,
      rideId: more.ride.id,
      window: first ? eventFocusWindow(first, fullWindow(more.ride)) : more === b ? fullB : fullA,
    });
  }
  return out;
}
