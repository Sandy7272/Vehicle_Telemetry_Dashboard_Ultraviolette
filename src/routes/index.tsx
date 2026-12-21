import { createFileRoute } from "@tanstack/react-router";
import { Bike, Clock, FileSpreadsheet, Gauge } from "lucide-react";
import { DataGate, EmptyState, MetaChip, PageHeader } from "@/components/common/ui-kit";
import { SampleInspector } from "@/components/common/sample-inspector";
import { EventSummary } from "@/components/overview/event-summary";
import { KpiRow } from "@/components/overview/kpi-row";
import { Timeline } from "@/components/overview/timeline";
import { useRideMetrics, useSelection } from "@/hooks/use-selection";
import { fmtNum, fmtWindow } from "@/lib/format";
import { nearestSample } from "@/lib/telemetry/lookup";
import { useTelemetry } from "@/store/telemetry";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [{ title: "Ride Overview · Motor Lab · Vehicle Telemetry" }],
  }),
  component: OverviewPage,
});

function OverviewPage() {
  return (
    <DataGate>
      <Overview />
    </DataGate>
  );
}

function Overview() {
  const { ride, full, window, isZoomed, events, isLive } = useSelection();
  const metrics = useRideMetrics(ride, window);
  const sourceName = useTelemetry((s) => s.sourceName);
  const cursorT = useTelemetry((s) => s.cursorTime);
  if (!ride || !metrics) {
    return (
      <EmptyState
        icon={<Bike className="h-4 w-4" aria-hidden="true" />}
        title="No ride selected"
        message="Pick a ride in the top bar to explore its telemetry."
      />
    );
  }
  const sample =
    cursorT !== null && cursorT >= window.startS && cursorT <= window.endS
      ? nearestSample(ride.samples, cursorT)
      : null;
  return (
    <div className="space-y-5">
      <PageHeader
        title="Ride Overview"
        description="Explore and analyze recorded vehicle telemetry."
        meta={
          <>
            <MetaChip icon={Bike}>
              <span className="font-medium text-foreground">{ride.label}</span>
              {ride.scenario ? ` · ${ride.scenario}` : ""}
            </MetaChip>
            <MetaChip icon={FileSpreadsheet} title="Data source">
              <span className="num">{sourceName}</span>
            </MetaChip>
            <MetaChip icon={Gauge}>
              {ride.samples.length.toLocaleString("en-US")} samples · {fmtNum(ride.medianDtS, 1)} s
              step
            </MetaChip>
            <MetaChip
              icon={Clock}
              className={isZoomed ? "border-primary/40 text-foreground" : undefined}
            >
              <span className="num">{fmtWindow(window.startS, window.endS)}</span>
              {isZoomed ? " · zoomed" : " · full ride"}
            </MetaChip>
          </>
        }
      />
      <KpiRow ride={ride} metrics={metrics} events={events} window={window} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(320px,1fr)]">
        <Timeline ride={ride} full={full} window={window} isZoomed={isZoomed} events={events} />
        <div className={isLive ? "space-y-4" : "space-y-4 xl:sticky xl:top-[72px]"}>
          <EventSummary ride={ride} events={events} full={full} />
          <SampleInspector sample={sample} endS={full.endS} events={events} />
        </div>
      </div>
    </div>
  );
}
