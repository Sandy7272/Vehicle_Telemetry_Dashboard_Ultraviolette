import type { Ride, Sample, TimeWindow } from "@/lib/telemetry/types";

/** Sample closest in time to t (binary search). */
export function nearestSample(samples: readonly Sample[], t: number): Sample | null {
  if (samples.length === 0) return null;
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.t <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo]!;
  const b = samples[hi]!;
  return Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b;
}

export function fullWindow(ride: Ride): TimeWindow {
  const first = ride.samples[0];
  const last = ride.samples[ride.samples.length - 1];
  return { startS: first ? first.t : 0, endS: last ? last.t : 0 };
}

export function clampWindow(w: TimeWindow, full: TimeWindow): TimeWindow {
  const startS = Math.max(full.startS, Math.min(w.startS, full.endS));
  const endS = Math.max(startS, Math.min(w.endS, full.endS));
  return { startS, endS };
}
