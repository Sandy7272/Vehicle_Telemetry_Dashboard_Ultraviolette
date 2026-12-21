import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowUp, Copy, CornerDownLeft, LineChart, Loader2, Siren } from "lucide-react";
import { toast } from "sonner";
import { CallState, EvidencePanel, ResultView } from "@/components/ai/evidence";
import { DataGate, PageHeader } from "@/components/common/ui-kit";
import { AI_INPUT_ID } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  AGENT_ENDPOINT,
  AgentUnavailableError,
  runAgent,
  type ChatMessage,
} from "@/lib/ai/agent-client";
import { planDeterministic, SUPPORTED_QUESTIONS, type Scope } from "@/lib/ai/fallback";
import { checkGrounding, type GroundingReport } from "@/lib/ai/grounding";
import { runTool, sourceLine, type ToolContext, type ToolResult } from "@/lib/ai/tools";
import { fmtWindow } from "@/lib/format";
import type { TimeWindow } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { useTelemetry } from "@/store/telemetry";

interface AiSearch {
  q?: string;
  ride?: string;
  from?: number;
  to?: number;
}

export const Route = createFileRoute("/ai")({
  validateSearch: (s: Record<string, unknown>): AiSearch => {
    const out: AiSearch = {};
    if (typeof s["q"] === "string" && s["q"].length <= 500) out.q = s["q"];
    if (typeof s["ride"] === "string") out.ride = s["ride"];
    const from = Number(s["from"]);
    const to = Number(s["to"]);
    if (s["from"] !== undefined && Number.isFinite(from)) out.from = from;
    if (s["to"] !== undefined && Number.isFinite(to)) out.to = to;
    return out;
  },
  head: () => ({ meta: [{ title: "AI analysis · Motor Lab · Telemetry Explorer" }] }),
  component: () => (
    <DataGate>
      <AiPage />
    </DataGate>
  ),
});

type Mode = "checking" | "agent" | "deterministic";

interface Turn {
  id: string;
  question: string;
  scopeText: string;
  status: "running" | "done" | "error";
  mode: "agent" | "deterministic";
  answer: string;
  calls: CallState[];
  source: string;
  grounding: GroundingReport | null;
}

let turnSeq = 0;

function useAgentMode(): [Mode, (m: Mode) => void, boolean] {
  const [mode, setMode] = useState<Mode>("checking");
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch(AGENT_ENDPOINT)
      .then((r) => (r.ok ? (r.json() as Promise<{ available?: boolean }>) : { available: false }))
      .then((j) => {
        if (!alive) return;
        setAvailable(!!j.available);
        setMode(j.available ? "agent" : "deterministic");
      })
      .catch(() => alive && setMode("deterministic"));
    return () => {
      alive = false;
    };
  }, []);
  return [mode, setMode, available];
}

function AiPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const rides = useTelemetry((s) => s.rides);
  const eventsByRide = useTelemetry((s) => s.eventsByRide);
  const sourceName = useTelemetry((s) => s.sourceName);
  const applyView = useTelemetry((s) => s.applyView);
  const ctx = useMemo<ToolContext>(
    () => ({ rides, eventsByRide, sourceName }),
    [rides, eventsByRide, sourceName],
  );

  const [mode, setMode, agentAvailable] = useAgentMode();
  const [scopeRide, setScopeRide] = useState<string>(() =>
    search.ride && rides.some((r) => r.id === search.ride) ? search.ride : "all",
  );
  const [scopeWindow, setScopeWindow] = useState<TimeWindow | null>(() =>
    search.from !== undefined && search.to !== undefined && search.to > search.from
      ? { startS: search.from, endS: search.to }
      : null,
  );
  const [turns, setTurns] = useState<Turn[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [input, setInput] = useState(search.q ?? "");
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const busy = turns.some((t) => t.status === "running");
  const autoSent = useRef(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const scope: Scope = { rideId: scopeRide === "all" ? null : scopeRide, window: scopeWindow };
  const scopeText = `${scope.rideId ? (rides.find((r) => r.id === scope.rideId)?.label ?? scope.rideId) : "All rides"} · ${
    scope.window ? fmtWindow(scope.window.startS, scope.window.endS) : "whole ride(s)"
  }`;

  const patch = useCallback((id: string, fn: (t: Turn) => Turn) => {
    setTurns((all) => all.map((t) => (t.id === id ? fn(t) : t)));
  }, []);

  const finish = useCallback(
    (id: string, question: string, answer: string, results: ToolResult[]) => {
      patch(id, (t) => ({
        ...t,
        status: "done",
        answer,
        source: sourceLine(ctx, results),
        grounding:
          results.length > 0 ? checkGrounding(answer, results, `${question} ${scopeText}`) : null,
      }));
    },
    [ctx, patch, scopeText],
  );

  const runDeterministic = useCallback(
    (id: string, question: string) => {
      const plan = planDeterministic(ctx, question, scope);
      if (plan.kind === "unsupported") {
        finish(id, question, plan.message, []);
        return;
      }
      const results: ToolResult[] = [];
      patch(id, (t) => ({
        ...t,
        mode: "deterministic",
        calls: plan.calls.map((call) => ({ call, result: null })),
      }));
      for (const call of plan.calls) {
        const r = runTool(ctx, call);
        results.push(r);
        patch(id, (t) => ({
          ...t,
          calls: t.calls.map((c) => (c.call.id === call.id ? { ...c, result: r } : c)),
        }));
      }
      finish(id, question, plan.compose(results), results);
    },
    // scope is rebuilt each render from primitive state
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ctx, finish, patch, scopeRide, scopeWindow],
  );

  const ask = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (!question || busy || mode === "checking") return;
      const id = `t${++turnSeq}`;
      setTurns((all) => [
        ...all,
        {
          id,
          question,
          scopeText,
          status: "running",
          mode: mode === "agent" ? "agent" : "deterministic",
          answer: "",
          calls: [],
          source: "",
          grounding: null,
        },
      ]);
      setSelected(id);
      setInput("");
      if (mode !== "agent") {
        setTimeout(() => runDeterministic(id, question), 150);
        return;
      }
      try {
        const run = await runAgent({
          ctx,
          history,
          question,
          scope,
          onEvent: (e) => {
            if (e.type === "text") patch(id, (t) => ({ ...t, answer: t.answer + e.delta }));
            else if (e.type === "text_reset") patch(id, (t) => ({ ...t, answer: "" }));
            else if (e.type === "tool_start")
              patch(id, (t) => ({ ...t, calls: [...t.calls, { call: e.call, result: null }] }));
            else
              patch(id, (t) => ({
                ...t,
                calls: t.calls.map((c) =>
                  c.call.id === e.result.callId ? { ...c, result: e.result } : c,
                ),
              }));
          },
        });
        setHistory(run.history.slice(-30));
        finish(id, question, run.answer, run.results);
      } catch (err) {
        if (err instanceof AgentUnavailableError) {
          setMode("deterministic");
          toast.warning("No AI connected. Switched to deterministic query mode.", {
            description: err.message,
          });
          patch(id, (t) => ({ ...t, mode: "deterministic", calls: [], answer: "" }));
          runDeterministic(id, question);
        } else {
          patch(id, (t) => ({
            ...t,
            status: "error",
            answer: err instanceof Error ? err.message : String(err),
          }));
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      busy,
      mode,
      ctx,
      history,
      scopeRide,
      scopeWindow,
      scopeText,
      finish,
      patch,
      runDeterministic,
      setMode,
    ],
  );

  // "Ask AI about this event" arrives with ?q=…: send it once the mode is known.
  useEffect(() => {
    if (autoSent.current || mode === "checking" || !search.q) return;
    autoSent.current = true;
    void ask(search.q);
  }, [mode, search.q, ask]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  // The composer starts as one line and grows with its content, up to about six lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  const current = turns.find((t) => t.id === selected) ?? turns[turns.length - 1] ?? null;

  const openInChart = (t: Turn) => {
    const first = t.calls.find((c) => c.result?.ok && c.result.scope.length > 0)?.result?.scope[0];
    const rideId = first?.rideId ?? scope.rideId ?? rides[0]?.id;
    if (!rideId) return;
    const ride = rides.find((r) => r.id === rideId);
    const end = ride?.samples[ride.samples.length - 1]?.t ?? 0;
    const w =
      first?.window && !(first.window.startS <= 0 && first.window.endS >= end)
        ? first.window
        : null;
    applyView({ rideId, window: w, hidden: [] });
    void navigate({ to: "/" });
  };
  const eventOf = (t: Turn): string | null => {
    for (const c of t.calls) {
      const r = c.result?.result as { events?: { id: string }[] } | undefined;
      if (r?.events?.[0]) return r.events[0].id;
    }
    return null;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="AI analysis"
        sub="Answers come from deterministic functions run on the loaded data. The language model only chooses which function to call."
        actions={
          <div className="flex items-center gap-4">
            <AgentStatus mode={mode} available={agentAvailable} />
            <label
              className={cn(
                "flex items-center gap-2 text-[12px] text-muted-foreground",
                !agentAvailable && "opacity-60",
              )}
              title={agentAvailable ? undefined : "No AI agent is configured on the server"}
            >
              <Switch
                checked={mode === "deterministic"}
                onCheckedChange={(on) => setMode(on ? "deterministic" : "agent")}
                disabled={busy || !agentAvailable}
                aria-label="Use deterministic query mode"
              />
              Deterministic mode
            </label>
          </div>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section
          className="flex h-[640px] min-h-[520px] flex-col rounded-md border border-border bg-surface xl:h-[calc(100vh-196px)]"
          aria-label="Conversation"
        >
          <header className="flex min-h-10 flex-wrap items-center gap-2 border-b border-grid px-4 py-2">
            <h2 className="font-wordmark mr-auto text-[10px] leading-4 text-foreground">
              Conversation
            </h2>
            <span className="text-[12px] text-muted-foreground">Scope</span>
            <Select value={scopeRide} onValueChange={setScopeRide}>
              <SelectTrigger className="h-7 w-[128px] text-[12px]" aria-label="Ride scope">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All rides</SelectItem>
                {rides.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={scopeWindow ? "custom" : "whole"}
              onValueChange={(v) =>
                setScopeWindow(
                  v === "first5" ? { startS: 0, endS: 300 } : v === "whole" ? null : scopeWindow,
                )
              }
            >
              <SelectTrigger className="h-7 w-[150px] text-[12px]" aria-label="Time window scope">
                <SelectValue>
                  {scopeWindow ? (
                    <span className="num">{fmtWindow(scopeWindow.startS, scopeWindow.endS)}</span>
                  ) : (
                    "Whole ride(s)"
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="whole">Whole ride(s)</SelectItem>
                <SelectItem value="first5">First 5 min (00:00–05:00)</SelectItem>
                {scopeWindow && (
                  <SelectItem value="custom">
                    {fmtWindow(scopeWindow.startS, scopeWindow.endS)}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </header>

          <div
            ref={listRef}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
            aria-live="polite"
          >
            {turns.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center">
                <div className="w-full max-w-[460px]">
                  <p className="text-[13px] text-foreground">
                    Ask about rides, events, energy or temperature.
                  </p>
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    Every number in an answer is computed by a tool call that you can inspect in the
                    evidence panel.
                  </p>
                  <p className="mb-1.5 mt-5 text-[12px] text-dim">Suggested questions</p>
                  <ul className="space-y-1">
                    {SUPPORTED_QUESTIONS.map((q) => (
                      <li key={q}>
                        <button
                          type="button"
                          disabled={busy || mode === "checking"}
                          onClick={() => void ask(q)}
                          className="group flex h-9 w-full items-center gap-3 rounded-md border border-border px-3 text-left text-[13px] text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-50"
                        >
                          <span className="min-w-0 flex-1 truncate">{q}</span>
                          <CornerDownLeft
                            className="h-3.5 w-3.5 shrink-0 text-dim opacity-0 transition-opacity group-hover:opacity-100"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {turns.map((t) => (
                  <div key={t.id} className="space-y-2">
                    <div className="flex flex-col items-end">
                      <p className="max-w-[80%] rounded-md bg-surface-2 px-3 py-2 text-[13px] text-foreground">
                        {t.question}
                      </p>
                      <span className="num mt-1 text-[11px] text-dim">{t.scopeText}</span>
                    </div>
                    <div
                      className={cn(
                        "-mx-2 cursor-pointer rounded-md px-2 py-2 transition-colors",
                        current?.id === t.id ? "bg-surface-2/50" : "hover:bg-surface-2/30",
                      )}
                      onClick={() => setSelected(t.id)}
                      role="button"
                      tabIndex={0}
                      aria-pressed={current?.id === t.id}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelected(t.id);
                        }
                      }}
                      aria-label="Show the evidence for this answer"
                    >
                      <div className="flex items-center gap-2 text-[12px]">
                        <span className="font-medium text-muted-foreground">Assistant</span>
                        <span className="text-dim">
                          {t.mode === "agent" ? "Agent · tool calling" : "Deterministic"}
                        </span>
                        {current?.id === t.id && t.calls.length > 0 && (
                          <span className="ml-auto text-[11px] text-dim">Evidence shown →</span>
                        )}
                      </div>
                      {t.status === "running" && t.answer === "" ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          {t.calls.length === 0
                            ? t.mode === "agent"
                              ? "Choosing tools…"
                              : "Matching the question…"
                            : t.calls.map((c) => (
                                <span
                                  key={c.call.id}
                                  className="num rounded bg-surface-2 px-1.5 py-0.5 text-[11px]"
                                >
                                  {c.result ? "✓" : "Running"} {c.call.name}
                                  {c.result ? "" : "…"}
                                </span>
                              ))}
                        </div>
                      ) : t.status === "error" ? (
                        <p className="mt-1.5 flex items-start gap-2 text-[13px] text-foreground">
                          <span
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-danger"
                            aria-hidden="true"
                          />
                          <span>
                            <span className="sr-only">Error: </span>
                            {t.answer}
                          </span>
                        </p>
                      ) : (
                        <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">
                          {t.answer}
                          {t.status === "running" && (
                            <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-muted-foreground align-middle" />
                          )}
                        </p>
                      )}
                      {t.status === "done" &&
                        t.calls.some((c) => c.result?.ok && c.result.display.kind !== "none") && (
                          <div className="mt-3 rounded-md bg-background/60 px-3 py-2.5">
                            <ResultView
                              display={
                                t.calls.find(
                                  (c) => c.result?.ok && c.result.display.kind !== "none",
                                )!.result!.display
                              }
                              compact
                            />
                          </div>
                        )}
                      {t.status === "done" && (
                        <div className="mt-2 space-y-1">
                          {t.source && (
                            <div className="num text-[11px] text-dim">
                              Source: {t.source.replaceAll(" / ", " · ")}
                            </div>
                          )}
                          {t.grounding && <GroundingNote g={t.grounding} />}
                          <div
                            className="-ml-2 flex flex-wrap gap-0.5 pt-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-[12px]"
                              onClick={() => openInChart(t)}
                              disabled={t.calls.length === 0}
                            >
                              <LineChart /> Open in chart
                            </Button>
                            {eventOf(t) && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 text-[12px]"
                                onClick={() =>
                                  void navigate({
                                    to: "/events/$eventId",
                                    params: { eventId: eventOf(t)! },
                                  })
                                }
                              >
                                <Siren /> Open event
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-[12px]"
                              onClick={async () => {
                                const text = `${t.question}\n\n${t.answer}\n\nSource: ${t.source}\nTool calls:\n${t.calls
                                  .map((c) => `- ${c.call.name}(${JSON.stringify(c.call.args)})`)
                                  .join("\n")}`;
                                try {
                                  await navigator.clipboard.writeText(text);
                                  toast.success("Analysis copied.");
                                } catch {
                                  toast.error("The clipboard is not available.");
                                }
                              }}
                            >
                              <Copy /> Copy
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-grid px-4 py-3">
            <form
              className="relative"
              onSubmit={(e) => {
                e.preventDefault();
                void ask(input);
              }}
            >
              <Textarea
                ref={inputRef}
                id={AI_INPUT_ID}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
                placeholder="Ask about the loaded rides…"
                className="min-h-9 resize-none border-0 bg-surface-2 py-2 pl-3 pr-11 leading-5"
                rows={1}
                maxLength={500}
                aria-label="Question"
              />
              <Button
                type="submit"
                variant="secondary"
                size="icon-sm"
                className="absolute bottom-1 right-1 bg-accent hover:bg-border-strong disabled:bg-transparent"
                disabled={busy || !input.trim() || mode === "checking"}
                aria-label="Send"
              >
                {busy ? <Loader2 className="animate-spin" /> : <ArrowUp />}
              </Button>
            </form>
            <div className="mt-1.5 flex justify-between text-[11px] text-dim">
              <span>Enter to send · Shift+Enter for a new line</span>
              <span className="hidden sm:inline">
                Press <kbd className="num rounded bg-surface-2 px-1 text-muted-foreground">/</kbd>{" "}
                to focus
              </span>
            </div>
          </div>
        </section>

        <section
          className="flex min-h-[320px] flex-col rounded-md border border-border bg-surface xl:sticky xl:top-[72px] xl:h-[calc(100vh-196px)] xl:min-h-[520px]"
          aria-label="Evidence"
        >
          <header className="flex min-h-10 items-center justify-between gap-2 border-b border-grid px-4 py-2">
            <h2 className="font-wordmark text-[10px] leading-4 text-foreground">Evidence</h2>
            {current && (
              <span className="num text-[12px] text-dim">
                {current.calls.length} tool call{current.calls.length === 1 ? "" : "s"}
              </span>
            )}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {current ? (
              <>
                <p className="mb-3 text-[12px] text-muted-foreground">
                  For <span className="text-foreground">“{current.question}”</span>
                </p>
                <EvidencePanel calls={current.calls} />
              </>
            ) : (
              <EvidenceEmpty />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function AgentStatus({ mode, available }: { mode: Mode; available: boolean }) {
  if (mode === "checking") {
    return (
      <span className="inline-flex items-center gap-2 text-[12px] text-muted-foreground">
        <span className="h-2 w-2 animate-pulse rounded-full bg-dim" aria-hidden="true" />
        Checking agent…
      </span>
    );
  }
  return available ? (
    <span className="inline-flex items-center gap-2 text-[12px] text-muted-foreground">
      <span className="h-2 w-2 rounded-full bg-ok" aria-hidden="true" />
      Agent connected
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-2 text-[12px] text-muted-foreground"
      title="Questions are matched to fixed query patterns instead"
    >
      <span className="h-2 w-2 rounded-full bg-warn" aria-hidden="true" />
      No agent connected
    </span>
  );
}

/** What the evidence panel will hold, with a faint example of a tool call card. */
function EvidenceEmpty() {
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted-foreground">
        Each answer is built from tool calls. They appear here with their inputs, the result they
        returned and the raw JSON, so every number can be checked.
      </p>
      <div aria-hidden="true" className="space-y-2 opacity-50">
        {[0.62, 0.48].map((w, i) => (
          <div key={i} className="rounded-md bg-background/70">
            <div className="flex items-center gap-2 border-b border-grid px-3 py-2">
              <span className="num text-[11px] text-dim">{String(i + 1).padStart(2, "0")}</span>
              <span className="h-2 rounded-full bg-surface-2" style={{ width: `${w * 100}%` }} />
              <span className="ml-auto h-2 w-2 rounded-full bg-surface-2" />
            </div>
            <div className="space-y-2 px-3 py-2.5">
              {[0.8, 0.55, 0.35].map((b) => (
                <div key={b} className="flex items-center gap-2">
                  <span className="h-2 w-12 rounded-full bg-surface-2" />
                  <span className="h-2 rounded-full bg-surface-2" style={{ width: `${b * 60}%` }} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function GroundingNote({ g }: { g: GroundingReport }) {
  if (g.checked === 0) return null;
  return g.untraced.length === 0 ? (
    <div className="flex items-center gap-1.5 text-[11px] text-dim">
      <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
      All {g.checked} numbers trace back to tool results.
    </div>
  ) : (
    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden="true" />
      Not found in any tool result: {g.untraced.join(", ")}. Treat with care.
    </div>
  );
}
