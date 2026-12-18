import { THRESHOLDS } from "@/config/thresholds";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";

export type RuleId = "TEMP_HIGH" | "SOC_JUMP" | "GAP";
export type Severity = "info" | "warning" | "critical";

export interface DetectedEvent {
  id: string;
  ruleId: RuleId;
  rideId: string;
  onsetS: number;
  endS: number;
  durationS: number;
  peak: number | null;
  peakAtS: number | null;
  severity: Severity;
  summary: string;
}

export const RULE_LABELS: Record<RuleId, string> = {
  TEMP_HIGH: "Temperature excursion",
  SOC_JUMP: "Invalid SOC jump",
  GAP: "Data gap",
};

/**
 * Rule-based detector. Reads only the measured signals; the optional
 * event_label column in the file is never used here.
 */
export function detectEvents(ride: Ride): DetectedEvent[] {
  const s = ride.samples;
  const events: DetectedEvent[] = [];
  const make = (
    ruleId: RuleId,
    onsetS: number,
    endS: number,
    peak: number | null,
    peakAtS: number | null,
    severity: Severity,
    summary: string,
  ) => {
    events.push({
      id: `${ride.id}-${ruleId}-${onsetS}`,
      ruleId,
      rideId: ride.id,
      onsetS,
      endS,
      durationS: endS - onsetS,
      peak,
      peakAtS,
      severity,
      summary,
    });
  };

  // TEMP_HIGH: a run of consecutive samples above the limit.
  let runStart = -1;
  const closeRun = (endIdx: number) => {
    if (runStart < 0) return;
    const count = endIdx - runStart + 1;
    if (count >= THRESHOLDS.tempHighMinSamples) {
      let peak = -Infinity;
      let peakAt = 0;
      for (let i = runStart; i <= endIdx; i++) {
        const x = s[i]!;
        if (x.batteryTempC > peak) {
          peak = x.batteryTempC;
          peakAt = x.t;
        }
      }
      make(
        "TEMP_HIGH",
        s[runStart]!.t,
        s[endIdx]!.t,
        peak,
        peakAt,
        peak >= THRESHOLDS.tempHighC + THRESHOLDS.tempCriticalMarginC ? "critical" : "warning",
        `Battery temperature above ${THRESHOLDS.tempHighC} °C, peak ${peak.toFixed(1)} °C`,
      );
    }
    runStart = -1;
  };
  for (let i = 0; i < s.length; i++) {
    if (s[i]!.batteryTempC > THRESHOLDS.tempHighC) {
      if (runStart < 0) runStart = i;
    } else {
      closeRun(i - 1);
    }
  }
  closeRun(s.length - 1);

  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1]!;
    const b = s[i]!;
    // SOC_JUMP: SOC rises sharply while the battery is not being charged by regen.
    const rise = b.socPct - a.socPct;
    if (rise > THRESHOLDS.socJumpPp && b.currentA >= 0) {
      make(
        "SOC_JUMP",
        a.t,
        b.t,
        rise,
        b.t,
        "warning",
        `SOC rose ${rise.toFixed(1)} pp in one step with no regen`,
      );
    }
    // GAP: missing samples.
    const dt = b.t - a.t;
    if (dt > THRESHOLDS.gapEventS) {
      make("GAP", a.t, b.t, dt, null, "info", `No samples for ${dt.toFixed(0)} s`);
    }
  }

  return events.sort((x, y) => x.onsetS - y.onsetS);
}

export function eventsInWindow(events: readonly DetectedEvent[], window?: TimeWindow) {
  if (!window) return [...events];
  return events.filter((e) => e.endS >= window.startS && e.onsetS <= window.endS);
}
