# Torn Sexy Advisor — Gym Panel Bug Fixes

Patched copy of [`puppetofhell/Torn-Sexy-Advisor`](https://github.com/puppetofhell/Torn-Sexy-Advisor)
**v5.6.9**, plus a self-contained test harness that proves the Gym Advisor panel can
fetch a real API key and render live data.

Four real bugs were found and fixed. All four are present in upstream v5.6.6.
Two further changes landed in v5.6.9: native panel sync and a full retheme.

> Version history: upstream **v5.6.6** → patched **v5.6.9**. Because the local
> version now exceeds GitHub's, the in-dashboard *⟳ Update* button correctly
> reports *"you are on a dev copy"* rather than prompting a downgrade.

---

## Bug 1 — API response shape mismatch (panel never got data)

Torn's `v1/user` endpoint returns `bars`, `perks`, `gym`, `workstats` and
`battlestats` as **flat top-level fields**. The script reads them **nested**.

| Upstream line | Code | Real API actually sends |
|---|---|---|
| 433 | `globalBarsData = data.bars \|\| {}` | `energy`, `nerve`, `happy`, `life` |
| 437 | `globalWorkStatsData = data.workstats \|\| {}` | `manual_labor`, `intelligence`, `endurance` |
| 465 | `data.perks \|\| {}` | `education_perks[]`, `faction_perks[]`, … |
| 466 | `data.gym \|\| {}` | `active_gym: 24` |
| 467 | battlestats | `strength`, `defense`, `speed`, `dexterity` |

### Symptoms

- All four status chips showed `✗` — except `Stats✓`, which was a **false
  positive**: battlestats has a flat fallback the other four lack.
- `Perks✓` was *also* a false positive. Upstream only checked that the key
  **exists**, so the string `'{}'` passed the check.
- Caches were literally written as `'{}'`, so nothing downstream could render.

### Fix

Added `normalizeTornUserPayload()` — flattens the flat response into the nested
shape every consumer expects. It is **idempotent** (never overwrites a response
that already carries the key) and is called at both transport boundaries:

- `startAnalysis` (dashboard path)
- `fetchGymLive` → `handle()` (gym panel path)

---

## Bug 2 — "Fetching…" locked forever

The auto-fetch path set `gymLive.attempted = true` but **never reset it on
success**, while the manual-button path *did* reset it (upstream line 5624).
The two paths disagreed, and the label keyed off the wrong flag.

Upstream line 5544:

```js
gymLive.attempted && gymLive.error ? '↻ Retry fetch'
: gymLive.attempted                ? 'Fetching…'
: '↻ Fetch live data'
```

After one auto-fetch, `attempted` is permanently `true`, so the label locks to
**"Fetching…"** even on success. Line 5568 had the same flaw for the status
line ("fetching your perks…").

### Fix

Introduced an explicit `gymLive.fetching` flag, set and cleared on **both**
paths. The label now reads:

```
fetching ? 'Fetching…' : error ? '↻ Retry fetch' : '↻ Fetch live data'
```

---

## Bug 3 (hazard) — scope, and a `catch` that lies

Worth flagging for any future contributor:

1. **`fetchGymLive` lives outside the dashboard closure.** A helper placed at
   4-space indent inside `initAdvisorLogic` *looks* top-level but is not —
   calling it from `fetchGymLive` throws
   `ReferenceError: normalizeTornUserPayload is not defined`.

   The upstream author already documented this exact trap at line 4270:

   > *must stay at TOP-LEVEL scope — the native panels call this from outside
   > the dashboard closure. Losing this definition made exactly those four
   > panels crash on injection.*

   Indentation is a reliable-looking liar in this file; brace-depth analysis is
   what proves scope. The helper now sits at **true top level**.

2. **The `onload` `catch` wraps both `JSON.parse` and `handle()`**, so *any*
   downstream error is mislabelled as `"unreadable API response"`. That
   swallowed the `ReferenceError` above and cost several debugging cycles.

---

## Bug 4 — Gym panel FOCUS ignored the selected ratio

Two different code paths both claimed to answer *"which stat should I train?"*,
using **independent algorithms**, and neither knew about the other:

| | Where | Algorithm |
|---|---|---|
| GymIQ "Train Next" (advisor) | `updateGoalRoadmap()` | largest **deficit vs the selected goal's target %** |
| `FOCUS` (gym panel) | line 5591 | **lowest raw stat value** |

```js
// old gym panel
const focus = entries.slice().sort((m, n) => m.v - n.v)[0];  // lowest number wins
```

The gym panel never read `goalSelector` or the persisted `twa_selected_goal` at
all, so changing the ratio re-rendered the advisor card but left the panel
permanently pointing at the smallest-numbered stat (Defense for most builds).

Both paths now call one shared top-level helper:

```js
getGoalTargetPercents(goal, { str, def, spd, dex })
```

- Defined at **top level** — same scope rule as `normalizeTornUserPayload`;
  `renderGymCard` lives inside `checkAndInjectGymAdvisor` and would otherwise
  throw `ReferenceError`.
- `updateGoalRoadmap()` had **17 inline `targetPercents = …` assignments removed**
  so the mapping exists in exactly one place and cannot drift.
- The gym panel re-rendered via a new `twaGymPanelRefresh` hook, because
  `renderGymCard()` is **not in scope** from the ratio-change handlers (two of
  them: `#goalSelector` and `#twa-native-goal-select`).
- **No goal saved → equal 25% targets → largest deficit == lowest raw stat**,
  so the previous behaviour is preserved exactly as the fallback.

### Verified (all 12 goal ids, 0 console errors)

`baldr_dex`/`baldr_def`/`baldr_ratio`/`pure_balanced`/`gymi_heavy_specialist`/
`hank_def`/`hank_spd`/`se_rush` → **Defense** ·
`baldr_str`/`baldr_spd`/`hank_dex`/`hank_str` → **Strength**

Every one matches an independent recomputation of the GymIQ formula.

> Known limitation: `se_rush` is a single-stat milestone mode rather than a
> ratio, so the panel falls back to the neutral equal-25% default.

---

## v5.6.9 — native panels follow the main advisor

`runEmbedChecks()` only ran on load and on SPA navigation, so after a
re-analysis or a goal-ratio change the main advisor updated while the five
non-gym native panels kept whatever they had first rendered.

Added a top-level `twaNativePanelsRefresh()` that:

1. removes the five wrapper nodes — `twa-native-mods-advisor`, `-ammo-`,
   `-merits-`, `-inventory-cleaner`, `-stocks-`
2. refreshes the gym panel **in place** via `twaGymPanelRefresh()` rather than
   re-injecting it — re-injection would reset the per-injection `gymLive` latch
   and trigger a second, unnecessary API fetch
3. re-runs `runEmbedChecks()`

It is called from `startAnalysis` (immediately after `GM_setValue('twa_last_analysis', …)`)
and from the `#goalSelector` change handler, where it replaces the older
gym-only hook.

**Verified live:** status chips `✗✗✗✗ → ✓✓✓✓`, FOCUS tracked `baldr_dex → hank_str`
(Defense → Strength), **6 API calls total = Analyze's own batch**, 0 gym
self-fetches, 0 console errors.

---

## v5.6.9 — retheme to Torn's own visual language

Applied to every surface: the modal, all six native panels, and the launcher.

| Token | Before (Material-ish) | After (Torn) |
|---|---|---|
| Corner radius | 3–30px, 114 sites | `border-radius:0` — Torn panels are flat |
| Body / window | `#121214` near-black | `#121212` |
| Panel shell | `#1c1c22` | `#5a5a5a` |
| Recessed block | `#1f1f27`, `#15151a`, … (13 tokens) | `#383838` |
| Border | `#2e2e38` | `#444444` |
| Accent | `#ff9900` orange (50 sites) | `#cc0000` fill / `#ff5252` text |
| Font | `-apple-system, "Segoe UI", Roboto` | `Verdana, Arial, Helvetica, sans-serif` |
| Header bar | flat grey | `linear-gradient(#6d6d6d → #494949)` |

Three details worth knowing:

- **The accent is split by role.** `--accent-orange` was one token used as
  *fill* (26 sites) and as *text* (45 sites). A single value cannot serve both —
  red text on a red fill is invisible. The variable now holds `#cc0000`
  (fills, borders) and every `color: var(--accent-orange)` was rewritten to the
  lighter `#ff5252`, which stays readable on `#121212` and on grey.
- **Torn's signature red top edge.** All six panel shells and the modal got
  `border-top: 3px solid #cc0000` in place of a coloured left border.
  (A `border-left` on `.advice-item` was deliberately left alone — it is a
  quote marker paired with `padding-left`, not a shell.)
- **Contrast flip.** 13 sites that set `background:#ff9900; color:#000` were
  rewritten to `background:#cc0000; color:#fff` so no red fill kept black text.

The pass was scripted rather than hand-edited, and reported its own counts
(114 radii, 49 accent-text rewrites, 6 shells, 0 leftovers), then re-checked
for a BOM, CRLF drift and line count.

---

## Test harness

No Tampermonkey install required — the three GM APIs are stubbed.

| File | What it does |
|---|---|
| `gym-sim-live.html` | **Use this one.** Real `fetch()` pass-through to `api.torn.com`. Enter your own Limited (Level 2) key. |
| `gym-sim.html` | Scenario A — mock API, deterministic, for verifying the render math. |
| `gym-sim-real.html` | Scenario B — page-fetch fallback + graceful degradation with no key. |
| `script.js` | The patched v5.6.9 userscript under test. |

### How to run

1. Open `gym-sim-live.html` in a browser.
2. Paste your key into the panel input and press **Enter** (the key saves on
   `change` — Enter or blur — not per keystroke).
3. Click **Analyze Combat Profile**, or let the panel auto-fetch.

Expected: four green chips, fetch button disappears, live gains rendered.

### Verified results

Against a real key, with **0 console errors**:

| Cache | Result |
|---|---|
| `twa_cached_bars` | 4 keys — energy 85/150, happy 4957/5025 |
| `twa_cached_perks` | 8 buckets — education 60, faction 21, merits 17, enhancer 15, job 7, property 4, stock 2 |
| `twa_cached_gym` | `active_gym: 24` → George's (auto-detected) |
| `twa_cached_battlestats` | 4 stats, 2.51B total |

Gain math independently re-derived outside the script:

- `per100E ÷ perTrain = 10` exactly, for every stat
- Monthly = `250,000 × 15 trains × 30 days = 112.5M` vs panel's **112.48M**
  (rounding)
- Focus = lowest stat = Defense; `468M ÷ 783M = 59.8%` → panel's
  "60% of top stat"

---

## Notes

- `sim/script.js` is **5,931 lines** — upstream v5.6.6 (5,747 lines) plus these fixes
  and the v5.6.9 sync/retheme work.
- No diagnostic/`console.error` scaffolding remains.
- Files are UTF-8 **without BOM**. (Windows PowerShell 5.1 `Get-Content` reads
  no-BOM files as ANSI and will *display* them as mojibake — the bytes are fine.)
- The API key is sent in the URL path to `www.lol-manager.com` on some paths —
  a pre-existing upstream concern, not introduced here.
