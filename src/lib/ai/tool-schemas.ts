/**
 * Tool definitions shared by the server (sent to the LLM) and the browser (which runs them).
 * Plain data only, so the server bundle does not pull in the analysis code.
 */
export const TOOL_NAMES = [
  "list_rides",
  "summarize_ride",
  "compare_rides",
  "aggregate",
  "get_events",
  "get_samples",
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export const SIGNAL_METRICS = [
  "speed_kmh",
  "motor_rpm",
  "battery_temp_c",
  "battery_voltage_v",
  "battery_current_a",
  "power_kw",
  "soc_pct",
] as const;

export const RIDE_METRICS = [
  "distance_km",
  "duration_s",
  "net_energy_kwh",
  "discharge_energy_kwh",
  "regen_energy_kwh",
  "energy_intensity_wh_km",
  "max_temp_c",
  "avg_speed_kmh",
  "max_speed_kmh",
  "delta_soc_pp",
] as const;

const windowProps = {
  start_s: {
    type: "number",
    description: "Window start, seconds of elapsed ride time. Omit for the whole ride.",
  },
  end_s: {
    type: "number",
    description: "Window end, seconds of elapsed ride time. Omit for the whole ride.",
  },
};

export interface ToolSchema {
  type: "function";
  name: ToolName;
  description: string;
  parameters: Record<string, unknown>;
}

export const TOOL_SCHEMAS: ToolSchema[] = [
  {
    type: "function",
    name: "list_rides",
    description: "List the loaded rides with their ids, names and durations.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    type: "function",
    name: "summarize_ride",
    description:
      "All ride metrics (distance, duration, net/discharge/regen energy, energy intensity, peak temperature and its time, mean and max speed, ΔSOC, event count) for one ride, optionally inside a time window.",
    parameters: {
      type: "object",
      properties: { ride_id: { type: "string" }, ...windowProps },
      required: ["ride_id"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "compare_rides",
    description: "Ride metrics of two rides side by side with the difference B minus A.",
    parameters: {
      type: "object",
      properties: {
        ride_a: { type: "string" },
        ride_b: { type: "string" },
        metrics: {
          type: "array",
          items: { type: "string", enum: [...RIDE_METRICS, "event_count"] },
          description: "Optional subset. Omit for all metrics.",
        },
      },
      required: ["ride_a", "ride_b"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "aggregate",
    description:
      "max, min, mean or sum of a signal (per sample) or of a ride metric, per ride, plus the extreme across rides and, for signals, the time it occurred.",
    parameters: {
      type: "object",
      properties: {
        metric: { type: "string", enum: [...SIGNAL_METRICS, ...RIDE_METRICS] },
        op: { type: "string", enum: ["max", "min", "mean", "sum"] },
        rides: {
          description: 'A list of ride ids, or the string "all".',
          anyOf: [
            { type: "string", enum: ["all"] },
            { type: "array", items: { type: "string" } },
          ],
        },
        ...windowProps,
      },
      required: ["metric", "op", "rides"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "get_events",
    description:
      "Events found by the rule-based detector, optionally filtered by ride, rule and time window.",
    parameters: {
      type: "object",
      properties: {
        ride_id: { type: "string" },
        rule: { type: "string", enum: ["TEMP_HIGH", "SOC_JUMP", "GAP"] },
        ...windowProps,
      },
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "get_samples",
    description: "A small slice of raw samples (row count is capped) for one ride and window.",
    parameters: {
      type: "object",
      properties: {
        ride_id: { type: "string" },
        start_s: { type: "number" },
        end_s: { type: "number" },
        fields: { type: "array", items: { type: "string", enum: [...SIGNAL_METRICS] } },
      },
      required: ["ride_id", "start_s", "end_s"],
      additionalProperties: false,
    },
  },
];

export const AGENT_SYSTEM_PROMPT = `You are the analysis assistant of MOTOR LAB, an engineering tool for recorded electric-motorcycle ride telemetry. The data is SYNTHETIC demo data.

Rules:
- Answer only from tool results. Never compute, estimate or invent a number yourself; quote numbers exactly as the tools return them (prefer the *_display strings). If you need a number, call a tool.
- Always state which ride(s), which time window and which data source the answer covers.
- If the loaded dataset cannot answer the question, say so plainly.
- Describe observed values and co-occurrences only. Never state or guess causes.
- If the scope is ambiguous (which ride? which window?), ask one short clarifying question instead of guessing.
- Times are elapsed ride time in mm:ss. Power is signed: positive = discharge, negative = regen.
- Keep answers short: 1–4 sentences, plain text, no markdown tables.`;
