import { useEffect, useState } from "react";
import { Bookmark, Check, Link2, Radio, Square, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Segmented } from "@/components/common/ui-kit";
import { fmtTime, fmtWindow } from "@/lib/format";
import { loadViews, storeViews, viewToQuery, type SavedView } from "@/lib/views";
import { useTelemetry } from "@/store/telemetry";

const RATES = [1, 5, 10];

/** Live replay: streams the selected ride through a simulated socket feed. Lives in the top bar. */
export function LiveControls() {
  const live = useTelemetry((s) => s.live);
  const rideId = useTelemetry((s) => s.selectedRideId);
  const rides = useTelemetry((s) => s.rides);
  const startLive = useTelemetry((s) => s.startLive);
  const stopLive = useTelemetry((s) => s.stopLive);
  const setLiveRate = useTelemetry((s) => s.setLiveRate);
  const ride = rides.find((r) => r.id === rideId);

  if (!live) {
    return (
      <Button
        variant="ghost"
        disabled={!ride}
        onClick={() => ride && startLive(ride.id, 10)}
        aria-label="Live replay"
        title="Stream the selected ride through a simulated live feed"
      >
        <Radio />
        <span className="hidden 2xl:inline">Live replay</span>
      </Button>
    );
  }
  const total = ride?.samples[ride.samples.length - 1]?.t ?? 0;
  const at = live.samples[live.samples.length - 1]?.t ?? 0;
  return (
    <div className="flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface pl-3 pr-1">
      {live.status === "running" ? (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-foreground">
          <span
            className="h-2 w-2 animate-pulse rounded-full bg-ok motion-reduce:animate-none"
            aria-hidden="true"
          />
          Live
        </span>
      ) : live.verified?.match ? (
        <span className="inline-flex items-center gap-1 text-[13px] text-ok" role="status">
          <Check className="h-3.5 w-3.5" aria-hidden="true" /> Matches offline metrics
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-[13px] text-danger" role="status">
          <X className="h-3.5 w-3.5" aria-hidden="true" /> Mismatch:{" "}
          {live.verified?.mismatched.join(", ")}
        </span>
      )}
      <span className="num text-[12.5px] text-dim">
        {fmtTime(at)} / {fmtTime(total)}
      </span>
      {live.status === "running" && (
        <Segmented
          size="sm"
          ariaLabel="Replay speed"
          value={String(live.rate)}
          onChange={(v) => setLiveRate(Number(v))}
          options={RATES.map((r) => ({
            value: String(r),
            label: <span className="num">{r}×</span>,
          }))}
        />
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={stopLive}
        aria-label={live.status === "running" ? "Stop live replay" : "Close live replay"}
        title={live.status === "running" ? "Stop" : "Close"}
      >
        {live.status === "running" ? <Square /> : <X />}
      </Button>
    </div>
  );
}

/** Saved views: ride + window + chart toggles, kept in this browser and shareable as a URL. */
export function SavedViewsMenu() {
  const rideId = useTelemetry((s) => s.selectedRideId);
  const timeWindow = useTelemetry((s) => s.timeWindow);
  const hidden = useTelemetry((s) => s.hiddenSignals);
  const applyView = useTelemetry((s) => s.applyView);
  const rides = useTelemetry((s) => s.rides);
  const [views, setViews] = useState<SavedView[]>([]);
  const [name, setName] = useState("");

  useEffect(() => setViews(loadViews()), []);
  const update = (next: SavedView[]) => {
    setViews(next);
    storeViews(next);
  };
  const urlFor = (v: Pick<SavedView, "rideId" | "window" | "hidden">) =>
    `${window.location.origin}/?${viewToQuery(v)}`;
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Link copied.");
    } catch {
      toast.error("The clipboard is not available in this browser.");
    }
  };
  const label = (id: string) => rides.find((r) => r.id === id)?.label ?? id;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" disabled={!rideId} aria-label="Saved views" title="Saved views">
          <Bookmark />
          <span className="hidden 2xl:inline">Views</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] p-0">
        <div className="border-b border-border p-4">
          <div className="text-[14px] font-semibold text-foreground">Save current view</div>
          <div className="num mt-0.5 text-[12px] text-dim">
            {rideId ? label(rideId) : "—"} ·{" "}
            {timeWindow ? fmtWindow(timeWindow.startS, timeWindow.endS) : "whole ride"}
            {hidden.length > 0 ? ` · ${hidden.length} signal(s) hidden` : ""}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!rideId || !name.trim()) return;
              const v: SavedView = {
                id: `${Date.now()}`,
                name: name.trim(),
                rideId,
                window: timeWindow,
                hidden,
                createdAt: new Date().toISOString(),
              };
              update([v, ...views]);
              setName("");
              toast.success(`Saved view "${v.name}".`);
            }}
          >
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="View name"
              aria-label="View name"
              maxLength={60}
            />
            <Button variant="outline" type="submit" disabled={!name.trim()}>
              Save
            </Button>
          </form>
          <Button
            variant="ghost"
            size="sm"
            className="-ml-1 mt-2 px-1"
            disabled={!rideId}
            onClick={() => rideId && copy(urlFor({ rideId, window: timeWindow, hidden }))}
          >
            <Link2 /> Copy link to current view
          </Button>
        </div>
        <div className="max-h-64 overflow-y-auto p-1.5">
          {views.length === 0 ? (
            <p className="px-2 py-5 text-center text-[13px] text-muted-foreground">
              No saved views yet.
            </p>
          ) : (
            views.map((v) => (
              <div
                key={v.id}
                className="group flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:bg-surface-2"
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 rounded px-1.5 py-1.5 text-left"
                  onClick={() => {
                    if (applyView(v)) toast.success(`Applied "${v.name}".`);
                    else toast.error(`Ride "${v.rideId}" is not loaded.`);
                  }}
                >
                  <div className="truncate text-[13.5px] font-medium text-foreground">{v.name}</div>
                  <div className="num text-[12px] text-dim">
                    {label(v.rideId)} ·{" "}
                    {v.window ? fmtWindow(v.window.startS, v.window.endS) : "whole ride"}
                  </div>
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Copy link to ${v.name}`}
                  onClick={() => copy(urlFor(v))}
                >
                  <Link2 />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${v.name}`}
                  onClick={() => update(views.filter((x) => x.id !== v.id))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
