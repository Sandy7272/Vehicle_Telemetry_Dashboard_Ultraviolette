import { Check, Loader2, TriangleAlert } from "lucide-react";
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
            className="grid grid-cols-[minmax(0,120px)_1fr_auto] items-center gap-3 text-[13px]"
          >
            <span
              className={cn(
                "truncate",
                item.highlight ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {item.label}
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${Math.max(2, (Math.abs(item.value) / max) * 100)}%`,
                  background: item.highlight ? "var(--primary)" : "var(--text-dim)",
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
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-[12px] text-dim">
              {display.columns.map((c) => (
                <th key={c} scope="col" className="py-1.5 pr-3 font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="num">
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-border/60 last:border-0">
                {r.map((cell, j) => (
                  <td
                    key={j}
                    className={cn(
                      "py-1.5 pr-3",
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
        <p className="mt-2 text-[12px] text-dim">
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
          <div key={call.id} className="rounded-lg border border-border bg-background/40">
            <div className="flex items-start gap-2.5 border-b border-border px-3 py-2.5">
              <span className="num mt-px text-[12px] text-dim">
                {String(i + 1).padStart(2, "0")}
              </span>
              <code className="num min-w-0 flex-1 break-words text-[12.5px] leading-5 text-foreground">
                {formatCall(call)}
              </code>
              {result === null ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Running
                </span>
              ) : result.ok ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-ok">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> OK
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-danger">
                  <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" /> Failed
                </span>
              )}
            </div>
            <div className="space-y-2.5 px-3 py-2.5">
              {result === null ? (
                <p className="text-[13px] text-muted-foreground">Running {call.name}…</p>
              ) : result.ok ? (
                <ResultView display={result.display} />
              ) : (
                <p className="text-[13px] text-foreground">{result.error}</p>
              )}
              {result && (
                <details className="text-[12px]">
                  <summary className="cursor-pointer text-dim transition-colors hover:text-muted-foreground">
                    Raw JSON returned by the function
                  </summary>
                  <pre className="num mt-1.5 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-surface p-2.5 text-[11.5px] leading-4 text-muted-foreground">
                    {JSON.stringify(result.result, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          </div>
        ))
      )}
      <p className="pt-1 text-[12px] leading-5 text-dim">
        <span className="num text-muted-foreground">{ok}</span> successful tool call
        {ok === 1 ? "" : "s"}. Results come from deterministic data functions, not from the model.
      </p>
    </div>
  );
}
