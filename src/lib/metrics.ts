import { THRESHOLDS } from "@/config/thresholds";
import type { Sample, TimeWindow } from "@/lib/telemetry/types";

/** Signed battery power in kW. Positive = discharge, negative = regen. */
export function powerKw(voltageV: number, currentA: number): number {
  return (voltageV * currentA) / 1000;
}

/** Median time step between consecutive samples (s). Returns 1 when unknown. */
export function medianDt(samples: readonly Sample[]): number {
  const dts: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i]!.t - samples[i - 1]!.t;
    if (dt > 0) dts.push(dt);
  }
  if (dts.length === 0) return 1;
  dts.sort((a, b) => a - b);
  const mid = Math.floor(dts.length / 2);
  return dts.length % 2 === 1 ? dts[mid]! : (dts[mid - 1]! + dts[mid]!) / 2;
}

/** Samples whose timestamp lies inside the window (inclusive). No interpolation at the edges. */
export function sliceWindow(samples: readonly Sample[], window?: TimeWindow): readonly Sample[] {
  if (!window) return samples;
  return samples.filter((s) => s.t >= window.startS && s.t <= window.endS);
}

export interface MetricsOptions {
  window?: TimeWindow | undefined;
  /** Steps longer than this are not integrated. Default: gapFactor × median dt. */
  gapThresholdS?: number | undefined;
}

export interface RideMetrics {
  sampleCount: number;
  startS: number | null;
  endS: number | null;
  /** Last timestamp − first timestamp in the window (s). */
  durationS: number;
  /** Time actually integrated, gaps excluded (s). */
  integratedS: number;
  movingS: number;
  distanceKm: number;
  /** Distance ÷ integrated time. This is the value shown in the UI. */
  avgSpeedTimeWeightedKmh: number | null;
  /** Distance ÷ moving time. */
  avgSpeedMovingKmh: number | null;
  maxSpeedKmh: number | null;
  /** Discharge − regen (kWh). */
  netEnergyKwh: number;
  dischargeEnergyKwh: number;
  regenEnergyKwh: number;
  startSocPct: number | null;
  endSocPct: number | null;
  /** End − start, percentage points. */
  deltaSocPp: number | null;
  maxTempC: number | null;
  maxTempAtS: number | null;
  /** Net energy ÷ distance (Wh/km). Null when distance is ~0. */
  energyIntensityWhKm: number | null;
  skippedGapCount: number;
  skippedGapS: number;
}

/**
 * Ride metrics by trapezoidal integration over the ACTUAL time step between samples.
 * Equal intervals are never assumed. Steps longer than the gap threshold are skipped
 * and reported in skippedGapCount / skippedGapS.
 */
export function computeRideMetrics(
  allSamples: readonly Sample[],
  opts: MetricsOptions = {},
): RideMetrics {
  const samples = sliceWindow(allSamples, opts.window);
  const gapThresholdS = opts.gapThresholdS ?? THRESHOLDS.gapFactor * medianDt(allSamples);

  const first = samples[0];
  const last = samples[samples.length - 1];

  let distanceKm = 0;
  let net = 0;
  let discharge = 0;
  let regen = 0;
  let integratedS = 0;
  let movingS = 0;
  let skippedGapCount = 0;
  let skippedGapS = 0;
  let maxSpeed: number | null = null;
  let maxTemp: number | null = null;
  let maxTempAt: number | null = null;

  for (let i = 0; i < samples.length; i++) {
    const b = samples[i]!;
    if (maxSpeed === null || b.speedKmh > maxSpeed) maxSpeed = b.speedKmh;
    if (maxTemp === null || b.batteryTempC > maxTemp) {
      maxTemp = b.batteryTempC;
      maxTempAt = b.t;
    }
    if (i === 0) continue;
    const a = samples[i - 1]!;
    const dt = b.t - a.t;
    if (dt <= 0) continue;
    if (dt > gapThresholdS) {
      skippedGapCount += 1;
      skippedGapS += dt;
      continue;
    }
    const h = dt / 3600;
    const meanSpeed = (a.speedKmh + b.speedKmh) / 2;
    distanceKm += meanSpeed * h;
    net += ((a.powerKw + b.powerKw) / 2) * h;
    discharge += ((Math.max(a.powerKw, 0) + Math.max(b.powerKw, 0)) / 2) * h;
    regen += ((Math.max(-a.powerKw, 0) + Math.max(-b.powerKw, 0)) / 2) * h;
    integratedS += dt;
    if (meanSpeed > THRESHOLDS.movingSpeedKmh) movingS += dt;
  }

  return {
    sampleCount: samples.length,
    startS: first ? first.t : null,
    endS: last ? last.t : null,
    durationS: first && last ? last.t - first.t : 0,
    integratedS,
    movingS,
    distanceKm,
    avgSpeedTimeWeightedKmh: integratedS > 0 ? distanceKm / (integratedS / 3600) : null,
    avgSpeedMovingKmh: movingS > 0 ? distanceKm / (movingS / 3600) : null,
    maxSpeedKmh: maxSpeed,
    netEnergyKwh: net,
    dischargeEnergyKwh: discharge,
    regenEnergyKwh: regen,
    startSocPct: first ? first.socPct : null,
    endSocPct: last ? last.socPct : null,
    deltaSocPp: first && last ? last.socPct - first.socPct : null,
    maxTempC: maxTemp,
    maxTempAtS: maxTempAt,
    energyIntensityWhKm: distanceKm > 1e-6 ? (net * 1000) / distanceKm : null,
    skippedGapCount,
    skippedGapS,
  };
}

export interface CumulativePoint {
  t: number;
  distanceKm: number;
  netEnergyKwh: number;
}

/**
 * Running totals of distance and net energy at every sample in the window, built with the
 * same trapezoid over the actual time step and the same gap rule as computeRideMetrics.
 * The last point therefore equals that function's distanceKm and netEnergyKwh.
 */
export function cumulativeTotals(
  allSamples: readonly Sample[],
  opts: MetricsOptions = {},
): CumulativePoint[] {
  const samples = sliceWindow(allSamples, opts.window);
  const gapThresholdS = opts.gapThresholdS ?? THRESHOLDS.gapFactor * medianDt(allSamples);
  const out: CumulativePoint[] = [];
  let distanceKm = 0;
  let net = 0;
  for (let i = 0; i < samples.length; i++) {
    const b = samples[i]!;
    if (i > 0) {
      const a = samples[i - 1]!;
      const dt = b.t - a.t;
      if (dt > 0 && dt <= gapThresholdS) {
        const h = dt / 3600;
        distanceKm += ((a.speedKmh + b.speedKmh) / 2) * h;
        net += ((a.powerKw + b.powerKw) / 2) * h;
      }
    }
    out.push({ t: b.t, distanceKm, netEnergyKwh: net });
  }
  return out;
}

export type SignalKey =
  "speedKmh" | "motorRpm" | "batteryTempC" | "voltageV" | "currentA" | "powerKw" | "socPct";

export interface SignalStats {
  min: number;
  max: number;
  /** Plain mean of the samples in the window. */
  mean: number;
}

export function signalStats(
  allSamples: readonly Sample[],
  key: SignalKey,
  window?: TimeWindow,
): SignalStats | null {
  const samples = sliceWindow(allSamples, window);
  if (samples.length === 0) return null;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const s of samples) {
    const v = s[key];
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return { min, max, mean: sum / samples.length };
}
