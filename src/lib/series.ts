import { THRESHOLDS } from "@/config/thresholds";
import { lttb, type Point } from "@/lib/lttb";
import { sliceWindow, type SignalKey } from "@/lib/metrics";
import type { Sample, TimeWindow } from "@/lib/telemetry/types";

/** One signal as chart points, limited to the window and downsampled when large. */
export function seriesPoints(
  samples: readonly Sample[],
  key: SignalKey,
  window?: TimeWindow,
  maxPoints: number = THRESHOLDS.chartMaxPoints,
): Point[] {
  const pts = sliceWindow(samples, window).map((s) => ({ t: s.t, v: s[key] }));
  return pts.length > maxPoints ? lttb(pts, maxPoints) : pts;
}

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

/** Round tick positions for an elapsed-time axis. */
export function timeTicks(window: TimeWindow, target = 8): number[] {
  const span = window.endS - window.startS;
  if (span <= 0) return [window.startS];
  const step = STEPS.find((s) => span / s <= target) ?? 3600;
  const out: number[] = [];
  for (let t = Math.ceil(window.startS / step) * step; t <= window.endS + 1e-9; t += step)
    out.push(t);
  return out;
}

/** A padded [lo, hi] range covering the values, never zero-height. */
export function valueRange(
  values: readonly number[],
  include: readonly number[] = [],
): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (const v of include) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  const pad = Math.max((hi - lo) * 0.08, Math.abs(hi) * 0.01, 0.5);
  return [lo - pad, hi + pad];
}
