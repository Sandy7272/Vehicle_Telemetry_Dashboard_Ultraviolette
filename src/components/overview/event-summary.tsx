import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Panel, ReviewChip, SeverityChip } from "@/components/common/ui-kit";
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
      title="Event summary"
      actions={
        <span className="num text-[12px] text-muted-foreground">{events.length} detected</span>
      }
      bodyClassName="p-3"
    >
      {events.length === 0 ? (
        <div className="px-1 py-6 text-center text-[13px] text-muted-foreground">
          No events detected in this ride.
          <div className="mt-1 text-[11px] text-dim">
            The detector checks temperature, SOC jumps and data gaps.
          </div>
        </div>
      ) : (
        <ul className="space-y-2">
          {events.map((e) => {
            const active = e.id === selectedEventId;
            return (
              <li key={e.id}>
                <div
                  className={cn(
                    "border bg-background transition-colors",
                    active
                      ? "corner-tick border-primary/70"
                      : "border-border hover:border-muted-foreground/50",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => focusEvent(e, eventFocusWindow(e, full))}
                    className="block w-full px-3 pb-2 pt-2.5 text-left"
                    aria-label={`Zoom to ${RULE_LABELS[e.ruleId]} at ${fmtTime(e.onsetS)}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[13px] text-foreground">{RULE_LABELS[e.ruleId]}</div>
                        <div className="num mt-0.5 text-[10px] text-muted-foreground">
                          {e.ruleId}
                        </div>
                      </div>
                      <SeverityChip severity={e.severity} />
                    </div>
                    <div className="num mt-2 grid grid-cols-2 gap-x-2 text-[11px]">
                      <span className="text-muted-foreground">Window</span>
                      <span className="text-right text-foreground">
                        {fmtWindow(e.onsetS, e.endS)}
                      </span>
                      <span className="text-muted-foreground">Duration</span>
                      <span className="text-right text-foreground">{fmtNum(e.durationS, 0)} s</span>
                      <span className="text-muted-foreground">Magnitude</span>
                      <span className="text-right text-foreground">{magnitudeText(e)}</span>
                    </div>
                  </button>
                  <div className="flex items-center justify-between border-t border-border/70 px-3 py-1.5">
                    <ReviewChip status={reviewOf(reviews, e.id).status} />
                    <Link
                      to="/events/$eventId"
                      params={{ eventId: e.id }}
                      className="inline-flex items-center gap-1 text-[11px] text-foreground underline decoration-primary underline-offset-4"
                    >
                      Details <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-[11px] text-dim">
        Click a card to zoom every chart to the event ± 60 s.
      </p>
    </Panel>
  );
}
