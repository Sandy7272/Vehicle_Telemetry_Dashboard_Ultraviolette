import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CSV_HEADER, generateDemoCsv } from "@/data/generator";
import { ingestCsv } from "@/lib/ingest";

const HEADER = CSV_HEADER.join(",");
const line = (
  ride: string,
  t: number | string,
  extra: Partial<Record<string, string | number>> = {},
) => {
  const v: Record<string, string | number> = {
    ride_id: ride,
    elapsed_s: t,
    speed_kmh: 36,
    motor_rpm: 3420,
    battery_temp_c: 30,
    battery_voltage_v: 400,
    battery_current_a: 10,
    soc_pct: 80,
    event_label: "",
    latitude_deg: 12.74,
    longitude_deg: 77.31,
    gps_valid: "true",
    ...extra,
  };
  return CSV_HEADER.map((c) => v[c]).join(",");
};

describe("ingestCsv", () => {
  it("handles an empty file without throwing", () => {
    const { rides, report } = ingestCsv("", "empty.csv");
    expect(rides).toEqual([]);
    expect(report.fatalError).toMatch(/empty/i);
  });

  it("handles a header with no rows", () => {
    const { report } = ingestCsv(HEADER + "\n", "header.csv");
    expect(report.fatalError).toMatch(/no data rows/i);
  });

  it("reports missing required columns", () => {
    const { rides, report } = ingestCsv("ride_id,elapsed_s\nr,0\n", "short.csv");
    expect(rides).toEqual([]);
    expect(report.missingColumns).toContain("speed_kmh");
    expect(report.missingColumns).toContain("soc_pct");
    expect(report.fatalError).toMatch(/Missing required columns/);
  });

  it("rejects invalid rows with line number and reason", () => {
    const csv = [
      HEADER,
      line("r", 0),
      line("r", 1, { speed_kmh: "abc" }),
      line("r", 2, { speed_kmh: -5 }),
      line("r", 3, { soc_pct: 101 }),
      line("r", 4, { latitude_deg: 91 }),
      line("r", 5, { longitude_deg: -181 }),
      line("", 6),
      line("r", 7),
    ].join("\n");
    const { rides, report } = ingestCsv(csv, "bad.csv");
    expect(report.totalRows).toBe(8);
    expect(report.acceptedRows).toBe(2);
    expect(report.rejectedRows.map((r) => r.row)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(report.rejectedRows[0]!.reason).toMatch(/speed_kmh is not a number/);
    expect(report.rejectedRows[1]!.reason).toMatch(/negative/);
    expect(report.rejectedRows[2]!.reason).toMatch(/soc_pct/);
    expect(report.rejectedRows[3]!.reason).toMatch(/latitude/);
    expect(report.rejectedRows[4]!.reason).toMatch(/longitude/);
    expect(report.rejectedRows[5]!.reason).toMatch(/ride_id/);
    expect(rides[0]!.samples.map((s) => s.t)).toEqual([0, 7]);
  });

  it("removes duplicate timestamps within a ride", () => {
    const csv = [
      HEADER,
      line("r", 0),
      line("r", 1),
      line("r", 1, { speed_kmh: 40 }),
      line("r", 2),
    ].join("\n");
    const { rides, report } = ingestCsv(csv, "dup.csv");
    expect(report.duplicateCount).toBe(1);
    expect(rides[0]!.samples.map((s) => s.t)).toEqual([0, 1, 2]);
    expect(rides[0]!.samples[1]!.speedKmh).toBe(36);
  });

  it("sorts unsorted timestamps and records that it did", () => {
    const csv = [HEADER, line("r", 2), line("r", 0), line("r", 1), line("r", 3)].join("\n");
    const { rides, report } = ingestCsv(csv, "unsorted.csv");
    expect(rides[0]!.samples.map((s) => s.t)).toEqual([0, 1, 2, 3]);
    expect(report.sortedRides).toEqual(["r"]);
    expect(report.warnings.join(" ")).toMatch(/sorted/);
  });

  it("detects gaps against the median step and never assumes equal intervals", () => {
    const csv = [HEADER, ...[0, 1, 2, 3, 9, 10].map((t) => line("r", t))].join("\n");
    const { rides, report } = ingestCsv(csv, "gap.csv");
    expect(rides[0]!.medianDtS).toBe(1);
    expect(report.gaps).toEqual([{ rideId: "r", startS: 3, endS: 9, dtS: 6 }]);
  });

  it("keeps rows without GPS but marks them invalid", () => {
    const csv = [
      HEADER,
      line("r", 0),
      line("r", 1, { latitude_deg: "", longitude_deg: "" }),
      line("r", 2, { gps_valid: "false" }),
    ].join("\n");
    const { rides, report } = ingestCsv(csv, "gps.csv");
    expect(rides[0]!.samples.map((s) => s.gpsValid)).toEqual([true, false, false]);
    expect(report.gpsInvalidCount).toBe(2);
  });

  it("derives signed power", () => {
    const csv = [HEADER, line("r", 0, { battery_current_a: -20 })].join("\n");
    expect(ingestCsv(csv, "p.csv").rides[0]!.samples[0]!.powerKw).toBe(-8);
  });

  it("the bundled demo file matches the generator", () => {
    const onDisk = readFileSync(path.resolve(__dirname, "../../public/demo_rides.csv"), "utf8");
    expect(onDisk.replace(/\r\n/g, "\n")).toBe(generateDemoCsv());
  });
});

describe("public/bad_rides.csv", () => {
  const text = readFileSync(path.resolve(__dirname, "../../public/bad_rides.csv"), "utf8");
  const { rides, report } = ingestCsv(text, "bad_rides.csv");

  it("rejects the planted bad rows with reasons and still loads the rest", () => {
    expect(report.fatalError).toBeNull();
    expect(report.rejectedRows).toHaveLength(7);
    const reasons = report.rejectedRows.map((r) => r.reason).join(" | ");
    expect(reasons).toMatch(/speed_kmh is not a number/);
    expect(reasons).toMatch(/speed_kmh is negative/);
    expect(reasons).toMatch(/soc_pct is outside/);
    expect(reasons).toMatch(/latitude_deg is invalid/);
    expect(reasons).toMatch(/ride_id is empty/);
    expect(reasons).toMatch(/Duplicate timestamp/);
    expect(reasons).toMatch(/battery_current_a is not a number/);
    expect(report.acceptedRows).toBe(report.totalRows - 7);
    expect(rides.map((r) => r.id)).toEqual(["ride_x", "ride_y"]);
  });

  it("reports the gap, the sort and the GPS dropout", () => {
    expect(report.gaps.some((g) => g.rideId === "ride_x" && g.dtS >= 10)).toBe(true);
    expect(report.sortedRides).toEqual(["ride_y"]);
    expect(report.gpsInvalidCount).toBe(4);
  });
});
