import Papa from "papaparse";
import { THRESHOLDS } from "@/config/thresholds";
import { medianDt, powerKw } from "@/lib/metrics";
import type {
  DataQualityReport,
  Gap,
  RejectedRow,
  Ride,
  RideGap,
  Sample,
} from "@/lib/telemetry/types";

export const REQUIRED_COLUMNS = [
  "ride_id",
  "elapsed_s",
  "speed_kmh",
  "motor_rpm",
  "battery_temp_c",
  "battery_voltage_v",
  "battery_current_a",
  "soc_pct",
  "latitude_deg",
  "longitude_deg",
] as const;
export const OPTIONAL_COLUMNS = ["event_label", "gps_valid"] as const;

/** Scenario names for the bundled demo rides. Uploaded rides have none. */
export const DEMO_SCENARIOS: Record<string, string> = {
  ride_a: "Steady",
  ride_b: "Stop-and-go",
  ride_c: "Event scenario",
};

export interface IngestResult {
  rides: Ride[];
  report: DataQualityReport;
}

export function rideLabel(id: string): string {
  const m = /^ride[_\-\s]?(.+)$/i.exec(id);
  return m?.[1] ? `Ride ${m[1].toUpperCase()}` : id;
}

function num(raw: string | undefined): number {
  const v = (raw ?? "").trim();
  if (v === "") return NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function bool(raw: string | undefined): boolean | null {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "") return null;
  if (v === "true" || v === "1" || v === "yes") return true;
  if (v === "false" || v === "0" || v === "no") return false;
  return null;
}

interface Tagged {
  sample: Sample;
  row: number;
}

/** Parse and validate a telemetry CSV. Never throws: problems go into the report. */
export function ingestCsv(text: string, sourceName: string): IngestResult {
  const report: DataQualityReport = {
    sourceName,
    totalRows: 0,
    acceptedRows: 0,
    rejectedRows: [],
    missingColumns: [],
    gaps: [],
    sortedRides: [],
    duplicateCount: 0,
    gpsInvalidCount: 0,
    warnings: [],
    rideCount: 0,
    fatalError: null,
  };
  const fail = (message: string): IngestResult => {
    report.fatalError = message;
    return { rides: [], report };
  };

  if (text.trim() === "") return fail("The file is empty.");

  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  const fields = parsed.meta.fields ?? [];
  report.missingColumns = REQUIRED_COLUMNS.filter((c) => !fields.includes(c));
  if (report.missingColumns.length > 0) {
    return fail(`Missing required columns: ${report.missingColumns.join(", ")}.`);
  }
  report.totalRows = parsed.data.length;
  if (report.totalRows === 0) return fail("The file has a header but no data rows.");

  const reject = (row: number, rideId: string | null, reason: string) => {
    const r: RejectedRow = { row, rideId, reason };
    report.rejectedRows.push(r);
  };

  const byRide = new Map<string, Tagged[]>();
  parsed.data.forEach((rec, idx) => {
    const row = idx + 2; // header is line 1
    const rideId = (rec["ride_id"] ?? "").trim();
    if (rideId === "") return reject(row, null, "ride_id is empty");

    const t = num(rec["elapsed_s"]);
    if (Number.isNaN(t)) return reject(row, rideId, "elapsed_s is not a number");
    if (t < 0) return reject(row, rideId, "elapsed_s is negative");
    const speed = num(rec["speed_kmh"]);
    if (Number.isNaN(speed)) return reject(row, rideId, "speed_kmh is not a number");
    if (speed < 0) return reject(row, rideId, "speed_kmh is negative");
    const rpm = num(rec["motor_rpm"]);
    if (Number.isNaN(rpm)) return reject(row, rideId, "motor_rpm is not a number");
    const temp = num(rec["battery_temp_c"]);
    if (Number.isNaN(temp)) return reject(row, rideId, "battery_temp_c is not a number");
    const volt = num(rec["battery_voltage_v"]);
    if (Number.isNaN(volt)) return reject(row, rideId, "battery_voltage_v is not a number");
    const cur = num(rec["battery_current_a"]);
    if (Number.isNaN(cur)) return reject(row, rideId, "battery_current_a is not a number");
    const soc = num(rec["soc_pct"]);
    if (Number.isNaN(soc)) return reject(row, rideId, "soc_pct is not a number");
    if (soc < 0 || soc > 100) return reject(row, rideId, "soc_pct is outside 0–100");

    const latRaw = (rec["latitude_deg"] ?? "").trim();
    const lonRaw = (rec["longitude_deg"] ?? "").trim();
    let lat: number | null = null;
    let lon: number | null = null;
    if (latRaw !== "" || lonRaw !== "") {
      const la = num(latRaw);
      const lo = num(lonRaw);
      if (Number.isNaN(la) || la < -90 || la > 90) {
        return reject(row, rideId, "latitude_deg is invalid (must be −90 to 90)");
      }
      if (Number.isNaN(lo) || lo < -180 || lo > 180) {
        return reject(row, rideId, "longitude_deg is invalid (must be −180 to 180)");
      }
      lat = la;
      lon = lo;
    }
    const gpsFlag = bool(rec["gps_valid"]);
    const gpsValid = lat !== null && lon !== null && gpsFlag !== false;
    const label = (rec["event_label"] ?? "").trim();

    const sample: Sample = {
      t,
      speedKmh: speed,
      motorRpm: rpm,
      batteryTempC: temp,
      voltageV: volt,
      currentA: cur,
      socPct: soc,
      powerKw: powerKw(volt, cur),
      eventLabel: label === "" ? null : label,
      lat,
      lon,
      gpsValid,
    };
    const list = byRide.get(rideId);
    if (list) list.push({ sample, row });
    else byRide.set(rideId, [{ sample, row }]);
  });

  const rides: Ride[] = [];
  for (const [rideId, tagged] of byRide) {
    let unsorted = false;
    for (let i = 1; i < tagged.length; i++) {
      if (tagged[i]!.sample.t < tagged[i - 1]!.sample.t) {
        unsorted = true;
        break;
      }
    }
    if (unsorted) {
      tagged.sort((a, b) => a.sample.t - b.sample.t || a.row - b.row);
      report.sortedRides.push(rideId);
    }

    const samples: Sample[] = [];
    let prevT: number | null = null;
    for (const item of tagged) {
      if (prevT !== null && item.sample.t === prevT) {
        report.duplicateCount += 1;
        reject(item.row, rideId, `Duplicate timestamp ${item.sample.t} s in this ride`);
        continue;
      }
      prevT = item.sample.t;
      samples.push(item.sample);
    }
    if (samples.length === 0) continue;

    const med = medianDt(samples);
    const gaps: Gap[] = [];
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1]!;
      const b = samples[i]!;
      const dt = b.t - a.t;
      if (dt > THRESHOLDS.gapFactor * med) gaps.push({ startS: a.t, endS: b.t, dtS: dt });
    }
    const gpsInvalid = samples.filter((x) => !x.gpsValid).length;
    report.gpsInvalidCount += gpsInvalid;
    report.gaps.push(...gaps.map((g): RideGap => ({ ...g, rideId })));

    const label = rideLabel(rideId);
    if (gaps.length > 0) {
      const total = gaps.reduce((acc, g) => acc + g.dtS, 0);
      report.warnings.push(
        `${label}: ${gaps.length} time gap${gaps.length > 1 ? "s" : ""} (${total.toFixed(0)} s in total) skipped in distance and energy.`,
      );
    }
    if (gpsInvalid > 0) {
      report.warnings.push(`${label}: ${gpsInvalid} samples without a valid GPS position.`);
    }
    if (unsorted)
      report.warnings.push(`${label}: timestamps were out of order and have been sorted.`);

    rides.push({
      id: rideId,
      label,
      scenario: DEMO_SCENARIOS[rideId] ?? null,
      samples,
      medianDtS: med,
      gaps,
    });
    report.acceptedRows += samples.length;
  }

  if (report.rejectedRows.length > 0) {
    report.warnings.push(
      `${report.rejectedRows.length} row${report.rejectedRows.length > 1 ? "s" : ""} rejected during validation.`,
    );
    report.rejectedRows.sort((a, b) => a.row - b.row);
  }
  report.rideCount = rides.length;
  if (rides.length === 0) return fail("No valid rows were found in this file.");
  return { rides, report };
}
