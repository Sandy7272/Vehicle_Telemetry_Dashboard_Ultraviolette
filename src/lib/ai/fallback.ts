import { fmtWindow } from "@/lib/format";
import { resolveRide, type ToolCall, type ToolContext, type ToolResult } from "@/lib/ai/tools";
import type { TimeWindow } from "@/lib/telemetry/types";

/**
 * DETERMINISTIC QUERY MODE: used when no LLM is connected. Simple pattern rules pick the
 * same tools the agent would call, and fixed templates turn the results into a sentence.
 * Every number in the answer is a display string returned by a tool.
 */

export interface Scope {
  /** null = all rides. */
  rideId: string | null;
  /** null = whole ride(s). */
  window: TimeWindow | null;
}

export type Plan =
  | { kind: "calls"; calls: ToolCall[]; compose: (results: readonly ToolResult[]) => string }
  | { kind: "unsupported"; message: string };

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
};

export const SUPPORTED_QUESTIONS = [
  "Which ride used the most net energy?",
  "When did the maximum battery temperature occur?",
  "Show the events during the first five minutes.",
  "Compare ride A and C energy intensity.",
];

let seq = 0;
const call = (name: string, args: Record<string, unknown>): ToolCall => ({
  id: `det_${++seq}`,
  name,
  args,
});

/** Ride ids named in the question, in order: "ride A and C", "rides b, c", "Ride C". */
export function ridesInQuestion(ctx: ToolContext, q: string): string[] {
  const out: string[] = [];
  const add = (token: string) => {
    try {
      const id = resolveRide(ctx, token).id;
      if (!out.includes(id)) out.push(id);
    } catch {
      // not a ride
    }
  };
  const re =
    /\brides?[\s_-]*([a-z0-9]+)((?:\s*(?:,|and|vs\.?|versus|&|with)\s*(?:ride[\s_-]*)?[a-z0-9]\b)*)/gi;
  for (const m of q.matchAll(re)) {
    add(m[1]!);
    const rest = m[2] ?? "";
    for (const t of rest.matchAll(/(?:,|and|vs\.?|versus|&|with)\s*(?:ride[\s_-]*)?([a-z0-9])\b/gi))
      add(t[1]!);
  }
  return out;
}

function parseCount(token: string): number | null {
  const n = Number(token);
  if (Number.isFinite(n)) return n;
  return NUMBER_WORDS[token.toLowerCase()] ?? null;
}

/** "first five minutes", "last 2 min", "between 05:00 and 08:00". */
export function windowInQuestion(q: string, rideEndS: number): TimeWindow | null {
  const first = /\bfirst\s+([a-z0-9.]+)\s*(minutes?|mins?|seconds?|secs?|s)\b/i.exec(q);
  if (first) {
    const n = parseCount(first[1]!);
    if (n !== null) return { startS: 0, endS: /^m/i.test(first[2]!) ? n * 60 : n };
  }
  const last = /\blast\s+([a-z0-9.]+)\s*(minutes?|mins?|seconds?|secs?|s)\b/i.exec(q);
  if (last) {
    const n = parseCount(last[1]!);
    if (n !== null) {
      const len = /^m/i.test(last[2]!) ? n * 60 : n;
      return { startS: Math.max(0, rideEndS - len), endS: rideEndS };
    }
  }
  const between = /(\d{1,2}):(\d{2})\s*(?:-|–|to|and)\s*(\d{1,2}):(\d{2})/i.exec(q);
  if (between) {
    return {
      startS: Number(between[1]) * 60 + Number(between[2]),
      endS: Number(between[3]) * 60 + Number(between[4]),
    };
  }
  return null;
}

function windowArgs(w: TimeWindow | null): Record<string, number> {
  return w ? { start_s: w.startS, end_s: w.endS } : {};
}

type AnyRec = Record<string, unknown>;
const rec = (v: unknown): AnyRec => (v && typeof v === "object" ? (v as AnyRec) : {});

export function planDeterministic(ctx: ToolContext, question: string, scope: Scope): Plan {
  const q = question.toLowerCase();
  const named = ridesInQuestion(ctx, question);
  const longest = Math.max(0, ...ctx.rides.map((r) => r.samples[r.samples.length - 1]?.t ?? 0));
  const qWindow = windowInQuestion(question, longest) ?? scope.window;
  const ridesForAgg: string[] | "all" =
    named.length > 0 ? named : scope.rideId ? [scope.rideId] : "all";
  const ridesText = (r: string[] | "all") =>
    r === "all"
      ? "all rides"
      : r.map((id) => ctx.rides.find((x) => x.id === id)?.label ?? id).join(", ");
  const windowText = qWindow ? fmtWindow(qWindow.startS, qWindow.endS) : "whole rides";
  const failed = (results: readonly ToolResult[]) => results.find((r) => !r.ok);

  // Energy intensity comparison of two rides.
  if (/intensity|wh\/km/.test(q) && named.length >= 2) {
    const [a, b] = named as [string, string];
    return {
      kind: "calls",
      calls: [call("compare_rides", { ride_a: a, ride_b: b, metrics: ["energy_intensity_wh_km"] })],
      compose: (results) => {
        const bad = failed(results);
        if (bad) return `The tool call failed: ${bad.error}`;
        const r = rec(results[0]!.result);
        const row = rec((r["rows"] as unknown[])[0]);
        const la = ctx.rides.find((x) => x.id === a)!.label;
        const lb = ctx.rides.find((x) => x.id === b)!.label;
        return `Energy intensity over the whole rides: ${la} ${String(row["a_display"])}, ${lb} ${String(row["b_display"])}. ${lb} minus ${la} is ${String(row["delta_display"])}. This is an observed difference, not an explanation of its cause.`;
      },
    };
  }

  // General two-ride comparison.
  if (/\bcompare|\bvs\b|versus|difference/.test(q) && named.length >= 2) {
    const [a, b] = named as [string, string];
    return {
      kind: "calls",
      calls: [call("compare_rides", { ride_a: a, ride_b: b })],
      compose: (results) => {
        const bad = failed(results);
        if (bad) return `The tool call failed: ${bad.error}`;
        const rows = (rec(results[0]!.result)["rows"] as unknown[]).map(rec);
        const pick = rows.filter((r) =>
          ["distance_km", "net_energy_kwh", "energy_intensity_wh_km", "max_temp_c"].includes(
            String(r["metric"]),
          ),
        );
        const la = ctx.rides.find((x) => x.id === a)!.label;
        const lb = ctx.rides.find((x) => x.id === b)!.label;
        return `${lb} vs ${la} (whole rides): ${pick
          .map(
            (r) =>
              `${String(r["label"])} ${String(r["b_display"])} vs ${String(r["a_display"])} (${String(r["delta_display"])})`,
          )
          .join("; ")}. Differences between two rides do not establish causes.`;
      },
    };
  }

  // Most / least net energy.
  if (/energy/.test(q) && /most|highest|largest|least|lowest|smallest|max|min/.test(q)) {
    const op = /least|lowest|smallest|\bmin/.test(q) ? "min" : "max";
    return {
      kind: "calls",
      calls: [
        call("aggregate", {
          metric: "net_energy_kwh",
          op,
          rides: ridesForAgg,
          ...windowArgs(qWindow),
        }),
      ],
      compose: (results) => {
        const bad = failed(results);
        if (bad) return `The tool call failed: ${bad.error}`;
        const r = rec(results[0]!.result);
        const ex = rec(r["extreme"]);
        const others = (r["per_ride"] as unknown[])
          .map(rec)
          .filter((p) => p["ride_id"] !== ex["ride_id"])
          .map((p) => `${String(p["label"])} ${String(p["value_display"])}`);
        return `${String(ex["label"])} used the ${op === "max" ? "most" : "least"} net energy (discharge − regen): ${String(ex["value_display"])}${others.length ? `. Others: ${others.join(", ")}` : ""}. Scope: ${ridesText(ridesForAgg)}, ${windowText}.`;
      },
    };
  }

  // Maximum / minimum battery temperature and when.
  if (/temp/.test(q) && /max|peak|highest|hottest|when|min|lowest/.test(q)) {
    const op = /\bmin|lowest|coolest/.test(q) ? "min" : "max";
    return {
      kind: "calls",
      calls: [
        call("aggregate", {
          metric: "battery_temp_c",
          op,
          rides: ridesForAgg,
          ...windowArgs(qWindow),
        }),
      ],
      compose: (results) => {
        const bad = failed(results);
        if (bad) return `The tool call failed: ${bad.error}`;
        const r = rec(results[0]!.result);
        const ex = rec(r["extreme"]);
        if (!ex["label"]) return "There are no samples in this scope.";
        return `The ${op === "max" ? "maximum" : "minimum"} battery temperature was ${String(ex["value_display"])} in ${String(ex["label"])} at ${String(ex["at"])} elapsed. Scope: ${ridesText(ridesForAgg)}, ${windowText}.`;
      },
    };
  }

  // Maximum speed.
  if (/speed/.test(q) && /max|top|highest|fastest/.test(q)) {
    return {
      kind: "calls",
      calls: [
        call("aggregate", {
          metric: "speed_kmh",
          op: "max",
          rides: ridesForAgg,
          ...windowArgs(qWindow),
        }),
      ],
      compose: (results) => {
        const bad = failed(results);
        if (bad) return `The tool call failed: ${bad.error}`;
        const ex = rec(rec(results[0]!.result)["extreme"]);
        return `The maximum speed was ${String(ex["value_display"])} in ${String(ex["label"])} at ${String(ex["at"])} elapsed. Scope: ${ridesText(ridesForAgg)}, ${windowText}.`;
      },
    };
  }

  // Events.
  if (/event|excursion|anomal|alert/.test(q)) {
    const rideId = named[0] ?? scope.rideId;
    const args: AnyRec = { ...windowArgs(qWindow) };
    if (rideId) args["ride_id"] = rideId;
    if (/temp/.test(q)) args["rule"] = "TEMP_HIGH";
    if (/soc/.test(q)) args["rule"] = "SOC_JUMP";
    if (/gap/.test(q)) args["rule"] = "GAP";
    const where = rideId ? (ctx.rides.find((r) => r.id === rideId)?.label ?? rideId) : "all rides";
    return {
      kind: "calls",
      calls: [call("get_events", args)],
      compose: (results) => {
        const bad = failed(results);
        if (bad) return `The tool call failed: ${bad.error}`;
        const events = (rec(results[0]!.result)["events"] as unknown[]).map(rec);
        if (events.length === 0) return `No events were detected in ${where}, ${windowText}.`;
        const label = (id: unknown) => ctx.rides.find((r) => r.id === id)?.label ?? String(id);
        return `${events.length} event${events.length === 1 ? "" : "s"} detected in ${where}, ${windowText}: ${events
          .map(
            (e) =>
              `${String(e["type"])} in ${label(e["ride_id"])} from ${String(e["onset"])} to ${String(e["end"])}`,
          )
          .join("; ")}.`;
      },
    };
  }

  // Ride summary.
  if (/summar|overview|tell me about|how did/.test(q) && (named[0] ?? scope.rideId)) {
    const rideId = (named[0] ?? scope.rideId)!;
    return {
      kind: "calls",
      calls: [call("summarize_ride", { ride_id: rideId, ...windowArgs(qWindow) })],
      compose: (results) => {
        const bad = failed(results);
        if (bad) return `The tool call failed: ${bad.error}`;
        const r = rec(results[0]!.result);
        const m = rec(r["metrics"]);
        const d = (k: string) => String(rec(m[k])["display"]);
        return `${String(r["label"])} (${String(rec(r["window"])["display"])}): distance ${d("distance_km")}, net energy ${d("net_energy_kwh")}, energy intensity ${d("energy_intensity_wh_km")}, peak temperature ${d("max_temp_c")} at ${String(r["max_temp_at"])}, ΔSOC ${d("delta_soc_pp")}, ${String(r["event_count"])} event(s).`;
      },
    };
  }

  // List rides.
  if (/list|which rides|what rides|how many rides|rides are loaded/.test(q)) {
    return {
      kind: "calls",
      calls: [call("list_rides", {})],
      compose: (results) => {
        const r = rec(results[0]!.result);
        const rides = (r["rides"] as unknown[]).map(rec);
        return `${rides.length} rides are loaded from ${String(r["source"])}: ${rides
          .map(
            (x) =>
              `${String(x["label"])}${x["scenario"] ? ` (${String(x["scenario"])})` : ""}, ${String(x["duration"])}`,
          )
          .join("; ")}.`;
      },
    };
  }

  return {
    kind: "unsupported",
    message: `Deterministic query mode only understands a few question patterns, and this is not one of them. Try: ${SUPPORTED_QUESTIONS.map((s) => `"${s}"`).join(", ")}`,
  };
}
