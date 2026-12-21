import type { MapSignal } from "@/lib/geo";

/**
 * Route colour bands, low → high, tuned for the dark navy basemap.
 * Speed: one-hue cyan ramp (darker = slower).
 * Temperature: neutral / orange, with the top band (above the demo limit) in the
 * critical status red, since that band is a state, not a magnitude.
 * Power: diverging, regen blue / neutral / discharge orange.
 * Kept out of route-map.tsx so pages can use it without importing Leaflet on the server.
 */
export const BAND_COLORS: Record<MapSignal, [string, string, string]> = {
  speed: ["#2a7f9a", "#35c5d9", "#b3eef7"],
  temp: ["#8a97a8", "#f59e5b", "#f05d65"],
  power: ["#5795ff", "#8a97a8", "#f59e5b"],
};
