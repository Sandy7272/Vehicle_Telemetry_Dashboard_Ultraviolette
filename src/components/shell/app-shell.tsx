import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DataQualityDrawer } from "@/components/shell/data-quality";
import { ReportDialog } from "@/components/shell/report-dialog";
import { SidebarContent } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";
import { UploadDialog } from "@/components/shell/upload-dialog";
import { useInputModality } from "@/hooks/use-input-modality";
import { eventFocusWindow } from "@/lib/events";
import { fullWindow } from "@/lib/telemetry/lookup";
import { viewFromQuery } from "@/lib/views";
import { useReviews } from "@/store/reviews";
import { useTelemetry } from "@/store/telemetry";

export const AI_INPUT_ID = "ai-input";

export const SHORTCUTS: [string, string][] = [
  ["← / →", "Move the cursor 1 s (Shift: 10 s)"],
  ["[ / ]", "Previous / next event of the selected ride"],
  ["/", "Ask the data (focus the AI input)"],
  ["Esc", "Clear the cursor"],
  ["?", "Show this list"],
];

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable ||
    target.getAttribute("role") === "slider" ||
    target.getAttribute("role") === "combobox" ||
    target.getAttribute("role") === "option"
  );
}

function useShortcuts(openHelp: () => void) {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (document.querySelector("[role=dialog]")) return;
      const st = useTelemetry.getState();
      const ride = st.rides.find((r) => r.id === st.selectedRideId);

      if (e.key === "?") {
        e.preventDefault();
        openHelp();
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        const focus = () => document.getElementById(AI_INPUT_ID)?.focus();
        if (document.getElementById(AI_INPUT_ID)) focus();
        else void navigate({ to: "/ai" }).then(() => setTimeout(focus, 50));
        return;
      }
      if (!ride) return;
      if (e.key === "Escape") {
        st.setCursorTime(null);
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const full = fullWindow(ride);
        const w = st.timeWindow ?? full;
        const step = (e.shiftKey ? 10 : 1) * (e.key === "ArrowLeft" ? -1 : 1);
        const from = st.cursorTime ?? (step > 0 ? w.startS - step : w.endS - step);
        const t = Math.min(w.endS, Math.max(w.startS, from + step));
        e.preventDefault();
        st.setCursorTime(t);
        return;
      }
      if (e.key === "[" || e.key === "]") {
        const events = st.eventsByRide[ride.id] ?? [];
        if (events.length === 0) {
          toast("No events in this ride.");
          return;
        }
        const idx = events.findIndex((x) => x.id === st.selectedEventId);
        const ref = st.cursorTime ?? (e.key === "]" ? -Infinity : Infinity);
        const next =
          idx >= 0
            ? events[(idx + (e.key === "]" ? 1 : -1) + events.length) % events.length]!
            : e.key === "]"
              ? (events.find((x) => x.onsetS > ref) ?? events[0]!)
              : ([...events].reverse().find((x) => x.onsetS < ref) ?? events[events.length - 1]!);
        e.preventDefault();
        st.focusEvent(next, eventFocusWindow(next, fullWindow(ride)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, openHelp]);
}

/** Loads the demo on first visit and applies a shared view from the URL once data is ready. */
function useBootstrap() {
  const loadDemo = useTelemetry((s) => s.loadDemo);
  const status = useTelemetry((s) => s.status);
  const applyView = useTelemetry((s) => s.applyView);
  const hydrate = useReviews((s) => s.hydrate);
  const applied = useRef(false);
  useEffect(() => {
    hydrate();
    void loadDemo();
  }, [hydrate, loadDemo]);
  useEffect(() => {
    if (status !== "ready" || applied.current) return;
    applied.current = true;
    const view = viewFromQuery(window.location.search);
    if (!view) return;
    if (applyView(view)) toast.success("Shared view applied.");
    else toast.error(`The shared view names ride "${view.rideId}", which is not loaded.`);
  }, [status, applyView]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  useBootstrap();
  useShortcuts(() => setHelpOpen(true));
  useInputModality();

  return (
    <TooltipProvider delayDuration={200}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface-2 focus:px-3 focus:py-2 focus:text-foreground"
      >
        Skip to content
      </a>
      <div className="flex min-h-screen bg-background text-foreground">
        <aside className="sticky top-0 hidden h-screen w-[220px] shrink-0 border-r border-border lg:block">
          <SidebarContent onShortcuts={() => setHelpOpen(true)} />
        </aside>
        <Sheet open={navOpen} onOpenChange={setNavOpen}>
          <SheetContent side="left" className="w-[240px] border-border bg-background p-0">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SidebarContent
              onNavigate={() => setNavOpen(false)}
              onShortcuts={() => {
                setNavOpen(false);
                setHelpOpen(true);
              }}
            />
          </SheetContent>
        </Sheet>
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar onMenu={() => setNavOpen(true)} />
          <main id="main" className="min-w-0 flex-1 p-4 md:p-6">
            {children}
          </main>
          <footer className="px-4 pb-4 text-[12px] text-dim md:px-6">
            Synthetic demo data. Not an official product of any manufacturer; thresholds are
            fictional.
          </footer>
        </div>
      </div>
      <DataQualityDrawer />
      <UploadDialog />
      <ReportDialog />
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">Keyboard shortcuts</DialogTitle>
            <DialogDescription>Shortcuts are ignored while you type in a field.</DialogDescription>
          </DialogHeader>
          <dl>
            {SHORTCUTS.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 py-1.5 text-[13px]">
                <dt>
                  <kbd className="num rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-foreground">
                    {k}
                  </kbd>
                </dt>
                <dd className="text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
      <Toaster theme="dark" position="bottom-right" />
    </TooltipProvider>
  );
}
