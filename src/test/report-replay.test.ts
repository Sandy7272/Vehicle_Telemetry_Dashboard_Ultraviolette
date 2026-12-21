import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateDemoCsv } from "@/data/generator";
import { detectEvents } from "@/lib/events";
import { ingestCsv } from "@/lib/ingest";
import { computeRideMetrics } from "@/lib/metrics";
import { parseFeedMessage, replayMatches, startSimulatedFeed } from "@/lib/replay";
import { buildReport, reportToMarkdown } from "@/lib/report";
import { fullWindow } from "@/lib/telemetry/lookup";
import { viewFromQuery, viewToQuery } from "@/lib/views";
import type { Sample } from "@/lib/telemetry/types";

const { rides, report } = ingestCsv(generateDemoCsv(), "demo_rides.csv");
const c = rides.find((r) => r.id === "ride_c")!;

describe("report", () => {
  it("contains metrics, events with review status, methodology and the disclaimer", () => {
    const data = buildReport({
      ride: c,
      window: fullWindow(c),
      isZoomed: false,
      events: detectEvents(c),
      reviews: { [detectEvents(c)[0]!.id]: { status: "reviewed", note: "checked | ok" } },
      quality: report,
      sourceName: "demo_rides.csv",
      generatedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const md = reportToMarkdown(data);
    expect(md).toContain("# Ride summary · Ride C");
    expect(md).toContain("SYNTHETIC DATA DEMO");
    expect(md).toContain("| Peak temperature | 57.9 °C |");
    expect(md).toContain("TEMP_HIGH");
    expect(md).toContain("SOC_JUMP");
    expect(md).toContain("Reviewed");
    expect(md).toContain("checked \\| ok"); // pipes escaped inside tables
    expect(md).toContain("trapezoidal");
  });
});

describe("live replay", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("streams every sample through serialized messages and ends equal to the offline metrics", () => {
    const received: Sample[] = [];
    let ended = false;
    startSimulatedFeed({
      rideId: c.id,
      samples: c.samples,
      rate: 50,
      onMessage: (raw) => {
        const msg = parseFeedMessage(raw);
        if (msg?.type === "sample" && msg.data) received.push(msg.data);
        if (msg?.type === "end") ended = true;
      },
    });
    vi.advanceTimersByTime(30_000);
    expect(ended).toBe(true);
    expect(received).toHaveLength(c.samples.length);
    expect(replayMatches(received, c.samples)).toEqual({ match: true, mismatched: [] });
    expect(computeRideMetrics(received).netEnergyKwh).toBe(
      computeRideMetrics(c.samples).netEnergyKwh,
    );
  });

  it("detects a mismatch when samples are lost", () => {
    expect(replayMatches(c.samples.slice(0, -10), c.samples).match).toBe(false);
  });
});

describe("saved views", () => {
  it("round-trips through the URL query", () => {
    const v = {
      rideId: "ride_c",
      window: { startS: 449, endS: 534 },
      hidden: ["motorRpm" as const],
    };
    expect(viewToQuery(v)).toBe("ride=ride_c&from=449&to=534&hide=motorRpm");
    expect(viewFromQuery(`?${viewToQuery(v)}`)).toEqual(v);
    expect(viewFromQuery("?ride=ride_a&hide=bogus")).toEqual({
      rideId: "ride_a",
      window: null,
      hidden: [],
    });
    expect(viewFromQuery("?nothing=1")).toBeNull();
  });
});
