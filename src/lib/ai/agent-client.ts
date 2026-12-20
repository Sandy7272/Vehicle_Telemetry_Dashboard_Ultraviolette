import { fmtWindow } from "@/lib/format";
import { runTool, type ToolCall, type ToolContext, type ToolResult } from "@/lib/ai/tools";
import type { Scope } from "@/lib/ai/fallback";

/**
 * Browser half of the agent. The server only relays to the LLM, which only chooses tools.
 * The tools run here, on the loaded data, and their JSON results go back to the LLM.
 */

export type ChatMessage =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: {
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }[];
    }
  | { role: "tool"; tool_call_id: string; content: string };

/** The server has no LLM configured, or the gateway refused. Switch to deterministic mode. */
export class AgentUnavailableError extends Error {}

export const AGENT_ENDPOINT = "/api/agent";
const MAX_ROUNDS = 6;

interface TurnResult {
  content: string;
  toolCalls: ToolCall[];
}

/** One LLM round trip, streamed. Text deltas go to onText as they arrive. */
async function callAgent(
  messages: ChatMessage[],
  onText: (delta: string) => void,
  signal?: AbortSignal,
): Promise<TurnResult> {
  let res: Response;
  try {
    res = await fetch(AGENT_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages }),
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new AgentUnavailableError("The analysis server could not be reached.");
  }
  if (!res.ok || !res.body) {
    let message = `The analysis server answered HTTP ${res.status}.`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      // not JSON
    }
    throw new AgentUnavailableError(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  const calls = new Map<number, { id: string; name: string; args: string }>();

  const handle = (data: string) => {
    if (data === "[DONE]") return;
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    if (json["error"]) {
      const e = json["error"] as { message?: string };
      throw new AgentUnavailableError(e.message ?? "The language model returned an error.");
    }
    const choices = json["choices"] as { delta?: Record<string, unknown> }[] | undefined;
    const delta = choices?.[0]?.delta;
    if (!delta) return;
    const text = delta["content"];
    if (typeof text === "string" && text.length > 0) {
      content += text;
      onText(text);
    }
    const tcs = delta["tool_calls"] as
      | { index?: number; id?: string; function?: { name?: string; arguments?: string } }[]
      | undefined;
    for (const tc of tcs ?? []) {
      const idx = tc.index ?? 0;
      const prev = calls.get(idx) ?? { id: "", name: "", args: "" };
      calls.set(idx, {
        id: tc.id ?? prev.id,
        name: prev.name + (tc.function?.name ?? ""),
        args: prev.args + (tc.function?.arguments ?? ""),
      });
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const frame = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      for (const line of frame.split("\n")) {
        if (line.startsWith("data:")) handle(line.slice(5).trim());
      }
    }
  }
  for (const line of buffer.split("\n")) if (line.startsWith("data:")) handle(line.slice(5).trim());

  const toolCalls: ToolCall[] = [...calls.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([i, c]) => {
      let args: Record<string, unknown> = {};
      try {
        args = c.args.trim() ? (JSON.parse(c.args) as Record<string, unknown>) : {};
      } catch {
        args = { _unparsed: c.args };
      }
      return { id: c.id || `call_${i}`, name: c.name, args };
    });
  return { content, toolCalls };
}

export type AgentEvent =
  | { type: "tool_start"; call: ToolCall }
  | { type: "tool_done"; result: ToolResult }
  | { type: "text"; delta: string }
  | { type: "text_reset" };

export interface AgentRun {
  answer: string;
  results: ToolResult[];
  /** The conversation to send with the next question. */
  history: ChatMessage[];
}

export function scopeNote(ctx: ToolContext, scope: Scope): string {
  const ride = scope.rideId ? ctx.rides.find((r) => r.id === scope.rideId) : null;
  const rides = ride
    ? `${ride.label} (ride_id ${ride.id})`
    : `all rides (${ctx.rides.map((r) => r.id).join(", ")})`;
  const window = scope.window
    ? `${fmtWindow(scope.window.startS, scope.window.endS)} (start_s ${scope.window.startS}, end_s ${scope.window.endS})`
    : "whole ride(s)";
  return `[Scope selected in the UI: data source ${ctx.sourceName}; rides: ${rides}; window: ${window}. Use this scope unless the question names another.]`;
}

export async function runAgent(opts: {
  ctx: ToolContext;
  history: ChatMessage[];
  question: string;
  scope: Scope;
  onEvent: (e: AgentEvent) => void;
  signal?: AbortSignal;
}): Promise<AgentRun> {
  const { ctx, question, scope, onEvent, signal } = opts;
  const messages: ChatMessage[] = [
    ...opts.history,
    { role: "user", content: `${question}\n\n${scopeNote(ctx, scope)}` },
  ];
  const results: ToolResult[] = [];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const turn = await callAgent(messages, (delta) => onEvent({ type: "text", delta }), signal);
    if (turn.toolCalls.length === 0) {
      messages.push({ role: "assistant", content: turn.content });
      return { answer: turn.content.trim(), results, history: messages };
    }
    // Text written before a tool call is thinking aloud, not the answer.
    if (turn.content) onEvent({ type: "text_reset" });
    messages.push({
      role: "assistant",
      content: turn.content || null,
      tool_calls: turn.toolCalls.map((c) => ({
        id: c.id,
        type: "function" as const,
        function: { name: c.name, arguments: JSON.stringify(c.args) },
      })),
    });
    for (const c of turn.toolCalls) {
      onEvent({ type: "tool_start", call: c });
      // Yield so the "Running …" state paints before the (fast) tool runs.
      await new Promise((r) => setTimeout(r, 120));
      const result = runTool(ctx, c);
      results.push(result);
      onEvent({ type: "tool_done", result });
      messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(result.result) });
    }
  }
  const answer =
    "I stopped after several tool rounds without a final answer. Please narrow the question.";
  messages.push({ role: "assistant", content: answer });
  return { answer, results, history: messages };
}
