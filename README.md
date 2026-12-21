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

| Page          | What to look at                                                               | Screenshot                                                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ride Overview | KPI cards with sparklines, synchronized charts, event investigation cards     | <img src="docs/screenshots/after/ride-overview.png" alt="Ride Overview: six KPI cards, synchronized charts and the event panel" width="480">                      |
| Investigate   | Event selected: charts zoomed, values at the peak, review status and note     | <img src="docs/screenshots/after/ride-overview-investigate.png" alt="Ride Overview zoomed to the temperature excursion with the investigation card" width="480">  |
| Events        | Counts that filter, search, severity, rule and review filters, sortable table | <img src="docs/screenshots/after/events.png" alt="Events list with stat cards, filters and the sortable table" width="480">                                       |
| Event detail  | Summary cards, supporting telemetry, raw samples, review, rule and evidence   | <img src="docs/screenshots/after/event-detail.png" alt="Event detail for the Ride C temperature excursion" width="480">                                           |
| Compare Rides | Delta cards, side-by-side table, notable differences, overlaid signals        | <img src="docs/screenshots/after/compare.png" alt="Compare Ride A and Ride C" width="480">                                                                        |
| Map Replay    | Route coloured by speed, events on the route, playback, synchronized charts   | <img src="docs/screenshots/after/map-replay.png" alt="Map replay with the cursor at the temperature peak" width="480">                                            |
| AI Analysis   | Scope bar, answer with chart, function calls in the evidence panel            | <img src="docs/screenshots/after/ai-analysis.png" alt="AI analysis answering when the maximum battery temperature occurred, with the evidence panel" width="480"> |
| Data Quality  | Validation summary of the loaded file and the CSV data contract               | <img src="docs/screenshots/after/data-quality.png" alt="Data Quality page with the validation summary and data contract" width="480">                             |

Every page, the upload dialog and the report preview are in
[`docs/screenshots/after/`](docs/screenshots/after/) (1440×900), with a
1920×1080 set in [`after/1920/`](docs/screenshots/after/1920/) and loading,
empty, error and keyboard-focus states in
[`after/states/`](docs/screenshots/after/states/). Phone-width (390 px) captures
are in [`after/mobile/`](docs/screenshots/after/mobile/). The first design is
kept in [`docs/screenshots/before/`](docs/screenshots/before/) for comparison.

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

1. **Upload a broken file.** Click **Upload CSV** in the top bar, then **Try a file with errors**.
   The summary shows 7 rejected rows, each with its line number and reason,
   plus a gap, an unsorted ride and a GPS dropout. Click **Load anyway**:
   nothing is dropped silently.
2. **Load the demo.** Click the dataset card at the bottom of the sidebar (it
   opens **Data Quality**), then **Load demo data**.
3. **Open the temperature event.** Go to **Events** and click **Investigate** on
   Ride C · `TEMP_HIGH`. Peak 57.9 °C at 08:11, the rule that fired, and the
   ground-truth label the detector never read.
4. **Compare Ride A and Ride C.** Go to **Compare Rides**. Peak temperature is
   17.9 °C higher in Ride C; each notable difference links to its chart window.
5. **Ask the AI.** Go to **AI Analysis** and ask "When did the maximum battery
   temperature occur?" (also a suggested question). The answer: 57.9 °C in
   Ride C at 08:11.
6. **Show the evidence panel.** It lists the call
   `aggregate(metric=battery_temp_c, op=max, rides=all)`, its result for every
   ride, the raw JSON, and the check that every number in the answer came from
   a function result. Without `LOVABLE_API_KEY` the same call runs in
   deterministic mode.
7. **Export the report.** Click **Export Report** (the cyan button, top right),
   then **Download .md** or **Download PDF**.

## Pages

- **Ride Overview** (`/`): six KPI cards (distance, average speed, net energy,
  battery temperature, SOC change, events), each with a sparkline and a status
  line, then synchronized charts on the left and the event panel and sample
  inspector on the right. Charts share one cursor and one zoom: drag across any
  chart to zoom everything, KPIs included. Signals can be shown or hidden, the
  charts expanded to a large view, and a table shows the raw samples.
  **Investigate** on an event card zooms to the event ± 60 s, shows the values
  at its peak and lets you set a review status and note.
- **Map Replay** (`/map`): the GPS route coloured by speed, battery temperature
  or battery power, with start, finish and event markers. Hover the route or the
  charts, or press play (1×, 5×, 10×, 20×). Clicking an event flies the map to
  its location and pins the cursor at its peak. Samples without a valid position
  leave a hole in the line; a ride with no GPS shows a no-GPS state instead of
  an invented route.
- **Compare Rides** (`/compare`): ride A and ride B pickers with a swap button,
  delta cards and a side-by-side table (B − A from unrounded values), notable
  differences that open the matching chart window, and overlaid signals on
  elapsed time. Observations only, no causes.
- **Events** (`/events`) and **Event detail** (`/events/$eventId`): counts of
  total, critical, warning and reviewed events (each also works as a filter),
  search, ride, severity, rule and review filters, and a sortable table. The
  detail page shows summary cards, the supporting telemetry, raw samples (also
  as CSV), the rule and threshold, and review actions with a note (kept in this
  browser), plus **Ask AI** and **Open in overview**.
- **AI Analysis** (`/ai`): see below.
- **Methodology** (`/methodology`): how each number is computed, every
  threshold, the data contract and the list of automated checks.
- **Data Quality** (`/data-quality`): the validation summary of the loaded file
  (accepted and rejected rows with reasons, missing fields, timestamp issues,
  gaps) and the CSV data contract, with a sample CSV to download.

Also: **Upload CSV** (drag and drop or browse, progress, a validation summary
before anything is replaced, a sample CSV and a deliberately broken
`bad_rides.csv`), **Export Report** (Markdown, or PDF via the print dialog),
**live replay** (a simulated stream that ends with a check that the replayed
metrics match the offline ones), **saved views** that can be shared as a URL
(`/?ride=ride_c&from=449&to=534&hide=motorRpm`), and keyboard shortcuts (press
`?`).

## Design

A dark engineering workspace: dense, calm and data first. Colour is used for
data and status, not decoration. No gradients, glow or glass effects.

- **Layout.** A collapsible 232 px sidebar (Workspace: Ride Overview, Map
  Replay, Compare Rides, Events, AI Analysis; Reference: Methodology, Data
  Quality) with the active dataset card at the bottom. A top bar with the
  breadcrumb, ride and time-range selectors, Upload CSV and the one primary
  action, Export Report. Pages open with a 26 px title and a one-line
  description; content sits in 12 px-radius panels on an 8 px spacing grid.
- **Colour.** Background `#0B1017`, sidebar `#101720`, surfaces `#151E29` and
  `#1B2633`, borders `#293544`; text `#F1F5F9`, `#A5B2C3`, `#77869A`. Cyan
  `#35C5D9` is the accent (active nav, primary button, focus ring, selection);
  blue `#5795FF` is ride A in comparisons. Status colours (critical `#F05D65`,
  warning `#F5B942`, ok `#38C793`) always come with a text label or icon.
- **Type.** Geist for UI text with tabular figures for values, Geist Mono for
  timestamps, IDs and tool calls. KPI values 30 px, body 14 px, chart labels
  12 px.
- **Charts.** Custom SVG, stacked on one elapsed-time axis, 1.75 px lines, no
  smoothing, faint gridlines, one shared cursor, event bands tinted by
  severity, and thresholds as neutral dashed lines with a "Demo limit" tag. The
  series colours (speed `#35C5D9`, RPM `#B98AF5`, temperature `#F59E5B`, power
  `#3D7BF0`, SOC `#D8E06A`; rides A `#5795FF` and B `#E879A6`) were checked for
  colour-vision deficiency against the panel colour.
- **Responsive.** Checked at 1920, 1440, 1366, 768 and 390 px wide with no
  horizontal page scroll. Below 1024 px the sidebar becomes a drawer. On phones
  the events table becomes a card list.
- **Focus.** Every focusable control shows a 2 px cyan outline when reached
  with the keyboard, and none after a mouse or touch interaction (for example
  when a dropdown hands focus back to its trigger). The last input type is kept
  as `data-input-modality` on `<html>` by `src/hooks/use-input-modality.ts`.
  Dialogs return focus to the control that opened them.

Tokens live in `src/styles.css`. Shared pieces (page header, panel, metric
card, status badges, severity tags, segmented control, empty and error states)
are in `src/components/common/ui-kit.tsx`; the sample inspector and sparklines
are in `src/components/common/sample-inspector.tsx` and
`src/components/charts/sparkline.tsx`.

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
on the Data Quality page.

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
