> **Archived review.** This document reviews the v5.0.0 codebase and is kept for historical context only. It does not describe the current v5.6.26 script. See [README.md](../README.md) and [CHANGELOG.md](../CHANGELOG.md) for current behaviour.

# Code Review — `script.js` (Torn War & Combat Advisor v5.0.0)

**File:** `script.js` — 4,579 lines, ~316 KB single-file Tampermonkey userscript for Torn City.
**Syntax:** ✅ `node --check` passes. All 46 functions parse cleanly; no dead-syntax or unbalanced template literals.

---

## Verdict

This is a feature-rich, defensively-written userscript in noticeably better shape than most scripts of this size. The security hygiene (key redaction, `escapeHtml` discipline, GM storage for the key), the isolation patterns (`safeRender`, per-call `.catch()` fallbacks), and the UI wiring (all `addEventListener`, scoped `twa-` IDs/CSS) are genuinely good. The Fair Fight math is implemented correctly, and I verified the `ranked_war` attack-field usage against current API behavior — it's valid.

The real issues are **operational, not correctness**: an unthrottled background API sync on every page load, an undebounced `MutationObserver` on one of the busiest SPAs on the web, broad `window.*` exports that can leak your API data into the page context, and your Torn API key being sent to a third-party server (by design, but worth an explicit trust decision + documentation).

---

## What's done well

| Area | Notes |
|---|---|
| **Fair Fight math** | `computeBss` (Σ√stat) and `estimateFairFight` (`1 + 8/3 · (defBSS/attBSS)`, clamped to 1–3) match Torn's actual formula. The balanced-defender fallback (`BSS = 2√TBS`) is documented in a comment. |
| **XSS discipline** | `escapeHtml()` is applied consistently to API-derived strings (player names, faction names, statuses, errors). I spot-checked the war-roster table, scout output, native embeds — no unescaped interpolation of remote data found. |
| **Key redaction** | `redactUrl`/`redactKey` scrub `?key=` from logs and strip bare 16-char keys from error text before rendering or logging. |
| **Key storage** | API key lives in `GM_setValue`, not `localStorage` (comment even states the intent). |
| **Resilience** | `safeRender()` isolates each dashboard panel; `Promise.all` fallbacks for equipment/history/market calls; mission-shape normalization (array vs object); re-entrancy guard on the war scan. |
| **SPA safety** | All IDs prefixed `twa-`, all CSS scoped under `#twa-modal-overlay`, no inline `onclick` handlers (which wouldn't see the sandbox anyway). |
| **Rate-aware scanning** | War scan batches BSP lookups (3 at a time, 120 ms delay) with a running-guard — good pattern. |
| **`ranked_war` check** (line 2019) | Verified: `ranked_war` (0/1) is a real top-level field on the `attacks` selection, so the war-mug discipline check works as written. |

---

## High priority

### 1. Torn API key is sent to a third-party domain — and the key is broader than that call needs
**Lines 166–194 (`twaBsp`), `@connect` lines 12–13, selections at line ~347.**

Every BSP lookup sends your full Torn API key in the URL **path** to `www.lol-manager.com`:

```js
url: 'https://www.lol-manager.com/api/battlestats/' + encodeURIComponent(apiKey) + '/' + encodeURIComponent(targetId) + '/1.0'
```

Two concerns stack here:

- **Trust:** the BSP call itself only needs a key that service is allowed to use — but the *same* key is also used by the dashboard to request a very broad selection set (`profile,battlestats,personalstats,weaponexp,merits,perks,attacks,education,networth,bars,cooldowns,refills,travel,workstats,properties,missions,stocks`). Whoever runs lol-manager receives a key that can read your networth, attack history, and full personal stats. If that service is ever compromised or logged keys, the blast radius is your whole account data.
- **URL-path keys** typically end up in access logs. If lol-manager supports the key via header or POST body, prefer that; if not, at least it's HTTPS.

**Recommendations:**
- Create a **dedicated, limited-scope API key** for BSP use and document in the README that the dashboard key should be a *Limited* (Level 2) key, not Full access.
- State the third-party dependency explicitly in the userscript header/README so users consent knowingly.
- A "Clear stored key" button (see #4) would let users rotate keys easily.

### 2. `window.*` exports leak data/functions into page context
**Lines 155, 191–192, 3508–3517.**

```js
window.fetchWithFallback = twaFetch;      // fetch-anything helper
window.requestBspDirect = twaBsp;         // key-spending BSP helper
window.getGlobalPlayerData = () => globalPlayerData;  // full API payload
window.getGlobalStocks / getGlobalEquipment / startAnalysis / ...
```

Depending on the userscript manager's sandbox mode, these can be visible to torn.com's own page scripts (and other userscripts) — meaning page JS could pull your cached networth/attack history via `getGlobalPlayerData()`. They're also **unnecessary**: every UI element is wired with `addEventListener`, and the native embeds already guard with `typeof window.getGlobalX === 'function'` plus a `GM_getValue` cache fallback.

**Recommendation:** delete the exports, or keep the internal `getGlobal*` accessors as plain functions (the embed code falls back to cached data cleanly). If they exist for a past "standalone page" mode (the comment "Standalone-only block removed by the userscript build" appears twice), remove the residue.

### 3. Unthrottled background API sync + undebounced MutationObserver
**Lines 4555–4560 (auto-sync), 4562–4571 (observer).**

Two performance/rate-limit issues at startup:

- **Auto-sync:** if a key is saved and no cached merits exist, `startAnalysis()` runs automatically on **every** page load — one giant v1 call with 17 selections plus a v2 equipment call, a historical call, and a market call. On Torn's 100 requests/minute/key limit, this burns quota on every navigation and adds noticeable load time.
- **Observer:** `new MutationObserver(...)` on `document.body` with `{childList: true, subtree: true}` runs 5 URL-matching functions on **every DOM mutation**, forever, never disconnected. Torn's SPA mutates constantly (chat ticks, bar timers, feed updates).

**Recommendations:**
```js
// TTL the background sync
const last = Number(GM_getValue('twa_last_sync', 0)) || 0;
if (savedKey && !cachedPlayer && Date.now() - last > 15 * 60 * 1000) {
    GM_setValue('twa_last_sync', Date.now());
    window.startAnalysis().catch(...);
}

// Debounce the observer
let pending = null;
const observer = new MutationObserver(() => {
    if (pending) return;
    pending = setTimeout(() => { pending = null; runInjectionChecks(); }, 500);
});
```
Also consider disconnecting the observer once a native embed for the current page has been injected (re-arm on `pushState`/URL change instead).

### 4. Stored API key cannot be cleared, and is written on every keystroke
**Lines 195, 216–218, 348.**

`GM_setValue('twa_torn_key', val)` fires on both `change` and `input` — every keystroke writes storage — and there is **no UI to forget/rotate the key**. Combine a "Clear key" button with debounced saving (save on `change`/blur only).

---

## Medium priority

### 5. "Recent 100 War Hits" card counts *all* attacks, not war hits
`auditRecentAttacks()` (~line 2048+) counts every attack in the log; only `auditVeteranPrep` filters `ranked_war === 1`. Either filter by `atk.ranked_war === 1` (verified field) or rename the card "Recent 100 Attacks" — right now the headline number is mislabeled for anyone not in a war.

### 6. Zero-defend players are told they're a "Pinata"
**Lines ~503–510.** When `totalDef === 0`, `defRate` computes to `0`, which trips the `< 10` branch: *"⚠️ Severe Defensive Liability (Pinata)"*. A level-10 player with no defends recorded gets told they're a severe liability. Guard with `totalDef === 0 → "No defend data yet"`.

### 7. "Most recent war" fallback is order-dependent
**Lines 1365–1370.** `warEntries[warEntries.length - 1]` assumes object insertion order is chronological. Numeric-like object keys iterate in **ascending numeric order** (i.e., by war ID), which usually correlates but isn't guaranteed to be the latest war. Sort explicitly: `Object.values(rankedWars).sort((a,b) => b.war.start - a.war.start)[0]` when no active war is found. (`activeWarId`, lines 1355–1369, is also assigned but never read — dead variable.)

### 8. Education audit depends on course IDs and perk substrings that will drift
`auditEducation()` hard-codes course IDs (51, 87, 41, 42, 77) and matches perk text like `'gym gains'`, `'weapon experience'`. Torn renumbers/renames courses over time; substring matching can false-pass on unrelated perks. At minimum, add a comment with the verification date/source, and prefer exact perk strings where the API provides them.

### 9. Heavy duplication between dashboard and native embeds
- Merit waste-audit logic is duplicated verbatim: `auditMeritsAndPerks` (lines ~2378–2434) vs `checkAndInjectMeritsAdvisor` (lines ~3964–3997) — same `meritsForRank`, same four-tree wasted-merit walk.
- Weapon-mod archetype recommendations exist twice: `renderWeaponModAdvice` and `getModSynergyData` (line ~3550+) are ~80% the same content with different wording.

These **will** drift apart (they already have slightly different tier lists). Extract one shared data module and one `computeWastedMerits(merits)` helper, render both surfaces from it.

### 10. Over-broad URL matching in the inventory cleaner
**Line 4146:** `href.includes('/item')` matches far more than the items page (`itemuse`, `itemslog`, any query string containing "item"). Match on the actual page param (`sid=items`) like the other checks do.

### 11. Hard-coded economy numbers will silently rot
The SE price ($460M), the "$30.67/stat" table cell, FHC cadence ("4 FHCs @ 6h CD"), and the stock-block cost table ($130M SYM, $105M TCI, …) are hard-coded, even though you already fetch live market prices for cans/SE/FHC. Either compute those cells from the live prices you have, or label them clearly as estimates with an "as of" date. Otherwise users will quote stale numbers as gospel.

### 12. Verify API v2 equipment field names once, centrally
The gear/ammo/mods audits depend on exact v2 shapes: `item.stats.armor`, `item.bonuses[]`, `item.ammo.type`, `item.mods[]`, `item.rarity`. Live data confirms v2 `user/equipment` exposes rarity/quality/bonus data, but if any field name differs (e.g., `bonus` vs `bonuses`), the audits won't error — they'll **misreport** ("no mods attached", "standard ammo") because of the silent `|| []` / `?.` fallbacks. A one-time assertion/log of the first equipment payload shape (debug flag) would surface drift early.

---

## Low priority / polish

- **`redactKey` bare-key regex** replaces *any* 16-char alphanumeric word containing a letter — could mangle legit 16-char IDs in error text. Acceptable for logs, but be aware.
- **Version string duplicated 3×** (header `@version`, top-bar badge, console log). Keep a single `const TWA_VERSION` for badge + log; header must stay literal.
- **Mixed line endings** (`\r\n` + `\n`) inside the embedded CSS/HTML strings — a byproduct of generated/pasted content; normalize or keep the generator authoritative.
- **`alert()` for all errors** blocks the tab; the dashboard has room for inline error banners instead.
- **Attack archive in `localStorage`** (lines 417, 432) is page-readable on torn.com; GM storage would be consistent with everything else and sandboxed. Not sensitive-critical, but inconsistent with the "never leak to localStorage" comment on line 194.
- **`historyVerdict` text quirk:** `"beaten X in ${wins}/${wins} past attacks"` — the branch guarantees losses = 0 so the denominator is technically right, but `${wins}/${wins + losses}` reads intent better.
- **No `@downloadURL` / `@updateURL`** in the header; users won't get update prompts if hosted on GitHub.
- **README.md is a one-liner.** It should document: minimum key access level (most selections need a *Limited* Level-2 key; v2 equipment needs Minimal+), the lol-manager BSP dependency and what it receives, install steps, and a data-privacy note.
- **War-scan cost is invisible.** A 100-member faction scan = ~100 BSP lookups against the third-party service, possibly consuming a per-user quota there. Cache scan results (e.g., 30 min TTL in GM storage) and show "cached X minutes ago" with a force-refresh option.
- **`escapeHtml()` on numbers** (`wArmor`, `data.level`, `data.player_id`) is harmless but noisy — a `fmt()` helper would keep the intent clear where escaping actually matters.

---

## Suggested fix order

1. #3 (throttle/observer) — cheapest win, biggest day-to-day impact.
2. #4 (key clear + debounced save) — small, user-facing trust win.
3. #1/#2 (key scope + `window` exports) — security surface reduction; mostly deletions.
4. #5–#7 (correctness mislabels) — quick guard clauses.
5. #9 (dedupe) — before the next feature, or it gets worse.
6. README (#15 in polish) — turn the review's security notes into user documentation.

---

*Review date: 2026-11-30 · Reviewed at commit `8d094bb` ("Update script.js").*
