/**
 * All detection and integration thresholds live here.
 * They are FICTIONAL demo values, not engineering limits of any real vehicle.
 */
export const THRESHOLDS = {
  /** TEMP_HIGH: battery temperature above this value (°C). */
  tempHighC: 50,
  /** TEMP_HIGH: minimum number of consecutive samples above the limit. */
  tempHighMinSamples: 5,
  /** TEMP_HIGH: peak this far above the limit (°C) is rated critical. */
  tempCriticalMarginC: 5,
  /** SOC_JUMP: rise between consecutive samples (percentage points) with no regen. */
  socJumpPp: 1.5,
  /** GAP event: missing data longer than this (s). */
  gapEventS: 3,
  /** A step is a gap when dt > gapFactor × median dt. Gaps are skipped in integration. */
  gapFactor: 1.5,
  /** Speed above which the vehicle counts as moving (km/h). */
  movingSpeedKmh: 1,
} as const;
