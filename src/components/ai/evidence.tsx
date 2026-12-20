import { Loader2 } from "lucide-react";
import { formatCall, type ToolCall, type ToolDisplay, type ToolResult } from "@/lib/ai/tools";
import { cn } from "@/lib/utils";

/** A tool result drawn as a mini bar chart or a small table. */
export function ResultView({
  display,
  compact = false,
}: {
  display: ToolDisplay;
  compact?: boolean;
}) {
  if (display.kind === "none") return null;
  if (display.kind === "bars") {
    const max = Math.max(1e-9, ...display.items.map((i) => Math.abs(i.value)));
    return (
      <ul className="space-y-1.5" aria-label="Result per ride">
        {display.items.map((item) => (
          <li
            key={item.label}
            className="grid grid-cols-[minmax(0,110px)_1fr_auto] items-center gap-2 text-[12px]"
          >
            <span
              className={cn(
                "truncate",
                item.highlight ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {item.label}
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${Math.max(2, (Math.abs(item.value) / max) * 100)}%`,
                  background: item.highlight ? "var(--foreground)" : "var(--text-dim)",
                }}
              />
            </span>
            <span
              className={cn("num", item.highlight ? "text-foreground" : "text-muted-foreground")}
            >
              {item.display}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  const rows = compact ? display.rows.slice(0, 8) : display.rows;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="border-b border-grid text-left text-dim">
              {display.columns.map((c) => (
                <th key={c} className="py-1 pr-3 font-normal">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="num">
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-grid last:border-0">
                {r.map((cell, j) => (
                  <td
                    key={j}
                    className={cn(
                      "py-1 pr-3",
                      j === 0 ? "font-sans text-muted-foreground" : "text-foreground",
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(display.note || rows.length < display.rows.length) && (
        <p className="mt-1.5 text-[11px] text-dim">
          {display.note ??
            `${rows.length} of ${display.rows.length} rows shown; see the evidence panel.`}
        </p>
      )}
    </div>
  );
}

export interface CallState {
  call: ToolCall;
  result: ToolResult | null;
}

export function EvidencePanel({ calls }: { calls: readonly CallState[] }) {
  const ok = calls.filter((c) => c.result?.ok).length;
  return (
    <div className="space-y-3">
      {calls.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">This answer used no tool calls.</p>
      ) : (
        calls.map(({ call, result }, i) => (
          <div key={call.id} className="rounded-md bg-background/70">
            <div className="flex items-start gap-2 border-b border-grid px-3 py-2">
              <span className="num mt-px text-[11px] text-dim">
                {String(i + 1).padStart(2, "0")}
              </span>
              <code className="num min-w-0 flex-1 break-words text-[12px] text-foreground">
                {formatCall(call)}
              </code>
              {result === null ? (
                <Loader2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground"
                  aria-label="Running"
                />
              ) : (
                <span
                  className="mt-1 inline-flex shrink-0 items-center gap-1.5 text-[11px] text-dim"
                  role="img"
                  aria-label={result.ok ? "Succeeded" : "Failed"}
                >
                  <span
                    className={cn("h-2 w-2 rounded-full", result.ok ? "bg-ok" : "bg-danger")}
                    aria-hidden="true"
                  />
                </span>
              )}
            </div>
            <div className="space-y-2 px-3 py-2">
              {result === null ? (
                <p className="text-[12px] text-muted-foreground">Running {call.name}…</p>
              ) : result.ok ? (
                <ResultView display={result.display} />
              ) : (
                <p className="text-[12px] text-foreground">
                  <span className="text-muted-foreground">Failed: </span>
                  {result.error}
                </p>
              )}
              {result && (
                <details className="text-[11px]">
                  <summary className="cursor-pointer text-dim hover:text-muted-foreground">
                    Raw JSON sent back to the model
                  </summary>
                  <pre className="num mt-1.5 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded bg-surface p-2 text-[11px] leading-4 text-muted-foreground">
                    {JSON.stringify(result.result, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          </div>
        ))
      )}
      <p className="pt-1 text-[12px] text-dim">
        <span className="num text-muted-foreground">{ok}</span> successful tool call
        {ok === 1 ? "" : "s"}. Results come from deterministic data functions, not from the model.
      </p>
    </div>
  );
}
