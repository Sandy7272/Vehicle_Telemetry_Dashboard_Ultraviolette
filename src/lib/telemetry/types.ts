export interface Sample {
  /** Elapsed time since ride start (s). */
  t: number;
  speedKmh: number;
  motorRpm: number;
  batteryTempC: number;
  voltageV: number;
  /** Positive = discharge, negative = regen (A). */
  currentA: number;
  socPct: number;
  /** Derived: voltage × current / 1000, signed (kW). */
  powerKw: number;
  /** Optional ground truth from the file. Never read by the detector. */
  eventLabel: string | null;
  lat: number | null;
  lon: number | null;
  gpsValid: boolean;
}

export interface Gap {
  startS: number;
  endS: number;
  dtS: number;
}

export interface Ride {
  id: string;
  label: string;
  scenario: string | null;
  samples: Sample[];
  medianDtS: number;
  gaps: Gap[];
}

export interface RejectedRow {
  /** Line number in the file, header = 1. */
  row: number;
  rideId: string | null;
  reason: string;
}

export interface RideGap extends Gap {
  rideId: string;
}

export interface DataQualityReport {
  sourceName: string;
  totalRows: number;
  acceptedRows: number;
  rejectedRows: RejectedRow[];
  missingColumns: string[];
  gaps: RideGap[];
  sortedRides: string[];
  duplicateCount: number;
  gpsInvalidCount: number;
  warnings: string[];
  rideCount: number;
  fatalError: string | null;
}

export interface TimeWindow {
  startS: number;
  endS: number;
}
