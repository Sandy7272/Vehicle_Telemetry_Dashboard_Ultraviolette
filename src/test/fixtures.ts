import { powerKw } from "@/lib/metrics";
import type { Ride, Sample } from "@/lib/telemetry/types";

/** A sample with sensible defaults; override what the test is about. */
export function sample(t: number, over: Partial<Sample> = {}): Sample {
  const voltageV = over.voltageV ?? 400;
  const currentA = over.currentA ?? 10;
  return {
    t,
    speedKmh: 36,
    motorRpm: 3420,
    batteryTempC: 30,
    voltageV,
    currentA,
    socPct: 80,
    powerKw: powerKw(voltageV, currentA),
    eventLabel: null,
    lat: 12.74,
    lon: 77.31,
    gpsValid: true,
    ...over,
  };
}

export function ride(id: string, samples: Sample[]): Ride {
  return { id, label: id, scenario: null, samples, medianDtS: 1, gaps: [] };
}
