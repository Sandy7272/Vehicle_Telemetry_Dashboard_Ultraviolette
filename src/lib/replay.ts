import { computeRideMetrics, type RideMetrics } from "@/lib/metrics";
import type { Sample } from "@/lib/telemetry/types";

/**
 * A simulated live feed. It behaves like a WebSocket: the consumer receives serialized
 * messages one by one and must parse them, so the live view runs the same path a real
 * socket would (decode -> append -> recompute), not a slice of the source array.
 */
export interface FeedMessage {
  type: "sample" | "end";
  ride_id: string;
  seq: number;
  data?: Sample;
}

export interface FeedHandle {
  stop: () => void;
  setRate: (rate: number) => void;
}

export const FEED_TICK_MS = 100;

export function startSimulatedFeed(opts: {
  rideId: string;
  samples: readonly Sample[];
  /** Playback speed: 1 = real time. */
  rate: number;
  onMessage: (raw: string) => void;
}): FeedHandle {
  const { rideId, samples, onMessage } = opts;
  let rate = opts.rate;
  let next = 0;
  let clock = samples[0]?.t ?? 0;
  const timer = setInterval(() => {
    clock += (rate * FEED_TICK_MS) / 1000;
    while (next < samples.length && samples[next]!.t <= clock) {
      const msg: FeedMessage = { type: "sample", ride_id: rideId, seq: next, data: samples[next]! };
      onMessage(JSON.stringify(msg));
      next += 1;
    }
    if (next >= samples.length) {
      clearInterval(timer);
      onMessage(JSON.stringify({ type: "end", ride_id: rideId, seq: next } satisfies FeedMessage));
    }
  }, FEED_TICK_MS);
  return {
    stop: () => clearInterval(timer),
    setRate: (r) => {
      rate = r;
    },
  };
}

export function parseFeedMessage(raw: string): FeedMessage | null {
  try {
    const msg = JSON.parse(raw) as FeedMessage;
    return msg && (msg.type === "sample" || msg.type === "end") ? msg : null;
  } catch {
    return null;
  }
}

const NUMERIC_KEYS: (keyof RideMetrics)[] = [
  "sampleCount",
  "durationS",
  "distanceKm",
  "netEnergyKwh",
  "dischargeEnergyKwh",
  "regenEnergyKwh",
  "maxTempC",
  "maxTempAtS",
  "deltaSocPp",
  "maxSpeedKmh",
  "energyIntensityWhKm",
];

/** Whether metrics from the replayed samples equal the offline calculation. */
export function replayMatches(
  replayed: readonly Sample[],
  offline: readonly Sample[],
  tolerance = 1e-9,
): { match: boolean; mismatched: string[] } {
  const a = computeRideMetrics(replayed);
  const b = computeRideMetrics(offline);
  const mismatched = NUMERIC_KEYS.filter((k) => {
    const x = a[k];
    const y = b[k];
    if (x === null || y === null) return x !== y;
    return Math.abs(x - y) > tolerance;
  });
  return { match: mismatched.length === 0, mismatched };
}
