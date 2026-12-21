import { useMemo } from "react";
import {
  BatteryMedium,
  Gauge,
  Route as RouteIcon,
  Thermometer,
  TriangleAlert,
  Zap,
} from "lucide-react";
import { SIGNALS } from "@/config/signals";
import { THRESHOLDS } from "@/config/thresholds";
import { KpiStrip } from "@/components/common/ui-kit";
import { EventStrip, Sparkline } from "@/components/charts/sparkline";
import { eventsInWindow, type DetectedEvent, type RuleId } from "@/lib/events";
import { fmtNum, fmtSigned, fmtTime } from "@/lib/format";
import { cumulativeTotals, type RideMetrics } from "@/lib/metrics";
import { seriesPoints } from "@/lib/series";
import type { Ride, TimeWindow } from "@/lib/telemetry/types";

const SPARK_POINTS = 120;

const RULE_NOUN: Record<RuleId, string> = {
  TEMP_HIGH: "temperature",
  SOC_JUMP: "SOC",
  GAP: "data gap",
};

/** The six ride KPIs as cards. Every value and sparkline is recomputed for the active window. */
export function KpiRow({
  ride,
  metrics: m,
  events,
  window,
}: {
  ride: Ride;
  metrics: RideMetrics;
  events: readonly DetectedEvent[];
  window: TimeWindow;
}) {
  const inWindow = eventsInWindow(events, window);
  const spark = useMemo(() => {
    const totals = cumulativeTotals(ride.samples, { window });
    const step = Math.max(1, Math.ceil(totals.length / SPARK_POINTS));
    const thin = <K extends "distanceKm" | "netEnergyKwh">(k: K) =>
      totals
        .filter((_, i) => i % step === 0 || i === totals.length - 1)
        .map((p) => ({ t: p.t, v: p[k] }));
    return {
      distance: thin("distanceKm"),
      energy: thin("netEnergyKwh"),
      speed: seriesPoints(ride.samples, "speedKmh", window, SPARK_POINTS),
      temp: seriesPoints(ride.samples, "batteryTempC", window, SPARK_POINTS),
      soc: seriesPoints(ride.samples, "socPct", window, SPARK_POINTS),
    };
  }, [ride, window]);

  const hot = m.maxTempC !== null && m.maxTempC > THRESHOLDS.tempHighC;
  const byRule = new Map<RuleId, number>();
  for (const e of inWindow) byRule.set(e.ruleId, (byRule.get(e.ruleId) ?? 0) + 1);
  const eventSub =
    inWindow.length === 0
      ? "None in this window"
      : [...byRule].map(([r, n]) => `${n} ${RULE_NOUN[r]}`).join(" · ");
  const energySub = `Out ${fmtNum(m.dischargeEnergyKwh, 2)} · regen ${fmtNum(m.regenEnergyKwh, 2)}`;
  const energyTitle = `Discharge ${fmtNum(m.dischargeEnergyKwh, 3)} kWh minus regeneration ${fmtNum(m.regenEnergyKwh, 3)} kWh`;

  return (
    <KpiStrip
      items={[
        {
          icon: RouteIcon,
          label: "Distance",
          value: fmtNum(m.distanceKm, 2),
          unit: "km",
          sub:
            m.skippedGapCount > 0
              ? `${fmtTime(m.durationS)} · ${m.skippedGapCount} gap(s) skipped`
              : `${fmtTime(m.durationS)} of riding data`,
          spark: (
            <Sparkline
              points={spark.distance}
              window={window}
              color="var(--primary)"
              fill
              ariaLabel={`Cumulative distance over the window, reaching ${fmtNum(m.distanceKm, 2)} km`}
            />
          ),
        },
        {
          icon: Gauge,
          label: "Avg speed",
          value: fmtNum(m.avgSpeedTimeWeightedKmh, 1),
          unit: "km/h",
          sub: `Max ${fmtNum(m.maxSpeedKmh, 1)} km/h`,
          spark: (
            <Sparkline
              points={spark.speed}
              window={window}
              color={SIGNALS.speedKmh.color}
              {...(m.avgSpeedTimeWeightedKmh !== null ? { refs: [m.avgSpeedTimeWeightedKmh] } : {})}
              ariaLabel="Speed over the window, dashed line at the average"
            />
          ),
        },
        {
          icon: Zap,
          label: "Net energy",
          value: fmtNum(m.netEnergyKwh, Math.abs(m.netEnergyKwh) < 0.1 ? 3 : 2),
          unit: "kWh",
          sub: energySub,
          subTitle: energyTitle,
          spark: (
            <Sparkline
              points={spark.energy}
              window={window}
              color={SIGNALS.powerKw.color}
              fill
              ariaLabel="Cumulative net energy (discharge minus regeneration) over the window"
            />
          ),
        },
        {
          icon: Thermometer,
          label: "Battery temp",
          value: fmtNum(m.maxTempC, 1),
          unit: "°C",
          status: hot
            ? {
                tone: "critical",
                label: `Above ${THRESHOLDS.tempHighC} °C demo limit`,
              }
            : undefined,
          sub: `At ${fmtTime(m.maxTempAtS)} · limit ${THRESHOLDS.tempHighC} °C`,
          spark: (
            <Sparkline
              points={spark.temp}
              window={window}
              color={SIGNALS.batteryTempC.color}
              refs={[THRESHOLDS.tempHighC]}
              mark={
                m.maxTempC !== null && m.maxTempAtS !== null
                  ? { t: m.maxTempAtS, v: m.maxTempC }
                  : null
              }
              ariaLabel={`Battery temperature over the window, dashed line at the ${THRESHOLDS.tempHighC} °C demo limit`}
            />
          ),
        },
        {
          icon: BatteryMedium,
          label: "SOC change",
          value: fmtSigned(m.deltaSocPp, 1),
          unit: "pp",
          sub: `${fmtNum(m.startSocPct, 1)} → ${fmtNum(m.endSocPct, 1)} %`,
          subTitle: "Start of the window to its end, in percentage points",
          spark: (
            <Sparkline
              points={spark.soc}
              window={window}
              color={SIGNALS.socPct.color}
              ariaLabel="State of charge over the window"
            />
          ),
        },
        {
          icon: TriangleAlert,
          label: "Events",
          value: String(inWindow.length),
          unit: "detected",
          ...(inWindow.some((e) => e.severity === "critical")
            ? {
                status: {
                  tone: "critical" as const,
                  label: eventSub,
                },
              }
            : { sub: eventSub }),
          spark: <EventStrip events={inWindow} window={window} />,
        },
      ]}
    />
  );
}
