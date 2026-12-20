import { describe, expect, it } from "vitest";
import { SOC_EVENT, TEMP_EVENT, generateDemoCsv } from "@/data/generator";
import { detectEvents } from "@/lib/events";
import { ingestCsv } from "@/lib/ingest";
import { ride, sample } from "./fixtures";

const { rides } = ingestCsv(generateDemoCsv(), "demo_rides.csv");
const byId = (id: string) => rides.find((r) => r.id === id)!;

describe("event detector on the demo rides", () => {
  it("loads the three demo rides", () => {
    expect(rides.map((r) => r.id)).toEqual(["ride_a", "ride_b", "ride_c"]);
  });

  it("finds ZERO events in Ride A", () => {
    expect(detectEvents(byId("ride_a"))).toEqual([]);
  });

  it("finds both injected events in Ride C, matching the event_label windows", () => {
    const c = byId("ride_c");
    const events = detectEvents(c);
    const temp = events.filter((e) => e.ruleId === "TEMP_HIGH");
    const soc = events.filter((e) => e.ruleId === "SOC_JUMP");
    expect(temp).toHaveLength(1);
    expect(soc).toHaveLength(1);
    expect(events).toHaveLength(2);

    // Ground truth, read here only: the detector never sees event_label.
    const labelled = c.samples.filter((s) => s.eventLabel === "temp_excursion").map((s) => s.t);
    expect(temp[0]!.onsetS).toBe(Math.min(...labelled));
    expect(temp[0]!.endS).toBe(Math.max(...labelled));
    expect(temp[0]!.onsetS).toBe(TEMP_EVENT.onsetS);
    expect(temp[0]!.endS).toBe(TEMP_EVENT.endS);
    expect(temp[0]!.peak).toBeCloseTo(TEMP_EVENT.peakC, 2);
    expect(temp[0]!.peakAtS).toBe(TEMP_EVENT.peakS);
    expect(temp[0]!.severity).toBe("critical");

    const socLabel = c.samples.find((s) => s.eventLabel === "soc_jump")!;
    expect(soc[0]!.endS).toBe(socLabel.t);
    expect(soc[0]!.endS).toBe(SOC_EVENT.atS);
    expect(soc[0]!.peak!).toBeGreaterThan(3);
  });

  it("the detector ignores event_label", () => {
    const c = byId("ride_c");
    const stripped = { ...c, samples: c.samples.map((s) => ({ ...s, eventLabel: null })) };
    expect(detectEvents(stripped)).toEqual(detectEvents(c));
  });

  it("Ride B: the missing samples show up as a GAP event, nothing else", () => {
    const events = detectEvents(byId("ride_b"));
    expect(events.map((e) => e.ruleId)).toEqual(["GAP"]);
  });
});

describe("event detector rules", () => {
  it("TEMP_HIGH needs at least 5 consecutive samples above 50 °C", () => {
    const four = [0, 1, 2, 3, 4, 5].map((t) =>
      sample(t, { batteryTempC: t >= 1 && t <= 4 ? 51 : 40 }),
    );
    expect(detectEvents(ride("r", four))).toEqual([]);
    const five = [0, 1, 2, 3, 4, 5, 6].map((t) =>
      sample(t, { batteryTempC: t >= 1 && t <= 5 ? 51 : 40 }),
    );
    const ev = detectEvents(ride("r", five));
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      ruleId: "TEMP_HIGH",
      onsetS: 1,
      endS: 5,
      durationS: 4,
      severity: "warning",
    });
  });

  it("an SOC rise during regen is not a jump", () => {
    const s = [sample(0, { socPct: 70 }), sample(1, { socPct: 72, currentA: -40 })];
    expect(detectEvents(ride("r", s))).toEqual([]);
    const t = [sample(0, { socPct: 70 }), sample(1, { socPct: 72, currentA: 5 })];
    expect(detectEvents(ride("r", t))[0]?.ruleId).toBe("SOC_JUMP");
  });
});
