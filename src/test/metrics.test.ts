import { describe, expect, it } from "vitest";
import { computeRideMetrics, cumulativeTotals, medianDt, powerKw } from "@/lib/metrics";
import { sample } from "./fixtures";

describe("computeRideMetrics: hand-checkable fixture", () => {
  // 5 samples, 1 s apart, constant 36 km/h, 400 V, 10 A (= 4 kW discharge).
  const samples = [0, 1, 2, 3, 4].map((t) => sample(t, { batteryTempC: 30 + t * 0.5 }));
  const m = computeRideMetrics(samples);

  it("power is voltage × current / 1000", () => {
    expect(powerKw(400, 10)).toBe(4);
    expect(samples[0]!.powerKw).toBe(4);
  });

  it("distance = 36 km/h × 4 s = 0.04 km", () => {
    expect(m.distanceKm).toBeCloseTo(0.04, 12);
  });

  it("energy = 4 kW × 4 s = 0.004444 kWh, all discharge", () => {
    expect(m.netEnergyKwh).toBeCloseTo(4 * (4 / 3600), 12);
    expect(m.netEnergyKwh).toBeCloseTo(0.004444, 6);
    expect(m.dischargeEnergyKwh).toBeCloseTo(m.netEnergyKwh, 12);
    expect(m.regenEnergyKwh).toBe(0);
  });

  it("max temperature and when it occurred", () => {
    expect(m.maxTempC).toBe(32);
    expect(m.maxTempAtS).toBe(4);
  });

  it("duration, average speed and energy intensity", () => {
    expect(m.durationS).toBe(4);
    expect(m.avgSpeedTimeWeightedKmh).toBeCloseTo(36, 9);
    // 4.444 Wh over 0.04 km = 111.1 Wh/km
    expect(m.energyIntensityWhKm).toBeCloseTo(4.4444444 / 0.04, 4);
  });
});

describe("computeRideMetrics: uneven intervals", () => {
  it("integrates over the actual dt, not an assumed equal step", () => {
    // Speeds 0 → 36 over 1 s, then 36 for 2 s. Trapezoids: 18×1 + 36×2 = 90 km·s/h.
    const samples = [
      sample(0, { speedKmh: 0 }),
      sample(1, { speedKmh: 36 }),
      sample(3, { speedKmh: 36 }),
    ];
    const m = computeRideMetrics(samples, { gapThresholdS: 10 });
    expect(m.distanceKm).toBeCloseTo(90 / 3600, 12);
    // An equal 1 s step would give (18 + 36) / 3600 = 0.015 km: make sure we are not doing that.
    expect(m.distanceKm).not.toBeCloseTo(54 / 3600, 6);
    expect(m.integratedS).toBe(3);
  });

  it("energy also uses the real step length", () => {
    const samples = [sample(0), sample(0.5), sample(2), sample(2.25)];
    const m = computeRideMetrics(samples, { gapThresholdS: 10 });
    expect(m.netEnergyKwh).toBeCloseTo(4 * (2.25 / 3600), 12);
  });

  it("median dt ignores outliers", () => {
    expect(medianDt([sample(0), sample(1), sample(2), sample(12), sample(13)])).toBe(1);
  });
});

describe("computeRideMetrics: gaps, regen and windows", () => {
  it("skips steps longer than 1.5 × median dt and reports them", () => {
    const samples = [0, 1, 2, 3, 10, 11, 12].map((t) => sample(t));
    const m = computeRideMetrics(samples);
    expect(m.skippedGapCount).toBe(1);
    expect(m.skippedGapS).toBe(7);
    // 5 one-second steps integrated, the 7 s gap is not.
    expect(m.distanceKm).toBeCloseTo((36 * 5) / 3600, 12);
    expect(m.durationS).toBe(12);
  });

  it("regen (negative current) lowers net energy and is reported separately", () => {
    const samples = [
      sample(0, { currentA: 10 }),
      sample(1, { currentA: 10 }),
      sample(2, { currentA: -10 }),
      sample(3, { currentA: -10 }),
    ];
    const m = computeRideMetrics(samples);
    // +4 kW for 1 s, crossing 0 for 1 s (trapezoid averages to 0), −4 kW for 1 s.
    expect(m.netEnergyKwh).toBeCloseTo(0, 12);
    expect(m.dischargeEnergyKwh).toBeCloseTo((4 + 2) / 3600, 12);
    expect(m.regenEnergyKwh).toBeCloseTo((2 + 4) / 3600, 12);
    expect(m.dischargeEnergyKwh - m.regenEnergyKwh).toBeCloseTo(m.netEnergyKwh, 12);
  });

  it("respects a time window", () => {
    const samples = [0, 1, 2, 3, 4, 5, 6].map((t) => sample(t, { socPct: 80 - t }));
    const m = computeRideMetrics(samples, { window: { startS: 2, endS: 4 } });
    expect(m.sampleCount).toBe(3);
    expect(m.distanceKm).toBeCloseTo((36 * 2) / 3600, 12);
    expect(m.deltaSocPp).toBe(-2);
  });

  it("an empty window returns zeros and nulls, not NaN", () => {
    const m = computeRideMetrics([sample(0), sample(1)], { window: { startS: 5, endS: 6 } });
    expect(m.sampleCount).toBe(0);
    expect(m.distanceKm).toBe(0);
    expect(m.maxTempC).toBeNull();
    expect(m.energyIntensityWhKm).toBeNull();
  });
});

describe("cumulativeTotals: running distance and energy for sparklines", () => {
  // Uneven steps, a regen stretch and a 10 s gap that must be skipped.
  const samples = [
    sample(0, { speedKmh: 36 }),
    sample(1, { speedKmh: 40 }),
    sample(3, { speedKmh: 44, currentA: -20 }),
    sample(4, { speedKmh: 30 }),
    sample(14, { speedKmh: 30 }),
    sample(15, { speedKmh: 20 }),
  ];

  it("ends exactly at computeRideMetrics' distance and net energy", () => {
    const m = computeRideMetrics(samples, { gapThresholdS: 3 });
    const c = cumulativeTotals(samples, { gapThresholdS: 3 });
    expect(c).toHaveLength(samples.length);
    expect(c[c.length - 1]!.distanceKm).toBeCloseTo(m.distanceKm, 12);
    expect(c[c.length - 1]!.netEnergyKwh).toBeCloseTo(m.netEnergyKwh, 12);
  });

  it("starts at zero, never decreases in distance, and stays flat across the gap", () => {
    const c = cumulativeTotals(samples, { gapThresholdS: 3 });
    expect(c[0]).toEqual({ t: 0, distanceKm: 0, netEnergyKwh: 0 });
    for (let i = 1; i < c.length; i++)
      expect(c[i]!.distanceKm).toBeGreaterThanOrEqual(c[i - 1]!.distanceKm);
    expect(c[4]!.distanceKm).toBe(c[3]!.distanceKm);
  });

  it("net energy falls during regen", () => {
    const c = cumulativeTotals(samples, { gapThresholdS: 3 });
    expect(c[3]!.netEnergyKwh).toBeLessThan(c[2]!.netEnergyKwh);
  });

  it("respects the window", () => {
    const c = cumulativeTotals(samples, { window: { startS: 1, endS: 4 }, gapThresholdS: 3 });
    expect(c.map((p) => p.t)).toEqual([1, 3, 4]);
    expect(c[0]!.distanceKm).toBe(0);
  });
});
