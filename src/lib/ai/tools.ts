import { THRESHOLDS } from "@/config/thresholds";
import { SIGNALS } from "@/config/signals";
import { compareRides } from "@/lib/compare";
import { RULE_LABELS, eventsInWindow, type DetectedEvent, type RuleId } from "@/lib/events";
import { fmtNum, fmtTime, fmtWindow } from "@/lib/format";
import { METRIC_DEFS, fmtMetric, fmtMetricDelta, metricDef } from "@/lib/metric-defs";
import { computeRideMetrics, sliceWindow, type SignalKey } from "@/lib/metrics";
import { clampWindow, fullWindow } from "@/lib/telemetry/lookup";
import type { Ride, Sample, TimeWindow } from "@/lib/telemetry/types";
import { RIDE_METRICS, SIGNAL_METRICS, TOOL_NAMES, type ToolName } from "@/lib/ai/tool-schemas";

/**
 * The analysis tools the assistant can call. Every number an answer may quote comes from
 * here, computed by the same tested functions as the charts and KPI cards.
 */

export interface ToolContext {
  rides: readonly Ride[];
  eventsByRide: Readonly<Record<string, readonly DetectedEvent[]>>;
  sourceName: string;
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

/** What the evidence panel draws for a result. */
export type ToolDisplay =
  | {
      kind: "bars";
      unit: string;
      items: { label: string; value: number; display: string; highlight: boolean }[];
    }
  | { kind: "table"; columns: string[]; rows: string[][]; note?: string }
  | { kind: "none" };

export interface ToolResult {
  callId: string;
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  /** JSON sent back to the LLM. */
  result: unknown;
  error: string | null;
  display: ToolDisplay;
  /** Rides and windows the call read, for the "Source:" line. */
  scope: { rideId: string; window: TimeWindow }[];
}

class ToolError extends Error {}

const SIGNAL_KEY: Record<(typeof SIGNAL_METRICS)[number], SignalKey> = {
  speed_kmh: "speedKmh",
  motor_rpm: "motorRpm",
  battery_temp_c: "batteryTempC",
  battery_voltage_v: "voltageV",
  battery_current_a: "currentA",
  power_kw: "powerKw",
  soc_pct: "socPct",
};

const SIGNAL_ALIASES: Record<string, (typeof SIGNAL_METRICS)[number]> = {
  battery_power_kw: "power_kw",
  speed: "speed_kmh",
  rpm: "motor_rpm",
  temperature: "battery_temp_c",
  battery_temp: "battery_temp_c",
  soc: "soc_pct",
};

export function isToolName(name: string): name is ToolName {
  return (TOOL_NAMES as readonly string[]).includes(name);
}

/** Accepts "ride_c", "Ride C", "c", "C". */
export function resolveRide(ctx: ToolContext, raw: unknown): Ride {
  const s = String(raw ?? "").trim();
  if (s === "") throw new ToolError("ride_id is required.");
  const norm = (x: string) => x.toLowerCase().replace(/[\s\-_]/g, "");
  const want = norm(s);
  const ride =
    ctx.rides.find((r) => norm(r.id) === want) ??
    ctx.rides.find((r) => norm(r.label) === want) ??
    ctx.rides.find((r) => norm(r.id) === `ride${want}`);
  if (!ride) {
    throw new ToolError(
      `Unknown ride "${s}". Loaded rides: ${ctx.rides.map((r) => r.id).join(", ")}.`,
    );
  }
  return ride;
}

function parseTime(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined;
  const s = String(raw).trim();
  const mmss = /^(\d+):(\d{1,2})$/.exec(s);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** The window the call asked for, clamped to the ride. Whole ride when none given. */
function windowFor(ride: Ride, args: Record<string, unknown>): TimeWindow {
  const full = fullWindow(ride);
  const start = parseTime(args["start_s"]);
  const end = parseTime(args["end_s"]);
  if (start === undefined && end === undefined) return full;
  const w = clampWindow({ startS: start ?? full.startS, endS: end ?? full.endS }, full);
  if (w.endS < w.startS) throw new ToolError("end_s is before start_s.");
  return w;
}

function hasWindowArgs(args: Record<string, unknown>): boolean {
  return parseTime(args["start_s"]) !== undefined || parseTime(args["end_s"]) !== undefined;
}

function windowJson(w: TimeWindow) {
  return { start_s: w.startS, end_s: w.endS, display: fmtWindow(w.startS, w.endS) };
}

function ridesArg(ctx: ToolContext, raw: unknown): Ride[] {
  if (raw === undefined || raw === null || raw === "all" || raw === "All") return [...ctx.rides];
  const list = Array.isArray(raw) ? raw : String(raw).split(",");
  if (list.length === 0) return [...ctx.rides];
  if (list.some((x) => String(x).trim().toLowerCase() === "all")) return [...ctx.rides];
  return list.map((x) => resolveRide(ctx, x));
}

function eventJson(e: DetectedEvent) {
  return {
    id: e.id,
    ride_id: e.rideId,
    rule: e.ruleId,
    type: RULE_LABELS[e.ruleId],
    onset_s: e.onsetS,
    onset: fmtTime(e.onsetS),
    end_s: e.endS,
    end: fmtTime(e.endS),
    duration_s: e.durationS,
    peak: e.peak,
    peak_at_s: e.peakAtS,
    peak_at: e.peakAtS === null ? null : fmtTime(e.peakAtS),
    severity: e.severity,
    summary: e.summary,
  };
}

function listRides(ctx: ToolContext): Omit<ToolResult, "callId" | "name" | "args"> {
  const rides = ctx.rides.map((r) => {
    const w = fullWindow(r);
    return {
      ride_id: r.id,
      label: r.label,
      scenario: r.scenario,
      duration_s: w.endS - w.startS,
      duration: fmtTime(w.endS - w.startS),
      samples: r.samples.length,
      events: (ctx.eventsByRide[r.id] ?? []).length,
    };
  });
  return {
    ok: true,
    result: { source: ctx.sourceName, rides },
    error: null,
    display: {
      kind: "table",
      columns: ["Ride", "Scenario", "Duration", "Samples", "Events"],
      rows: rides.map((r) => [
        r.label,
        r.scenario ?? "—",
        r.duration,
        String(r.samples),
        String(r.events),
      ]),
    },
    scope: ctx.rides.map((r) => ({ rideId: r.id, window: fullWindow(r) })),
  };
}

function summarizeRide(ctx: ToolContext, args: Record<string, unknown>) {
  const ride = resolveRide(ctx, args["ride_id"]);
  const window = windowFor(ride, args);
  const m = computeRideMetrics(ride.samples, { window });
  const metrics: Record<string, { value: number | null; unit: string; display: string }> = {};
  for (const def of METRIC_DEFS) {
    const v = def.get(m);
    metrics[def.key] = { value: v, unit: def.unit, display: fmtMetric(def, v) };
  }
  const events = eventsInWindow(ctx.eventsByRide[ride.id] ?? [], window);
  return {
    ok: true,
    result: {
      source: ctx.sourceName,
      ride_id: ride.id,
      label: ride.label,
      scenario: ride.scenario,
      window: windowJson(window),
      metrics,
      max_temp_at_s: m.maxTempAtS,
      max_temp_at: fmtTime(m.maxTempAtS),
      skipped_gaps: { count: m.skippedGapCount, seconds: m.skippedGapS },
      event_count: events.length,
      events: events.map(eventJson),
    },
    error: null,
    display: {
      kind: "table" as const,
      columns: ["Metric", "Value"],
      rows: [
        ...METRIC_DEFS.map((d) => [d.label, metrics[d.key]!.display]),
        ["Peak temperature at", fmtTime(m.maxTempAtS)],
        ["Events", String(events.length)],
      ],
    },
    scope: [{ rideId: ride.id, window }],
  };
}

function compare(ctx: ToolContext, args: Record<string, unknown>) {
  const ra = resolveRide(ctx, args["ride_a"]);
  const rb = resolveRide(ctx, args["ride_b"]);
  const keys = Array.isArray(args["metrics"])
    ? (args["metrics"] as unknown[]).map(String)
    : undefined;
  const summary = (r: Ride) => ({
    ride: r,
    metrics: computeRideMetrics(r.samples),
    events: [...(ctx.eventsByRide[r.id] ?? [])],
  });
  const rows = compareRides(summary(ra), summary(rb), keys);
  if (rows.length === 0)
    throw new ToolError(`None of the requested metrics exist: ${keys?.join(", ")}.`);
  return {
    ok: true,
    result: {
      source: ctx.sourceName,
      ride_a: ra.id,
      ride_b: rb.id,
      window: "whole rides",
      rows: rows.map((r) => ({
        metric: r.key,
        label: r.label,
        unit: r.def.unit,
        a: r.a,
        a_display: fmtMetric(r.def, r.a),
        b: r.b,
        b_display: fmtMetric(r.def, r.b),
        delta_b_minus_a: r.delta,
        delta_display: fmtMetricDelta(r.def, r.delta),
      })),
    },
    error: null,
    display: {
      kind: "table" as const,
      columns: ["Metric", ra.label, rb.label, "B − A"],
      rows: rows.map((r) => [
        r.label,
        fmtMetric(r.def, r.a),
        fmtMetric(r.def, r.b),
        fmtMetricDelta(r.def, r.delta),
      ]),
    },
    scope: [
      { rideId: ra.id, window: fullWindow(ra) },
      { rideId: rb.id, window: fullWindow(rb) },
    ],
  };
}

interface PerRide {
  ride_id: string;
  label: string;
  value: number | null;
  value_display: string;
  at_s: number | null;
  at: string | null;
}

function aggregate(ctx: ToolContext, args: Record<string, unknown>) {
  const rawMetric = String(args["metric"] ?? "").trim();
  const metric = SIGNAL_ALIASES[rawMetric] ?? rawMetric;
  const op = String(args["op"] ?? "").trim() as "max" | "min" | "mean" | "sum";
  if (!["max", "min", "mean", "sum"].includes(op))
    throw new ToolError(`op must be max, min, mean or sum.`);
  const rides = ridesArg(ctx, args["rides"]);
  const isSignal = (SIGNAL_METRICS as readonly string[]).includes(metric);
  const isRideMetric = (RIDE_METRICS as readonly string[]).includes(metric);
  if (!isSignal && !isRideMetric) throw new ToolError(`Unknown metric "${rawMetric}".`);

  let unit = "";
  let digits = 1;
  const perRide: PerRide[] = [];
  const scope: ToolResult["scope"] = [];

  if (isSignal) {
    if (op === "sum") {
      throw new ToolError(
        "sum of a per-sample signal is not meaningful. Use a ride metric such as distance_km or net_energy_kwh.",
      );
    }
    const key = SIGNAL_KEY[metric as (typeof SIGNAL_METRICS)[number]];
    const def = SIGNALS[key];
    unit = def.unit;
    digits = def.digits;
    for (const ride of rides) {
      const window = windowFor(ride, args);
      scope.push({ rideId: ride.id, window });
      const samples = sliceWindow(ride.samples, window);
      let value: number | null = null;
      let at: number | null = null;
      if (samples.length > 0) {
        if (op === "mean") {
          value = samples.reduce((acc, s) => acc + s[key], 0) / samples.length;
        } else {
          for (const s of samples) {
            const v = s[key];
            if (value === null || (op === "max" ? v > value : v < value)) {
              value = v;
              at = s.t;
            }
          }
        }
      }
      perRide.push({
        ride_id: ride.id,
        label: ride.label,
        value,
        value_display: value === null ? "—" : `${fmtNum(value, digits)} ${unit}`,
        at_s: at,
        at: at === null ? null : fmtTime(at),
      });
    }
  } else {
    const def = metricDef(metric)!;
    unit = def.unit;
    digits = def.digits;
    for (const ride of rides) {
      const window = windowFor(ride, args);
      scope.push({ rideId: ride.id, window });
      const m = computeRideMetrics(ride.samples, { window });
      const value = def.get(m);
      const at = metric === "max_temp_c" ? m.maxTempAtS : null;
      perRide.push({
        ride_id: ride.id,
        label: ride.label,
        value,
        value_display: fmtMetric(def, value),
        at_s: at,
        at: at === null ? null : fmtTime(at),
      });
    }
  }

  const valued = perRide.filter((p) => p.value !== null);
  let extreme: PerRide | null = null;
  let total: number | null = null;
  if (op === "max" || op === "min") {
    for (const p of valued) {
      if (!extreme || (op === "max" ? p.value! > extreme.value! : p.value! < extreme.value!))
        extreme = p;
    }
  } else if (op === "mean" && valued.length > 0 && !isSignal) {
    total = valued.reduce((acc, p) => acc + p.value!, 0) / valued.length;
  } else if (op === "sum") {
    total = valued.reduce((acc, p) => acc + p.value!, 0);
  }
  const extremeId = extreme?.ride_id ?? null;

  return {
    ok: true,
    result: {
      source: ctx.sourceName,
      metric,
      op,
      unit,
      kind: isSignal ? "signal (per sample)" : "ride metric",
      window: hasWindowArgs(args)
        ? { start_s: parseTime(args["start_s"]) ?? null, end_s: parseTime(args["end_s"]) ?? null }
        : "whole rides",
      per_ride: perRide,
      extreme,
      ...(total !== null
        ? {
            across_rides: {
              value: total,
              display: `${fmtNum(total, digits)} ${unit}`,
              of: op === "sum" ? "sum over rides" : "mean of ride values",
            },
          }
        : {}),
    },
    error: null,
    display: {
      kind: "bars" as const,
      unit,
      items: perRide.map((p) => ({
        label: p.at ? `${p.label} · ${p.at}` : p.label,
        value: p.value ?? 0,
        display: p.value_display,
        highlight: p.ride_id === extremeId,
      })),
    },
    scope,
  };
}

function getEvents(ctx: ToolContext, args: Record<string, unknown>) {
  const rides = args["ride_id"] ? [resolveRide(ctx, args["ride_id"])] : [...ctx.rides];
  const rule = args["rule"] ? (String(args["rule"]).toUpperCase() as RuleId) : null;
  if (rule && !(rule in RULE_LABELS))
    throw new ToolError(`Unknown rule "${String(args["rule"])}".`);
  const out: DetectedEvent[] = [];
  const scope: ToolResult["scope"] = [];
  for (const ride of rides) {
    const window = windowFor(ride, args);
    scope.push({ rideId: ride.id, window });
    for (const e of eventsInWindow(ctx.eventsByRide[ride.id] ?? [], window)) {
      if (!rule || e.ruleId === rule) out.push(e);
    }
  }
  const label = (id: string) => ctx.rides.find((r) => r.id === id)?.label ?? id;
  return {
    ok: true,
    result: { source: ctx.sourceName, count: out.length, events: out.map(eventJson) },
    error: null,
    display: {
      kind: "table" as const,
      columns: ["Ride", "Rule", "Onset", "Duration", "Peak"],
      rows: out.map((e) => [
        label(e.rideId),
        e.ruleId,
        fmtTime(e.onsetS),
        `${fmtNum(e.durationS, 0)} s`,
        e.peak === null ? "—" : fmtNum(e.peak, e.ruleId === "GAP" ? 0 : 1),
      ]),
      ...(out.length === 0 ? { note: "No events in this scope." } : {}),
    },
    scope,
  };
}

function getSamples(ctx: ToolContext, args: Record<string, unknown>) {
  const ride = resolveRide(ctx, args["ride_id"]);
  if (parseTime(args["start_s"]) === undefined || parseTime(args["end_s"]) === undefined) {
    throw new ToolError("get_samples needs start_s and end_s.");
  }
  const window = windowFor(ride, args);
  const fields = (
    Array.isArray(args["fields"]) && args["fields"].length > 0
      ? (args["fields"] as unknown[]).map((f) => SIGNAL_ALIASES[String(f)] ?? String(f))
      : ["speed_kmh", "battery_temp_c", "power_kw", "soc_pct"]
  ).filter((f): f is (typeof SIGNAL_METRICS)[number] =>
    (SIGNAL_METRICS as readonly string[]).includes(f),
  );
  const inWindow = sliceWindow(ride.samples, window);
  const cap = THRESHOLDS.aiSampleRowCap;
  const stride = Math.max(1, Math.ceil(inWindow.length / cap));
  const picked: Sample[] = inWindow.filter((_, i) => i % stride === 0).slice(0, cap);
  const rows = picked.map((s) => {
    const row: Record<string, number | string> = { elapsed_s: s.t, elapsed: fmtTime(s.t) };
    for (const f of fields)
      row[f] = Number(s[SIGNAL_KEY[f]].toFixed(SIGNALS[SIGNAL_KEY[f]].digits));
    return row;
  });
  return {
    ok: true,
    result: {
      source: ctx.sourceName,
      ride_id: ride.id,
      window: windowJson(window),
      rows_in_window: inWindow.length,
      rows_returned: rows.length,
      every_nth_sample: stride,
      rows,
    },
    error: null,
    display: {
      kind: "table" as const,
      columns: [
        "Elapsed",
        ...fields.map((f) => `${SIGNALS[SIGNAL_KEY[f]].label} (${SIGNALS[SIGNAL_KEY[f]].unit})`),
      ],
      rows: picked.map((s) => [
        fmtTime(s.t),
        ...fields.map((f) => fmtNum(s[SIGNAL_KEY[f]], SIGNALS[SIGNAL_KEY[f]].digits)),
      ]),
      ...(stride > 1
        ? { note: `Every ${stride}th sample shown (${rows.length} of ${inWindow.length}).` }
        : {}),
    },
    scope: [{ rideId: ride.id, window }],
  };
}

/** Runs one tool call. Never throws: errors come back as ok=false so the LLM can recover. */
export function runTool(ctx: ToolContext, call: ToolCall): ToolResult {
  const base = { callId: call.id, name: call.name, args: call.args };
  try {
    if (!isToolName(call.name)) throw new ToolError(`Unknown tool "${call.name}".`);
    const args = call.args ?? {};
    const out =
      call.name === "list_rides"
        ? listRides(ctx)
        : call.name === "summarize_ride"
          ? summarizeRide(ctx, args)
          : call.name === "compare_rides"
            ? compare(ctx, args)
            : call.name === "aggregate"
              ? aggregate(ctx, args)
              : call.name === "get_events"
                ? getEvents(ctx, args)
                : getSamples(ctx, args);
    return { ...base, ...out };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ...base,
      ok: false,
      result: { error: message },
      error: message,
      display: { kind: "none" },
      scope: [],
    };
  }
}

/** A call as one line of code, e.g. aggregate(metric=battery_temp_c, op=max, rides=all). */
export function formatCall(call: Pick<ToolCall, "name" | "args">): string {
  const parts = Object.entries(call.args ?? {}).map(([k, v]) => {
    const val = Array.isArray(v)
      ? `[${v.join(", ")}]`
      : typeof v === "object" && v !== null
        ? JSON.stringify(v)
        : String(v);
    return `${k}=${val}`;
  });
  return `${call.name}(${parts.join(", ")})`;
}

/** "demo_rides.csv / Ride C / 00:00–15:00" from the rides and windows the calls read. */
export function sourceLine(ctx: ToolContext, results: readonly ToolResult[]): string {
  const byRide = new Map<string, TimeWindow>();
  for (const r of results) {
    for (const s of r.scope) {
      const prev = byRide.get(s.rideId);
      byRide.set(
        s.rideId,
        prev
          ? {
              startS: Math.min(prev.startS, s.window.startS),
              endS: Math.max(prev.endS, s.window.endS),
            }
          : s.window,
      );
    }
  }
  if (byRide.size === 0) return ctx.sourceName;
  const parts = [...byRide.entries()].map(([id, w]) => {
    const label = ctx.rides.find((r) => r.id === id)?.label ?? id;
    return `${label} / ${fmtWindow(w.startS, w.endS)}`;
  });
  return `${ctx.sourceName} / ${parts.join(" · ")}`;
}
