# Torn War & Combat Advisor (All-In-One)

A single-file Tampermonkey userscript for [Torn City](https://www.torn.com): an in-game war & combat dashboard with a Fair Fight / respect target scanner, BSP stat prediction, gear & ammo audits, merit re-spec planning, training-economy ROI comparisons, and small advisor panels injected natively into several Torn pages.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) (Chrome/Edge/Firefox).
2. Create a new userscript and paste the contents of `script.js` (v5.3.3) — or simply open the [raw script URL](https://raw.githubusercontent.com/puppetofhell/Torn-Sexy-Advisor/main/script.js); Tampermonkey will offer a one-click install and remember the update source.
3. Open Torn — an orange **⚔️ War Advisor** button appears bottom-right.

### Updating

The script declares `@updateURL` / `@downloadURL` pointing at this repo's `main` branch, so Tampermonkey can keep it current:

- **Automatic:** Tampermonkey periodically re-checks the update URL (interval configurable in Tampermonkey settings) and updates on its own.
- **Manual:** Tampermonkey dashboard → hover the script → ⋮ → *Force update*, or **Utilities → Trigger update**.
- **From the dashboard:** click **⟳ Update** next to the version badge — it compares your installed version against GitHub and tells you whether you're current, behind, or ahead.

## API key guidance (important)

- The dashboard needs a **Limited (Level 2)** key — nothing requires Full Access.
- The gear/ammo audit uses API **v2** `/user/equipment`, which needs at least a **Minimal+** key.
- **BSP target-stat lookups send your API key to a third-party service** (`www.lol-manager.com`, "TDup BSP") and require an active BSP subscription there. Use a dedicated limited key for this script; whoever operates that service receives the key you paste.
- Your key is stored in Tampermonkey storage (`GM_setValue`), never in `localStorage`. Use the **Clear Key** button in the dashboard header to wipe it (e.g., before rotating keys).

## What's included

**Dashboard (8 tabs):** War & Targets (ranked-war roster scanner ranked by Fair Fight respect yield, enemy scout with BSP prediction + head-to-head log history), Gym & Build (Baldr/Hank/GymIQ ratio targets and deficits), Gear & Loadout, Merits & Discipline, Economy & Networth, Activity & Lifestyle, Property & Income, Missions.

**Native Torn-page panels** (small info bars injected into the page itself):

| Page | Panel |
|---|---|
| **Player profiles** (`profiles.php?XID=…`) | **Defeat-strategy bar** — BSP-predicted stats, stat ratio vs you, Fair Fight, threat verdict, concrete attack plan (temps/ammo/timing), head-to-head record, and a *Full Strategy* button that opens the dashboard scout |
| Item Mods (`sid=itemsMods`) | Weapon-mod tier recommendations for your selected build |
| Ammo locker (`sid=ammo`) | Per-weapon special-ammo matcher |
| Merits (`awards.php#merits`) & Points building (`points.php`) | Wasted-merit audit & reinvest plan |
| Items (`item.php` / `items.php`) | Inventory junk-cleaner / liquidation estimate |
| Stock Exchange (`stockexchange.php`) | Dividend-block ROI roadmap (SYM → TCI → FHG → MCS) |

Panels read cached data (written when you run **Analyze Combat Profile**), so run an analysis at least once for the ammo/merits/stocks panels to show live values.

## Fair Fight math

`FF = 1 + 8/3 · (BSS_defender / BSS_attacker)` clamped to 1–3, where `BSS = √str + √def + √spd + √dex`. When only a target's total is known, the script assumes a balanced spread (`BSS = 2·√total`).

## Changelog

### 5.6.6
- **Fixed: "Fetching…" stuck even after the watchdog — the GM request bridge can fail *silently* (no success/error/timeout event ever fires, e.g. pending Tampermonkey permission prompt or a dropped request).** The gym self-fetch now **auto-falls back to a direct page-side `fetch()`** — api.torn.com serves CORS headers (browser tools like FFScouter fetch it exactly this way), so the call recovers without any user action. Only if *both* transports fail does the panel show an error.
- Outcome is now logged to the console (`Gym panel fetch OK` / failure reason) and the fallback is announced (`GM bridge silent — falling back to page fetch…`) so silent failures are diagnosable from F12.
- Watchdog shortened to 8s (fallback fires sooner); GM-error/timeout paths also try the page fetch before giving up.
- Guarded against pathological loops: an empty payload can never cause endless re-fetching (fetches stay bounded per page load).

### 5.6.5
- **Fixed: "Fetching…" stuck forever.** If the GM request bridge never calls back (Tampermonkey permission prompt pending, manager quirk, dropped request), a **12-second watchdog** now ends the spinner and surfaces an actionable message ("no response from the request bridge — click Retry, or run Analyze") instead of hanging eternally.
- The self-fetch now **mirrors the battle-tested `twaFetch` transport exactly** (Accept: application/json header, 20s timeout, console diagnostics on request and failure) — the same transport the working Analyze uses.
- Errors during render callbacks are contained and logged, so a rendering hiccup can never wedge the panel back into a stuck state.

### 5.6.4
- **The gym panel is now self-sufficient — it no longer depends on Analyze at all.** When bars/perks/active-gym data is missing, the panel fires its own single light API call (`user/?selections=bars,perks,gym,battlestats`), caches it, and re-renders with your real happiness, perk factors and current gym — automatically, using your saved key.
- **Precise per-source status chips** replace vague nags: `Stats✓ Happy/E✗ Perks✗ Gym✗` with a **↻ Fetch live data / ↻ Retry fetch** button. API failures are shown *in the panel* (e.g. "Incorrect Key") instead of being swallowed.
- **Gym dropdown persistence is now visible**: the top bar shows "gym preference saved: X" (plus "(API says Y — clear preference to follow it)" when they differ) — previously with no API gym detected, a saved pick showed no confirmation at all, which read as "it doesn't save".

### 5.6.3
- **Entering your API key is now enough.** The background auto-sync used to fire only when the *old* player cache was missing — if you'd Analyzed on an earlier version, the new gym caches (bars/perks/active gym) stayed empty and the panel kept saying "run Analyze" forever. It now also triggers whenever any gym cache is missing, then rebuilds the gym panel with the fresh data (once per 15-min TTL, as before).
- Explainer wording corrected: perk percentages **multiply per source** (all-gains × stat-specific, Vladar V2.0) — the text still said "stack additively" from v5.6.1.
- Footer polish: at George's the gym-EXP note now says "final standard gym — only specialists (★) go higher" instead of a bare "n/a".

### 5.6.2
- **Active gym auto-detected from the API.** The `gym` selection is now fetched on Analyze (and cached); `active_gym` (1–24, the standard progression order) auto-selects your current gym in the advisor — marked **(current)** in the dropdown and shown in the top bar. Your manual pick still wins and persists (top bar tells you when it overrides the API gym — clear the preference to follow the API again).
- **Perk matching fixed for real API strings** (community-validated rules): a perk counts if it mentions *gains* + *gym* **or *training*** — Steadfast perks worded "+7% strength training gains" now count (previously missed → the "none detected — run Analyze" message could appear even after Analyzing). Gym-*experience* perks are still excluded.
- **Perk multipliers are multiplicative per the Vladar V2.0 formula**: `mod = (1 + all%) × (1 + stat%)` (e.g. 4% all + 43% STR → ×1.4872), replacing the additive approximation.
- The gym panel now **rebuilds itself right after Analyze** so freshly cached perks/bars/active-gym appear without a page reload.

### 5.6.1
- **Gym Advisor now includes your real books/steadfast/education (and company/merit/enhancer) factors.** The API's `perks` selection (already fetched on Analyze) is parsed for gym-gain bonuses in every bucket: **books** (+20% all / +30% per-stat gym books), **education** (Sports Science +1% courses, +2% all-gains), **faction Steadfast** (+1%/rank per stat), **company specials** (strip clubs +10% DEF/DEX, Fitness Center +3% all), **Brawn merits** (+1% STR per rank) and enhancers (Sports Sneakers +5% SPD). Gym-*experience* and non-gym perks are excluded. Percentages stack additively (community/Vladar convention) and multiply the wiki base formula per stat.
- **"Active gym factors" chip row** on the gym card shows every detected bonus by source (📚 Book +30% STR · 🎓 Education +2% all · 🛡️ Steadfast +7% STR · 💼 Company +3% all · 🎖️ Merits +5% STR…), with the full perk text on hover; "none detected — run Analyze" when no perks are cached.
- Per-train / per-100E / monthly projections all reflect the multiplier; a no-perks fallback keeps the honest base-formula numbers.

### 5.6.0
- **New: Gym Advisor panel** on `gym.php`. Expected stat gains per train and per 100 energy for STR/SPD/DEF/DEX using the torn wiki's gym-gains formula (a·ln(happy+250)+c)·stat + d·(happy+250) + e, × gym dots × energy-per-train), with your **live happiness and energy** from the last Analyze (falls back to an assumed 1,000 happy, disclosed on the card). Verified against a real player report (~10.3K STR per 100E at 2.5M stat / happy 1200 / George's).
- **All 32 gyms in a selector** (24 standard from Premier Fitness → George's with wiki dots, energy costs and cumulative-E unlock estimates, plus 8 specialist gyms including Fight Club).
- **Specialist ratio checks** computed from your cached battlestats: Balboas / Frontline (25% pair rule) and Gym 3000 / Mr. Isoyamas / Total Rebound / Elites (25% over 2nd-highest) — ✓/✗ per gym (unlock prerequisites not in the API, so not checked).
- **Focus recommendation** (furthest-behind stat), monthly projection at one full bar per day, happy-loss note (40–60% of energy per train), stat-cap growth note, and explicit "books/steadfast/education/company perks stack on top" disclaimer.
- Bars (energy/happy/nerve) are now cached to GM storage on Analyze (`twa_cached_bars`) and exposed via `TornWarAdvisor.getBars()`/`getBattlestats()`.

### 5.5.5
- **FFScouter-methodology alignment** (user-suggested source: ffscouter.com/investment-returns). Rather than hotlinking that site, its exact methodology is replicated through the official Torn API — verified line-by-line against their public table (TMI/TSB/CNC/GRN/IOU/TCT values match ours to the dollar).
- **Item payouts now live-priced** (IDs verified via item gist + wiki): SYM Drug Pack (#370 — was a stale $100M/yr estimate, now ≈$225M/yr → **~60%/yr first block**, FFScouter agrees at 60.29%), MUN Six Pack of Energy Drink (#818 — the old value priced ONE can, 10× too low; now ≈$709M/yr), ASS Six Pack of Alcohol (#817), LSC Lottery Voucher (#369 — no longer a PERK, now computed at ~16.9%), plus new stocks **EWM** (Box of Grenades #364), **THS** (Medical Supplies #365), **LAG** (Lawyer Business Card #368) and **TCC** (Clothing Cache, community value).
- **HRG resale haircut**: estate-price expectation × 0.75 (you get ~75% selling back to agents) ≈ $45.4M per 31-day payout → ≈ $535M/yr — matches FFScouter's $535,208,425 and explains TornStats' ~20-22% vs our previous 25%.
- FFScouter leaves MCS energy value and PTS point value to manual user input; this script computes both live (cheapest energy can / points-market price) — kept, and still labeled `computed`.
- Stocks now covered: 20 ranked + 3 perks, every row labeled computed / value est. / PERK.

### 5.5.4
- **PTS now computes from the LIVE points market.** The official API exposes `market/?selections=pointsmarket` — the script now pulls the cheapest listing (price ÷ quantity, sanity-banded $5k–$1M/pt) on Analyze and prices PointLess's 100-points/week payout exactly, labeled **computed**. Example: 100 pts × $45k × 52 = $234M/yr ÷ a $767M block = **30.51%/yr** (was a static $500M/yr community estimate that could read as high as ~65% at cheap block prices). Falls back to the labeled estimate only before the first Analyze.

### 5.5.3
- **HRG ROI corrected** (user caught it: showed ~7%, TornStats shows ~22%). The old baked value assumed a *weekly* payout on a *3M-share* block with a stale $200M/yr figure. The current wiki documents HRG as **10M shares, Active, every 31 days, 1× random property with an equal 1/13 chance of each property from Trailer ($5k) to Private Island ($500M)** — expected value ≈ **$60.6M/payout** at estate-agent prices (sum $787.9M ÷ 13), i.e. **≈$713.6M/yr** ÷ live block cost ≈ **25%/yr** at HRG ≈ $285.7/share (TornStats' ~22% likely includes an upkeep/liquidation haircut; the assumption is now printed on the row).
- **Exact-cash dividend stocks added** (no estimation needed — wiki-documented cash payouts, annualized by the *live* API cycle length, labeled "computed"): **TSB** $50M/31d, **CNC** $80M/31d, **TMI** $25M/31d, **IOU** $12M/31d, **GRN** $4M/31d; **TCT** converted from estimate to exact cash ($1M/31d).
- **Requirement fallbacks re-verified against the current wiki** (HRG 10M — was wrongly 3M; added PRN 1M, ASS 1M, MUN 5M, PTS 10M + the new stocks). MUN corrected to "1× Six Pack of Energy Drink / 7 days" (was "1 can"); MCS benefit notes its 10-block cap; PTS value note now states its $/point assumption.
- Answering the standing question: **no 3rd-party data is pulled at runtime** — prices, requirements, benefit types and cycle lengths come from the *official* Torn API; only the dollar *value* of non-cash payouts (drug packs, properties, points) is researched data, and every row prints which kind it is.

### 5.5.2
- **Critical fix: owned benefits were never detected from real API data.** The Stocks 3.0 API carries your share count in `total_shares` (current) or `shares` (legacy) — and when both are missing, in the `transactions` history. The parser only read `shares`, so real portfolios scanned as empty ("no blocks yet", everything "Unowned", recommendations ignoring what you own). Now uses the same triple fallback as the open-source Torn Stock Advisor.
- **Liquid cash fixed.** The `money` API selection returns flat fields (`money_onhand`, `vault_amount`, `city_bank{amount,time_left}`, `cayman_bank`) — not a `{wallet, bank}` object. Liquid now counts wallet + personal vault + matured city-bank terms; locked bank investments and Cayman (7-day withdrawal) are correctly excluded.
- **Benefit type honored.** The API's `benefit.type` is used: *passive* benefits (most $-payout stocks) are binary — a completed block shows no "next buy" instead of a fake doubled price; *active* benefits stack with cumulative shares req×(2^N−1) and exact next-increment costs.
- **Top-up costs are exact**: a partial block (e.g. SYM 100k/500k) now prices the *remainder* (400k × live price), not the whole block.
- **Payout timers**: owned blocks show their 7-day dividend timer straight from your position (`payout timer: 3/7d`, "ready!" when collectable).

### 5.5.1
- **Critical hotfix: stocks panel not injecting.** The squash-merge of PR #13 landed a broken hybrid of `script.js` on `main` — the header said 5.5.0 but the body kept the old v5.4.1 `buildStockPlan` return line, which referenced `roiCycle` (no longer defined by the new code) → `ReferenceError` on every stocks-page load, so the Stock ROI Advisor panel (and the dashboard's next-buy tag) never rendered. This release ships the byte-identical, harness-verified v5.5.0 implementation with the version bumped so Tampermonkey offers the repair.

### 5.5.0
- **Value-based ROI (TornStats-grade).** Replaced the thin tier-percentage estimates with community-researched **annual benefit dollar values** (SYM ≈$2M/wk drug-pack value = $100M/yr, HRG ≈$3.8M/wk = $200M/yr, plus TCT/MUN/ASS/PTS — sourced from the open-source Torn Stock Advisor data + Torn wiki). ROI = annual benefit value ÷ live block cost, labeled **computed** (priced from live market: FHG/PRN/MCS) or **value est.**. SYM now computes ≈27%/yr at current prices instead of the old 19% guess.
- **More stocks ranked**: TCT ($1M/31d), MUN (cans), ASS (six-pack), PTS (points) join the ROI ranking.
- **Honest perk handling**: TCI (bank interest), IST (education), EVL (happy), LSC (lottery) have no single truthful ROI — shown as **PERK (value varies)**, unranked, instead of invented percentages.
- **Portfolio-aware recommendations** (fixes "not analyzing my portfolio"): the stocks bar now shows your holdings (blocks ✓ with increment counts, partials with share progress, invested value) and your **liquid cash** (wallet + bank), then recommends the highest-ROI block you don't own **with an affordability verdict**: *✓ Affordable now* or *(need $X more liquid) + best affordable alternative*. Successive blocks cost double — owned stocks show their next-increment cost.
- Dashboard "Recommended Next Buy" card now uses the same affordability logic (`money` selection added to the API pull).
- TornStats' own API has no stocks endpoint (verified against their docs), so the numbers above are the closest local replication of their methodology.

### 5.4.1
- **ROI now displayed as annual percentage** (matching TornStats' display): annualized as `(benefit value ÷ block cost) × 52 weeks`, simple non-compounded yield. Rankings are unchanged (annualization is linear); numbers are now directly comparable to community figures — e.g. at current prices FHG computes to ~41%/yr, SYM's tier estimate to ~19%/yr. Both the stocks panel and the dashboard next-buy card show `% / yr`.

### 5.4.0
- **Fixed: stocks panel re-recommending owned blocks** (the reported bug). The stock-ID → acronym map was from the *old* pre-2019 stock market and wrong for every benefit stock (claimed SYM=11/FHG=19; real new-market IDs are **SYM=16/FHG=15/PRN=18/MCS=26/HRG=30**). Owned-block detection now resolves IDs against the **live** `torn/?selections=stocks` data (which includes acronyms), with the corrected map only as offline fallback.
- **TornStats-style ROI rankings.** Benefit-block ROI is now **computed** as weekly benefit value ÷ block cost (requirement × live share price) — the same methodology as tornstats.com/stocks/rankings (login-gated, so replicated with official API data instead of scraping). FHG and PRN are priced from their payout items' market values (FHC/Erotic DVD), MCS from cached energy-can prices; remaining stocks use conservative labeled estimates. Panel and dashboard "next buy" now recommend the highest-ROI block you don't fully own — **partial blocks get a "TOP UP" state** (shares below the requirement no longer count as owned).
- Corrected benefit requirements from the Torn wiki (TCI block is 1,500,000 shares, not 150k); live API `benefit.requirement` overrides.
- Item market prices are now cached (`twa_cached_item_prices`) so panels compute ROI without re-fetching.

### 5.3.3
- **Auto-update support.** `@updateURL`/`@downloadURL` now point at the raw `main`-branch script, so Tampermonkey's updater (periodic checks, *Utilities → Trigger update*, or the script's ⋮ → *Force update*) keeps installs current. Added an **⟳ Update** button next to the dashboard version badge: it fetches the GitHub-hosted script, compares versions, and explains how to update when you're behind (`@connect raw.githubusercontent.com` added for this).
- Version is now a single `TWA_VERSION` constant (console, badge, update checker, bridge share one source — the header `@version` must still be bumped in lockstep; a 5.3.2 header/body mismatch slipped in earlier and this prevents a repeat).

### 5.3.2
- **Fixed: ammo, merits, items & stocks panels crashing on injection** — the shared `getDataAgeHtml()` helper (added in 5.2.0 for the freshness chips) had lost its definition, so every panel calling it threw `ReferenceError` and never rendered. The mods panel doesn't use the helper, which is why it alone kept working. Definition restored at top-level scope with a guard comment; verified by an automated jsdom injection harness (all 7 target pages now inject and render; non-target pages stay clean).

### 5.3.1
- **Fixed: Inventory Cleaner panel never appearing** — the v5.0.1 URL check required `item.php` while Torn's inventory page uses `item.php`/`items.php`; now matches both via `/\/items?\.php/`.
- Merits panel now also injects on the Points building (`points.php`, where merit resets/purchases happen) in addition to `awards.php#merits`.
- Embed errors now log the failing check's name for easier diagnosis.
- *Note:* if the ammo/stocks panels still don't appear, make sure your installed copy is v5.3.2 (the dashboard header badge shows the version) — the v5.0.0 original had a scope bug that crashed exactly those two panels on injection.

### 5.3.0
- **Live stock prices.** Analyze now also fetches `torn/?selections=stocks` (one extra API call, cached with the rest). The Stock Exchange panel and the dashboard's "next buy" recommendation compute real block costs (benefit share requirement × current price) instead of hard-coded estimates; rows are labeled **(live)** vs **(est.)** so you always know which numbers are real. Live data also supplies the true share requirement per benefit block.

### 5.2.0
- **War scanner caching:** "Scan War Targets" now serves a cached scan (30 min TTL) instantly and notes its age; clicking the button again forces a fresh scan. Saves ~1 BSP lookup per enemy member on repeat scans.
- **Data-freshness chips:** the ammo, merits, items and stocks native panels show "data Xm ago" based on the last successful analysis, and the merits panel no longer shows a fake "Zero Wasted Merits" verdict when there's no cached data yet.
- **Attack archive moved to GM storage** (sandboxed), with one-time migration from the old `localStorage` key.
- Cosmetic: head-to-head "proven matchup" verdict now shows the real W/L denominator.

### 5.1.0
- **New: Profile defeat-strategy bar.** Visiting any player profile (`profiles.php?XID=…`) injects a bar with the target's BSP-predicted total stats, stat ratio vs you, estimated Fair Fight, a threat verdict (High Threat / Prime Respect Target / Easy Farm / Even Match), concrete strategy tips (temp openers, ammo choice, hospital timing, revivable flag, their career defend rate, your head-to-head record from the local attack archive), plus a *Full Strategy* button that opens the dashboard scout pre-filled with the target. Dismissable per profile (✕ hides it until reload). Runs on your cached data — no extra Torn API calls until you open the profile, and it never exposes the API fetcher to the page.

### 5.0.1
- **Fixed: Ammo & Stock Exchange native panels never appearing** — their renderers called `escapeHtml()` from a scope where it wasn't defined, throwing on every injection attempt. The helper now lives at script scope, and all embed renderers are error-isolated so one failure can't blank the others.
- **Fixed:** "Recent 100 War Hits" card now counts only `ranked_war` hits (falls back to an all-attacks label when no war hits exist); defend-rate card shows `N/A` instead of a misleading 0% "Pinata" verdict for players with no defends on record.
- **Fixed:** most-recent-war fallback now sorts wars by start date instead of relying on object key order; removed dead variable.
- **Security:** removed broad `window.*` exports (raw fetcher, BSP requester, cached API data). Replaced with a single `window.TornWarAdvisor` bridge exposing only read-only getters + `openDashboard()`/`refresh()`. Removed unused `@connect lol-manager.com`.
- **Privacy:** added Clear Key button; API key now saves on field change only; third-party key usage documented in header + README.
- **Performance:** background auto-sync throttled to once per 15 minutes; the `document.body` MutationObserver is debounced (400 ms) and each page check is try/catch-isolated.
- **Robustness:** embed guards rebuild panels whose nodes were wiped by page re-renders; ammo & stocks panels re-check briefly after injection to survive late SPA paints; content-container finder skips hidden containers; items-page match narrowed to `item.php`.

### 5.0.0
- Initial all-in-one release (dashboard, war scanner, BSP integration, native embeds).

## Known limitations

- Stock panel: FHG/PRN/MCS ROI is **computed** from live market prices; SYM/HRG/TCT/MUN/ASS/PTS use **value-based estimates** (community annual benefit values ÷ live block cost); TCI/IST/EVL/LSC are shown as PERK (no single truthful ROI). Prices/requirements come from `torn/?selections=stocks` after the first Analyze. The stock-ID → acronym fallback map is verified against the new stock market (SYM=16, FHG=15, …); live API data always overrides it.
- Education audit matches hard-coded course IDs / perk substrings.
- The inventory "junk value" is a heuristic estimate (~$25M essentials + rest), not an itemized valuation.
