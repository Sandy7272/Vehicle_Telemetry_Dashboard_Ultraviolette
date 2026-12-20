import type { SignalKey } from "@/lib/metrics";

export interface SignalDef {
  key: SignalKey;
  /** Column name in the CSV contract (power is derived). */
  column: string;
  label: string;
  /** Short label for compact controls. */
  short: string;
  unit: string;
  digits: number;
  /** CSS colour token. */
  color: string;
}

export const SIGNALS: Record<SignalKey, SignalDef> = {
  speedKmh: {
    key: "speedKmh",
    column: "speed_kmh",
    label: "Speed",
    short: "Speed",
    unit: "km/h",
    digits: 1,
    color: "var(--series-speed)",
  },
  motorRpm: {
    key: "motorRpm",
    column: "motor_rpm",
    label: "Motor RPM",
    short: "RPM",
    unit: "rpm",
    digits: 0,
    color: "var(--series-rpm)",
  },
  batteryTempC: {
    key: "batteryTempC",
    column: "battery_temp_c",
    label: "Battery temperature",
    short: "Temp",
    unit: "°C",
    digits: 1,
    color: "var(--series-temp)",
  },
  powerKw: {
    key: "powerKw",
    column: "power_kw",
    label: "Battery power",
    short: "Power",
    unit: "kW",
    digits: 2,
    color: "var(--series-power)",
  },
  socPct: {
    key: "socPct",
    column: "soc_pct",
    label: "State of charge",
    short: "SOC",
    unit: "%",
    digits: 1,
    color: "var(--series-soc)",
  },
  voltageV: {
    key: "voltageV",
    column: "battery_voltage_v",
    label: "Battery voltage",
    short: "Voltage",
    unit: "V",
    digits: 1,
    color: "var(--muted-foreground)",
  },
  currentA: {
    key: "currentA",
    column: "battery_current_a",
    label: "Battery current",
    short: "Current",
    unit: "A",
    digits: 1,
    color: "var(--muted-foreground)",
  },
};

/** The five signals of the synchronized timeline, in display order. */
export const TIMELINE_SIGNALS: SignalKey[] = [
  "speedKmh",
  "motorRpm",
  "batteryTempC",
  "powerKw",
  "socPct",
];

export function signalByColumn(column: string): SignalDef | null {
  return Object.values(SIGNALS).find((s) => s.column === column) ?? null;
}
