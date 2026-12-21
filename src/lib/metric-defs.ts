import { fmtNum, fmtSigned, fmtTime } from "@/lib/format";
import type { RideMetrics } from "@/lib/metrics";

export type MetricKey =
  | "distance_km"
  | "duration_s"
  | "net_energy_kwh"
  | "discharge_energy_kwh"
  | "regen_energy_kwh"
  | "energy_intensity_wh_km"
  | "max_temp_c"
  | "avg_speed_kmh"
  | "max_speed_kmh"
  | "delta_soc_pp";

export interface MetricDef {
  key: MetricKey;
  label: string;
  unit: string;
  digits: number;
  /** time = shown as mm:ss, signed = always shows a sign. */
  kind: "number" | "time" | "signed";
  get: (m: RideMetrics) => number | null;
}

/** One list of ride metrics, used by the cards, the comparison, the report and the AI tools. */
export const METRIC_DEFS: MetricDef[] = [
  {
    key: "distance_km",
    label: "Distance",
    unit: "km",
    digits: 2,
    kind: "number",
    get: (m) => m.distanceKm,
  },
  {
    key: "duration_s",
    label: "Duration",
    unit: "mm:ss",
    digits: 0,
    kind: "time",
    get: (m) => m.durationS,
  },
  {
    key: "net_energy_kwh",
    label: "Net energy",
    unit: "kWh",
    digits: 2,
    kind: "number",
    get: (m) => m.netEnergyKwh,
  },
  {
    key: "discharge_energy_kwh",
    label: "Discharge energy",
    unit: "kWh",
    digits: 2,
    kind: "number",
    get: (m) => m.dischargeEnergyKwh,
  },
  {
    key: "regen_energy_kwh",
    label: "Regen energy",
    unit: "kWh",
    digits: 2,
    kind: "number",
    get: (m) => m.regenEnergyKwh,
  },
  {
    key: "energy_intensity_wh_km",
    label: "Energy intensity",
    unit: "Wh/km",
    digits: 1,
    kind: "number",
    get: (m) => m.energyIntensityWhKm,
  },
  {
    key: "max_temp_c",
    label: "Peak temperature",
    unit: "°C",
    digits: 1,
    kind: "number",
    get: (m) => m.maxTempC,
  },
  {
    key: "avg_speed_kmh",
    label: "Mean speed",
    unit: "km/h",
    digits: 1,
    kind: "number",
    get: (m) => m.avgSpeedTimeWeightedKmh,
  },
  {
    key: "max_speed_kmh",
    label: "Max speed",
    unit: "km/h",
    digits: 1,
    kind: "number",
    get: (m) => m.maxSpeedKmh,
  },
  {
    key: "delta_soc_pp",
    label: "ΔSOC",
    unit: "pp",
    digits: 1,
    kind: "signed",
    get: (m) => m.deltaSocPp,
  },
];

export function metricDef(key: string): MetricDef | null {
  return METRIC_DEFS.find((d) => d.key === key) ?? null;
}

/** The number only, formatted the way every screen shows it. */
export function fmtMetricValue(def: Pick<MetricDef, "kind" | "digits">, v: number | null): string {
  if (def.kind === "time") return fmtTime(v);
  if (def.kind === "signed") return fmtSigned(v, def.digits);
  return fmtNum(v, def.digits);
}

/** Number plus unit, e.g. "57.9 °C". */
export function fmtMetric(
  def: Pick<MetricDef, "kind" | "digits" | "unit">,
  v: number | null,
): string {
  const s = fmtMetricValue(def, v);
  if (s === "—" || def.kind === "time") return s;
  return `${s} ${def.unit}`;
}

/** Signed difference with unit, e.g. "+17.9 °C" or "+01:02". */
export function fmtMetricDelta(
  def: Pick<MetricDef, "kind" | "digits" | "unit">,
  v: number | null,
): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (def.kind === "time") {
    const r = Math.round(v);
    return r === 0 ? "00:00" : `${r > 0 ? "+" : "−"}${fmtTime(Math.abs(r))}`;
  }
  return `${fmtSigned(v, def.digits)} ${def.unit}`;
}
