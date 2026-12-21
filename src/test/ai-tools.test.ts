import { describe, expect, it } from "vitest";
import { TEMP_EVENT, generateDemoCsv } from "@/data/generator";
import {
  planDeterministic,
  ridesInQuestion,
  windowInQuestion,
  SUPPORTED_QUESTIONS,
} from "@/lib/ai/fallback";
import { checkGrounding } from "@/lib/ai/grounding";
import { formatCall, runTool, sourceLine, type ToolContext, type ToolResult } from "@/lib/ai/tools";
import { detectEvents } from "@/lib/events";
import { ingestCsv } from "@/lib/ingest";
import { computeRideMetrics } from "@/lib/metrics";

const { rides } = ingestCsv(generateDemoCsv(), "demo_rides.csv");
const ctx: ToolContext = {
  rides,
  eventsByRide: Object.fromEntries(rides.map((r) => [r.id, detectEvents(r)])),
  sourceName: "demo_rides.csv",
};
const rec = (v: unknown) => v as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const run = (name: string, args: Record<string, unknown>) => runTool(ctx, { id: "x", name, args });

describe("AI tools return the same numbers as the metric functions", () => {
  it("aggregate max battery temperature over all rides finds Ride C at 08:11", () => {
    const r = run("aggregate", { metric: "battery_temp_c", op: "max", rides: "all" });
    expect(r.ok).toBe(true);
    const ex = rec(r.result)["extreme"];
    expect(ex.ride_id).toBe("ride_c");
    expect(ex.value).toBeCloseTo(TEMP_EVENT.peakC, 2);
    expect(ex.at_s).toBe(TEMP_EVENT.peakS);
    expect(ex.at).toBe("08:11");
    const offline = computeRideMetrics(rides.find((x) => x.id === "ride_c")!.samples);
    expect(ex.value).toBe(offline.maxTempC);
  });

  it("aggregate of a ride metric equals computeRideMetrics", () => {
    const r = run("aggregate", { metric: "net_energy_kwh", op: "max", rides: "all" });
    for (const p of rec(r.result)["per_ride"]) {
      const ride = rides.find((x) => x.id === p.ride_id)!;
      expect(p.value).toBe(computeRideMetrics(ride.samples).netEnergyKwh);
    }
  });

  it("summarize_ride honours a window", () => {
    const r = run("summarize_ride", { ride_id: "C", start_s: 0, end_s: 300 });
    const res = rec(r.result);
    expect(res["ride_id"]).toBe("ride_c");
    expect(res["window"].display).toBe("00:00–05:00");
    const offline = computeRideMetrics(rides[2]!.samples, { window: { startS: 0, endS: 300 } });
    expect(res["metrics"].distance_km.value).toBe(offline.distanceKm);
  });

  it("compare_rides computes B minus A", () => {
    const r = run("compare_rides", {
      ride_a: "ride_a",
      ride_b: "ride_c",
      metrics: ["energy_intensity_wh_km"],
    });
    const row = rec(r.result)["rows"][0];
    expect(row.delta_b_minus_a).toBeCloseTo(row.b - row.a, 12);
  });

  it("get_events filters by window", () => {
    expect(rec(run("get_events", { start_s: 0, end_s: 300 }).result)["count"]).toBe(0);
    expect(rec(run("get_events", { ride_id: "ride_c" }).result)["count"]).toBe(2);
  });

  it("get_samples caps the rows", () => {
    const r = rec(run("get_samples", { ride_id: "ride_c", start_s: 0, end_s: 899 }).result);
    expect(r["rows_returned"]).toBeLessThanOrEqual(60);
    expect(r["rows_in_window"]).toBe(900);
  });

  it("fails cleanly on unknown rides, metrics and tools", () => {
    expect(run("summarize_ride", { ride_id: "ride_z" }).ok).toBe(false);
    expect(run("aggregate", { metric: "nonsense", op: "max", rides: "all" }).error).toMatch(
      /Unknown metric/,
    );
    expect(run("aggregate", { metric: "speed_kmh", op: "sum", rides: "all" }).ok).toBe(false);
    expect(run("drop_tables", {}).error).toMatch(/Unknown tool/);
  });

  it("formats calls and source lines", () => {
    expect(
      formatCall({
        name: "aggregate",
        args: { metric: "battery_temp_c", op: "max", rides: "all" },
      }),
    ).toBe("aggregate(metric=battery_temp_c, op=max, rides=all)");
    const r = run("summarize_ride", { ride_id: "ride_c" });
    expect(sourceLine(ctx, [r])).toBe("demo_rides.csv / Ride C / 00:00–14:59");
  });
});

describe("deterministic query mode", () => {
  const answer = (q: string) => {
    const plan = planDeterministic(ctx, q, { rideId: null, window: null });
    if (plan.kind !== "calls") throw new Error(plan.message);
    const results: ToolResult[] = plan.calls.map((c) => runTool(ctx, c));
    return { text: plan.compose(results), results, plan };
  };

  it("parses rides and windows from the question", () => {
    expect(ridesInQuestion(ctx, "Compare ride A and C energy intensity.")).toEqual([
      "ride_a",
      "ride_c",
    ]);
    expect(ridesInQuestion(ctx, "rides b, c")).toEqual(["ride_b", "ride_c"]);
    expect(windowInQuestion("Show the events during the first five minutes.", 900)).toEqual({
      startS: 0,
      endS: 300,
    });
    expect(windowInQuestion("between 07:00 and 09:30", 900)).toEqual({ startS: 420, endS: 570 });
  });

  it("answers every suggested question from tool results only", () => {
    for (const q of SUPPORTED_QUESTIONS) {
      const { text, results } = answer(q);
      expect(results.every((r) => r.ok)).toBe(true);
      expect(text.length).toBeGreaterThan(20);
      expect(checkGrounding(text, results, q).untraced).toEqual([]);
    }
  });

  it("the max temperature answer names Ride C, 57.9 °C and 08:11", () => {
    const { text } = answer("When did the maximum battery temperature occur?");
    expect(text).toContain("57.9 °C");
    expect(text).toContain("Ride C");
    expect(text).toContain("08:11");
  });

  it("says so when a question is not supported", () => {
    expect(
      planDeterministic(ctx, "What is the meaning of life?", { rideId: null, window: null }).kind,
    ).toBe("unsupported");
  });
});

describe("number check", () => {
  it("flags numbers no tool returned", () => {
    const r = run("aggregate", { metric: "battery_temp_c", op: "max", rides: "all" });
    expect(checkGrounding("Peak 57.9 °C in Ride C at 08:11.", [r]).untraced).toEqual([]);
    expect(checkGrounding("Peak 61.2 °C at 08:15.", [r]).untraced).toEqual(["08:15", "61.2"]);
  });
});
