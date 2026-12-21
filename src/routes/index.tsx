import { createFileRoute } from "@tanstack/react-router";
import { DataGate, EmptyState, PageHeader } from "@/components/common/ui-kit";
import { CursorReadout } from "@/components/overview/cursor-readout";
import { EventSummary } from "@/components/overview/event-summary";
import { KpiRow } from "@/components/overview/kpi-row";
import { Timeline } from "@/components/overview/timeline";
import { useRideMetrics, useSelection } from "@/hooks/use-selection";
import { fmtNum } from "@/lib/format";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [{ title: "Ride overview · Motor Lab · Telemetry Explorer" }],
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
  if (!ride || !metrics) {
    return <EmptyState title="No ride selected" message="Pick a ride in the top bar." />;
  }
  return (
    <div className="space-y-4">
      <PageHeader
        title="Ride overview"
        actions={
          <span className="text-[12px] tabular-nums text-dim">
            {ride.samples.length.toLocaleString("en-US")} samples · {fmtNum(ride.medianDtS, 1)} s
            median step{isZoomed ? " · zoomed" : ""}
          </span>
        }
      />
      <KpiRow metrics={metrics} events={events} window={window} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Timeline ride={ride} full={full} window={window} isZoomed={isZoomed} events={events} />
        <div className={isLive ? "space-y-4" : "space-y-4 xl:sticky xl:top-16"}>
          <EventSummary events={events} full={full} />
          <CursorReadout ride={ride} />
        </div>
      </div>
    </div>
  );
}
