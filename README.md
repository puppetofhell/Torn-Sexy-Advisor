# Torn Sexy Advisor — Gym Panel Bug Fixes

Patched copy of [`puppetofhell/Torn-Sexy-Advisor`](https://github.com/puppetofhell/Torn-Sexy-Advisor)
**v5.6.6**, plus a self-contained test harness that proves the Gym Advisor panel can
fetch a real API key and render live data.

Two real bugs were found and fixed. Both are present in upstream v5.6.6.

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

## Test harness

No Tampermonkey install required — the three GM APIs are stubbed.

| File | What it does |
|---|---|
| `gym-sim-live.html` | **Use this one.** Real `fetch()` pass-through to `api.torn.com`. Enter your own Limited (Level 2) key. |
| `gym-sim.html` | Scenario A — mock API, deterministic, for verifying the render math. |
| `gym-sim-real.html` | Scenario B — page-fetch fallback + graceful degradation with no key. |
| `script.js` | The patched v5.6.6 userscript under test. |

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

- `sim/script.js` is **5,815 lines** — upstream v5.6.6 plus these fixes.
- No diagnostic/`console.error` scaffolding remains.
- Files are UTF-8 **without BOM**. (Windows PowerShell 5.1 `Get-Content` reads
  no-BOM files as ANSI and will *display* them as mojibake — the bytes are fine.)
- The API key is sent in the URL path to `www.lol-manager.com` on some paths —
  a pre-existing upstream concern, not introduced here.
