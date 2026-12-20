import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Copy,
  LineChart,
  Loader2,
  Siren,
} from "lucide-react";
import { toast } from "sonner";
import { CallState, EvidencePanel, ResultView } from "@/components/ai/evidence";
import { DataGate, PageHeader, Panel } from "@/components/common/ui-kit";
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
    <div className="space-y-6">
      <PageHeader
        white="Ask"
        red="The data"
        sub="Answers come from deterministic analysis functions run on the loaded data. The language model only chooses which function to call."
        actions={
          <div className="flex items-center gap-3">
            <ModeBadge mode={mode} />
            {agentAvailable && (
              <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
                <Switch
                  checked={mode === "deterministic"}
                  onCheckedChange={(on) => setMode(on ? "deterministic" : "agent")}
                  disabled={busy}
                  aria-label="Use deterministic query mode"
                />
                Deterministic mode
              </label>
            )}
          </div>
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Panel title="Conversation" bodyClassName="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
            <span className="font-display-caps text-[9px] text-dim">Scope</span>
            <span className="num border border-border px-2 py-1 text-[11px] text-muted-foreground">
              {sourceName}
            </span>
            <Select value={scopeRide} onValueChange={setScopeRide}>
              <SelectTrigger
                className="h-8 w-[180px] rounded-sm text-[12px]"
                aria-label="Ride scope"
              >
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
              <SelectTrigger
                className="h-8 w-[180px] rounded-sm text-[12px]"
                aria-label="Time window scope"
              >
                <SelectValue>
                  {scopeWindow ? fmtWindow(scopeWindow.startS, scopeWindow.endS) : "Whole ride(s)"}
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
          </div>

          <div
            ref={listRef}
            className="max-h-[560px] min-h-[320px] space-y-5 overflow-y-auto px-4 py-5"
            aria-live="polite"
          >
            {turns.length === 0 && (
              <div className="py-6 text-center">
                <p className="text-[13px] text-muted-foreground">
                  Ask about rides, events, energy or temperature.
                </p>
                <p className="mt-1 text-[11px] text-dim">
                  Press <kbd className="num border border-border px-1">/</kbd> anywhere to jump
                  here.
                </p>
              </div>
            )}
            {turns.map((t) => (
              <div key={t.id} className="space-y-2">
                <div className="flex justify-end">
                  <div className="max-w-[80%] border border-border bg-surface-2 px-3 py-2">
                    <div className="font-display-caps text-[8px] text-dim">
                      Engineer · {t.scopeText}
                    </div>
                    <p className="mt-1 text-[13px] text-foreground">{t.question}</p>
                  </div>
                </div>
                <div
                  className={cn(
                    "cursor-pointer border bg-background px-4 py-3 transition-colors",
                    current?.id === t.id
                      ? "corner-tick border-primary/60"
                      : "border-border hover:border-muted-foreground/40",
                  )}
                  onClick={() => setSelected(t.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected(t.id);
                    }
                  }}
                  aria-label="Show the evidence for this answer"
                >
                  <div className="font-display-caps text-[9px] text-primary">
                    Assistant / {t.mode === "agent" ? "Computed answer" : "Deterministic answer"}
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
                              className="num border border-border px-1.5 py-0.5 text-[11px]"
                            >
                              {c.result ? "✓" : "Running"} {c.call.name}
                              {c.result ? "" : "…"}
                            </span>
                          ))}
                    </div>
                  ) : (
                    <p
                      className={cn(
                        "mt-2 whitespace-pre-wrap text-[14px] leading-relaxed",
                        t.status === "error" ? "text-danger" : "text-foreground",
                      )}
                    >
                      {t.answer}
                      {t.status === "running" && (
                        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-primary align-middle" />
                      )}
                    </p>
                  )}
                  {t.status === "done" &&
                    t.calls.some((c) => c.result?.ok && c.result.display.kind !== "none") && (
                      <div className="mt-3 border-t border-border pt-3">
                        <ResultView
                          display={
                            t.calls.find((c) => c.result?.ok && c.result.display.kind !== "none")!
                              .result!.display
                          }
                          compact
                        />
                      </div>
                    )}
                  {t.status === "done" && (
                    <div className="mt-3 space-y-2 border-t border-border pt-2">
                      {t.source && (
                        <div className="num text-[11px] text-muted-foreground">
                          Source: {t.source}
                        </div>
                      )}
                      {t.grounding && <GroundingBadge g={t.grounding} />}
                      <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openInChart(t)}
                          disabled={t.calls.length === 0}
                        >
                          <LineChart /> Open in chart
                        </Button>
                        {eventOf(t) && (
                          <Button
                            variant="ghost"
                            size="sm"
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
                          <Copy /> Copy analysis
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-border px-4 py-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {SUPPORTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy || mode === "checking"}
                  onClick={() => void ask(q)}
                  className="border border-border px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:border-foreground hover:text-foreground disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void ask(input);
              }}
            >
              <Textarea
                id={AI_INPUT_ID}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
                placeholder="Ask about the loaded rides…  (Enter to send, Shift+Enter for a new line)"
                className="min-h-[44px] flex-1 resize-none rounded-sm text-[13px]"
                rows={1}
                maxLength={500}
                aria-label="Question"
              />
              <Button
                type="submit"
                disabled={busy || !input.trim() || mode === "checking"}
                aria-label="Send"
              >
                {busy ? <Loader2 className="animate-spin" /> : <ArrowUp />} Ask
              </Button>
            </form>
          </div>
        </Panel>

        <div className="xl:sticky xl:top-[92px]">
          <Panel title="Evidence & tool results" active={!!current}>
            {current ? (
              <>
                <p className="mb-3 text-[12px] text-muted-foreground">
                  For: <span className="text-foreground">{current.question}</span>
                </p>
                <EvidencePanel calls={current.calls} />
              </>
            ) : (
              <p className="text-[13px] text-muted-foreground">
                Each tool call behind an answer appears here with its inputs and results.
              </p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function ModeBadge({ mode }: { mode: Mode }) {
  if (mode === "checking") {
    return (
      <span className="inline-flex items-center gap-1.5 border border-border px-2 py-1 text-[11px] text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Checking for an AI
        connection…
      </span>
    );
  }
  if (mode === "agent") {
    return (
      <span className="inline-flex items-center gap-1.5 border border-ok/50 px-2 py-1 font-display-caps text-[9px] text-ok">
        <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" /> Agent connected ·
        tool calling
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 border border-warn/60 bg-warn/10 px-2 py-1 font-display-caps text-[9px] text-warn">
      <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Deterministic query mode (no AI
      connected)
    </span>
  );
}

function GroundingBadge({ g }: { g: GroundingReport }) {
  if (g.checked === 0) return null;
  return g.untraced.length === 0 ? (
    <div className="inline-flex items-center gap-1.5 text-[11px] text-ok">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> All {g.checked} numbers in this answer
      trace back to tool results.
    </div>
  ) : (
    <div className="inline-flex items-center gap-1.5 text-[11px] text-warn">
      <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Not found in any tool result:{" "}
      {g.untraced.join(", ")}. Treat with care.
    </div>
  );
}
