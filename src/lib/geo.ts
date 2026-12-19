import { THRESHOLDS } from "@/config/thresholds";
import type { Ride, Sample } from "@/lib/telemetry/types";

export type MapSignal = "speed" | "temp" | "power";

export interface MapLegend {
  label: string;
  unit: string;
  /** Three bands, low to high. */
  bands: [string, string, string];
}

export const MAP_LEGENDS: Record<MapSignal, MapLegend> = {
  speed: {
    label: "Speed",
    unit: "km/h",
    bands: [
      `< ${THRESHOLDS.mapSpeedBandsKmh[0]}`,
      `${THRESHOLDS.mapSpeedBandsKmh[0]}–${THRESHOLDS.mapSpeedBandsKmh[1] - 1}`,
      `≥ ${THRESHOLDS.mapSpeedBandsKmh[1]}`,
    ],
  },
  temp: {
    label: "Battery temperature",
    unit: "°C",
    bands: [
      `< ${THRESHOLDS.mapTempBandsC[0]}`,
      `${THRESHOLDS.mapTempBandsC[0]}–${THRESHOLDS.mapTempBandsC[1]}`,
      `> ${THRESHOLDS.mapTempBandsC[1]}`,
    ],
  },
  power: {
    label: "Battery power",
    unit: "kW",
    bands: [
      `< ${THRESHOLDS.mapPowerBandsKw[0]} (regen)`,
      `${THRESHOLDS.mapPowerBandsKw[0]}–${THRESHOLDS.mapPowerBandsKw[1]}`,
      `≥ ${THRESHOLDS.mapPowerBandsKw[1]}`,
    ],
  },
};

/** Which of the three colour bands a sample falls in. */
export function bandOf(signal: MapSignal, s: Sample): 0 | 1 | 2 {
  if (signal === "speed") {
    const [lo, hi] = THRESHOLDS.mapSpeedBandsKmh;
    return s.speedKmh < lo ? 0 : s.speedKmh < hi ? 1 : 2;
  }
  if (signal === "temp") {
    const [lo, hi] = THRESHOLDS.mapTempBandsC;
    return s.batteryTempC < lo ? 0 : s.batteryTempC <= hi ? 1 : 2;
  }
  const [lo, hi] = THRESHOLDS.mapPowerBandsKw;
  return s.powerKw < lo ? 0 : s.powerKw < hi ? 1 : 2;
}

export function hasPosition(s: Sample): s is Sample & { lat: number; lon: number } {
  return s.gpsValid && s.lat !== null && s.lon !== null;
}

export interface RouteSegment {
  band: 0 | 1 | 2;
  /** [lat, lon] pairs. */
  points: [number, number][];
}

/**
 * The GPS trace as coloured polylines. The line is broken wherever a sample has no
 * valid position or samples are missing, so nothing is drawn across a gap.
 */
export function routeSegments(ride: Ride, signal: MapSignal): RouteSegment[] {
  const out: RouteSegment[] = [];
  const maxDt = THRESHOLDS.gapFactor * ride.medianDtS;
  let current: RouteSegment | null = null;
  for (let i = 1; i < ride.samples.length; i++) {
    const a = ride.samples[i - 1]!;
    const b = ride.samples[i]!;
    if (!hasPosition(a) || !hasPosition(b) || b.t - a.t > maxDt) {
      current = null;
      continue;
    }
    const band = bandOf(signal, a);
    if (!current || current.band !== band) {
      current = { band, points: [[a.lat, a.lon]] };
      out.push(current);
    }
    current.points.push([b.lat, b.lon]);
  }
  return out;
}

export interface ScreenPoint {
  t: number;
  x: number;
  y: number;
}

/**
 * The sample nearest to the pointer, or null when the pointer is further than hitPx from
 * every sample. Where the route overlaps itself, several samples are about equally near:
 * among those, the one closest in time to the current cursor wins.
 */
export function nearestRoutePoint(
  points: readonly ScreenPoint[],
  x: number,
  y: number,
  cursorT: number | null,
  hitPx: number = THRESHOLDS.mapHitPx,
): ScreenPoint | null {
  let best: ScreenPoint | null = null;
  let bestD = Infinity;
  for (const p of points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (!best || bestD > hitPx) return null;
  if (cursorT === null) return best;
  const tolerance = Math.max(4, bestD * 0.5);
  let pick = best;
  for (const p of points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= bestD + tolerance && Math.abs(p.t - cursorT) < Math.abs(pick.t - cursorT)) pick = p;
  }
  return pick;
}
