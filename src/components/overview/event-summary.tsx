import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Panel, ReviewChip, SeverityDot } from "@/components/common/ui-kit";
import { eventFocusWindow, RULE_INFO, RULE_LABELS, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime, fmtWindow } from "@/lib/format";
import type { TimeWindow } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { reviewOf, useReviews } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

export function magnitudeText(e: DetectedEvent): string {
  const info = RULE_INFO[e.ruleId];
  if (e.peak === null) return "—";
  if (e.ruleId === "SOC_JUMP")
    return `${info.peakLabel} +${fmtNum(e.peak, info.digits)} ${info.unit}`;
  return `${info.peakLabel} ${fmtNum(e.peak, info.digits)} ${info.unit}`;
}

export function EventSummary({
  events,
  full,
}: {
  events: readonly DetectedEvent[];
  full: TimeWindow;
}) {
  const selectedEventId = useTelemetry((s) => s.selectedEventId);
  const focusEvent = useTelemetry((s) => s.focusEvent);
  const reviews = useReviews((s) => s.reviews);

  return (
    <Panel
      title="Events"
      actions={<span className="text-[12px] tabular-nums text-dim">{events.length} detected</span>}
      bodyClassName="px-1.5 pb-1.5"
    >
      {events.length === 0 ? (
        <div className="px-3 py-8 text-center">
          <div className="text-[13px] text-muted-foreground">No events in this ride.</div>
          <div className="mt-1 text-[12px] text-dim">
            The detector checks battery temperature, SOC jumps and data gaps.
          </div>
        </div>
      ) : (
        <ul className="space-y-px">
          {events.map((e) => {
            const active = e.id === selectedEventId;
            const review = reviewOf(reviews, e.id).status;
            return (
              <li
                key={e.id}
                className={cn(
                  "group flex items-center rounded-md transition-colors",
                  active ? "bg-surface-2" : "hover:bg-surface-2/60",
                )}
              >
                <button
                  type="button"
                  onClick={() => focusEvent(e, eventFocusWindow(e, full))}
                  className="min-w-0 flex-1 rounded-md px-2.5 py-2 text-left"
                  aria-label={`Zoom to ${RULE_LABELS[e.ruleId]} at ${fmtTime(e.onsetS)}`}
                  aria-pressed={active}
                >
                  <div className="flex items-center gap-2">
                    <SeverityDot severity={e.severity} />
                    <span className="truncate text-[13px] text-foreground">
                      {RULE_LABELS[e.ruleId]}
                    </span>
                    {review === "unreviewed" ? (
                      <span className="ml-auto shrink-0 text-[11px] text-dim">Unreviewed</span>
                    ) : (
                      <span className="ml-auto shrink-0">
                        <ReviewChip status={review} />
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 pl-4 text-[12px] text-dim">
                    <span className="num text-muted-foreground">{fmtWindow(e.onsetS, e.endS)}</span>
                    <span>·</span>
                    <span className="tabular-nums">{fmtNum(e.durationS, 0)} s</span>
                    <span>·</span>
                    <span className="truncate tabular-nums">{magnitudeText(e)}</span>
                  </div>
                </button>
                <Link
                  to="/events/$eventId"
                  params={{ eventId: e.id }}
                  className="mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-dim transition-colors hover:bg-accent hover:text-foreground"
                  aria-label={`Open ${RULE_LABELS[e.ruleId]} at ${fmtTime(e.onsetS)}`}
                  title="Open event"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="px-2.5 pb-1.5 pt-2 text-[12px] text-dim">
        Click a row to zoom to the event ± 60 s.
      </p>
    </Panel>
  );
}
