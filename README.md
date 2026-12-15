# Torn Advisor

**v5.6.32** · A Tampermonkey userscript that turns your Torn City API data into a ranked-war, gym, gear, stock and mission cockpit.

> Unofficial fan project. Not affiliated with Torn City or Chedburn Networks. Use at your own risk.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) (or Violentmonkey) in your browser.
2. Open the install link:

   **https://raw.githubusercontent.com/puppetofhell/Torn-Sexy-Advisor/main/script.js**

   Tampermonkey detects the userscript header and shows **Install**.
3. Open Torn City and click the small green **⚔️** tab on the **left edge** of the
   page. It expands to **Torn Advisor** when you hover or focus it, so it stays
   out of Torn's UI. Drag it anywhere you like — the position is remembered.
   Double-click it to dock it back to the left edge.
4. Create a **Limited (Level 2)** Torn API key at <https://www.torn.com/preferences.php#tab=api> and paste it into the dashboard.
5. Press **Analyze Combat Profile**.

Your key is never stored in this repository. It is saved locally by your userscript manager, and the dashboard's **Clear Key** button wipes it.

## What it does

- **War & targets** — scans the active ranked war, ranks enemy members by Fair Fight and farmability, and builds a per-target attack plan.
- **Target dossier** — adds a strategy bar to Torn profile pages with predicted stats, threat score, build read and a matchup-specific game plan: whether to spend a temp at all, which one, what ammo and armor to use, and what your past fights say. When the fight is close and a debuff temp would not help, it names the stat-booster needle that matches your biggest battle stat — and tells you to skip needles on cheap targets, where they cost more than they add.
- **Gym & build** — GymIQ/Baldr/Hank ratio roadmaps, next-gym guidance, perk-aware gains and monthly projections.
- **Gear & loadout** — audits equipped weapons, armor, ammo and weapon mods against your chosen build.
- **Merits & discipline** — finds wasted merits, recommends reinvestment, and reviews recent attacks and chaining.
- **Economy** — networth, inventory liquidation, stock ROI, Mission Shop buying and native-page advisor panels.

## Privacy and third-party data

- Torn API requests go to `api.torn.com`. The script makes **no** other requests to Torn: native pages (Mission Shop, gym, stocks, etc.) are read from the page you are already viewing.
- The dashboard shows the API Terms disclosure table right beside the key field:
  - **Data Storage:** only locally, in your userscript manager.
  - **Data Sharing:** nobody — except `www.lol-manager.com` when you opt in to BSP lookups.
  - **Purpose of Use:** combat, war and market analysis shown only to you.
  - **Key Storage & Sharing:** stored locally; sent to `www.lol-manager.com` only when the opt-in box is ticked.
  - **Key Access Level:** Limited (Level 2).
- BSP target-stat lookups send your API key to the third-party service `www.lol-manager.com` ("TDup BSP") **only after you tick the opt-in box** under the key field. It is off by default; while off, your key only goes to `api.torn.com`. Use a dedicated **Limited** key for this script, not a full-access key.
- If Torn rejects the stored key (incorrect, paused or disabled for inactivity), the script removes it from storage and asks you to paste a valid one.
- The script contains no analytics, telemetry or key upload. Nothing is sent to GitHub.
- Keys can be removed at any time with **Clear Key** in the dashboard header.

## Requirements

- A Torn City account and a **Limited (Level 2)** API key.
- Tampermonkey or Violentmonkey.
- A desktop browser using Torn's desktop layout.

## Test harnesses

The repository includes offline harnesses that stub the userscript manager APIs. No Tampermonkey install is needed to open them. They live in `tests/` and load `../script.js` from the repo root; just open the HTML file in a browser.

| File | What it covers |
|---|---|
| `tests/gym-sim-live.html` | Real `fetch()` pass-through to `api.torn.com`. Enter your own Limited key. **Use this one for a live check.** |
| `tests/gym-sim.html` | Deterministic mock API for the gym panel and gain math. |
| `tests/gym-sim-real.html` | No-key / page-fetch fallback and graceful degradation. |
| `tests/shop-sim.html` | Mission Shop advisor on a replica Missions page. Open `shop-sim.html?sid=missions`. Asserts verdicts render from the DOM alone with no fetch/XHR. |
| `tests/profile-sim.html` | Profile dossier on a replica profile page. Open `profile-sim.html?profiles=1&XID=123`. Optional scenarios: `nobsp`, `bspoff` (BSP opt-in off — no key sent to lol-manager), `samefaction`, `thin`, `nostats`, `nowar`, `farm` (easy target), `rogue` (evasive target), `even` (fast balanced player — needle advice), `edge` (60% target — skip needles); actions: `full`, `close`. |
| `tests/compliance-sim.html` | Torn API ToS / scripting-rule checks: disclosure table at key entry, BSP opt-in off by default, no third-party calls when off, invalid key removed from storage, no `alert()` popups. |
| `tests/stocks-sim.html` | Stock ROI advisor on a replica Stock Exchange page. Open `stocks-sim.html?sid=stocks`. Optional flags: `notype`, `nomarket`, `noitems`, `nomoney`, `maxed`, `stacked`, `refresh`, `pts=offline`. |
| `tests/launcher-sim.html` | Edge-tab launcher checks: compact by default, expands on focus, drag + saved position, drag does not open the dashboard, double-click resets. |

## Troubleshooting

| Problem | Fix |
|---|---|
| Launcher or panels do not appear | Confirm the script is enabled in Tampermonkey and the URL matches `https://www.torn.com/*`. Reload after installing. |
| Launcher is in an awkward spot | Drag it wherever you want; the position is saved. Double-click it to dock it back to the left edge. |
| Two entries in Tampermonkey | You upgraded from the old "Torn War & Combat Advisor" name. Delete the old entry and keep **Torn Advisor**. |
| Dashboard says "no data yet" | Paste a Limited API key and press **Analyze Combat Profile** once. |
| BSP/target stats are unavailable | Tick **Send my API key to www.lol-manager.com** under the API key field (off by default), check that your key works, and that your BSP subscription on `lol-manager.com` is active. |
| Want to update | Tampermonkey checks the remote `@version`; the dashboard's update button also compares against GitHub. |
| Want to remove stored data | Use **Clear Key**, or delete the script from Tampermonkey. |

## Project layout

```text
script.js                    the userscript
README.md                    this file
CHANGELOG.md                 release history and technical notes
LICENSE                      MIT
tests/gym-sim*.html          gym / dashboard harnesses
tests/profile-sim.html       profile dossier harness
tests/shop-sim.html          Mission Shop harness
tests/stocks-sim.html        stock ROI harness
tests/launcher-sim.html      floating launcher harness
tests/compliance-sim.html    API ToS / scripting-rule harness
docs/REVIEW-v5.0.0.md        archived historical code review
```

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

MIT. See [LICENSE](LICENSE). Torn City and all Torn-related assets belong to Chedburn Networks; this project is unofficial and unaffiliated.
