import { useEffect, useState } from "react";
import { Bookmark, Check, Link2, Radio, Square, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { fmtTime, fmtWindow } from "@/lib/format";
import { loadViews, storeViews, viewToQuery, type SavedView } from "@/lib/views";
import { useTelemetry } from "@/store/telemetry";

const RATES = [1, 5, 10];

/** LIVE REPLAY: streams the selected ride through a simulated socket feed. */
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
      <Button variant="outline" disabled={!ride} onClick={() => ride && startLive(ride.id, 10)}>
        <Radio /> Live replay
      </Button>
    );
  }
  const total = ride?.samples[ride.samples.length - 1]?.t ?? 0;
  const at = live.samples[live.samples.length - 1]?.t ?? 0;
  return (
    <div className="flex flex-wrap items-center gap-2 border border-primary/50 bg-primary/5 px-2 py-1">
      {live.status === "running" ? (
        <span className="inline-flex items-center gap-1.5 font-display-caps text-[9px] text-primary">
          <span
            className="h-2 w-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none"
            aria-hidden="true"
          />
          Live · simulated
        </span>
      ) : live.verified?.match ? (
        <span className="inline-flex items-center gap-1 text-[12px] text-ok" role="status">
          <Check className="h-3.5 w-3.5" aria-hidden="true" /> Replay matches offline metrics
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-[12px] text-danger" role="status">
          <X className="h-3.5 w-3.5" aria-hidden="true" /> Mismatch:{" "}
          {live.verified?.mismatched.join(", ")}
        </span>
      )}
      <span className="num text-[11px] text-muted-foreground">
        {fmtTime(at)} / {fmtTime(total)} · {live.samples.length} samples
      </span>
      {live.status === "running" && (
        <ToggleGroup
          type="single"
          value={String(live.rate)}
          onValueChange={(v) => v && setLiveRate(Number(v))}
          className="gap-0"
          aria-label="Replay speed"
        >
          {RATES.map((r) => (
            <ToggleGroupItem
              key={r}
              value={String(r)}
              className="num h-7 rounded-none border border-border px-2 text-[11px] data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              {r}×
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      <Button variant="ghost" size="sm" onClick={stopLive}>
        <Square /> {live.status === "running" ? "Stop" : "Close"}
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
        <Button variant="outline" disabled={!rideId}>
          <Bookmark /> Views
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[340px] rounded-sm border-border bg-background p-0">
        <div className="border-b border-border p-3">
          <div className="font-display-caps text-[10px] text-foreground">Save current view</div>
          <div className="num mt-1 text-[11px] text-muted-foreground">
            {rideId ? label(rideId) : "—"} ·{" "}
            {timeWindow ? fmtWindow(timeWindow.startS, timeWindow.endS) : "whole ride"}
            {hidden.length > 0 ? ` · ${hidden.length} signal(s) hidden` : ""}
          </div>
          <form
            className="mt-2 flex gap-2"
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
              className="h-8 rounded-sm"
            />
            <Button size="sm" type="submit" disabled={!name.trim()}>
              Save
            </Button>
          </form>
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 px-0"
            disabled={!rideId}
            onClick={() => rideId && copy(urlFor({ rideId, window: timeWindow, hidden }))}
          >
            <Link2 /> Copy link to current view
          </Button>
        </div>
        <div className="max-h-64 overflow-y-auto p-1">
          {views.length === 0 ? (
            <p className="px-2 py-4 text-center text-[12px] text-muted-foreground">
              No saved views yet.
            </p>
          ) : (
            views.map((v) => (
              <div
                key={v.id}
                className="group flex items-center gap-1 px-1 py-0.5 hover:bg-surface-2"
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 px-1 py-1 text-left"
                  onClick={() => {
                    if (applyView(v)) toast.success(`Applied "${v.name}".`);
                    else toast.error(`Ride "${v.rideId}" is not loaded.`);
                  }}
                >
                  <div className="truncate text-[13px] text-foreground">{v.name}</div>
                  <div className="num text-[11px] text-muted-foreground">
                    {label(v.rideId)} ·{" "}
                    {v.window ? fmtWindow(v.window.startS, v.window.endS) : "whole ride"}
                  </div>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={`Copy link to ${v.name}`}
                  onClick={() => copy(urlFor(v))}
                >
                  <Link2 />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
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
