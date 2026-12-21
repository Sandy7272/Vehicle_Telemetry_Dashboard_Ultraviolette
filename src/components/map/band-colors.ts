import type { MapSignal } from "@/lib/geo";

/**
 * Route colour bands, low → high. Speed: one-hue blue ramp (darker = slower).
 * Temperature: grey / orange, with the top band (above the demo limit) in the
 * critical status red, since that band is a state, not a magnitude.
 * Power: diverging, regen teal / neutral grey / discharge orange.
 * Kept out of route-map.tsx so pages can use it without importing Leaflet on the server.
 */
export const BAND_COLORS: Record<MapSignal, [string, string, string]> = {
  speed: ["#2370cd", "#519ced", "#b6d5f8"],
  temp: ["#7d8590", "#e76624", "#f04438"],
  power: ["#00a888", "#7d8590", "#e76624"],
};
