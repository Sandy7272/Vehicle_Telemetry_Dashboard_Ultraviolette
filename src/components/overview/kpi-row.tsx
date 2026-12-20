import { THRESHOLDS } from "@/config/thresholds";
import { KpiCard } from "@/components/common/ui-kit";
import { eventsInWindow, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtSigned, fmtTime } from "@/lib/format";
import type { RideMetrics } from "@/lib/metrics";
import type { TimeWindow } from "@/lib/telemetry/types";

/** The six KPI cards. Every value is recomputed for the active window. */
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
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <KpiCard
        label="Distance"
        value={fmtNum(m.distanceKm, 2)}
        unit="km"
        sub={
          m.skippedGapCount > 0
            ? `${m.skippedGapCount} gap(s) skipped`
            : `over ${fmtTime(m.durationS)}`
        }
      />
      <KpiCard
        label="Avg speed"
        value={fmtNum(m.avgSpeedTimeWeightedKmh, 1)}
        unit="km/h"
        sub={<span className="num">max {fmtNum(m.maxSpeedKmh, 1)} km/h</span>}
      />
      <KpiCard
        label="Net energy"
        value={fmtNum(m.netEnergyKwh, m.netEnergyKwh < 0.1 ? 3 : 2)}
        unit="kWh"
        sub={
          <span className="num">
            discharge {fmtNum(m.dischargeEnergyKwh, 2)} − regen {fmtNum(m.regenEnergyKwh, 2)}
          </span>
        }
      />
      <KpiCard
        label="ΔSOC"
        value={fmtSigned(m.deltaSocPp, 1)}
        unit="pp"
        sub={
          <span className="num">
            {fmtNum(m.startSocPct, 1)} → {fmtNum(m.endSocPct, 1)} %
          </span>
        }
      />
      <KpiCard
        label="Max temp"
        value={fmtNum(m.maxTempC, 1)}
        unit="°C"
        tone={hot ? "danger" : "default"}
        active={hot}
        sub={<span className="num">at {fmtTime(m.maxTempAtS)}</span>}
      />
      <KpiCard
        label="Events"
        value={String(inWindow.length)}
        tone={inWindow.length > 0 ? "warn" : "default"}
        sub={types.length > 0 ? <span className="num">{types.join(" · ")}</span> : "none detected"}
      />
    </div>
  );
}
