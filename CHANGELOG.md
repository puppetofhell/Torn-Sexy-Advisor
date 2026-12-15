# Changelog

All notable changes to Torn Advisor.

## v5.6.32 — Torn scripting-rules / API ToS compliance

- **Removed every non-API request to Torn.** The Mission Shop advisor no longer POSTs to `/item.php` or GETs `itemsModsData` (`getUserUpgrades` / `getAllUpgrades`); it now judges rewards from the shop rows Torn already rendered (including the owned count shown on each row). No `rfc_v` cookie forwarding. Refresh is now a DOM-only **Rescan**.
- **API ToS disclosure table at the key field.** The dashboard now shows the 5-column table (Data Storage, Data Sharing, Purpose of Use, Key Storage & Sharing, Key Access Level) right under the key input.
- **BSP key sharing is opt-in.** Sending your key to `www.lol-manager.com` for target stat predictions now requires ticking the box under the key field; it is **off by default**. While off, `twaBsp` resolves `null` without any network call.
- **Invalid keys are removed on error.** API error codes 2 (incorrect key), 13 (disabled for inactivity) and 18 (paused by owner) clear `twa_torn_key` and the key input, show an in-page notice and stop retries.
- **Replaced `alert()` with an in-page toast** (`twaToast`), so the script never freezes Torn's timers or pops browser dialogs.
- New `tests/compliance-sim.html` harness; `tests/shop-sim.html` now fails if any fetch/XHR is made; `tests/profile-sim.html` opts in to BSP for its scenarios and adds a `bspoff` check.

## v5.6.31 — no more needles on cheap targets

- Needles are now gated by matchup cost. They are only suggested when the target is **90%+ of your TBS**, when stats are unknown, or when that player has actually beaten you before.
- On a favourable target the plan says the opposite: *"Skip the needle too — at 56% of your TBS it costs more than it adds."*
- Added a **Needles are pricey** bullet to the evidence panel for those fights, so it is clear the omission is deliberate.
- New `edge` harness scenario with `NO_NEEDLE_CHEAP` and `CHEAP_NOTE` checks.

## v5.6.30 — needle advice for even fights

- Stopped contradicting itself: an even fight no longer says "one temp is worth its slot" and then "no temp" in the same breath.
- When a debuff temp would not change anything (you already move first, or the gap is small), the plan now names the **stat-booster needle** that fits your build instead of going silent:
  - Strength-heavy → **Epinephrine** (Strength +500% for 120 s)
  - Speed-heavy → **Melatonin** (Speed +500% for 120 s)
  - Dexterity-heavy → **Tyrosine** (Dexterity +500% for 120 s)
  - Defence-heavy → **Serotonin** (Defence +300% and +25% max life for 120 s)
  - Flat build → Epinephrine, because Strength is the damage stat.
- The "Why this plan" panel now has a **Damage lever** bullet explaining which needle to use and why.
- Needles require BIO3420 Bachelor of Biology — the plan says so.
- New `even` harness scenario and checks `EVEN_MATCH`, `NO_CONTRADICTION`, `NEEDLE_SPEED`.

## v5.6.29 — smarter target game plan

- Temps are now **conditional**. The dossier no longer tells you to throw a Flash Grenade on turn 1 at every target.
- The opener is chosen from your Speed share, the target's inferred build, and the stat ratio. If you already move first, or the gap is too big to fix with utility, it tells you to skip the temp and save it.
- Ammo now follows their defence habit (Piercing vs. armor, Hollow Point vs. low defence) instead of a fixed default.
- The plan references **your archived fights with that player** and adjusts: 2-0 becomes "repeat what worked", 0-2 becomes "do not repeat a straight damage race".
- When you have beaten a target before, the dossier no longer says "skip" purely on a stat gap — it flags the risk but trusts your record.
- Added an **armor clause** from their special-ammo history and your own Defence share.
- Fixed duplicated timing advice when the target is already hospitalized or jailed.
- New `profile-sim.html` scenarios (`farm`, `rogue`) and harness checks: `NO_BLIND_FLASH`, `FARM_NO_TEMP`, `PEPPER_FOR_ROGUE`.

## v5.6.28 — launcher becomes a compact edge tab

- The floating pill is now a slim **edge tab**: only the ⚔️ icon is shown, docked flush to the left edge at 40% viewport height.
- It expands to **Torn Advisor** on hover or keyboard focus, so it no longer covers Torn's sidebar, buttons or chat.
- Still draggable; a dragged position is remembered. Double-click docks it back to the left edge.
- Keyboard accessible: `Tab` to the tab, `Enter`/`Space` opens the dashboard.
- Fixed the dashboard header title, which still read "Torn War & Combat Advisor".

## v5.6.27 — launcher moved to the left edge

- Floating **Torn Advisor** button now defaults to the **left edge** of the page instead of the bottom-right corner.
- Fixes overlap with Torn's bottom-right chat buttons and keeps the button clear of the chat panel.
- Drag, saved position and double-click reset still work; a saved position from v5.6.26 is kept as-is.

## v5.6.26 — Torn Advisor: share-ready packaging

Renamed to **Torn Advisor**, fixed the floating launcher, and cleaned up distribution. No panel logic or layout changes.

- Renamed the userscript to **Torn Advisor** (launcher, dashboard header, release docs). If you already had the old name installed, remove the old "Torn War & Combat Advisor" entry in Tampermonkey to avoid running two copies.
- Launcher now defaults to a slot **above Torn's bottom-right chat bar**, so it no longer covers the chat buttons.
- Launcher is **draggable**, remembers its position across reloads, and snaps back above the chat bar on double-click.
- Added a user-facing README with install, usage, privacy and troubleshooting.
- Published all six offline test harnesses at the repository root.
- Archived the old v5.0.0 code review under `docs/REVIEW-v5.0.0.md`.
- Added an MIT license.

---

## Historical development notes (v5.6.6 → v5.6.25)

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

## v5.6.10 — removed tabs, and the palette pass the retheme needed

### Two tabs removed

**Activity & Lifestyle** (`twa-tab-activity`) and **Property & Income**
(`twa-tab-property`) are gone, with everything they dragged along:

| Removed | Where |
|---|---|
| 2 tab buttons | `TWA_EMBEDDED_HTML` tab-bar |
| 2 tab panes + their `TAB 6`/`TAB 7` comments | `TWA_EMBEDDED_HTML` |
| 2 `safeRender(...)` calls | render pipeline |
| `renderActivityAndLifestyle()` (128 lines) | closure scope |
| `renderPropertyAndIncome()` (71 lines) | closure scope |

Pre-flight asserted each identifier existed exactly where expected before any cut
(renderers ×2 = call + definition, pane/button ids ×1, inner ids ×1), and that the
only `openDashboard(...)` callers are `gear`, `merits` and `economy` — so nothing
could navigate to a pane that no longer exists. `switchTwaTab()` is guarded with
`if (targetBtn)` / `if (targetTab)`, so a stale caller degrades instead of
throwing. The 5 inner container ids (`twa-activityBars`, `twa-propertyBreakdown`,
…) had no references outside their own panes.

The removed block was verified to contain **no closure-level declarations other
than the two functions** — every `const` inside was function-scoped, so no shared
helper was lost. `escapeHtml` (line 42) was never inside it.

**Verified:** 6 buttons ↔ 6 panes one-to-one, every tab switches to its own
non-empty pane, 0 errors.

### Tab bar overflow

Six tabs still measured **1010px inside a 950px bar**, so *Missions* was clipped
behind a horizontal scrollbar. `.tab-btn` padding went `10px 18px → 10px 12px`;
the bar now measures **950 / 950 — exact fit**.

> Note: the `padding: 8px 12px` rule that looks like a fix is inside
> `@media (max-width: 640px)` and never applied on desktop.

### Palette completion pass

The v5.6.9 retheme had been driven by a hand-enumerated token list, which
**missed a whole second family** — 24 bluish dark surfaces from the original
Material palette (`#17171d`, `#2a2a35`, `#282833`, `#3e3e4e`, …).

Because the correct target depends on the property, the pass is **role-aware**:

- **border** declarations → `#444444` (matched *inside* `border…:` only, so a
  token used as both border and background maps correctly — `#2a2a35` is
  9 borders + 2 backgrounds)
- native-panel header gradients `#282833 → #1e1e26` → `#6d6d6d → #494949`,
  matching the modal header
- remaining surfaces → neutral ladder `#2a2a2a` / `#383838` (same lightness,
  blue cast removed)
- bluish text `#9a9aa5`, `#b0b0c0` → `#d5d5d5`

Distinct hex tokens went **80 → 53**, residue check clean.

> Trap: `#039` is **not a colour** — it is the `&#039;` HTML entity inside
> `escapeHtml`. The pass asserts its count is exactly 1 and leaves it alone.

---

## v5.6.12 — torn.com-verified dark theme

Every colour in this pass was taken from torn.com's own stylesheets (fetched
`dark_mode/vars.css` + 12 further sheets), not pixel-guessed.

| Role | Was | Now (torn source) |
|---|---|---|
| Page background | `#121212` | `#191919` |
| Panel / card | `#5a5a5a` | `#333333` (`--card-bg`) |
| Borders | `#444444` | `#444444` (unchanged) |
| Title gradients | `#6d6d6d → #494949` | `#555555 → #333333` |
| Inset / track | `#2a2a2a` | `#242424` (torn header bar) |
| Accent (`--accent-orange`, primary buttons, borders) | `#cc0000` red | `#82c91e` (torn `--default-green-color`) |
| Status / health green | `#4caf50` | `#82c91e` (torn `--user-status-green-color`) |

Key rules applied:

- **Semantic split.** `#cc0000` red stayed only where it means *danger*:
  OFFENSE badge, hospital/error/warning text, verdict default, top-up cost,
  live-BSP border. Primary buttons, launcher, panel border-tops and S-TIER
  badges went green.
- **The 4 warning sites** were re-pointed to `var(--accent-red)` *before* the
  accent var flipped, so they stay red.
- **Contrast rule:** light fills (`#82c91e`) get `color:#000`; dark fills keep
  white. The verdict badge derives its text from the fill colour at render time.
- **Recorded-but-rejected:** `#00ff00`, `#363f36` and `#2a2a2a` do not exist
  anywhere in torn's CSS — `#2a2a2a` had been TWA's own invention (13 sites)
  and was replaced with torn's verified `#242424`.
- Retired tokens now count **0** across the file: `#4caf50`, `#2a2a2a`,
  `#121212`, `#5a5a5a`, `#6d6d6d`, `#494949`, `rgba(76,175,80…)`,
  `rgba(204,0,0…)`.

---

## v5.6.13 — readability pass (takeaway first, prose on demand)

The panel had accumulated self-explanatory text that users read once and then
skip forever. This pass trims first-read volume without losing information.

| Site | Was | Now |
|---|---|---|
| Header subtitle | 100-char feature list | `Ranked War Optimizer for Torn City.` |
| War Scanner description | 2-line "what this box does" div | removed (heading + button already say it) |
| Gym Ratio description | "Calculates exact stat targets…" div | removed |
| Enemy Scout description | "…directly from your installed BSP userscript cache or mathematical energy model:" | `Enter an enemy Torn User ID for their Predicted Total Battle Stats (TBS).` |
| Training Economy description | 3-stage paragraph | one-line `Stage roadmap:` chain |
| Defend Win Rate explainer | 3–4 sentence essay always visible | verdict + numbers stay; the essay is collapsed behind a `<details>` "Why?" toggle (all 4 branches) |

Rules applied:

- **Delete** a description when the heading and button already imply the action.
- **Trim to the instruction** when the user must act (enter an ID).
- **Collapse, don't delete**, explanatory prose — one click away instead of zero.
- Verdict lines, numbers, tables, badges and data-driven advice items are
  untouched; only static first-read prose changed.

Verified: `SYNTAX_OK` (headless Chrome `new Function()`), UTF-8 no BOM,
LF-only, forbidden colours still 0, `#cc0000` still exactly 8 danger sites.

---

## v5.6.14 — Mission Shop buy advisor (native Missions-page panel)

A seventh native embed, injected on `page.php?sid=missions` **between Duke's
mission list (`#missionsMainContainer`) and the buyable-items shop
(`#viewMissionsRewardsContainer`)**. It scans every reward row Torn renders,
cross-references what we already own, and gives one verdict per row:
**BUY / MAYBE / SKIP / AVOID**.

### What it reads

| Source | How | Why |
|---|---|---|
| Shop rows | DOM `.rewards-list > li` + `data-ammo-info` JSON, plus `.title` cost, `.tt-mission-reward-owned`, `.tt-mission-reward-total/-points`, `.short-time` | the offers themselves |
| Credit balance | `#viewMissionsRewardsContainer .title-black` → `Available Rewards N` | blocks a BUY we cannot afford |
| Owned items | `POST /item.php` `step=getNotAllItemsListWithoutGroups` (paginated 100/page) | "you already hold 192" |
| Owned mods | `GET /page.php?sid=itemsModsData&step=getUserUpgrades` | which mod is on the slot now |
| Mod catalogue | `GET /page.php?sid=itemsModsData&step=getAllUpgrades` | `stage`/`effectDesc` for the tier test |

The last two need the `rfc_v` cookie forwarded as an `rfcv` query token **and**
an `X-Requested-With: XMLHttpRequest` header — without the header Torn answers
`"This page is not available on direct request"`. The inventory POST needs
neither. All same-origin: **no API key, no third party.** Inventory/mod
responses are cached in GM storage (15 min / 24 h for the static catalogue) and
the panel's own **Refresh** button clears them.

### Verdict rules

- **Ammo** — same fit rules as the Ammo Locker: Strength→Tracer,
  Speed/Dex→Hollow Point on primaries and Piercing on secondaries,
  Defense→Piercing. Then: skip if the equipped guns cannot fire it, skip above
  1,000 rounds already owned, and Incendiary (flat damage + burn) is never in
  the fit trio.
- **Weapon mod** — must pass **all three**: it fits a gun we actually have
  equipped (the shop row lists compatible weapons); it sits in the current
  build's S or A tier from `getModSynergyData` (Avoid tier → red **AVOID**);
  and it is **strictly better than the mod we already own on that line**
  (`type × subType`).
- **Item** — ranked by Torn's own `Credit value` (market value ÷ credits);
  skip once we already hold 100+, buy at the top of the shop, MAYBE when we own
  none and the rate is fair.

The tier test uses **`stage`, not `value`**: value is only populated for some
lines (brakes, suppressors, lights and grips all store `0`, every sight stores
`1`), so it cannot order a line. `stage` is Torn's own tier counter and rises
with quality — `Standard Brake` stage 1 → `Heavy Duty Brake` stage 2 →
`Tactical Brake` stage 3.

### Verified (live DOM shape + stubbed endpoints, headless assertions)

Injected after `missionsMainContainer`, 6 rows, summary
`2 of 6 worth buying • 1 maybe • 13,432 cr available`:

| Row (Strength build) | Verdict |
|---|---|
| 12 Gauge Incendiary | SKIP — off-plan, build wants Tracer |
| Morphine ×25 | SKIP — already stocked, 192 on hand |
| Flexible Body Armor | MAYBE — own none, $12,064 per credit |
| First Aid Kit ×50 | SKIP — already stocked, 196 on hand |
| 12 Gauge Tracer ×250 | **BUY** — fits: Benelli M4 Super |
| Standard Brake | **BUY** — fills an empty slot, S-tier |

Branch coverage also asserted: gear-fit failure → *no gun you have equipped
takes this mod*; already owned → skip; higher tier owned → *your Heavy Duty
Brake is at least as good*; better tier on offer → *beats your Standard Brake*;
switching the goal selector to Defense Tank re-renders (brake → *no synergy*,
tracer → *wants Piercing*), persists `twa_selected_goal`, and Refresh reloads
without error.

---

## v5.6.15 — Gym gains corrected above the 50M stat cap

The Gym Advisor's per-train numbers were roughly **9× too high** for any stat
above 50M. A 507M Strength at George's reported **+257.0K**; an independent
calculator (torntraining.com) reports **+27,587** for the same inputs.

### Cause

`computeGymGain` used the Vladar/wiki formula with the **raw** stat:

```
gain = Modifiers × GymDots × E/train × [ (a·ln(happy+b) + c)·stat + d·(happy+b) + e ]
```

That stat term is **linear**, and the constants were fitted when gym gains
hard-stopped at 50,000,000 per stat. On **02/08/22** Chedburn removed the cap
and replaced it with *diminishing* weight above it — the wiki formula was never
re-fit. Feeding 507M into the linear term therefore over-predicts by ~9×, and
the error grows with the stat.

### Fix

New helper `gymEffectiveStat()`, applied inside `computeGymGain` so both call
sites (per-train and the monthly projection) are corrected at once:

```js
// for S > 50,000,000 only; below that the cap never applied
S_eff = 50,000,000 + (S − 50,000,000) / (8.77635 × log10(S))
```

### Why this constant

`8.77635` inverts Chedburn's own published monthly-growth table (1500 e/day,
George's, full PI happy, no Steadfast). Replaying that regime gives:

| Stat | Old (hard cap) | Our corrected model | Chedburn official |
|---|---|---|---|
| 50M | 211.75% | 199.70% | 211.75% |
| 100M | 103.35% | 101.27% | 108.05% |
| 1B | 10.33% | 12.38% | **12.87%** |
| 5B | 2.07% | 4.32% | **4.47%** |
| 10B | 1.03% | 3.26% | **3.37%** |
| 1T | 0.01% | 1.90% | **1.97%** |

Measured with Chedburn's own regime (1500 e/day, George's 7.3 dots/10E, mod
1.0). Every row lands within **4–6%** of official — a uniform offset from the
happy assumption in the check harness (5000 vs his fully-upgraded PI), *not*
from the correction: the ratio holds flat at 0.96–0.97 from 1B to 1T, so the
shape of the curve is right. The 100M row is the loosest (0.94) because the fit
is anchored at 1B+.

### Verified — matches an independent calculator to 0.00%

Same inputs on both: George's (7.3 dots, 10E), happy 5025, mods
1.11 / 1.1817 / 1.16 / 1.11.

| Stat | Before (wrong) | After | torntraining.com | Δ |
|---|---|---|---|---|
| Strength 507.97M | +257.0K | **+27,587** | +27,587 | 0.00% |
| Defense 474.97M | +253.3K | **+29,152** | +29,152 | 0.00% |
| Speed 752.85M | +398.0K | **+30,387** | +30,387 | 0.00% |
| Dexterity 782.91M | +431.8K | **+29,258** | +29,258 | 0.00% |

`/100E` and the monthly figure derive from the same call, so they shift by the
same factor. Sub-50M stats are untouched (the helper passes them through).

Gates: `SYNTAX_OK`, 432,004 bytes, UTF-8 no BOM, LF-only, forbidden colours 0.

---

## v5.6.16 — review-fix pass (firearm filter, live SE pricing, live perks)

A full read-through review of v5.6.15 found no blockers — everything below is
correctness, robustness and palette polish from the agreed fix list.

### Correctness

- **The firearm filter never matched melee.** The ammo advisors gated on
  `sub_type !== 'Melee'`, but Torn's weapon sub_types are
  `Clubbing / Piercing / Slashing / Mechanical` (+ `Temporary`) — there is no
  literal `Melee`. Every melee weapon was counted as a firearm, producing
  false "no special ammo loaded" warnings and nonsense ammo advice for melee
  builds. New shared `isFirearmItem()` excludes the four real melee classes.
  It is a strict subset of the old predicate, so no firearm can be newly
  excluded.
- **Voracity is no longer assumed.** Booster ROI and the MCS energy valuation
  hardcoded `×1.5` for the +50% energy-drink perk. `getEnergyDrinkMultiplier()`
  now reads the player's live `perks` buckets (Voracity / Excursion / energy
  drink `%`) and defaults to 1.0 — players without the perk get honest $/E
  instead of inflated ones, and the footnote reports the multiplier actually
  used.
- **Gym-modifier perk parsing broadened.** Accepts "bonus" / "increase" /
  "boost" phrasings (not just the literal "gain"), still skips gym
  *experience*, and prefers the percentage governed by "by" when a string
  carries more than one.
- **SE prices are live.** "~$460M" and "$30.67 / stat" hardcoded in the
  Recommended Next Buy card and the 1.5B diagnosis/ROI table now read the
  live market price via `getSeMarketPrice()` (Boxing Gloves 330 / Dumbbells
  331 / Skateboard 329 / Parachute 106, fallback $450M).
- **API key URL-encoded** in every v1/v2/market/stock/points URL — a key with
  special characters can no longer truncate a selection or leak into the
  query structure.

### Robustness

- **`twaFetch` gained the page-fetch fallback** the gym panel already had:
  bridge absent / erroring / timing out (8s watchdog) recovers through a
  page-side `fetch` (api.torn.com sends permissive CORS), so one wedged GM
  bridge can no longer fail every panel at once.
- **Route gates tightened** behind a shared segment-aware `twaOnPage()`
  helper: `includes('stock')` no longer fires on unrelated query strings, and
  the stock gate matches `page.php?sid=stocks`, `stockexchange.php` and the
  legacy `stockmarket.php`.
- **Null guard** added to the one unguarded `twaEl('goalSelector').value` call
  site (matches the `?.` style used everywhere else).
- **Mod-tier data unified.** `renderWeaponModAdvice` and `getModSynergyData`
  carried two drifting copies of the same tier lists (different wording, and
  only the former had a B-Tier). Both now read one `MOD_TIER_PLANS` source —
  `.desc` long copy for the dashboard, `.note` short copy for the embed — and
  the shop verdict honours B-tier and `matchNames` too.

### Palette / dead code / stale content

- S-tier mod badge: red text on translucent green → green `#82c91e` on
  translucent green (light-fill/black-text, dark-fill/light-text rule).
- Goal status badges: off-palette `#44ff77` / `#ffaa00` family → palette
  `#82c91e` / `#ff5252` on translucent fills with `#444444` borders.
- Removed dead code: `requestBspDirect`, `seCostPoint`, five never-read API
  globals (and their `cooldowns,refills,travel,workstats,properties`
  selections from the v1 URL), and the dead `buildType` variable.
- Stale header comments corrected: "8-Tab Navigation System" / "TAB 8:
  MISSIONS" → 6 tabs.

Gates: `SYNTAX_OK`, 437,494 bytes, UTF-8 no BOM, LF-only, forbidden colours 0.

---

## v5.6.17 — scope fix: native in-page panels restored

**Regression introduced by v5.6.16:** every native embed stopped injecting.
The console showed six checks failing with
`Embed check failed (...): ReferenceError: twaOnPage is not defined`, so
`shop-sim.html?sid=missions` rendered no `twa-native-shop-advisor` panel even
though the script itself initialized cleanly.

**Cause.** `initAdvisorLogic()` is one giant function spanning almost the
whole file, and JavaScript scope only flows *inward* — nested code sees the
outside, but code declared outside cannot see into it. The helpers v5.6.16
added (`twaOnPage()`, `isFirearmItem()`, `getEnergyDrinkMultiplier()`,
`getSeMarketPrice()`) together with `MOD_TIER_PLANS` / `getArchetypeModPlan()`
and the `globalItemPrices` / `globalPerksData` state were declared *inside*
init, while the panels that call them (`checkAndInject*`, `getModSynergyData`,
`buildStockPlan`) are declared *after* it — so every top-level call threw, and
one failed helper took its whole panel down.

**Fix.** Moved the shared helper block, that state, and the mod-tier source to
true IIFE top level — the same move earlier passes already made for
`normalizeTornUserPayload()`, `getDataAgeHtml()` and `runEmbedChecks()`. Inner
callers are unaffected (nested scopes see the outer names), function
declarations hoist, and the `let` state initializes while the IIFE evaluates,
long before `ensureUI()` runs at the bottom of the file.

**Verified** with headless Chrome (`--enable-logging=stderr`):

| Harness | Result |
|---|---|
| `shop-sim.html?sid=missions` | `twa-native-shop-advisor` present |
| `gym-sim.html` | `twa-native-gym-advisor` present |
| `gym-sim-real.html` | `twa-native-gym-advisor` present |

Zero `ReferenceError` and zero `Embed check failed` lines in all three.

Gates: `SYNTAX_OK`, 438,858 bytes, UTF-8 no BOM, LF-only, forbidden colours 0.

---

## v5.6.18 — profile dossier: strategy from behaviour, not just stats

**Problem.** The profile-page bar compared BSP-predicted TBS against your total
and then emitted ratio-band tips: avoid above 1.25×, farm below 0.5×, "prime
respect target" above 2× FF. It ignored almost everything else a public profile
exposes, gave the same advice for a 46%-defend tank and a stealth rogue at the
same stat ratio, and showed nothing useful when BSP was unavailable.

**New engine.** The bar now fuses six independent signals before it writes a
plan:

| Signal | What it reads | What it changes |
|---|---|---|
| Build inference | Career stealth-win %, one-hit-kill %, critical %, defend hold %, special-ammo mix (Piercing / Hollow Point / Tracer / Incendiary) | Names the likely build, attaches a confidence (`high` / `medium` / `low`) and lists the evidence. Ties resolve to "Balanced / Unknown" instead of guessing. |
| Threat score | Stat pressure (0–55), defensive durability (0–15), activity (0–12), war relevance (0–8), offensive record (0–10) | Renders a 0–100 badge with the component breakdown, not a single ratio verdict. |
| Counter-loadout | Inferred build + your own archetype | Picks the turn-1 temp, ammo type and armor posture, and adds a `your build vs their build` matchup note. |
| Attack window | Hospital / Jail / Traveling / Abroad timers, last-action age | Tells you to queue the hit for the exit, wait for landing, or expect online retaliation. |
| Ranked-war context | Viewer's live `faction/?selections=basic,rankedwars`, cached for 10 minutes | Flags an active war target and switches the advice to Hospitalize/Leave (mugs do not score). |
| Head-to-head | Persisted `twa_attack_archive` (merged with the live buffer) | Shows your W/L/draw record plus the last result, age and Fair Fight multiplier. |

**Honest degradation.** Missing signals are omitted, not invented:

- BSP unavailable → the ratio/FF chips disappear, the plan falls back to career
  history + activity + war context, and the evidence says so.
- Your stats are not cached → a note points at **Full Strategy**; the engine also
  reads `twa_cached_battlestats` directly, so a fresh page load no longer needs
  another Analyze run before the ratio works.
- Too few career fights → `low` confidence and a "verify after the first
  exchange" caveat.
- No archive fights against the target → the head-to-head block is skipped.
- Target is in your own faction → intel only (build read, status, activity), no
  attack plan and no Full Strategy button.

The visible card stays compact: threat badge, chips, the concrete plan, then a
`Why this plan?` disclosure with the evidence and threat breakdown. Dismiss and
Full Strategy keep their previous behaviour.

**Verified** with the new `profile-sim.html` harness (headless Chrome,
`--dump-dom`, 0 page errors):

| Scenario | Result |
|---|---|
| default | `THREAT 84/100 • AVOID SOLO`; Defense Tank (high); 2W–0L; WAR TARGET; hospital + revive timing |
| `scenario=nobsp` | still renders; `No BSP projection`; build-driven plan |
| `scenario=samefaction` | faction-mate bar; no plan, no Full Strategy button |
| `scenario=thin` | `Balanced / Unknown`, low-confidence copy, small-sample warning |
| `scenario=nostats` | ratio/FF omitted; cached-stats note shown |
| `scenario=nowar` | no WAR TARGET chip; threat drops by 8 |
| `action=full` | modal opens (`display:flex`) with the target pre-filled |
| `action=close` | bar removed and re-injection stays suppressed |

Gates: `SYNTAX_OK`, 465,997 bytes, UTF-8 no BOM, LF-only, forbidden colours 0.

---

## v5.6.19 — Stock ROI Advisor: full coverage, marginal ranking, honest states

A full review of the panel (engine + renderer + networth integration) against the
official wiki and a live 30 Nov 2026 market snapshot found eight defects. All are
fixed here; the methodology (benefit value ÷ block cost) is unchanged.

### Coverage and classification

- **All 35 benefit stocks** are now tracked, up from 22. The missing actives were
  **BAG** (3,000,000 sh → Ammunition Pack) and **CBD** (350,000 sh → 50 nerve);
  eleven passives were absent too (ELT, IIL, LOS, MSG, SYS, TCP, TCM, TGP, WSU,
  WLT, YAZ). An owned 3M BAG block used to vanish from both the holdings list
  and "~$ held".
- **EVL** was flagged `perkOnly`, so a real 7-day dividend was ranked last and
  never recommended. It is now an Active block, valued at 4× the live Ecstasy
  price (1000 happy ÷ 250 happy/pill). Its `itemQty: 4` was declared but never
  applied, understating EVL 4× when live prices existed.
- **Offline ID map rebuilt.** The old table was shifted from ID 20 onward
  (BAG=24, MCS=26) and still contained the retired TNG/TNE tickers. Rebuilt from
  two independent live-API consumers that agree on all 35 IDs
  (TSB=1 … EVL=28, MCS=29, CBD=33, LOS=34).

### Ranking

`plan.next` now maximises **marginal ROI** — the return on the next dollar —
instead of first-block ROI. It compares:

1. completing a partial block (the top-up earns the whole block),
2. each owned active block's next doubling increment (minus shares already
   banked), and
3. a brand-new block.

The sidebar card and the dashboard's "Recommended Next Buy" both use that
number. In the harness a $1.05B FHG top-up at **70.5%/yr marginal** correctly
outranks a fresh 36.7% TCT block, and MCS's next increment is shown as 38.3%
rather than the 76.7% first-block headline. MCS's 10-block cap is respected.

### Honest degradation

- Missing market data no longer prints `(need $-400M more liquid)`. The header
  now says **"Stock prices not cached — run Analyze (or press Prices)"** and
  suppresses the gap/affordability branch.
- Cash dividends (TSB/CNC/GRN/IOU/TMI/TCC/LAG/ASS/MUN/PTS) are labelled
  **`no data`** or **`fallback est.`**, never `(perk)`. Only genuine perks and
  the two unpriced loot payouts (BAG/CBD) are unranked.
- Stale fallback notes are hidden when the number is live-computed (PTS/MUN
  used to show "computed 29.1%" beside a fallback disclaimer).
- The fallback table was refreshed to the 30 Nov 2026 snapshot (SYM 60.9%,
  MCS 76.7%, TCT 36.7% — previously 26.9 / 57.8 / 19.6, which reordered the
  list before the first Analyze).

### Freshness

The stocks page now fetches `torn/?selections=stocks` plus the payout items
itself (30-minute TTL, cached key) and re-renders, with a `prices 3h ago` chip
and a **↻ Prices** button for a forced refresh. Item prices merge into the
existing cache instead of replacing the full Analyze list.

### Networth copy

The hardcoded "top-ROI core: SYM → TCI → FHG → MCS" is gone (TCI is a passive
perk with no ROI rank), as is "PRN — Job points" (PRN pays Erotic DVDs). The
Economy tab now lists the top five marginal purchases from the same engine and
names the player's actual owned core.

### Formatting / accessibility

`$2.7B` instead of `$2699M`, compact share counts, and a contrast pass on the
panel's 9–11px text (`#ff8a80` on `#333`, `#b3b3b3` on `#383838`).

**Verified** with the new `stocks-sim.html` harness (headless Chrome,
`--dump-dom`, 0 page errors):

| Scenario | Result |
|---|---|
| default | 35 cards; BAG/CBD present; EVL `✓ OWNED` at 12.50% block / 6.25% marginal, priced `(computed)` from Ecstasy; FHG top-up is `BEST NEXT` at 70.5% marginal; header recommends FHG top-up, best affordable TCT |
| `notype=1` | benefit.type missing → MCS/EVL still `ACTIVE (stackable)`, increments parsed; identical ranking to default |
| `nomarket=1` | `Stock prices not cached`; no negative gap; TSB `(fallback est.)`, not `(perk)`; no `next buy` shown |
| `noitems=1` | live costs retained; item payouts fall back per-stock (`fallback est.`), not per-panel; cash stocks stay `computed` |
| `nomoney=1` | `$0 liquid`; gap stays positive |
| `maxed=1` | MCS at the 10-block cap (358.05M sh) shows `✓ OWNED · MAX`, `max blocks owned`, no `next buy`, no marginal rank |
| `nomarket=1&refresh=1` | auto-refresh writes `twa_stock_market_ts`, re-renders 35 priced cards, chip reads `prices just now` |

Gates: `SYNTAX_OK`, 482,611 bytes, UTF-8 no BOM, LF-only, forbidden colours 0.

---

## v5.6.20 — incremental-block display + PTS points-price fix

Two follow-up defects reported after v5.6.19.

### Incremental (stacked) blocks were hidden

The Stock ROI Advisor already computed the next doubling increment internally,
but every owned card printed a hardcoded **"1st block"** label and buried the
increment at the end of the benefit text. A player holding two SYM blocks saw
"1st block: $371M" and could not tell that the advisor knew about blocks 2, 3, …

The engine now exposes `sharesToNext`, and each card shows:

- **N blocks owned** with the total share count (e.g. `2 blocks owned (1.5M sh)`),
- the **next increment** (`next ×3: 2M sh @ $1.48B`) and its marginal ROI,
- a three-rung **incremental ladder** (`blocks: ×2 1M sh @ $741M · ×3 2M sh @ $1.48B · ×4 4M sh @ $2.97B`).

Because Torn doubles the requirement per block, the ladder makes the stacking
maths explicit. Partial top-ups still show the remainder; capped stacks show
`max blocks owned`.

### PTS was priced from a broken points-market read

PTS's 100-points-per-week payout is valued from the live points market, but the
parser was wrong twice: it read a non-existent `price` field (the API field is
**`cost`**, the per-point price) and required an array (API v1 returns an object
keyed by listing id). The result was `globalPointPrice = 0` on every run, so PTS
always fell back to an inflated **$500M/yr (~$96k/point)**, ranking it at 29.1%
and recommending it ahead of HRG.

Now `twaParsePointPrice()` reads `cost`, accepts both the v1 object and v2 array
shapes, and is used by Analyze **and** the panel's `↻ Prices` refresh (which now
also fetches `market/?selections=pointsmarket`). PTS ranks only when a real
points price exists; otherwise it shows **`no data`** rather than a guess. At the
33.6k/pt harness fixture it returns ~21.7% (vs 29.1% before).

HRG was re-checked against the wiki: the estate-agent sellback is 75% of agency
cost, and the 13-property average is $45.46M per 31-day payout → 19.8% at current
prices, matching FFScouter (19.66%). That value was already correct; the PTS
overstatement was what pushed it down the list.

**Verified** with `stocks-sim.html`:

| Scenario | Result |
|---|---|
| default | PTS `21.72% (computed)` at 33.6k/pt; HRG `19.77% (value est.)`; cards show block count + `next ×N` + ladder |
| `stacked=1` | SYM `2 blocks owned (1.5M sh)`, `next ×3: 2M sh @ $1.48B`, ladder from ×2; MCS/EVL/BAG likewise |
| `maxed=1` | MCS `✓ OWNED · MAX`, `max blocks owned`, no next increment |
| `pts=offline` (no refresh) | PTS `— (no data)`; HRG ranks normally |
| `nomarket=1&refresh=1&pts=offline` | refresh parses the points fixture (object shape) → `twa_cached_point_price = 33600`, PTS `21.72%` |
| `nomarket=1` | PTS `no data`; HRG `19.80% (fallback est.)` |

Gates: `SYNTAX_OK`, 486,050 bytes, UTF-8 no BOM, LF-only (7,298 lines), forbidden colours 0.

---

## v5.6.21 — compact stock cards + ROI-descending order

The stocks panel carried too much prose: a full paragraph of ranking methodology,
each card's benefit description, value-note footnote, payout timer, and a
two-line footer. None of it changed the decision.

- **Removed** the ROI Rankings paragraph, the per-card `Benefit:` line
  (description, `valueNote`, ACTIVE/PASSIVE label, payout timer), and the footer
  notes.
- **Kept** only what drives the decision: owned-block count, next increment
  (`next ×N: shares @ cost`), the incremental ladder, and ROI.
- **Re-sorted** the list by the displayed ROI (marginal return on the next
  purchase, falling back to headline annual ROI) in descending order. Unpriced
  and perk-only stocks still sink below the ranked list.

**Verified** with `stocks-sim.html`: `ROI_DESC=true` in every scenario
(default `70.5, 38.33, 36.66, 31.2, 30.44, 28.39`), `COMPACT=true`
(no `Benefit:`/`ROI Rankings`/payout timer), `CARDS=35`, and the stacked-card
assertions (`SYM_BLOCKS`, `SYM_NEXT3`, `SYM_LADDER`) still pass.

Gates: `SYNTAX_OK`, 483,841 bytes, UTF-8 no BOM, LF-only (7,289 lines), forbidden colours 0.

---

## v5.6.22 — show only the buyable block, hide purchased blocks

v5.6.21 still printed the full incremental ladder (`×1`, `×2`, `×3` …) and
`block X%` on each card. That exposed purchased blocks and cluttered the panel.

Each card now shows exactly one purchase line:

- `Buy 1st block: 10M sh @ $805M · ROI 21.72%/yr (computed)` — not owned,
- `Buy ×3: 2M sh @ $1.48B · ROI 15.22%/yr (computed)` — next stacked block,
- `Buy remaining 1.1M sh @ $1.05B · ROI 70.50%/yr (computed)` — partial top-up,
- `Max blocks owned` / `Owned · no further blocks` — nothing to buy.

Removed: the incremental ladder, owned share counts (`N blocks owned (X sh)`),
the annual `block X%` figure, purchased-block costs, and the top-up share counts
in the partial badge. Purchased blocks are therefore invisible apart from the
ownership badge; only the actionable next block and its ROI remain.

Also fixed the harness ROI-order check (it expected `ROI:` while cards now print
`ROI `) and added `PURCHASED_HIDDEN` / stacked buy/ROI assertions.

**Verified**: `CARDS=35`, `ROI_DESC=true`, `COMPACT=true`, `PURCHASED_HIDDEN=true`
in default/stacked/maxed/nomarket; `SYM_BUY_NEXT=true` (`Buy ×3`),
`SYM_BUY_ROI=true` (`ROI 15.22%`), `SYM_PURCHASED_HIDDEN=true`.

Gates: `SYNTAX_OK`, 481,944 bytes, UTF-8 no BOM, LF-only (7,272 lines), forbidden colours 0.

---

## v5.6.23 — price only, no share counts

The buy line still showed share quantities (`Buy ×3: 2M sh @ $1.48B`). The
actionable number is the cash required, so share counts are gone:

- `Buy 1st block: $805M · ROI 21.72%/yr`
- `Buy ×3: $1.48B · ROI 15.22%/yr`
- `Buy remaining: $1.05B · ROI 70.50%/yr`
- `Max blocks owned` / `Owned · no further blocks`

**Verified**: `SYM_NO_SHARES=true`, plus the existing `ROI_DESC`, `COMPACT`,
`PURCHASED_HIDDEN`, `SYM_BUY_NEXT`, `SYM_BUY_ROI` assertions all pass.

Gates: `SYNTAX_OK`, 481,669 bytes, UTF-8 no BOM, LF-only (7,270 lines), forbidden colours 0.

---

## v5.6.24 — at-a-glance stock header

The top bar still began with a `Portfolio: MCS ×2, SYM ✓, FHG (850k/2M sh)…`
list that duplicated the cards. It now shows only the decision inputs as pills:

`~$3.01B held` · `$400M liquid` — `FHG top-up ~$1.05B` · `70.5%/yr marginal` ·
`need $649M more` · `best: TCT ~$32.1M @ 36.7%/yr` · `prices from last Analyze` · `data 3h ago`

- Removed the per-stock portfolio list; held value and liquid cash remain.
- Each metric is its own rounded chip on the dark header, with the
  recommendation, ROI and affordability separated by spacing rather than one
  run-on sentence.
- Affordability is a tinted amber chip (`need … more`), affordable/perk states
  are green chips, and the status text stays muted.

**Verified**: `NO_PORTFOLIO=true` in default/stacked/maxed/nomarket/refresh, with
all existing `ROI_DESC`, `COMPACT`, `PURCHASED_HIDDEN`, `SYM_*` assertions still
passing.

Gates: `SYNTAX_OK`, 483,272 bytes, UTF-8 no BOM, LF-only (7,289 lines), forbidden colours 0.

---

## v5.6.25 — one chip language across every panel

The v5.6.24 stock-header pill is now a shared top-level `twaPill()` helper, and
every preview/panel uses it:

- Mods, ammo, Mission Shop, merits, items, stocks and gym headers render their
  metrics as the same translucent rounded chip on the dark gradient bar, with
  green/amber/red tints reserved for status.
- The data-age indicator is emitted as a chip, so all four panels that show it
  match automatically.
- The profile target dossier uses chips for TBS / ratio / FF / activity /
  build, and the threat badge adopts the same 10px radius.
- The dashboard title bar gains version / API v2 / BSP chips; the main header
  gains Ranked War / Fair Fight / GymIQ / Stocks ROI / data-age chips; card
  labels, badges and ratio pills share the chip radius.

No values, ranking, recommendation or layout logic changed — this is a styling
pass only.

**Verified**: `SYNTAX_OK`; stocks harness still reports `ROI_DESC=true`,
`COMPACT=true`, `NO_PORTFOLIO=true`, `PURCHASED_HIDDEN=true`,
`SYM_BUY_NEXT=true`, `SYM_BUY_ROI=true`, `SYM_PURCHASED_HIDDEN=true`,
`SYM_NO_SHARES=true`; shop, profile and gym harnesses render the new chips.

Gates: `SYNTAX_OK`, 486,194 bytes, UTF-8 no BOM, LF-only (7,325 lines), forbidden colours 0.

---

