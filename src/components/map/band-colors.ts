import type { MapSignal } from "@/lib/geo";

/**
 * Route colour bands, low → high. Speed: one-hue blue ramp (darker = slower).
 * Temperature: heat ramp whose top band (above the demo limit) is the danger red.
 * Power: diverging, regen green / neutral grey / discharge red.
 * Kept out of route-map.tsx so pages can use it without importing Leaflet on the server.
 */
export const BAND_COLORS: Record<MapSignal, [string, string, string]> = {
  speed: ["#2A5A8C", "#4DA3FF", "#C7E3FF"],
  temp: ["#8C6A24", "#FFB020", "#FF3B3B"],
  power: ["#2FD27A", "#8A8A8F", "#E3001B"],
};
