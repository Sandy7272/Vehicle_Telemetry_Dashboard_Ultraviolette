import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileSearch,
  Gauge,
  MessageSquareText,
  Search,
  Sigma,
  Table2,
  Timer,
  X,
} from "lucide-react";
import { SIGNALS } from "@/config/signals";
import { ChartStack } from "@/components/charts/chart-stack";
import { SampleInspector } from "@/components/common/sample-inspector";
import {
  DataGate,
  EmptyState,
  KpiStrip,
  MetaChip,
  PageHeader,
  Panel,
  ReviewChip,
  SeverityTag,
  Tag,
  TextLink,
} from "@/components/common/ui-kit";
import { downloadText } from "@/components/shell/data-quality";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAllEvents, useRide } from "@/hooks/use-selection";
import { eventFocusWindow, RULE_INFO, RULE_LABELS, type DetectedEvent } from "@/lib/events";
import { fmtNum, fmtTime, fmtWindow } from "@/lib/format";
import { sliceWindow, type SignalKey } from "@/lib/metrics";
import { fullWindow, nearestSample } from "@/lib/telemetry/lookup";
import type { Ride, Sample } from "@/lib/telemetry/types";
import { cn } from "@/lib/utils";
import { reviewOf, useReviews, type ReviewStatus } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

export const Route = createFileRoute("/events/$eventId")({
  head: () => ({ meta: [{ title: "Event detail · Motor Lab · Vehicle Telemetry" }] }),
  component: () => (
    <DataGate>
      <EventDetailPage />
    </DataGate>
  ),
});

const PRIMARY: Record<DetectedEvent["ruleId"], SignalKey> = {
  TEMP_HIGH: "batteryTempC",
  SOC_JUMP: "socPct",
  GAP: "speedKmh",
};

const RAW_COLUMNS: SignalKey[] = [
  "speedKmh",
  "motorRpm",
  "batteryTempC",
  "voltageV",
  "currentA",
  "powerKw",
  "socPct",
];

function EventDetailPage() {
  const { eventId } = Route.useParams();
  const all = useAllEvents();
  const index = all.findIndex((e) => e.id === eventId);
  const event = index >= 0 ? all[index]! : null;
  const ride = useRide(event?.rideId ?? null);
  if (!event || !ride) {
    return (
      <EmptyState
        title="Event not found"
        message={`No event with id "${eventId}" exists in the loaded data. It may belong to a file that is no longer loaded.`}
        action={<TextLink to="/events">Back to all events</TextLink>}
      />
    );
  }
  const prev = index > 0 ? all[index - 1]! : null;
  const next = index < all.length - 1 ? all[index + 1]! : null;
  return <EventDetail key={event.id} event={event} ride={ride} prev={prev} next={next} />;
}

const REVIEW_ACTIONS: { status: ReviewStatus; label: string; icon: typeof Check }[] = [
  { status: "reviewed", label: "Mark reviewed", icon: Check },
  { status: "false_alarm", label: "False alarm", icon: X },
  { status: "investigate", label: "Investigate further", icon: Search },
];

function samplesCsv(rows: readonly Sample[]): string {
  const head = ["elapsed_s", ...RAW_COLUMNS.map((k) => `${k} (${SIGNALS[k].unit})`)];
  const body = rows.map((s) =>
    [s.t.toFixed(3), ...RAW_COLUMNS.map((k) => (Number.isFinite(s[k]) ? String(s[k]) : ""))].join(
      ",",
    ),
  );
  return [head.join(","), ...body].join("\n");
}

function EventDetail({
  event,
  ride,
  prev,
  next,
}: {
  event: DetectedEvent;
  ride: Ride;
  prev: DetectedEvent | null;
  next: DetectedEvent | null;
}) {
  const navigate = useNavigate();
  const focusEvent = useTelemetry((s) => s.focusEvent);
  const review = useReviews((s) => reviewOf(s.reviews, event.id));
  const setStatus = useReviews((s) => s.setStatus);
  const setNote = useReviews((s) => s.setNote);
  const [cursorT, setCursorT] = useState<number | null>(null);

  const info = RULE_INFO[event.ruleId];
  const full = fullWindow(ride);
  const window = eventFocusWindow(event, full);
  const primary = PRIMARY[event.ruleId];
  const signals = useMemo<SignalKey[]>(
    () =>
      primary === "speedKmh" ? ["speedKmh", "powerKw", "socPct"] : [primary, "speedKmh", "powerKw"],
    [primary],
  );
  const bands = useMemo(
    () => [
      {
        id: event.id,
        startS: event.onsetS,
        endS: event.endS,
        active: true,
        tone: event.severity,
      },
    ],
    [event],
  );
  const rows = sliceWindow(ride.samples, window);
  const inside = sliceWindow(ride.samples, { startS: event.onsetS, endS: event.endS }).length;
  const peakSample = event.peakAtS !== null ? nearestSample(ride.samples, event.peakAtS) : null;
  const shown = cursorT !== null ? nearestSample(ride.samples, cursorT) : peakSample;
  const labels = [
    ...new Set(
      sliceWindow(ride.samples, { startS: event.onsetS - 5, endS: event.endS + 5 })
        .map((s) => s.eventLabel)
        .filter(Boolean),
    ),
  ];

  const peakValue =
    event.peak === null
      ? "—"
      : event.ruleId === "SOC_JUMP"
        ? `+${fmtNum(event.peak, info.digits)}`
        : fmtNum(event.peak, info.digits);
  const overBy =
    event.peak !== null && event.ruleId !== "GAP"
      ? `${fmtNum(event.peak - info.threshold, info.digits)} ${info.unit} over the threshold`
      : null;
  const question =
    event.ruleId === "TEMP_HIGH"
      ? `Describe the temperature event in ${ride.label} between ${fmtTime(event.onsetS)} and ${fmtTime(event.endS)}: peak temperature and when, and the speed and power around it.`
      : event.ruleId === "SOC_JUMP"
        ? `Show the SOC samples around ${fmtTime(event.onsetS)} in ${ride.label} and the events in that window.`
        : `What happened around the data gap at ${fmtTime(event.onsetS)} in ${ride.label}?`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 rounded text-[13px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All events
        </Link>
        <div className="flex items-center gap-1">
          <StepLink event={prev} dir="prev" />
          <StepLink event={next} dir="next" />
        </div>
      </div>

      <PageHeader
        title={RULE_LABELS[event.ruleId]}
        description={event.summary}
        meta={
          <>
            <SeverityTag severity={event.severity} />
            <ReviewChip status={review.status} />
            <MetaChip icon={Activity}>
              {ride.label}
              {ride.scenario ? ` · ${ride.scenario}` : ""}
            </MetaChip>
            <Tag className="num">{event.ruleId}</Tag>
          </>
        }
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                focusEvent(event, window);
                void navigate({ to: "/" });
              }}
            >
              <Eye /> Open in overview
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                void navigate({
                  to: "/ai",
                  search: { q: question, ride: ride.id, from: window.startS, to: window.endS },
                })
              }
            >
              <MessageSquareText /> Ask AI
            </Button>
          </>
        }
      />

      <KpiStrip
        items={[
          {
            label: "Onset",
            icon: Clock,
            value: fmtTime(event.onsetS),
            sub: `Ends ${fmtTime(event.endS)}`,
          },
          {
            label: "Duration",
            icon: Timer,
            value: fmtNum(event.durationS, 0),
            unit: "s",
            sub: `${inside} sample${inside === 1 ? "" : "s"} inside`,
          },
          {
            label: info.peakLabel,
            icon: Sigma,
            value: peakValue,
            unit: info.unit,
            sub: event.peakAtS !== null ? `At ${fmtTime(event.peakAtS)}` : "Length of the gap",
          },
          {
            label: "Threshold",
            icon: Gauge,
            value: fmtNum(info.threshold, info.digits),
            unit: info.unit,
            sub: overBy ?? "Fictional demo value",
          },
        ]}
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <Panel
            icon={Activity}
            title="Supporting telemetry"
            description="Shaded band is the detected interval; the view adds a margin either side"
            actions={
              <span className="num text-[12.5px] text-dim">
                {fmtWindow(window.startS, window.endS)}
              </span>
            }
            bodyClassName="px-0 pb-2"
          >
            <ChartStack
              ride={ride}
              window={window}
              signals={signals}
              height={150}
              bands={bands}
              markers={[event.onsetS]}
              cursorT={cursorT}
              onCursor={setCursorT}
            />
          </Panel>

          <Panel
            icon={Table2}
            title="Raw samples"
            description={
              <>
                <span className="tabular-nums">{rows.length}</span> rows · highlighted rows are
                inside the event
              </>
            }
            actions={
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  downloadText(
                    `${ride.id}_${event.ruleId}_${Math.round(event.onsetS)}s.csv`,
                    samplesCsv(rows),
                  )
                }
              >
                <Download /> CSV
              </Button>
            }
            bodyClassName="p-0"
          >
            <div className="max-h-[380px] overflow-auto">
              <table className="w-full min-w-[720px] text-[13px]">
                <thead className="sticky top-0 z-[1] bg-surface-2 text-left text-[12px] text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">
                      Elapsed
                    </th>
                    {RAW_COLUMNS.map((k) => (
                      <th key={k} scope="col" className="px-3 py-2 text-right font-medium">
                        {SIGNALS[k].short}{" "}
                        <span className="font-normal text-dim">{SIGNALS[k].unit}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="num">
                  {rows.map((s) => {
                    const within = s.t >= event.onsetS && s.t <= event.endS;
                    const peak = s.t === event.peakAtS;
                    const hovered = cursorT !== null && shown?.t === s.t;
                    return (
                      <tr
                        key={s.t}
                        className={cn(
                          "border-t border-border/60 transition-colors duration-100",
                          within ? "bg-surface-2/60 text-foreground" : "text-muted-foreground",
                          peak && "bg-primary/[0.10] font-semibold text-foreground",
                          hovered && "bg-surface-3",
                        )}
                        onMouseEnter={() => setCursorT(s.t)}
                      >
                        <td className="px-4 py-1.5">
                          {fmtTime(s.t)}
                          {peak && (
                            <span className="ml-2 font-sans text-[11px] font-semibold uppercase tracking-wider text-primary">
                              {info.peakLabel}
                            </span>
                          )}
                        </td>
                        {RAW_COLUMNS.map((k) => (
                          <td key={k} className="px-3 py-1.5 text-right">
                            {fmtNum(s[k], SIGNALS[k].digits)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel icon={ClipboardCheck} title="Review" description="Saved in this browser">
            <div className="grid gap-1.5" role="group" aria-label="Review status">
              {REVIEW_ACTIONS.map(({ status, label, icon: Icon }) => {
                const on = review.status === status;
                return (
                  <Button
                    key={status}
                    variant="outline"
                    aria-pressed={on}
                    className={cn(
                      "justify-start",
                      on && "border-primary/60 bg-primary/10 text-foreground hover:bg-primary/15",
                    )}
                    onClick={() => setStatus(event.id, on ? "unreviewed" : status)}
                  >
                    <Icon className={on ? "text-primary" : undefined} /> {label}
                    {on && <span className="ml-auto text-[12px] text-primary">Selected</span>}
                  </Button>
                );
              })}
            </div>
            <label className="mt-4 block">
              <span className="text-[13px] font-medium text-foreground">Notes</span>
              <Textarea
                value={review.note}
                onChange={(e) => setNote(event.id, e.target.value)}
                placeholder="What did you check? What is still open?"
                className="mt-1.5 min-h-24"
                maxLength={2000}
              />
            </label>
            <p className="mt-2 text-[12px] text-dim">
              Notes save as you type. Press the selected status again to clear it.
            </p>
          </Panel>

          <SampleInspector
            title={cursorT !== null ? "Sample at cursor" : `${info.peakLabel} sample`}
            sample={shown}
            endS={full.endS}
            events={[event]}
            channels={["batteryTempC", "socPct", "speedKmh", "powerKw", "currentA"]}
            emptyHint="Hover a chart or a table row to inspect a sample."
          />

          <Panel icon={FileSearch} title="Rule & evidence">
            <dl className="space-y-3.5 text-[13.5px]">
              <div>
                <dt className="caption">Detection rule</dt>
                <dd className="mt-1 leading-5 text-foreground">{info.ruleText}</dd>
              </div>
              <div>
                <dt className="caption">Suggested next step</dt>
                <dd className="mt-1 leading-5 text-foreground">{info.nextStep}</dd>
              </div>
              <div>
                <dt className="caption">Ground-truth label (validation only)</dt>
                <dd className="mt-1 text-[13px] leading-5 text-muted-foreground">
                  {labels.length > 0 ? (
                    <>
                      The file labels this interval{" "}
                      <span className="num text-foreground">{labels.join(", ")}</span>. The detector
                      did not read it.
                    </>
                  ) : (
                    "No event_label in this interval."
                  )}
                </dd>
              </div>
            </dl>
            <p className="mt-4 rounded-lg border border-border bg-background/40 px-3 py-2 text-[12px] leading-5 text-dim">
              Thresholds are fictional demo values from the app's config, not manufacturer limits.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function StepLink({ event, dir }: { event: DetectedEvent | null; dir: "prev" | "next" }) {
  const Icon = dir === "prev" ? ArrowLeft : ArrowRight;
  const text = dir === "prev" ? "Previous event" : "Next event";
  if (!event) {
    return (
      <Button variant="ghost" size="sm" disabled>
        {dir === "prev" && <Icon />} {text} {dir === "next" && <Icon />}
      </Button>
    );
  }
  return (
    <Button asChild variant="ghost" size="sm">
      <Link
        to="/events/$eventId"
        params={{ eventId: event.id }}
        title={`${RULE_LABELS[event.ruleId]} · ${fmtTime(event.onsetS)}`}
      >
        {dir === "prev" && <Icon />} {text} {dir === "next" && <Icon />}
      </Link>
    </Button>
  );
}
