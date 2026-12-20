import { CheckCircle2, Loader2, XCircle } from "lucide-react";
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
            className="grid grid-cols-[minmax(0,110px)_1fr_auto] items-center gap-2 text-[11px]"
          >
            <span
              className={cn(
                "truncate",
                item.highlight ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {item.label}
            </span>
            <span className="h-2 bg-surface-2" aria-hidden="true">
              <span
                className="block h-full"
                style={{
                  width: `${Math.max(2, (Math.abs(item.value) / max) * 100)}%`,
                  background: item.highlight ? "var(--primary)" : "var(--muted-foreground)",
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
        <table className="w-full text-[11px]">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              {display.columns.map((c) => (
                <th key={c} className="py-1 pr-3 font-normal">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="num">
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-border/50">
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
        <p className="mt-1 text-[10px] text-dim">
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
          <div key={call.id} className="border border-border bg-background">
            <div className="flex items-start gap-2 border-b border-border px-3 py-2">
              <span className="num mt-px text-[10px] text-dim">
                {String(i + 1).padStart(2, "0")}
              </span>
              <code className="num min-w-0 flex-1 break-words text-[11px] text-foreground">
                {formatCall(call)}
              </code>
              {result === null ? (
                <Loader2
                  className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground"
                  aria-label="Running"
                />
              ) : result.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" aria-label="Succeeded" />
              ) : (
                <XCircle className="h-3.5 w-3.5 shrink-0 text-danger" aria-label="Failed" />
              )}
            </div>
            <div className="space-y-2 px-3 py-2">
              {result === null ? (
                <p className="text-[12px] text-muted-foreground">Running {call.name}…</p>
              ) : result.ok ? (
                <ResultView display={result.display} />
              ) : (
                <p className="text-[12px] text-danger">{result.error}</p>
              )}
              {result && (
                <details className="text-[11px]">
                  <summary className="cursor-pointer text-dim hover:text-muted-foreground">
                    Raw JSON sent back to the model
                  </summary>
                  <pre className="num mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all bg-surface-2 p-2 text-[10px] text-muted-foreground">
                    {JSON.stringify(result.result, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          </div>
        ))
      )}
      <p className="border-t border-border pt-3 text-[11px] text-muted-foreground">
        <span className="num text-foreground">{ok}</span> successful tool call{ok === 1 ? "" : "s"}{" "}
        · Results from deterministic data functions, not generated numbers.
      </p>
    </div>
  );
}
