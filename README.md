# MOTOR LAB · Vehicle Telemetry Explorer

> **SYNTHETIC DATA DEMO · Not an official product.** Every ride, threshold and
> event in this app is made up. The visual style is inspired by a performance
> EV brand; no logos, product names or photos are used.

MOTOR LAB loads electric-motorcycle telemetry from a CSV, computes ride metrics
with tested pure functions, detects events with fixed rules, and lets you
explore them on synchronized charts, a route map and a ride comparison. An AI
assistant answers questions by calling the same functions, so it never
makes up a number.

## Screenshots

| Page          | What to look at                                                         | Screenshot                                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ride Overview | KPI strip, five synchronized charts, event list                         | <img src="docs/screenshots/after/ride-overview.png" alt="Ride Overview: KPI strip, five synchronized charts and the event list" width="480">                      |
| Event detail  | Focused charts, evidence, review status, raw samples                    | <img src="docs/screenshots/after/event-detail.png" alt="Event detail for the Ride C temperature excursion" width="480">                                           |
| Compare rides | Side-by-side table, overlaid signals, notable differences               | <img src="docs/screenshots/after/compare.png" alt="Compare Ride A and Ride C" width="480">                                                                        |
| Map replay    | Route coloured by speed, shared cursor with the charts, selected sample | <img src="docs/screenshots/after/map-replay.png" alt="Map replay with the cursor at the temperature peak" width="480">                                            |
| AI analysis   | Answer, tool call in the evidence panel, grounding check                | <img src="docs/screenshots/after/ai-analysis.png" alt="AI analysis answering when the maximum battery temperature occurred, with the evidence panel" width="480"> |

Every page, the upload dialog and the report preview are in
[`docs/screenshots/after/`](docs/screenshots/after/) (1440×900), with a
1920×1080 set in [`after/1920/`](docs/screenshots/after/1920/) and loading,
empty, error and keyboard-focus states in
[`after/states/`](docs/screenshots/after/states/). The previous design is kept
in [`docs/screenshots/before/`](docs/screenshots/before/) for comparison.

## Run it

```sh
bun install        # or: npm i
bun run dev        # or: npm run dev   (Vite prints the local URL)
bun run test       # or: npm test      → unit and routing tests (Vitest)
bun run build      # production build
```

Regenerate the demo data (never edit `public/demo_rides.csv` by hand):

```sh
bun scripts/generate-demo.ts
```

### Environment

| Variable                    | Where                                              | Needed for                                                       |
| --------------------------- | -------------------------------------------------- | ---------------------------------------------------------------- |
| `LOVABLE_API_KEY`           | Server only. Lovable Cloud manages it as a secret. | The AI agent. Without it the AI page runs in deterministic mode. |
| `VITE_MAP_TILE_URL`         | Optional, browser                                  | A different basemap, e.g. a keyless dark tile service.           |
| `VITE_MAP_TILE_ATTRIBUTION` | Optional, browser                                  | Attribution HTML for that basemap.                               |

**Map tiles.** By default the map uses OpenStreetMap's free standard tiles,
darkened in CSS. They are for demo use only: OpenStreetMap's tile usage policy
does not allow heavy or production traffic. To use another provider, set
`VITE_MAP_TILE_URL` (and `VITE_MAP_TILE_ATTRIBUTION`). The map always shows
"© OpenStreetMap contributors", also when tiles fail to load and the route
draws on a plain grid.

## Interview walkthrough

About five minutes, in this order:

1. **Upload a broken file.** Click **Upload** in the top bar, then **Try bad_rides.csv**.
   The summary shows 7 rejected rows, each with its line number and reason,
   plus a gap, an unsorted ride and a GPS dropout. Click **Load anyway**:
   nothing is dropped silently.
2. **Load the demo.** Click the file name in the status bar at the bottom of the
   window, then **Load demo data**.
3. **Open the temperature event.** Go to **Events** and open Ride C ·
   `TEMP_HIGH`. Peak 57.9 °C at 08:11, the rule that fired, and the
   ground-truth label the detector never read.
4. **Compare Ride A and Ride C.** Go to **Compare rides**. Peak temperature is
   17.9 °C higher in Ride C; each notable difference links to its chart window.
5. **Ask the AI.** Go to **AI analysis** and ask "When did the maximum battery
   temperature occur?" (also a suggested question). The answer: 57.9 °C in
   Ride C at 08:11.
6. **Show the evidence panel.** It lists the call
   `aggregate(metric=battery_temp_c, op=max, rides=all)`, its result for every
   ride, the raw JSON, and the check that every number in the answer came from
   a tool result. Without `LOVABLE_API_KEY` the same call runs in deterministic
   mode.
7. **Export the report.** Click **Export** (the red button, top right), then
   **Download .md** or **Download PDF**.

## Pages

- **Ride Overview** (`/`): six KPIs (distance, average speed, net energy, ΔSOC,
  max temperature, events) and five charts that share one cursor and one zoom.
  Drag across any chart to zoom everything, KPIs included. Click an event band or an
  event row to zoom to that event ± 60 s. A table view shows the raw samples.
- **Events** (`/events`) and **Event detail** (`/events/$eventId`): every
  detected event across rides, filterable by ride, rule and review status. The
  detail page shows the focused signals, the rule and the values that triggered
  it, raw samples, and lets you mark the event reviewed with a note (kept in
  this browser).
- **Compare rides** (`/compare`): metrics side by side with B − A computed from
  unrounded values, overlaid signals on elapsed time, and a list of notable
  differences that link to the matching chart window. Observations only, no
  causes.
- **Map replay** (`/map`): the GPS trace coloured by speed, battery temperature or
  battery power. Hover the route or the charts, or press play (1×, 5×, 10×).
  Samples without a valid position leave a hole in the line rather than a
  straight jump.
- **AI analysis** (`/ai`): see below.
- **Methodology** (`/methodology`): how each number is computed, every
  threshold, the data contract and the list of automated checks.

Also: **Upload** (with a validation summary before loading, a template and
a deliberately broken `bad_rides.csv`), **Export** (Markdown, or PDF via
the print dialog), a **data-quality drawer**, **live replay** (a simulated
stream that ends with a check that the replayed metrics match the offline
ones), **saved views** that can be shared as a URL
(`/?ride=ride_c&from=449&to=534&hide=motorRpm`), and keyboard shortcuts (press
`?`).

## Design

The UI is laid out like an analysis workstation (MoTeC i2, Foxglove, an IDE)
rather than a dashboard template: dense, quiet and data first.

- **Layout.** Panes with hairline borders and 36px title bars, a compact view
  header instead of a page title block, an icon sidebar, and a 24px status bar
  with the data source and its health, the cursor time, the selected window and
  the synthetic-data notice. The overview has an "At cursor" pane listing every
  channel's value at the shared cursor.
- **Colour.** Graphite canvas `#0C0D0F`, panes `#111316`, raised `#1A1C20`,
  hairlines `#24272C`. Red `#E3001B` is reserved for the active nav marker, the
  one primary button (Export), the selected ride and event bands on charts.
  Status colours (critical `#F04438`, warning `#F79009`, ok `#12B76A`) only
  mark status, as small dots or lightly tinted tags. KPI values stay neutral.
- **Type.** IBM Plex Sans for UI text in sentence case, IBM Plex Mono with
  tabular figures for numbers, timestamps and tool calls. No letter-spaced
  capitals, no display face.
- **Charts.** Stacked channels with the value at the cursor in each header,
  1.5px lines, faint gridlines, one shared crosshair, event bands as an 8% red
  tint with a thin top marker, and the demo temperature limit as a dashed amber
  line. The series colours were checked for colour-vision deficiency.
- **Focus.** Every focusable control shows a 2px red outline when reached with
  the keyboard, and none after a mouse or touch interaction (for example when a
  dropdown hands focus back to its trigger). The last input type is kept as
  `data-input-modality` on `<html>` by `src/hooks/use-input-modality.ts`.
  Dialogs and drawers return focus to the control that opened them.

Tokens live in `src/styles.css`; shared pieces (pane, KPI strip, severity dot,
segmented control, empty state, skeleton) are in
`src/components/common/ui-kit.tsx`, and the status bar in
`src/components/shell/status-bar.tsx`.

## Architecture

```
CSV file ──► src/lib/ingest.ts ──► Ride[] + quality report
                                   │
                 ┌─────────────────┴──────────────────┐
                 ▼                                    ▼
        src/lib/metrics.ts                    src/lib/events.ts
        (pure, unit-tested)                   (pure, unit-tested)
                 │                                    │
                 └──────────► Zustand store ◄─────────┘
                              src/store/
                                   │
            ┌──────────────┬───────┴──────┬──────────────┐
            ▼              ▼              ▼              ▼
        Overview /      Compare        Map replay      AI tools
        Events                                        src/lib/ai/tools.ts
                                                            ▲
                                           server route chooses tools only
                                           src/routes/api/agent.ts
```

- Data flows one way. Every number on screen, in the report and in AI answers
  comes from the same functions.
- `src/lib` is pure TypeScript with no UI imports, and never assumes equal time
  steps.
- All thresholds live in `src/config/thresholds.ts`.
- Charts are a small custom SVG component (`src/components/charts/time-chart.tsx`)
  with LTTB downsampling above 2,000 points, so five synchronized charts stay
  responsive.

## Data contract

One row per sample. Required columns:

| Column                          | Unit    | Notes                                                                             |
| ------------------------------- | ------- | --------------------------------------------------------------------------------- |
| `ride_id`                       | text    | Groups rows into rides                                                            |
| `elapsed_s`                     | s       | Time since ride start; need not be evenly spaced                                  |
| `speed_kmh`                     | km/h    | ≥ 0                                                                               |
| `motor_rpm`                     | rpm     |                                                                                   |
| `battery_temp_c`                | °C      |                                                                                   |
| `battery_voltage_v`             | V       |                                                                                   |
| `battery_current_a`             | A       | Positive = discharge, negative = regen                                            |
| `soc_pct`                       | %       | 0–100                                                                             |
| `latitude_deg`, `longitude_deg` | degrees | Out-of-range or `gps_valid = 0` rows keep their data but are not drawn on the map |

Optional: `event_label` (ground truth for tests only; the detector never reads
it) and `gps_valid`.

Rows with non-numeric or impossible values are rejected and counted. Duplicate
timestamps keep the first row. Unsorted rows are sorted. Every change is listed
in the data-quality drawer.

## How the numbers are computed

- **Power** = voltage × current / 1000 (kW). Positive is discharge, negative is
  regen.
- **Energy** is the trapezoidal integral of power over the actual time step of
  each pair of samples. Discharge and regen are summed separately; net energy is
  discharge − regen.
- **Gaps**: a step longer than 1.5 × the ride's median step is a gap. Gaps are
  skipped in integration (no energy or distance is invented across them) and a
  gap longer than 3 s becomes a `GAP` event.
- **Distance** integrates speed over time the same way. Average speed is
  distance ÷ integrated time.
- **ΔSOC** is last minus first SOC, in percentage points.

## Event rules (fictional demo thresholds)

| Rule        | Fires when                                                         | Severity                                                    |
| ----------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| `TEMP_HIGH` | Battery temperature above 50 °C for at least 5 consecutive samples | Critical if the peak is ≥ 5 °C over the limit, else warning |
| `SOC_JUMP`  | SOC rises more than 1.5 pp between two samples without regen       | Warning                                                     |
| `GAP`       | No samples for more than 3 s                                       | Info                                                        |

These values are made up for the demo. They are not limits of any real vehicle.

## AI assistant

- The model runs on the server (`src/routes/api/agent.ts`) through Lovable's AI
  gateway. The API key never reaches the browser.
- The model can only **choose tools**: `list_rides`, `summarize_ride`,
  `compare_rides`, `aggregate`, `get_events`, `get_samples`. The browser runs
  them on the loaded data and sends the results back. Up to 6 rounds per
  question.
- Every answer shows the tool calls, their raw results, and the source (file,
  ride, time window). A grounding check marks any number or time in the answer
  that does not appear in a tool result.
- The system prompt tells the model to use only tool results, name the ride and
  window, ask when the question is ambiguous, and not guess causes.
- **Deterministic mode**: without `LOVABLE_API_KEY`, or when the switch is on,
  a rule-based planner maps supported questions to the same tools and fills a
  fixed answer template. The suggested questions always work offline.

## Tests

`npm test` runs Vitest over `src/test/`:

- `metrics.test.ts`: trapezoidal integration on uneven steps, regen sign, gap
  skipping, windowed metrics.
- `events.test.ts`: each rule fires on the generated scenario and matches the
  ground-truth label; no false positives on the steady ride.
- `ingest.test.ts`: the bundled CSV equals the generator output; `bad_rides.csv`
  produces the expected rejections and warnings.
- `compare.test.ts`: B − A from unrounded values; the event count is never named
  the largest difference; notable differences state no causes.
- `ai-tools.test.ts`: tool results, ride resolution, the deterministic planner,
  the grounding check.
- `report-replay.test.ts`: report content, the simulated live feed matching the
  offline metrics, saved-view URLs.
- `app-routing.test.tsx`: every route renders.

## Known limitations

- Everything runs in the browser; a very large CSV (hundreds of thousands of
  rows) will be slow to parse.
- Review status and saved views are stored in `localStorage`, so they are per
  browser and not shared.
- Live replay is simulated from a recorded ride; there is no real socket.
- The AI grounding check matches numbers as written; it can flag a correct
  number that was rounded differently.
- The PDF export uses the browser's print dialog.

## Next steps

- Real live streaming over WebSocket or MQTT, reusing the replay verification.
- Server-side storage for rides, reviews and saved views.
- Role-based access (viewer, reviewer, admin) for review sign-off.
- Configurable thresholds per vehicle model, with versioning.

## Lovable

This project is connected to [Lovable](https://lovable.dev/projects/45d4e29b-dccc-4689-b38e-ed8f0dc30b70).
Changes pushed to `main` sync back to the Lovable editor.
