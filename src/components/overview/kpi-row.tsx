import { THRESHOLDS } from "@/config/thresholds";
import { KpiStrip, SeverityDot } from "@/components/common/ui-kit";
import { eventsInWindow, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtSigned, fmtTime } from "@/lib/format";
import type { RideMetrics } from "@/lib/metrics";
import type { TimeWindow } from "@/lib/telemetry/types";

/** The six KPIs in one strip. Every value is recomputed for the active window. */
export function KpiRow({
  metrics: m,
  events,
  window,
}: {
  metrics: RideMetrics;
  events: readonly DetectedEvent[];
  window: TimeWindow;
}) {
  const inWindow = eventsInWindow(events, window);
  const types = [...new Set(inWindow.map((e) => e.ruleId))];
  const hot = m.maxTempC !== null && m.maxTempC > THRESHOLDS.tempHighC;
  const energySub = `discharge ${fmtNum(m.dischargeEnergyKwh, 2)} − regen ${fmtNum(m.regenEnergyKwh, 2)}`;
  return (
    <KpiStrip
      items={[
        {
          label: "Distance",
          value: fmtNum(m.distanceKm, 2),
          unit: "km",
          sub:
            m.skippedGapCount > 0
              ? `${m.skippedGapCount} gap(s) skipped`
              : `over ${fmtTime(m.durationS)}`,
        },
        {
          label: "Avg speed",
          value: fmtNum(m.avgSpeedTimeWeightedKmh, 1),
          unit: "km/h",
          sub: `max ${fmtNum(m.maxSpeedKmh, 1)} km/h`,
        },
        {
          label: "Net energy",
          value: fmtNum(m.netEnergyKwh, m.netEnergyKwh < 0.1 ? 3 : 2),
          unit: "kWh",
          sub: energySub,
          subTitle: `${energySub} kWh`,
        },
        {
          label: "ΔSOC",
          value: fmtSigned(m.deltaSocPp, 1),
          unit: "pp",
          sub: `${fmtNum(m.startSocPct, 1)} → ${fmtNum(m.endSocPct, 1)} %`,
        },
        {
          label: "Max battery temp",
          value: fmtNum(m.maxTempC, 1),
          unit: "°C",
          sub: hot ? (
            <span className="inline-flex items-center gap-1.5">
              <SeverityDot severity="critical" />
              at {fmtTime(m.maxTempAtS)} · above {THRESHOLDS.tempHighC} °C limit
            </span>
          ) : (
            `at ${fmtTime(m.maxTempAtS)}`
          ),
        },
        {
          label: "Events",
          value: String(inWindow.length),
          sub: types.length > 0 ? types.join(" · ") : "none detected",
        },
      ]}
    />
  );
}
