/**
 * Deterministic synthetic ride generator (fixed seed, mulberry32).
 * Everything here is invented for the demo: the vehicle constants, the road and the events.
 */
export const DEMO_SEED = 42;
export const DEMO_FILE_NAME = "demo_rides.csv";

export interface RawRow {
  ride_id: string;
  elapsed_s: number;
  speed_kmh: number;
  motor_rpm: number;
  battery_temp_c: number;
  battery_voltage_v: number;
  battery_current_a: number;
  soc_pct: number;
  event_label: string;
  latitude_deg: number | null;
  longitude_deg: number | null;
  gps_valid: boolean;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fictional vehicle model.
const MASS_KG = 280;
const G = 9.81;
const CRR = 0.015;
const RHO = 1.2;
const CDA = 0.6;
const DRIVE_EFF = 0.88;
const REGEN_EFF = 0.6;
const REGEN_MAX_W = 8000;
const AUX_W = 150;
const PACK_R_OHM = 0.15;
const PACK_KWH = 10;
const RPM_PER_KMH = 95;
const THERMAL_TAU_S = 420;
const HEAT_C_PER_KW = 5.8;

// Injected events in Ride C.
export const TEMP_EVENT = { onsetS: 449, peakS: 491, endS: 534, peakC: 57.9 } as const;
export const SOC_EVENT = { atS: 680, jumpPp: 3.5 } as const;
// Data-quality features in Ride B.
const GPS_DROPOUT = { fromS: 600, toS: 611 } as const;
const MISSING_SAMPLES = { fromS: 700, toS: 703 } as const;

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Linear interpolation through [time, value] knots. */
function knots(points: readonly (readonly [number, number])[], t: number): number {
  const first = points[0]!;
  if (t <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (t <= b[0]) return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
  }
  return points[points.length - 1]![1];
}

function speedsSteady(rand: () => number): number[] {
  const n = 900;
  const out: number[] = [];
  let noise = 0;
  for (let t = 0; t < n; t++) {
    noise = 0.9 * noise + 0.1 * (rand() - 0.5) * 8;
    const cruise =
      55 + 4 * Math.sin((2 * Math.PI * t) / 240) + 1.5 * Math.sin((2 * Math.PI * t) / 67 + 1);
    const envelope = Math.min(1, t / 25, (n - 1 - t) / 25);
    out.push(Math.max(0, (cruise + noise) * envelope));
  }
  return out;
}

function speedsStopAndGo(rand: () => number): number[] {
  const n = 1020;
  const out: number[] = [];
  let v = 0;
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
  while (out.length < n) {
    for (let k = Math.round(between(4, 14)); k > 0; k--) out.push(v);
    const target = between(22, 52);
    const acc = between(1.0, 1.8) * 3.6;
    while (v < target) {
      v = Math.min(target, v + acc);
      out.push(v);
    }
    for (let k = Math.round(between(8, 35)); k > 0; k--) {
      out.push(Math.max(0, v + (rand() - 0.5) * 1.6));
    }
    const floor = rand() < 0.3 ? between(8, 15) : 0;
    const dec = between(1.5, 2.6) * 3.6;
    while (v > floor) {
      v = Math.max(floor, v - dec);
      out.push(v);
    }
  }
  out.length = n;
  for (let t = 0; t < n; t++) out[t] = Math.min(out[t]!, (n - 1 - t) * 7);
  return out;
}

function speedsEventScenario(rand: () => number): number[] {
  const n = 900;
  const profile = [
    [0, 0],
    [22, 56],
    [200, 58],
    [260, 44],
    [330, 60],
    [380, 70],
    [470, 72],
    [520, 58],
    [640, 56],
    [700, 60],
    [780, 40],
    [860, 54],
    [878, 50],
    [899, 0],
  ] as const;
  const out: number[] = [];
  let noise = 0;
  for (let t = 0; t < n; t++) {
    noise = 0.9 * noise + 0.1 * (rand() - 0.5) * 8;
    const base = knots(profile, t);
    const wobble = base > 20 ? 1.5 * Math.sin((2 * Math.PI * t) / 90) + noise : 0;
    out.push(Math.max(0, base + wobble));
  }
  return out;
}

// Fictional looping road near the made-up "Kestrel Ridge" test area.
const ROAD_LAT0 = 12.7421;
const ROAD_LON0 = 77.3158;
const ROAD = (() => {
  const xs: number[] = [];
  const ys: number[] = [];
  const cum: number[] = [0];
  const steps = 720;
  for (let k = 0; k <= steps; k++) {
    const th = (2 * Math.PI * k) / steps;
    const r = 620 * (1 + 0.22 * Math.cos(3 * th) + 0.1 * Math.sin(2 * th + 0.6));
    xs.push(r * Math.cos(th));
    ys.push(r * Math.sin(th));
    if (k > 0) {
      cum.push(cum[k - 1]! + Math.hypot(xs[k]! - xs[k - 1]!, ys[k]! - ys[k - 1]!));
    }
  }
  return { xs, ys, cum, length: cum[cum.length - 1]! };
})();

function roadPosition(distanceM: number): { lat: number; lon: number } {
  const d = ((distanceM % ROAD.length) + ROAD.length) % ROAD.length;
  let lo = 0;
  let hi = ROAD.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ROAD.cum[mid]! <= d) lo = mid;
    else hi = mid;
  }
  const seg = ROAD.cum[hi]! - ROAD.cum[lo]!;
  const f = seg > 0 ? (d - ROAD.cum[lo]!) / seg : 0;
  const x = ROAD.xs[lo]! + (ROAD.xs[hi]! - ROAD.xs[lo]!) * f;
  const y = ROAD.ys[lo]! + (ROAD.ys[hi]! - ROAD.ys[lo]!) * f;
  return {
    lat: ROAD_LAT0 + y / 111320,
    lon: ROAD_LON0 + x / (111320 * Math.cos((ROAD_LAT0 * Math.PI) / 180)),
  };
}

interface RideConfig {
  id: string;
  startSoc: number;
  startTempC: number;
  ambientC: number;
  roadOffsetM: number;
}

function simulate(cfg: RideConfig, speeds: number[], rand: () => number): RawRow[] {
  const rows: RawRow[] = [];
  let soc = cfg.startSoc;
  let temp = cfg.startTempC;
  let dist = cfg.roadOffsetM;
  let prevMs = 0;
  for (let t = 0; t < speeds.length; t++) {
    const v = speeds[t]!;
    const ms = v / 3.6;
    const accel = t === 0 ? 0 : ms - prevMs;
    const pMech = CRR * MASS_KG * G * ms + 0.5 * RHO * CDA * ms ** 3 + MASS_KG * accel * ms;
    const pElec =
      pMech >= 0 ? pMech / DRIVE_EFF + AUX_W : Math.max(pMech * REGEN_EFF, -REGEN_MAX_W) + AUX_W;
    // Open-circuit voltage falls with SOC; terminal voltage sags with current.
    const voc = 356 + 0.5 * soc;
    const current = (voc - Math.sqrt(voc * voc - 4 * PACK_R_OHM * pElec)) / (2 * PACK_R_OHM);
    const voltage = voc - current * PACK_R_OHM;
    const pos = roadPosition(dist);
    rows.push({
      ride_id: cfg.id,
      elapsed_s: t,
      speed_kmh: r2(v),
      motor_rpm: v < 0.05 ? 0 : Math.max(0, Math.round(v * RPM_PER_KMH + (rand() - 0.5) * 30)),
      battery_temp_c: temp,
      battery_voltage_v: r2(voltage),
      battery_current_a: r2(current),
      soc_pct: soc,
      event_label: "",
      latitude_deg: Math.round(pos.lat * 1e6) / 1e6,
      longitude_deg: Math.round(pos.lon * 1e6) / 1e6,
      gps_valid: true,
    });
    // Advance the state by one second.
    const pKw = pElec / 1000;
    soc -= (pKw / 3600 / PACK_KWH) * 100;
    temp += (cfg.ambientC + HEAT_C_PER_KW * Math.abs(pKw) - temp) / THERMAL_TAU_S;
    dist += ms;
    prevMs = ms;
  }
  return rows;
}

/** Adds the temperature excursion and the SOC jump to Ride C. */
function injectEvents(rows: RawRow[]): void {
  const base = (t: number) => rows[t]!.battery_temp_c;
  const { onsetS, peakS, endS, peakC } = TEMP_EVENT;
  const amp = peakC - base(peakS);
  const justAbove = 50.02;
  const uRise = Math.acos(1 - (2 * (justAbove - base(onsetS))) / amp) / Math.PI;
  const start = (onsetS - uRise * peakS) / (1 - uRise);
  const vFall = Math.acos((2 * (justAbove - base(endS))) / amp - 1) / Math.PI;
  const end = peakS + (endS - peakS) / vFall;
  for (const row of rows) {
    const t = row.elapsed_s;
    if (t > start && t < end) {
      row.battery_temp_c +=
        t <= peakS
          ? (amp * (1 - Math.cos((Math.PI * (t - start)) / (peakS - start)))) / 2
          : (amp * (1 + Math.cos((Math.PI * (t - peakS)) / (end - peakS)))) / 2;
      // The peak is a single sample so its time is unambiguous.
      row.battery_temp_c = t === peakS ? peakC : Math.min(row.battery_temp_c, peakC - 0.01);
    }
    if (t >= SOC_EVENT.atS) row.soc_pct += SOC_EVENT.jumpPp;
  }
}

export interface GeneratedRide {
  id: string;
  scenario: string;
  rows: RawRow[];
}

export function generateRides(seed: number = DEMO_SEED): GeneratedRide[] {
  const rand = mulberry32(seed);
  const a = simulate(
    { id: "ride_a", startSoc: 92, startTempC: 28, ambientC: 28, roadOffsetM: 0 },
    speedsSteady(rand),
    rand,
  );
  const b = simulate(
    { id: "ride_b", startSoc: 78, startTempC: 30, ambientC: 34.5, roadOffsetM: 900 },
    speedsStopAndGo(rand),
    rand,
  );
  const c = simulate(
    { id: "ride_c", startSoc: 85, startTempC: 28, ambientC: 26, roadOffsetM: 1800 },
    speedsEventScenario(rand),
    rand,
  );
  injectEvents(c);

  const finish = (rows: RawRow[]) => {
    for (const row of rows) {
      row.battery_temp_c = r2(row.battery_temp_c);
      row.soc_pct = r2(Math.min(100, Math.max(0, row.soc_pct)));
    }
  };
  finish(a);
  finish(b);
  finish(c);

  // Ground-truth labels for Ride C (the detector never reads them).
  for (const row of c) {
    if (
      row.elapsed_s >= TEMP_EVENT.onsetS - 5 &&
      row.elapsed_s <= TEMP_EVENT.endS + 5 &&
      row.battery_temp_c > 50
    ) {
      row.event_label = "temp_excursion";
    }
    if (row.elapsed_s === SOC_EVENT.atS) row.event_label = "soc_jump";
  }

  // Ride B: a short GPS dropout and a few missing samples, to exercise data-quality handling.
  for (const row of b) {
    if (row.elapsed_s >= GPS_DROPOUT.fromS && row.elapsed_s <= GPS_DROPOUT.toS) {
      row.latitude_deg = null;
      row.longitude_deg = null;
      row.gps_valid = false;
    }
  }
  const bKept = b.filter(
    (row) => row.elapsed_s < MISSING_SAMPLES.fromS || row.elapsed_s > MISSING_SAMPLES.toS,
  );

  return [
    { id: "ride_a", scenario: "Steady", rows: a },
    { id: "ride_b", scenario: "Stop-and-go", rows: bKept },
    { id: "ride_c", scenario: "Event scenario", rows: c },
  ];
}

export const CSV_HEADER = [
  "ride_id",
  "elapsed_s",
  "speed_kmh",
  "motor_rpm",
  "battery_temp_c",
  "battery_voltage_v",
  "battery_current_a",
  "soc_pct",
  "event_label",
  "latitude_deg",
  "longitude_deg",
  "gps_valid",
] as const;

export function rowsToCsv(rows: readonly RawRow[]): string {
  const lines = [CSV_HEADER.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.ride_id,
        r.elapsed_s,
        r.speed_kmh.toFixed(2),
        r.motor_rpm,
        r.battery_temp_c.toFixed(2),
        r.battery_voltage_v.toFixed(2),
        r.battery_current_a.toFixed(2),
        r.soc_pct.toFixed(2),
        r.event_label,
        r.latitude_deg === null ? "" : r.latitude_deg.toFixed(6),
        r.longitude_deg === null ? "" : r.longitude_deg.toFixed(6),
        r.gps_valid ? "true" : "false",
      ].join(","),
    );
  }
  return lines.join("\n") + "\n";
}

export function generateDemoCsv(seed: number = DEMO_SEED): string {
  return rowsToCsv(generateRides(seed).flatMap((r) => r.rows));
}
