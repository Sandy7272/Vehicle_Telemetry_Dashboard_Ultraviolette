import { describe, expect, it } from "vitest";
import { generateDemoCsv } from "@/data/generator";
import {
  compareRides,
  largestDifferenceKey,
  notableDifferences,
  type RideSummary,
} from "@/lib/compare";
import { detectEvents } from "@/lib/events";
import { ingestCsv } from "@/lib/ingest";
import { computeRideMetrics } from "@/lib/metrics";

const { rides } = ingestCsv(generateDemoCsv(), "demo_rides.csv");
const summary = (id: string): RideSummary => {
  const ride = rides.find((r) => r.id === id)!;
  return { ride, metrics: computeRideMetrics(ride.samples), events: detectEvents(ride) };
};
const a = summary("ride_a");
const c = summary("ride_c");

describe("compare", () => {
  it("reports B minus A from unrounded values", () => {
    const rows = compareRides(a, c);
    const temp = rows.find((r) => r.key === "max_temp_c")!;
    expect(temp.delta).toBeCloseTo(temp.b! - temp.a!, 12);
    const events = rows.find((r) => r.key === "event_count")!;
    expect(events.a).toBe(a.events.length);
    expect(events.b).toBe(c.events.length);
  });

  it("never names the event count as the largest difference", () => {
    const rows = compareRides(a, c);
    expect(rows.find((r) => r.key === "event_count")!.delta).not.toBe(0);
    const key = largestDifferenceKey(rows);
    expect(key).not.toBeNull();
    expect(key).not.toBe("event_count");
  });

  it("states observations with links, not causes", () => {
    const notes = notableDifferences(a, c);
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      expect(n.text).not.toMatch(/\bbecause\b|\bdue to\b|\bcaused\b/i);
      expect(n.window.endS).toBeGreaterThan(n.window.startS);
    }
  });
});
