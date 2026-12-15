// ==UserScript==
// @name         Torn Advisor
// @namespace    https://raw.githubusercontent.com/puppetofhell/Torn-Sexy-Advisor/main/script.js
// @version      5.6.31
// @description  Full in-game Torn Advisor dashboard for Torn City. Powered by official TDup BSP stats, Fair Fight respect optimizer, weapon/armor audits, and target scouting.
// @author       Dexter
// @match        https://www.torn.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      api.torn.com
// @connect      www.lol-manager.com
// @connect      raw.githubusercontent.com
// @noframes
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/puppetofhell/Torn-Sexy-Advisor/main/script.js
// @downloadURL  https://raw.githubusercontent.com/puppetofhell/Torn-Sexy-Advisor/main/script.js
// ==/UserScript==

// PRIVACY NOTE: BSP target-stat lookups send your Torn API key to a third-party
// service (www.lol-manager.com, "TDup BSP"). Use a dedicated LIMITED-access API
// key for this script — the dashboard itself only needs a "Limited" (Level 2)
// key. You can wipe the stored key at any time with the "Clear Key" button in
// the dashboard header.

(function() {
    'use strict';

    // Single source of truth for the version, shown in the console, the
    // dashboard badge, the update checker and the bridge. The @version line
    // in the header must be bumped in lockstep (Tampermonkey reads only that
    // one when deciding whether an update exists).
    const TWA_VERSION = '5.6.31';

    console.log('[TornWarAdvisor] Initializing All-in-One UserScript v' + TWA_VERSION + '...');

    // Sanitize untrusted strings to prevent XSS.
    // NOTE: this lives at script scope ON PURPOSE — the native Torn-page embeds
    // (ammo matcher, stocks advisor) render from top-level scope as well, and
    // calling this from there used to throw "escapeHtml is not defined", which
    // silently killed those panels.
    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // Shared "at-a-glance" chip, introduced in v5.6.25. This is the exact
    // v5.6.24 stock-header pill promoted to a top-level helper so every native
    // panel header, the profile dossier and the dashboard can share one look:
    // translucent fill, subtle border, 10px radius, compact 16px line box.
    // Lives OUTSIDE initAdvisorLogic() because the native embeds render from
    // top-level scope (see the scope notes further down).
    function twaPill(inner, extra) {
        return '<span style="display:inline-flex;align-items:center;gap:4px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.13);border-radius:10px;padding:0 7px;line-height:16px;white-space:nowrap;' + (extra || '') + '">' + inner + '</span>';
    }
    // Status tints for the shared chip. Fills stay translucent so the dark
    // gradient bar behind them shows through; text carries the actual colour.
    const TWA_CHIP_OK = 'background:rgba(130,201,30,0.12);border-color:rgba(130,201,30,0.35);';
    const TWA_CHIP_WARN = 'background:rgba(255,183,77,0.10);border-color:rgba(255,183,77,0.30);';
    const TWA_CHIP_BAD = 'background:rgba(244,67,54,0.12);border-color:rgba(244,67,54,0.35);';

    // 1. Inject the edge-tab launcher
    //
    // A floating pill always paints over Torn's UI, so the launcher is a slim
    // edge tab instead: just the ⚔️ icon docked flush to the left edge, which
    // expands to "Torn Advisor" on hover. It covers only the outer ~34px, is
    // draggable, and remembers a dragged position in GM storage.
    function initLauncher() {
        if (document.getElementById('twa-launcher-btn')) return;

        const DEFAULT_LEFT = 0;      // flush with the page edge
        const DEFAULT_TOP = 40;      // percent of viewport height
        const EDGE = 4;              // keep this far from the viewport edge when dragged
        const STORE_KEY = 'twa_launcher_pos';

        if (!document.getElementById('twa-launcher-style')) {
            const styleEl = document.createElement('style');
            styleEl.id = 'twa-launcher-style';
            styleEl.textContent = [
                '#twa-launcher-btn { position: fixed; z-index: 9999999; display: flex; align-items: center; gap: 6px;',
                '  height: 42px; padding: 0 9px; background: #82c91e; color: #000; font: 800 13px Verdana, Arial, sans-serif;',
                '  border: 2px solid #fff; border-left: none; border-radius: 0 12px 12px 0;',
                '  box-shadow: 0 4px 15px rgba(130,201,30,0.45); cursor: grab; user-select: none; touch-action: none;',
                '  transition: box-shadow 0.15s ease; }',
                '#twa-launcher-btn:hover { box-shadow: 0 6px 20px rgba(130,201,30,0.65); }',
                '#twa-launcher-btn .twa-launcher-label { display: none; white-space: nowrap; }',
                '#twa-launcher-btn:hover .twa-launcher-label { display: inline; }',
                '#twa-launcher-btn:focus .twa-launcher-label { display: inline; }',
                '#twa-launcher-btn .twa-launcher-icon { font-size: 16px; line-height: 1; }',
                '#twa-launcher-btn.twa-launcher-dragging { cursor: grabbing; }',
                '#twa-launcher-btn.twa-launcher-dragging .twa-launcher-label { display: none; }'
            ].join('\n');
            (document.head || document.documentElement).appendChild(styleEl);
        }

        const btn = document.createElement('div');
        btn.id = 'twa-launcher-btn';
        btn.innerHTML = '<span class="twa-launcher-icon">⚔️</span><span class="twa-launcher-label">Torn Advisor</span>';
        btn.title = 'Torn Advisor — click to open, drag to move';
        btn.setAttribute('role', 'button');
        btn.setAttribute('aria-label', 'Open Torn Advisor');
        btn.tabIndex = 0;

        const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

        function placeAt(x, y) {
            const w = btn.offsetWidth || 40;
            const h = btn.offsetHeight || 42;
            btn.style.left = clamp(x, EDGE, window.innerWidth - w - EDGE) + 'px';
            btn.style.top = clamp(y, EDGE, window.innerHeight - h - EDGE) + 'px';
            btn.style.right = 'auto';
            btn.style.bottom = 'auto';
        }

        function applyDefault() {
            btn.style.left = DEFAULT_LEFT + 'px';
            btn.style.top = DEFAULT_TOP + '%';
            btn.style.right = 'auto';
            btn.style.bottom = 'auto';
        }

        // Restore the saved slot. Values are validated so a window resize or a
        // corrupted store can never strand the button off-screen.
        let savedPos = null;
        try {
            const raw = (typeof GM_getValue === 'function') ? GM_getValue(STORE_KEY, '') : '';
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && isFinite(parsed.x) && isFinite(parsed.y)) savedPos = parsed;
        } catch (e) { savedPos = null; }

        if (savedPos) placeAt(savedPos.x, savedPos.y);
        else applyDefault();

        // --- drag support -------------------------------------------------
        let dragging = null;      // { offX, offY, startX, startY, moved }
        let suppressClick = false;

        btn.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            const rect = btn.getBoundingClientRect();
            dragging = {
                offX: e.clientX - rect.left,
                offY: e.clientY - rect.top,
                startX: e.clientX,
                startY: e.clientY,
                moved: false
            };
            suppressClick = false;
            btn.classList.add('twa-launcher-dragging');
            try { btn.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
        });

        btn.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            if (!dragging.moved &&
                (Math.abs(e.clientX - dragging.startX) > 4 || Math.abs(e.clientY - dragging.startY) > 4)) {
                dragging.moved = true;
            }
            if (!dragging.moved) return;
            placeAt(e.clientX - dragging.offX, e.clientY - dragging.offY);
        });

        function endDrag() {
            if (!dragging) return;
            const wasMoved = dragging.moved;
            dragging = null;
            btn.classList.remove('twa-launcher-dragging');
            if (!wasMoved) return;
            suppressClick = true;
            // A drag must not also open/close the dashboard.
            setTimeout(() => { suppressClick = false; }, 0);
            try {
                if (typeof GM_setValue === 'function') {
                    GM_setValue(STORE_KEY, JSON.stringify({
                        x: parseFloat(btn.style.left) || 0,
                        y: parseFloat(btn.style.top) || 0
                    }));
                }
            } catch (e) { /* storage may be unavailable */ }
        }

        btn.addEventListener('pointerup', endDrag);
        btn.addEventListener('pointercancel', endDrag);

        // Double-click the launcher to dock it back to the left edge.
        btn.addEventListener('dblclick', (e) => {
            e.preventDefault();
            applyDefault();
            try {
                if (typeof GM_setValue === 'function') GM_setValue(STORE_KEY, '');
            } catch (err) { /* ignore */ }
        });

        btn.addEventListener('click', (e) => {
            if (suppressClick) {
                e.preventDefault();
                e.stopPropagation();
                suppressClick = false;
                return;
            }
            toggleModal();
        });

        btn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleModal();
            }
        });

        window.addEventListener('resize', () => {
            if (!btn.style.left || btn.style.left === 'auto' || btn.style.top.indexOf('%') !== -1) return;
            placeAt(parseFloat(btn.style.left) || 0, parseFloat(btn.style.top) || 0);
        });

        if (document.body) {
            document.body.appendChild(btn);
        } else if (document.documentElement) {
            document.documentElement.appendChild(btn);
        }
    }

    // 2. Modal Overlay Container
    let modalOverlay = null;

    // Set by initAdvisorLogic(): profile-page strategy bar injector. It lives
    // INSIDE initAdvisorLogic on purpose, so it can reuse the API fetcher, BSP
    // requester, Fair Fight math and cached player data without exporting any
    // of them to the page context.
    let profileBarInjector = null;

    // Profile IDs the user dismissed this session — the bar stays gone for
    // them until a full page reload.
    const dismissedProfileIds = new Set();

    // Dashboard-wide chip polish (v5.6.25). The native panels share twaPill();
    // inside the modal the same look is applied to badges, ratio pills and card
    // labels via CSS so every tab matches the compact stock-header chips.
    const TWA_CHIP_CSS = '\n' +
        '#twa-modal-overlay .badge, #twa-modal-overlay .ratio-pill, #twa-modal-overlay #twa-nextBuyTag { border-radius:10px !important; }\n' +
        '#twa-modal-overlay .card-title { display:inline-flex; align-items:center; gap:4px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.13); border-radius:10px; padding:0 8px; line-height:18px; color:#d5d5d5; }\n' +
        '#twa-modal-overlay .twa-chip-row { display:flex; justify-content:center; align-items:center; gap:5px; flex-wrap:wrap; margin-top:8px; font-size:11px; color:#ddd; }\n';

    function createModal() {
        if (document.getElementById('twa-modal-overlay')) {
            modalOverlay = document.getElementById('twa-modal-overlay');
            return;
        }

        modalOverlay = document.createElement('div');
        modalOverlay.id = 'twa-modal-overlay';
        modalOverlay.setAttribute('style', 'display: none; position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0, 0, 0, 0.85); backdrop-filter: blur(5px); z-index: 10000000; justify-content: center; align-items: center; box-sizing: border-box;');

        const modalBox = document.createElement('div');
        modalBox.id = 'twa-modal-box';
        modalBox.setAttribute('style', 'width: 95vw; max-width: 1050px; height: 90vh; background: #191919; color: #f2f2f2; border-radius:0; border: 1px solid #444444; border-top: 3px solid #82c91e; box-shadow: 0 10px 30px rgba(0,0,0,0.9); display: flex; flex-direction: column; overflow: hidden; position: relative; font-family: Verdana, Arial, Helvetica, sans-serif; box-sizing: border-box;');

        // Header bar with Close button
        const topBar = document.createElement('div');
        topBar.setAttribute('style', 'padding: 12px 20px; background: linear-gradient(to bottom, #555555 0%, #333333 100%); border-bottom: 1px solid #444444; display: flex; justify-content: space-between; align-items: center; flex-shrink: 0; box-sizing: border-box;');
        topBar.innerHTML = '<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
            '<span style="font-size:18px; font-weight:bold; color:#ff5252;">⚔️ Torn Advisor</span>' +
            twaPill('<span style="color:#e6e6e6;">v' + TWA_VERSION + '</span>') +
            twaPill('<span style="color:#b3b3b3;">API v2</span>') +
            twaPill('<span style="color:#b3b3b3;">BSP</span>') +
            '<button id="twa-updateCheckBtn" title="Check GitHub for a newer version of this script" style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.13); border-radius:10px; padding:0 8px; line-height:16px; color:#e6e6e6; font-size:11px; cursor:pointer;">⟳ Update</button>' +
            '</div><button id="twa-close-btn" style="background: transparent; border: none; color: #aaa; font-size: 26px; font-weight: bold; cursor: pointer; line-height: 1; padding: 4px 8px;">&times;</button>';

        const scrollContent = document.createElement('div');
        scrollContent.id = 'twa-scroll-content';
        scrollContent.setAttribute('style', 'flex: 1; overflow-y: auto; padding: 20px; box-sizing: border-box;');

        // Inject the strictly scoped CSS styles
        const styleEl = document.createElement('style');
        styleEl.id = 'twa-custom-styles';
        styleEl.textContent = '#twa-modal-overlay * { box-sizing: border-box; }\n' + TWA_EMBEDDED_CSS + TWA_CHIP_CSS;

        modalBox.appendChild(topBar);
        modalBox.appendChild(scrollContent);
        modalOverlay.appendChild(styleEl);
        modalOverlay.appendChild(modalBox);
        document.body.appendChild(modalOverlay);

        // Inject HTML into scrollable body
        scrollContent.innerHTML = TWA_EMBEDDED_HTML;

        // At-a-glance capability chips under the dashboard title, matching the
        // native panel headers. Data age is live (GM cache) rather than static.
        const headerEl = scrollContent.querySelector('.header');
        if (headerEl) {
            const chipRow = document.createElement('div');
            chipRow.className = 'twa-chip-row';
            chipRow.innerHTML =
                twaPill('<span style="color:#b3b3b3;">Ranked War</span>') +
                twaPill('<span style="color:#b3b3b3;">Fair Fight</span>') +
                twaPill('<span style="color:#b3b3b3;">GymIQ</span>') +
                twaPill('<span style="color:#b3b3b3;">Stocks ROI</span>') +
                getDataAgeHtml();
            headerEl.appendChild(chipRow);
        }

        // Hook close button & ESC key
        document.getElementById('twa-close-btn').onclick = toggleModal;
        modalOverlay.onclick = (e) => {
            if (e.target === modalOverlay) toggleModal();
        };
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modalOverlay && modalOverlay.style.display === 'flex') {
                toggleModal();
            }
        });

        // Attach scripts & logic
        initAdvisorLogic();
    }

    function toggleModal() {
        if (!modalOverlay) createModal();
        if (modalOverlay.style.display === 'none' || modalOverlay.style.display === '') {
            modalOverlay.style.display = 'flex';
        } else {
            modalOverlay.style.display = 'none';
        }
    }

    const TWA_EMBEDDED_CSS = "#twa-modal-overlay {\n            --bg-dark: #191919;\n            --card-bg: #333333;\n            --border-color: #444444;\n            --accent-orange: #82c91e;\n            --accent-green: #82c91e;\n            --accent-red: #f44336;\n            --accent-blue: #2196f3;\n            --accent-purple: #9c27b0;\n            --text-main: #f2f2f2;\n            --text-muted: #d5d5d5;\n        }\r\n#twa-modal-overlay { font-family: Verdana, Arial, Helvetica, sans-serif; color: var(--text-main); }\r\n#twa-modal-overlay #twa-app {\n            width: 100%;\n            display: flex;\n            justify-content: center;\n        }\r\n#twa-modal-overlay .container {\n            width: 100%;\n            max-width: 950px;\n        }\r\n#twa-modal-overlay .header {\n            text-align: center;\n            margin-bottom: 25px;\n        }\r\n#twa-modal-overlay .header h1 {\n            color:#ff5252;\n            margin: 0 0 8px 0;\n            font-size: 26px;\n        }\r\n#twa-modal-overlay .header p {\n            color: var(--text-muted);\n            margin: 0;\n            font-size: 14px;\n        }\r\n#twa-modal-overlay .api-card {\n            background: var(--card-bg);\n            border: 1px solid var(--border-color);\n            border-radius:0;\n            padding: 20px;\n            margin-bottom: 25px;\n            box-shadow: 0 4px 15px rgba(0,0,0,0.4);\n            display: flex;\n            gap: 10px;\n            flex-wrap: wrap;\n        }\r\n#twa-modal-overlay .api-input {\n            flex-grow: 1;\n            background: #242424;\n            border: 1px solid #6a6a6a;\n            color: #fff;\n            padding: 12px 16px;\n            border-radius:0;\n            font-size: 14px;\n            letter-spacing: 1px;\n            outline: none;\n        }\r\n#twa-modal-overlay .api-input:focus {\n            border-color:#ff5252;\n        }\r\n#twa-modal-overlay .btn-analyze {\n            background: var(--accent-orange);\n            color: #000;\n            border: none;\n            padding: 12px 24px;\n            font-weight: bold;\n            font-size: 14px;\n            border-radius:0;\n            cursor: pointer;\n            transition: 0.2s;\n        }\r\n#twa-modal-overlay .btn-analyze:hover {\n            opacity: 0.9;\n            transform: translateY(-1px);\n        }\r\n#twa-modal-overlay #twa-results {\n            display: none;\n        }\r\n#twa-modal-overlay .grid {\n            display: grid;\n            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));\n            gap: 15px;\n            margin-bottom: 20px;\n        }\r\n#twa-modal-overlay .card {\n            background: var(--card-bg);\n            border: 1px solid var(--border-color);\n            border-radius:0;\n            padding: 18px;\n            box-shadow: 0 4px 12px rgba(0,0,0,0.3);\n        }\r\n#twa-modal-overlay .card-title {\n            font-size: 13px;\n            text-transform: uppercase;\n            letter-spacing: 0.5px;\n            color: var(--text-muted);\n            margin-bottom: 10px;\n            display: flex;\n            justify-content: space-between;\n        }\r\n#twa-modal-overlay .card-value {\n            font-size: 22px;\n            font-weight: bold;\n            margin-bottom: 5px;\n        }\r\n#twa-modal-overlay .badge {\n            display: inline-block;\n            padding: 4px 10px;\n            border-radius:0;\n            font-size: 12px;\n            font-weight: bold;\n            text-transform: uppercase;\n        }\r\n#twa-modal-overlay .badge-rogue { background: #9c27b0; color: #fff; }\r\n#twa-modal-overlay .badge-tank { background: #2196f3; color: #fff; }\r\n#twa-modal-overlay .badge-balanced { background: #82c91e; color: #000; }\r\n#twa-modal-overlay .badge-glass { background: #f44336; color: #fff; }\r\n#twa-modal-overlay .stat-bar-container {\n            margin: 10px 0;\n        }\r\n#twa-modal-overlay .stat-label {\n            display: flex;\n            justify-content: space-between;\n            font-size: 12px;\n            margin-bottom: 4px;\n        }\r\n#twa-modal-overlay .stat-progress {\n            height: 8px;\n            background: #242424;\n            border-radius:0;\n            overflow: hidden;\n        }\r\n#twa-modal-overlay .stat-fill {\n            height: 100%;\n            border-radius:0;\n        }\r\n#twa-modal-overlay .fill-str { background: #f44336; }\r\n#twa-modal-overlay .fill-def { background: #2196f3; }\r\n#twa-modal-overlay .fill-spd { background: #ff9800; }\r\n#twa-modal-overlay .fill-dex { background: #9c27b0; }\r\n#twa-modal-overlay .ratio-box {\n            background: #383838;\n            border: 1px solid #444444;\n            border-radius:0;\n            padding: 14px;\n            margin-top: 15px;\n            font-size: 13px;\n        }\r\n#twa-modal-overlay .ratio-pill {\n            display: inline-block;\n            background: #242424;\n            padding: 4px 10px;\n            border-radius:0;\n            font-family: monospace;\n            font-weight: bold;\n            color:#ff5252;\n            margin: 3px 0;\n        }\r\n#twa-modal-overlay .goal-selector-card {\n            background: #383838;\n            border: 1px solid var(--border-color);\n            border-radius:0;\n            padding: 18px;\n            margin-bottom: 20px;\n        }\r\n#twa-modal-overlay .goal-selector-card select {\n            width: 100%;\n            padding: 11px 14px;\n            background: #242424;\n            color: #fff;\n            border: 1px solid #444;\n            border-radius:0;\n            font-size: 14px;\n            outline: none;\n            margin-top: 8px;\n            cursor: pointer;\n        }\r\n#twa-modal-overlay .goal-selector-card select:focus {\n            border-color:#ff5252;\n        }\r\n#twa-modal-overlay .advice-box {\n            background: var(--card-bg);\n            border: 1px solid var(--border-color);\n            border-radius:0;\n            padding: 20px;\n            margin-bottom: 20px;\n        }\r\n#twa-modal-overlay .advice-box h3 {\n            margin-top: 0;\n            color:#ff5252;\n            font-size: 16px;\n            display: flex;\n            align-items: center;\n            gap: 8px;\n        }\r\n#twa-modal-overlay .advice-item {\n            margin-bottom: 12px;\n            padding-left: 15px;\n            border-left: 3px solid var(--accent-orange);\n            font-size: 13px;\n            line-height: 1.5;\n        }\r\n#twa-modal-overlay .advice-item.warning {\n            border-left-color: var(--accent-red);\n        }\r\n#twa-modal-overlay .advice-item.success {\n            border-left-color: var(--accent-green);\n        }\r\n#twa-modal-overlay .advice-item strong {\n            color: #fff;\n        }\r\n#twa-modal-overlay .defend-explainer {\n            background: #242424;\n            padding: 14px;\n            border-radius:0;\n            font-size: 12px;\n            color: #d5d5d5;\n            line-height: 1.6;\n            margin-top: 10px;\n            border: 1px dashed #444444;\n        }\r\n#twa-modal-overlay .gear-grid {\n            display: grid;\n            grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));\n            gap: 10px;\n            margin-top: 10px;\n        }\r\n#twa-modal-overlay .gear-item {\n            background: #383838;\n            border: 1px solid #444444;\n            border-radius:0;\n            padding: 10px 12px;\n            font-size: 12px;\n        }\r\n#twa-modal-overlay .gear-item.rarity-yellow { border-left: 3px solid #fdd835; }\r\n#twa-modal-overlay .gear-item.rarity-orange { border-left: 3px solid #fb8c00; }\r\n#twa-modal-overlay .gear-item.rarity-red { border-left: 3px solid #e53935; }\r\n#twa-modal-overlay .gear-name {\n            font-weight: bold;\n            color: #fff;\n            font-size: 13px;\n            margin-bottom: 3px;\n        }\r\n#twa-modal-overlay .gear-meta {\n            color: var(--text-muted);\n            font-size: 11px;\n            line-height: 1.4;\n        }\r\n#twa-modal-overlay .gear-bonus {\n            color:#ff5252;\n            font-weight: 500;\n            margin-top: 3px;\n            font-size: 11px;\n        }\r\n#twa-modal-overlay .alert-banner {\n            padding: 10px 14px;\n            border-radius:0;\n            font-size: 12px;\n            margin-bottom: 15px;\n            display: flex;\n            align-items: center;\n            gap: 10px;\n        }\r\n#twa-modal-overlay .alert-warning {\n            background: rgba(244, 67, 54, 0.15);\n            border: 1px solid var(--accent-red);\n            color: #ff8a80;\n        }\r\n#twa-modal-overlay .alert-info {\n            background: rgba(33, 150, 243, 0.15);\n            border: 1px solid var(--accent-blue);\n            color: #90caf9;\n        }\r\n#twa-modal-overlay .loading-spinner {\n            text-align: center;\n            padding: 40px;\n            font-size: 16px;\n            color: var(--text-muted);\n            display: none;\n        }\r\n#twa-modal-overlay .tab-bar {\n            display: flex;\n            gap: 8px;\n            margin: 20px 0 16px 0;\n            border-bottom: 2px solid #444444;\n            padding-bottom: 2px;\n            overflow-x: auto;\n        }\r\n#twa-modal-overlay .tab-btn {\n            background: #383838;\n            border: 1px solid #444444;\n            border-bottom: none;\n            color: #aaa;\n            padding: 10px 12px;\n            font-size: 13px;\n            font-weight: bold;\n            border-radius:0;\n            cursor: pointer;\n            transition: all 0.2s ease;\n            white-space: nowrap;\n            display: flex;\n            align-items: center;\n            gap: 6px;\n        }\r\n#twa-modal-overlay .tab-btn:hover {\n            color: #fff;\n            background: #242424;\n        }\r\n#twa-modal-overlay .tab-btn.active {\n            background: var(--card-bg);\n            color:#ff5252;\n            border-color:#ff5252;\n            border-bottom: 2px solid var(--card-bg);\n            margin-bottom: -2px;\n        }\r\n#twa-modal-overlay .tab-content {\n            display: none;\n        }\r\n#twa-modal-overlay .tab-content.active {\n            display: block;\n        }\r\n#twa-modal-overlay .data-grid {\n            display: grid;\n            grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));\n            gap: 10px;\n            margin-bottom: 14px;\n        }\r\n#twa-modal-overlay .data-cell {\n            background: #383838;\n            padding: 12px;\n            border-radius:0;\n            border: 1px solid #444444;\n        }\r\n#twa-modal-overlay .data-cell .label {\n            font-size: 11px;\n            color: #d5d5d5;\n            text-transform: uppercase;\n            letter-spacing: 0.5px;\n            margin-bottom: 4px;\n        }\r\n#twa-modal-overlay .data-cell .value {\n            font-size: 17px;\n            font-weight: bold;\n            color: #fff;\n        }\r\n#twa-modal-overlay .bar-track {\n            height: 12px;\n            background: #242424;\n            border-radius:0;\n            overflow: hidden;\n            margin-top: 5px;\n        }\r\n#twa-modal-overlay .bar-fill {\n            height: 100%;\n            border-radius:0;\n            transition: width 0.3s ease;\n        }\r\n#twa-modal-overlay .bar-fill.energy { background: #82c91e; }\r\n#twa-modal-overlay .bar-fill.nerve { background: #ff9800; }\r\n#twa-modal-overlay .bar-fill.happy { background: #e91e63; }\r\n#twa-modal-overlay .bar-fill.life { background: #f44336; }\r\n#twa-modal-overlay .bar-fill.chain { background: #9c27b0; }\r\n#twa-modal-overlay .kv-list {\n            display: grid;\n            grid-template-columns: 1fr 1fr;\n            gap: 6px 18px;\n            font-size: 13px;\n        }\r\n#twa-modal-overlay .kv-list .kv {\n            display: flex;\n            justify-content: space-between;\n            padding: 4px 0;\n            border-bottom: 1px solid #444444;\n        }\r\n#twa-modal-overlay .kv-list .kv span:first-child { color: #d5d5d5; }\r\n#twa-modal-overlay .kv-list .kv span:last-child { color: #fff; font-weight: bold; }\r\n#twa-modal-overlay .mission-item {\n            background: #383838;\n            border: 1px solid #444444;\n            border-radius:0;\n            padding: 10px 12px;\n            margin-bottom: 8px;\n            font-size: 13px;\n        }\r\n#twa-modal-overlay .mission-item .m-title {\n            font-weight: bold;\n            color: #fff;\n            margin-bottom: 3px;\n        }\r\n#twa-modal-overlay .mission-item .m-status {\n            font-size: 11px;\n            color: #d5d5d5;\n        }\r\n@media (max-width: 640px) {\r\n    #twa-modal-overlay .container { max-width: 100%; }\r\n    #twa-modal-overlay .tab-btn { padding: 8px 12px; font-size: 12px; }\r\n    #twa-modal-overlay .grid { grid-template-columns: 1fr 1fr; }\r\n    #twa-modal-overlay .kv-list { grid-template-columns: 1fr; }\r\n    #twa-modal-overlay .advice-box { padding: 14px; }\r\n}\r\n";

    const TWA_EMBEDDED_HTML = "\u003cdiv id=\"twa-app\"\u003e\r\n\u003cdiv class=\"container\"\u003e\n    \u003cdiv class=\"header\"\u003e\n        \u003ch1\u003e⚔️ Torn Advisor\u003c/h1\u003e\n        \u003cp\u003eRanked War Optimizer for Torn City.\u003c/p\u003e\n    \u003c/div\u003e\n\n    \u003cdiv class=\"api-card\"\u003e\n        \u003cinput type=\"password\" id=\"twa-apiKeyInput\" class=\"api-input\" placeholder=\"Paste 16-character Torn API Key...\" autocomplete=\"off\"\u003e\n        \u003cbutton id=\"twa-analyzeBtn\" class=\"btn-analyze\"\u003eAnalyze Combat Profile\u003c/button\u003e\n        \u003cbutton id=\"twa-clearKeyBtn\" class=\"btn-analyze\" style=\"background:#6a6a6a; color:#fff;\"\u003eClear Key\u003c/button\u003e\n    \u003c/div\u003e\n\n    \u003cdiv id=\"twa-loading\" class=\"loading-spinner\"\u003eAuditing war stats, API v2 equipment, special ammo, merits, and last 100 attacks...\u003c/div\u003e\n\n    \u003cdiv id=\"twa-results\"\u003e\n        \u003c!-- Profile Overview Action Bar --\u003e\n        \u003cdiv style=\"display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; gap:12px; flex-wrap:wrap;\"\u003e\n            \u003c!-- Quick Next Buy Recommendation Card --\u003e\n            \u003cdiv id=\"twa-quickNextBuyCard\" style=\"flex:1; min-width:280px; background:#383838; border:1px solid #444444; border-radius:0; padding:10px 14px; display:flex; align-items:center; justify-content:space-between; gap:10px; box-shadow: 0 2px 8px rgba(0,0,0,0.3);\"\u003e\n                \u003cdiv style=\"display:flex; align-items:center; gap:10px;\"\u003e\n                    \u003cdiv style=\"font-size:22px;\" id=\"twa-nextBuyIcon\"\u003e🛒\u003c/div\u003e\n                    \u003cdiv\u003e\n                        \u003cdiv style=\"font-size:11px; text-transform:uppercase; letter-spacing:0.5px; color:#d5d5d5;\"\u003eRecommended Next Buy\u003c/div\u003e\n                        \u003cdiv id=\"twa-nextBuyTitle\" style=\"font-size:13px; font-weight:bold; color:#fff;\"\u003eAnalyzing profile...\u003c/div\u003e\n                    \u003c/div\u003e\n                \u003c/div\u003e\n                \u003cdiv id=\"twa-nextBuyTag\" style=\"background:var(--accent-orange); color:#000; font-size:11px; font-weight:bold; padding:4px 10px; border-radius:0; white-space:nowrap;\"\u003e\n                    Value: Evaluating\n                \u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Discord War Card Copy Button --\u003e\n            \u003cbutton id=\"twa-copyDiscordBtn\" style=\"background:#5865F2; color:#fff; border:none; padding:11px 18px; border-radius:0; font-weight:bold; cursor:pointer; font-size:13px; height:100%; white-space:nowrap; display:flex; align-items:center; gap:6px;\"\u003e\n                📋 Copy War Card for Discord\n            \u003c/button\u003e\n        \u003c/div\u003e\n        \u003cdiv class=\"grid\"\u003e\n            \u003cdiv class=\"card\"\u003e\n                \u003cdiv class=\"card-title\"\u003eCombat Identity\u003c/div\u003e\n                \u003cdiv class=\"card-value\" id=\"twa-playerName\"\u003e-\u003c/div\u003e\n                \u003cdiv id=\"twa-archetypeBadge\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n            \u003cdiv class=\"card\"\u003e\n                \u003cdiv class=\"card-title\"\u003eTotal Battle Stats\u003c/div\u003e\n                \u003cdiv class=\"card-value\" id=\"twa-totalStatsDisplay\" style=\"color:#ff5252;\"\u003e-\u003c/div\u003e\n                \u003cdiv id=\"twa-seThreshold\" style=\"font-size: 12px; color: var(--text-muted);\"\u003eSE Threshold: Calculating...\u003c/div\u003e\n            \u003c/div\u003e\n            \u003cdiv class=\"card\"\u003e\n                \u003cdiv class=\"card-title\"\u003eCareer Defend Rate\u003c/div\u003e\n                \u003cdiv class=\"card-value\" id=\"twa-defendRateDisplay\"\u003e-\u003c/div\u003e\n                \u003cdiv id=\"twa-defendStatus\" style=\"font-size: 12px;\"\u003eEvaluating...\u003c/div\u003e\n            \u003c/div\u003e\n            \u003cdiv class=\"card\"\u003e\n                \u003cdiv class=\"card-title\"\u003eRecent 100 War Hits\u003c/div\u003e\n                \u003cdiv class=\"card-value\" id=\"twa-recentWarRateDisplay\" style=\"color: var(--accent-blue);\"\u003e-\u003c/div\u003e\n                \u003cdiv id=\"twa-recentWarStatus\" style=\"font-size: 12px;\"\u003eAnalyzing attacks...\u003c/div\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- Career Defend Explainer Box --\u003e\n        \u003cdiv class=\"card\" style=\"margin-bottom: 20px;\"\u003e\n            \u003cdiv class=\"card-title\"\u003eDefend Win Rate Breakdown \u0026 Explanation\u003c/div\u003e\n            \u003cdiv class=\"defend-explainer\" id=\"twa-defendExplainerText\"\u003e\n                Loading career defend analysis...\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- Stat Distribution \u0026 Current Ratio Card --\u003e\n        \u003cdiv class=\"card\" style=\"margin-bottom: 20px;\"\u003e\n            \u003cdiv class=\"card-title\"\u003eCurrent Battle Stats \u0026 Ratio Breakdown\u003c/div\u003e\n            \u003cdiv class=\"stat-bar-container\"\u003e\n                \u003cdiv class=\"stat-label\"\u003e\u003cspan\u003eStrength\u003c/span\u003e\u003cb id=\"twa-strVal\"\u003e-\u003c/b\u003e\u003c/div\u003e\n                \u003cdiv class=\"stat-progress\"\u003e\u003cdiv id=\"twa-strBar\" class=\"stat-fill fill-str\" style=\"width: 25%\"\u003e\u003c/div\u003e\u003c/div\u003e\n            \u003c/div\u003e\n            \u003cdiv class=\"stat-bar-container\"\u003e\n                \u003cdiv class=\"stat-label\"\u003e\u003cspan\u003eDefense\u003c/span\u003e\u003cb id=\"twa-defVal\"\u003e-\u003c/b\u003e\u003c/div\u003e\n                \u003cdiv class=\"stat-progress\"\u003e\u003cdiv id=\"twa-defBar\" class=\"stat-fill fill-def\" style=\"width: 25%\"\u003e\u003c/div\u003e\u003c/div\u003e\n            \u003c/div\u003e\n            \u003cdiv class=\"stat-bar-container\"\u003e\n                \u003cdiv class=\"stat-label\"\u003e\u003cspan\u003eSpeed\u003c/span\u003e\u003cb id=\"twa-spdVal\"\u003e-\u003c/b\u003e\u003c/div\u003e\n                \u003cdiv class=\"stat-progress\"\u003e\u003cdiv id=\"twa-spdBar\" class=\"stat-fill fill-spd\" style=\"width: 25%\"\u003e\u003c/div\u003e\u003c/div\u003e\n            \u003c/div\u003e\n            \u003cdiv class=\"stat-bar-container\"\u003e\n                \u003cdiv class=\"stat-label\"\u003e\u003cspan\u003eDexterity\u003c/span\u003e\u003cb id=\"twa-dexVal\"\u003e-\u003c/b\u003e\u003c/div\u003e\n                \u003cdiv class=\"stat-progress\"\u003e\u003cdiv id=\"twa-dexBar\" class=\"stat-fill fill-dex\" style=\"width: 25%\"\u003e\u003c/div\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003cdiv class=\"ratio-box\" id=\"twa-currentRatioBox\"\u003e\n                Loading ratio analysis...\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- 6-Tab Navigation System for Clean Readability --\u003e\n        \u003cdiv class=\"tab-bar\"\u003e\n            \u003cbutton class=\"tab-btn active\" id=\"twa-tabBtn-war\"\u003e⚔️ War \u0026 Targets\u003c/button\u003e\n            \u003cbutton class=\"tab-btn\" id=\"twa-tabBtn-gym\"\u003e🏋️ Gym \u0026 Build (GymIQ)\u003c/button\u003e\n            \u003cbutton class=\"tab-btn\" id=\"twa-tabBtn-gear\"\u003e🎒 Gear \u0026 Loadout\u003c/button\u003e\n            \u003cbutton class=\"tab-btn\" id=\"twa-tabBtn-merits\"\u003e🎖️ Merits \u0026 Discipline\u003c/button\u003e\n            \u003cbutton class=\"tab-btn\" id=\"twa-tabBtn-economy\"\u003e💰 Economy \u0026 Networth\u003c/button\u003e\n            \u003cbutton class=\"tab-btn\" id=\"twa-tabBtn-missions\"\u003e🎯 Missions\u003c/button\u003e\n        \u003c/div\u003e\n\n        \u003c!-- ==================== TAB 1: WAR \u0026 TARGETS ==================== --\u003e\n        \u003cdiv id=\"twa-tab-war\" class=\"tab-content active\"\u003e\n            \u003c!-- Active War Targets \u0026 Doable FF Roster Scanner --\u003e\n            \u003cdiv class=\"advice-box\" style=\"border-color:#ff5252; background: #242424;\"\u003e\n                \u003cdiv style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;\"\u003e\n                    \u003cdiv\u003e\n                        \u003ch3 style=\"margin:0; color:#ff5252;\"\u003e⚔️ Active Ranked War Target Scanner (Best Fair Fight \u0026 Respect Farm)\u003c/h3\u003e\n                        \n                    \u003c/div\u003e\n                    \u003cbutton id=\"twa-scanWarBtn\" class=\"btn-analyze\" style=\"background:var(--accent-orange); color:#000; font-weight:bold; padding:8px 18px; border-radius:0; cursor:pointer;\"\u003e\n                        🔄 Scan War Targets\n                    \u003c/button\u003e\n                \u003c/div\u003e\n                \u003cdiv id=\"twa-warScanStatus\" style=\"margin-top:12px; font-size:12px; color:#ccc;\"\u003e\n                    Click \u003cstrong\u003e\"Scan War Targets\"\u003c/strong\u003e to detect your active war and rank enemy faction members by farmability.\n                \u003c/div\u003e\n                \u003cdiv id=\"twa-warRosterContainer\" style=\"margin-top:12px; overflow-x:auto;\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Enemy Target Spy / Quick Compare --\u003e\n            \u003cdiv class=\"advice-box\" style=\"border-color: var(--accent-blue);\"\u003e\n                \u003cdiv style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;\"\u003e\n                    \u003ch3 style=\"margin:0;\"\u003e🎯 Enemy Target Scout (BSP Stat Predictor Engine)\u003c/h3\u003e\n                    \u003cdiv style=\"display:flex; gap:6px;\"\u003e\n                        \u003cspan id=\"twa-bspBridgeBadge\" class=\"badge\" style=\"background:#3a3a3a; color:#aaa; border:1px solid #444; font-size:10px;\"\u003eChecking BSP Bridge...\u003c/span\u003e\n                        \u003cspan class=\"badge\" style=\"background:var(--accent-orange); color:#000; font-size:10px;\"\u003eTDup Machine Model\u003c/span\u003e\n                    \u003c/div\u003e\n                \u003c/div\u003e\n                \u003cp style=\"font-size:12px; color:#aaa; margin:6px 0 12px 0;\"\u003eEnter an enemy Torn User ID for their \u003cstrong\u003ePredicted Total Battle Stats (TBS)\u003c/strong\u003e.\u003c/p\u003e\n                \u003cdiv style=\"display:flex; gap:10px; margin-bottom:8px;\"\u003e\n                    \u003cinput type=\"text\" id=\"twa-enemyIdInput\" class=\"api-input\" placeholder=\"Enemy Torn ID (e.g. 2899019)\" style=\"padding:10px 14px; flex:1;\"\u003e\n                    \u003cbutton id=\"twa-scoutBtn\" class=\"btn-analyze\" style=\"background:var(--accent-blue); color:#fff; padding:10px 20px;\"\u003eScout \u0026 Predict Stats\u003c/button\u003e\n                \u003c/div\u003e\n                \u003cdiv id=\"twa-bspBridgeStatus\" style=\"font-size:11px; color:#888; margin-bottom:8px;\"\u003e\u003c/div\u003e\n                \u003cdiv id=\"twa-enemyScoutResult\" style=\"font-size:13px; color:#ddd;\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- ==================== TAB 2: GYM \u0026 BUILD (GYMIQ) ==================== --\u003e\n        \u003cdiv id=\"twa-tab-gym\" class=\"tab-content\"\u003e\n            \u003c!-- Target Goal Selector with GymIQ Standards --\u003e\n            \u003cdiv class=\"goal-selector-card\"\u003e\n                \u003cdiv style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;\"\u003e\n                    \u003cdiv style=\"font-weight: bold; font-size: 14px; color:#ff5252;\"\u003e🎯 Select Your Combat \u0026 Gym Target Ratio:\u003c/div\u003e\n                    \u003cspan class=\"badge\" style=\"background:#82c91e; color:#000; font-size:10px;\"\u003e⚡ Powered by GymIQ Standards\u003c/span\u003e\n                \u003c/div\u003e\n                \n                \u003cselect id=\"twa-goalSelector\"\u003e\n                    \u003coptgroup label=\"⚖️ Baldr\u0027s Specialist Ratios (100 Primary : 80 Secondary : 72 : 72)\"\u003e\n                        \u003coption value=\"baldr_dex\"\u003e💨 Baldr\u0027s Dex Whore (100 Dex : 80 Def : 72 Str : 72 Spd — The Elites + Balboa\u0027s)\u003c/option\u003e\n                        \u003coption value=\"baldr_def\"\u003e🛡️ Baldr\u0027s Defense Tank (100 Def : 80 Dex : 72 Str : 72 Spd — Isoyama + Balboa\u0027s)\u003c/option\u003e\n                        \u003coption value=\"baldr_str\"\u003e🏋️ Baldr\u0027s Strength Whore (100 Str : 80 Spd : 72 Def : 72 Dex — Gym 3000 + Frontline)\u003c/option\u003e\n                        \u003coption value=\"baldr_spd\"\u003e⚡ Baldr\u0027s Speed Whore (100 Spd : 80 Str : 72 Def : 72 Dex — Total Rebound + Frontline)\u003c/option\u003e\n                        \u003coption value=\"baldr_ratio\"\u003e⚖️ Baldr\u0027s Auto-Balanced (Auto-Pick Top 2 Stats as Primary \u0026 Secondary)\u003c/option\u003e\n                        \u003coption value=\"pure_balanced\"\u003e🛡️ Pure Balanced Titan (1 : 1 : 1 : 1 — Equal 25% All Stats)\u003c/option\u003e\n                    \u003c/optgroup\u003e\n                    \u003coptgroup label=\"🥊 GymIQ Heavy Specialist (100 : 70 : 70 : 70)\"\u003e\n                        \u003coption value=\"gymi_heavy_specialist\"\u003e🥊 GymIQ Heavy Specialist (100 Primary : 70 : 70 : 70 Balanced Others)\u003c/option\u003e\n                    \u003c/optgroup\u003e\n                    \u003coptgroup label=\"🔥 Hank\u0027s Extreme Specialist Ratios (100 : 80 : 80 : 28 Max Dump)\"\u003e\n                        \u003coption value=\"hank_dex\"\u003e💨 Hank\u0027s Dex Whore (100 Dex : 80 Spd : 80 Str : 28 Def Dump)\u003c/option\u003e\n                        \u003coption value=\"hank_def\"\u003e🛡️ Hank\u0027s Defense Tank (100 Def : 80 Str : 80 Spd : 28 Dex Dump)\u003c/option\u003e\n                        \u003coption value=\"hank_str\"\u003e🏋️ Hank\u0027s Strength Whore (100 Str : 80 Def : 80 Dex : 28 Spd Dump)\u003c/option\u003e\n                        \u003coption value=\"hank_spd\"\u003e⚡ Hank\u0027s Speed Demon (100 Spd : 80 Def : 80 Dex : 28 Str Dump)\u003c/option\u003e\n                    \u003c/optgroup\u003e\n                    \u003coptgroup label=\"🚀 GymIQ Late-Game Scaling\"\u003e\n                        \u003coption value=\"se_rush\"\u003e🚀 Stat Enhancer (SE) Rush: Fast-Track 1.5B in Highest Stat\u003c/option\u003e\n                    \u003c/optgroup\u003e\n                \u003c/select\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Target Goal Strategy Roadmap --\u003e\n            \u003cdiv class=\"advice-box\" id=\"twa-goalRoadmapBox\" style=\"border: 2px solid var(--accent-orange);\"\u003e\n                \u003ch3 id=\"twa-goalTitle\"\u003e🎯 Calculated Gym Ratio \u0026 Roadmap\u003c/h3\u003e\n                \u003cdiv id=\"twa-gymUnlockBanner\"\u003e\u003c/div\u003e\n                \u003cdiv id=\"twa-goalAdvice\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Training Progression Economy: Happy Jumps vs Energy Cans vs Stat Enhancers (SE) --\u003e\n            \u003cdiv class=\"advice-box\" style=\"border: 2px solid var(--accent-orange); background: #242424;\"\u003e\n                \u003cdiv style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;\"\u003e\n                    \u003ch3 style=\"margin:0; color:#ff5252;\"\u003e⚡ Training Progression Economy: Happy Jumps, Energy Cans \u0026 Stat Enhancers\u003c/h3\u003e\n                    \u003cspan class=\"badge\" style=\"background:#82c91e; color:#000;\"\u003eFull Lifetime ROI Engine\u003c/span\u003e\n                \u003c/div\u003e\n                \u003cp style=\"font-size:12px; color:var(--text-muted); margin:8px 0 14px 0;\"\u003eStage roadmap: \u003cstrong\u003eHappy Jumps (&lt;400k-800k)\u003c/strong\u003e &rarr; \u003cstrong\u003e3x Xanax + Energy Cans (to 1.5B)\u003c/strong\u003e &rarr; \u003cstrong\u003eStat Enhancers (1.5B+)\u003c/strong\u003e.\u003c/p\u003e\n                \u003cdiv id=\"twa-boosterRoiContainer\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- ==================== TAB 3: GEAR \u0026 LOADOUT ==================== --\u003e\n        \u003cdiv id=\"twa-tab-gear\" class=\"tab-content\"\u003e\n            \u003c!-- Equipped Gear \u0026 Ammo Audit Card --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e🎒 Equipped Arsenal \u0026 Special Ammo (Live from API v2)\u003c/h3\u003e\n                \u003cdiv id=\"twa-ammoAlertContainer\"\u003e\u003c/div\u003e\n                \u003cdiv id=\"twa-equippedGearGrid\" class=\"gear-grid\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Weapons Advice --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e🎯 Weapon Mastery \u0026 Loadout Audit\u003c/h3\u003e\n                \u003cdiv id=\"twa-weaponAdvice\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Dynamic Weapon Mods Recommendation Engine --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003cdiv style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;\"\u003e\n                    \u003ch3 style=\"margin:0;\"\u003e🔧 Weapon Mods Optimization \u0026 Playstyle Recommendations\u003c/h3\u003e\n                    \u003cspan class=\"badge\" style=\"background:var(--accent-orange); color:#000; font-size:11px; padding:4px 10px;\"\u003eDynamic Build Synergy\u003c/span\u003e\n                \u003c/div\u003e\n                \u003cdiv id=\"twa-weaponModAdvice\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- General War \u0026 Defensive Advice --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e🛡️ Armor \u0026 Next-Step Gear Upgrades\u003c/h3\u003e\n                \u003cdiv id=\"twa-defenseAdvice\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- ==================== TAB 4: MERITS \u0026 DISCIPLINE ==================== --\u003e\n        \u003cdiv id=\"twa-tab-merits\" class=\"tab-content\"\u003e\n            \u003c!-- Recent Attacks \u0026 Chaining Audit --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e⚔️ Recent 100 Attacks \u0026 Chaining Analysis\u003c/h3\u003e\n                \u003cdiv id=\"twa-recentAttacksAdvice\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Veteran War Prep \u0026 Discipline --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e🎖️ Veteran War Prep \u0026 Discipline (Revives, Xanax \u0026 Hit Types)\u003c/h3\u003e\n                \u003cdiv id=\"twa-veteranPrepAdvice\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Education \u0026 Gym Courses Checklist --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e🎓 Mandatory Combat \u0026 Gym Education Checklist\u003c/h3\u003e\n                \u003cdiv id=\"twa-educationAdvice\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Merits \u0026 Perk Optimization --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e✨ Merits \u0026 Combat Perks Audit\u003c/h3\u003e\n                \u003cdiv id=\"twa-meritsAdvice\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- ==================== TAB 5: ECONOMY \u0026 NETWORTH ==================== --\u003e\n        \u003cdiv id=\"twa-tab-economy\" class=\"tab-content\"\u003e\n            \u003c!-- Networth, Stocks \u0026 Inventory Valuation --\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e🏦 Networth, Stocks \u0026 Inventory Valuation\u003c/h3\u003e\n                \u003cdiv id=\"twa-networthBreakdown\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- ==================== TAB 6: MISSIONS ==================== --\u003e\n        \u003cdiv id=\"twa-tab-missions\" class=\"tab-content\"\u003e\n            \u003cdiv class=\"advice-box\"\u003e\n                \u003ch3\u003e🎯 Mission Tracker\u003c/h3\u003e\n                \u003cdiv id=\"twa-missionsTracker\"\u003e\u003c/div\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n    \u003c/div\u003e\n\u003c/div\u003e\r\n\u003c/div\u003e";

    // ===========================================================================
    // SHARED TOP-LEVEL HELPERS - moved OUT of initAdvisorLogic() in v5.6.17.
    //
    // SCOPE FIX: initAdvisorLogic() is one giant function spanning almost this
    // whole file, and JavaScript scope only flows INWARD - nested code sees the
    // outside, but code declared outside cannot see into it. The native in-page
    // panels (checkAndInject*, getModSynergyData, buildStockPlan) are declared
    // AFTER initAdvisorLogic(), so everything they call must live here at the
    // IIFE top level as well. When v5.6.16 put the twaOnPage() route gates
    // inside init, every embed threw "twaOnPage is not defined" and NONE of the
    // panels injected. Same trap that already forced normalizeTornUserPayload(),
    // getDataAgeHtml() and runEmbedChecks() out here (see their comments below).
    //
    // RULE: if a checkAndInject*/getModSynergyData/buildStockPlan panel calls
    // it, declare it OUTSIDE initAdvisorLogic(). Function declarations here are
    // hoisted, and this `let` state initializes while the IIFE evaluates - long
    // before ensureUI() runs at the bottom of the file.
    // ===========================================================================

    let globalItemPrices = {};
    // Live perk buckets (book/education/faction/job/…). Read by
    // getEnergyDrinkMultiplier() so booster ROI follows the player's real
    // perks instead of assuming Voracity is owned.
    let globalPerksData = {};

    // ---------------------------------------------------------------------------
    // Shared predicates & market helpers (top-level so every panel can use them).
    // ---------------------------------------------------------------------------

    // Torn weapon sub_type is a weapon CLASS: guns are Pistol/Rifle/Shotgun/SMG/
    // Machine gun/Heavy artillery, melee weapons are Clubbing/Piercing/Slashing/
    // Mechanical, and there is a Temporary class. There is NO literal 'Melee'
    // value, so the old `sub_type !== 'Melee'` guard never fired and every melee
    // weapon was counted as a firearm — false "no special ammo loaded" warnings
    // plus nonsense ammo recommendations for melee builds. This is a strict
    // subset of the old predicate, so no firearm can be newly excluded.
    const MELEE_WEAPON_SUBTYPES = ['Clubbing', 'Piercing', 'Slashing', 'Mechanical'];
    function isFirearmItem(item) {
        if (!item) return false;
        const isWeapon = item.type === 'Weapon' || ['Primary', 'Secondary'].includes(item.sub_type);
        if (!isWeapon) return false;
        if (item.sub_type === 'Temporary') return false;
        if (MELEE_WEAPON_SUBTYPES.includes(item.sub_type)) return false;
        return true;
    }

    // Route gate for the native in-page panels. A bare `href.includes('stock')`
    // can fire on unrelated query strings; this requires the token to START a
    // path/query/hash segment and to not be a prefix of a longer word, so
    // 'stock' never matches 'stockexchange' and 'points' still matches both
    // `page.php?sid=points` and `points.php`.
    function twaOnPage(token) {
        const href = window.location.href.toLowerCase();
        const t = String(token || '').toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (!t) return false;
        return new RegExp('[?&=/#]' + t + '(?![a-z0-9])').test(href);
    }

    // Stat Enhancer market price (Boxing Gloves 330 / Dumbbells 331 /
    // Skateboard 329 / Parachute 106). The ROI matrix and the "Recommended Next
    // Buy" card used to hardcode "~$460M" and "$30.67 / stat", which went stale
    // the moment the market moved even though the live price was already
    // available in globalItemPrices.
    const SE_ITEM_IDS = { 'Strength': 330, 'Defense': 331, 'Speed': 329, 'Dexterity': 106 };
    function getSeMarketPrice(dominantName) {
        const id = SE_ITEM_IDS[dominantName] || 330;
        const entry = globalItemPrices && globalItemPrices[id];
        const live = entry && Number(entry.market_value);
        return (live && live > 0) ? live : 450000000;
    }

    // Energy-drink multiplier derived from the player's LIVE perk list instead
    // of assuming the +50% Voracity / Excursion faction perk is owned. Defaults
    // to 1.0 so players without the perk get honest (not inflated) $/E and MCS
    // ROI figures.
    function getEnergyDrinkMultiplier() {
        let perks = globalPerksData;
        if (!perks || typeof perks !== 'object' || !Object.keys(perks).length) {
            if (typeof GM_getValue === 'function') {
                try { perks = JSON.parse(GM_getValue('twa_cached_perks', '{}') || '{}'); } catch (e) { perks = {}; }
            }
        }
        let pct = 0;
        Object.keys(perks || {}).forEach(function(bucket) {
            const list = perks[bucket];
            if (!Array.isArray(list)) return;
            list.forEach(function(raw) {
                const s = String(raw || '').toLowerCase();
                if (s.indexOf('voracity') === -1 && s.indexOf('energy drink') === -1) return;
                const m = s.match(/(\d+(?:\.\d+)?)\s*%/);
                if (m) pct = Math.max(pct, parseFloat(m[1]));
            });
        });
        return 1 + pct / 100;
    }

    // (IIFE top level too: the native Mods embed getModSynergyData() reads this.)
    // SINGLE SOURCE OF TRUTH for weapon-mod tier lists.
    // renderWeaponModAdvice() and getModSynergyData() each used to carry their
    // own copy of these recommendations (different wording, and only the former
    // had a B-Tier), so editing a mod suggestion in one place silently left the
    // other stale. Both now read from MOD_TIER_PLANS via getArchetypeModPlan().
    //   .desc        long copy shown in the dashboard Mod Advisor
    //   .note        short copy shown in the native in-page embed
    //   .matchNames  extra titles the shop verdict should also recognise
    // ===========================================================================
    const MOD_TIER_PLANS = {
        def: {
            title: 'Defense Tank / Juggernaut',
            synergy: 'Tanks rely on surviving attrition. Maximize <strong>Magazine Capacity</strong> so you never spend turns reloading, and use <strong>Accuracy sights</strong> to negate your dumped Speed.',
            synergyShort: 'Tanks fight prolonged 8–15 turn duels; reloading leaves you open to critical damage. Drum/Extended mag is mandatory to maintain uninterrupted fire, while accuracy sights negate your dumped Speed.',
            sTier: [
                { name: 'Extended Magazine / Drum Mag', slot: 'Magazine', desc: 'Adds +clip size. Tanks fight prolonged 8-15 turn duels; reloading leaves you open to critical damage. Drum/Extended mag is mandatory to maintain uninterrupted fire.', note: 'Essential to prevent fatal reload turns during attrition.' },
                { name: 'Laser Pointer / Reflex Sight', slot: 'Underbarrel / Sight', desc: 'Adds raw accuracy (+1.5 - +2.5). Tanks often dump Speed, so sight mods compensate for low hit rate and guarantee consistent hit lands.', note: '+Accuracy to compensate for dumped Speed.' },
                { name: 'Compensator / Heavy Barrel', slot: 'Muzzle / Barrel', desc: 'Increases weapon damage & stabilizes recoil, ensuring your low base Strength still punches through enemy armor.', note: '+Damage & recoil control to pierce enemy armor with low Strength.' }
            ],
            aTier: [
                { name: 'ACOG Scope', slot: 'Sight', desc: '+Accuracy & +Crit Chance at longer ranges, complementing Execute weapons.', note: '+Accuracy & Crit Chance to finish opponents.' },
                { name: 'Flashlight', slot: 'Underbarrel', desc: 'Blinds enemy on turn 1 to lower their accuracy against your high defense.', note: 'Blinds enemy on turn 1 to protect defense.' },
                { name: 'Recoil Pad / Stock', slot: 'Stock', desc: 'Improves accuracy over sustained burst fire rounds.', note: 'Controls burst fire stability.' }
            ],
            bTier: [
                { name: 'Bipod', slot: 'Underbarrel', desc: '+Accuracy in prolonged fire exchanges, but less versatile than Laser Pointer.', note: '+Accuracy in prolonged fire, but less versatile than Laser Pointer.' }
            ],
            avoid: [
                { name: 'Silencer / Suppressor', slot: 'Muzzle', desc: 'Stealth is useless for a tank whose whole job is soaking and defending attacks.', note: 'Stealth provides zero value on a defense tank.' }
            ]
        },
        str: {
            title: 'Strength One-Punch / Heavy Brawler',
            synergy: 'Strength builds have colossal damage but suffer from dumped Speed. Your mods <strong>MUST stack Accuracy</strong> (Reflex Sight + Laser Pointer + Muzzle Brake) to ensure your 1-shot kill connects.',
            synergyShort: 'Strength builds have colossal damage but suffer from dumped Speed. Your mods MUST stack raw Accuracy (Reflex Sight + Laser Pointer + Muzzle Brake) to guarantee your knockout hit connects.',
            sTier: [
                { name: 'Reflex Sight / Red Dot Sight', slot: 'Sight', desc: 'Critical accuracy booster (+2.0 Acc). Strength builds dump Speed, making bonus accuracy your #1 priority so heavy hits actually connect.', note: 'Highest accuracy boost (+2.0 Acc) to fix dumped Speed.' },
                { name: 'Laser Pointer', slot: 'Underbarrel', desc: 'Adds immediate turn-1 accuracy (+1.5 - +2.5 Acc). Combines with Flash Grenade to turn low Speed into guaranteed hits.', note: 'Guarantees turn-1 hit land before enemy can react.' },
                { name: 'Muzzle Brake', slot: 'Muzzle', desc: 'Controls burst recoil on Armalite/Enfield to ensure multi-shot bursts land on the target.', note: 'Tames rifle recoil so multi-shot bursts hit.' }
            ],
            aTier: [
                { name: 'Extended Magazine', slot: 'Magazine', desc: 'Prevents empty magazines when enemies try to stall with high evasion.', note: 'Prevents empty clips against evasive targets.' },
                { name: 'ACOG Scope', slot: 'Sight', desc: '+Accuracy & +Crit Chance for catastrophic 1-shot KO headshots.', note: 'Crit damage synergy for devastating KO hits.' },
                { name: 'Heavy Barrel', slot: 'Barrel', desc: 'Amplifies already massive single-hit damage.', note: 'Amplifies raw base bullet damage.' }
            ],
            bTier: [
                { name: 'Flashlight', slot: 'Underbarrel', desc: 'Provides minor debuff but Laser Pointer is strictly superior for your accuracy needs.', note: 'Minor debuff — Laser Pointer is strictly better for accuracy.' }
            ],
            avoid: [
                { name: 'Silencer / Suppressor', slot: 'Muzzle', desc: 'Trades raw weapon stats for stealth; Strength builds want raw stopping power and recoil control.', note: 'Reduces raw weapon damage/recoil stats for unwanted stealth.' }
            ]
        },
        spd: {
            title: 'Speed Demon / Chain Assassin',
            synergy: 'Speed demons already have 100% accuracy against average targets. Your mods should focus on <strong>Stealth (Silencer)</strong> for anonymity and <strong>Damage/Crits (Compensator, ACOG Scope)</strong> to overcome lower Strength.',
            synergyShort: 'Speed demons already have near 100% accuracy against average targets. Your mods should focus on Stealth (Silencer) for anonymous war hits and Damage/Crits (Compensator, ACOG) to overcome lower Strength.',
            sTier: [
                { name: 'Silencer / Suppressor', slot: 'Muzzle', desc: 'Drastically enhances stealth rating. Speed demons excel at stealth kills to prevent retaliations and farm high-respect chain hits anonymously.', note: 'Guarantees stealth kills and prevents counter-attacks.' },
                { name: 'Compensator / Choke', slot: 'Muzzle / Barrel', desc: 'Boosts flat damage and spread tightness. Speed builds have naturally high hit rates, so damage amplification compensates for lower base Strength.', note: 'Boosts flat damage and spread tightness to fix low Strength.' },
                { name: 'Extended Magazine', slot: 'Magazine', desc: 'Allows continuous high-fire-rate SMG/Rifle bursts (BT MP9 / Armalite) without wasted reload turns.', note: 'Allows continuous high-RPM SMG sprays.' }
            ],
            aTier: [
                { name: 'ACOG Scope / Telescopic Scope', slot: 'Sight', desc: 'Boosts Critical Hit chance. Since your hit rate is already near 100%, crit stacking turns every volley into armor-piercing crits.', note: 'Turns guaranteed hits into armor-piercing crits.' },
                { name: 'Laser Pointer', slot: 'Underbarrel', desc: 'Pushes hit rate against extreme high-dexterity evasion targets.', note: 'Ensures hits against high-dexterity rogues.' },
                { name: 'Speed Pull / Quick Release Mag', slot: 'Magazine', desc: 'Cuts reload turn cost in fast-paced skirmishes.', note: 'Instant reload in rapid skirmishes.' }
            ],
            bTier: [
                { name: 'Reflex Sight', slot: 'Sight', desc: 'Solid +Accuracy, but ACOG or Scopes provide better crit synergy for speed builds.', note: 'Solid accuracy, but ACOG/scopes give better crit synergy.' }
            ],
            avoid: [
                { name: 'Bipod / Heavy Stock', slot: 'Underbarrel / Stock', desc: 'Reduces mobility and wastes mod slots that could provide flat damage or stealth.', note: 'Reduces agility without granting damage.' }
            ]
        },
        balanced: {
            title: 'Balanced Titan (1:1:1:1 All-Rounder)',
            synergy: 'Balanced builds excel at adaptability. Focus on the holy trinity of firearm mods: <strong>Extended Magazine</strong>, <strong>Laser Pointer</strong>, and <strong>Muzzle Brake/Compensator</strong>.',
            synergyShort: 'Balanced builds excel at adaptability. Focus on the holy trinity of firearm mods: Extended Magazine, Laser Pointer, and Muzzle Brake / Compensator.',
            sTier: [
                { name: 'Extended Magazine / Drum Mag', slot: 'Magazine', desc: 'Ensures high sustained firepower for all combat situations with zero downtime.', note: 'Uninterrupted sustained firepower for all scenarios.' },
                { name: 'Laser Pointer / Reflex Sight', slot: 'Underbarrel / Sight', desc: 'Gives decisive accuracy advantage against balanced or evasive targets.', note: 'Decisive accuracy edge over balanced opponents.' },
                { name: 'Muzzle Brake / Compensator', slot: 'Muzzle', desc: 'Balances recoil control and raw damage for flexible engagement ranges.', note: 'Optimal balance of recoil control and bullet damage.' }
            ],
            aTier: [
                { name: 'ACOG Scope', slot: 'Sight', desc: 'High synergy with primary rifles for crit scaling.', note: 'High synergy with primary rifles for crit scaling.' },
                { name: 'Silencer / Suppressor', slot: 'Muzzle', desc: 'Excellent for war chaining and stealth operations.', note: 'Stealth utility for war chaining.' },
                { name: 'Recoil Pad', slot: 'Stock', desc: 'Improves burst weapon consistency.', note: 'Improves burst weapon grouping.' }
            ],
            bTier: [
                { name: 'Flashlight / Bipod', slot: 'Underbarrel', desc: 'Situational utility depending on primary weapon choice.', note: 'Situational utility depending on primary weapon.' }
            ],
            avoid: [
                { name: 'Specialty niche mods on primary weapons', slot: 'Any', matchNames: ['gimmick specialty mods'], desc: 'Avoid sacrificing core accuracy or magazine size for gimmick mods.', note: 'Avoid sacrificing core accuracy or capacity for niche perks.' }
            ]
        },
        dex: {
            title: 'Dexterity Evasion Rogue',
            synergy: 'Evasion builds win by not getting hit. Stack <strong>Extended Mag</strong> (so you never waste a turn reloading while dodging) and <strong>Silencer/Laser</strong> for precision stealth strikes.',
            synergyShort: 'Evasion builds win by not getting hit. Stack Extended Mag (so you never waste a turn reloading while dodging) and Silencer / Laser for swift precision strikes.',
            sTier: [
                { name: 'Extended Magazine / Drum Mag', slot: 'Magazine', desc: 'Never get caught reloading! High Dex lets you dodge 90% of enemy shots, and a massive magazine ensures you keep firing while they miss.', note: 'Never reload while dodging 90% of enemy shots.' },
                { name: 'Silencer / Suppressor', slot: 'Muzzle', desc: 'Prevents target from identifying you, maintaining the stealth advantage and hiding your evasion profile.', note: 'Hides your profile and keeps stealth rating intact.' },
                { name: 'Laser Pointer / Reflex Sight', slot: 'Underbarrel / Sight', desc: 'Gives guaranteed first-turn accuracy to secure swift kills before lucky enemy hits slip through.', note: 'First-turn precision to end fights quickly.' }
            ],
            aTier: [
                { name: 'Compensator', slot: 'Muzzle', desc: '+Damage output to end fights faster and minimize the turns an opponent has to land a lucky strike.', note: '+Damage output to minimize turns an enemy can land a lucky hit.' },
                { name: 'ACOG Scope', slot: 'Sight', desc: '+Crit rate synergy with 10/10 Critical Hit merits.', note: 'Synergizes with Critical Hit merits.' },
                { name: 'Muzzle Brake', slot: 'Muzzle', desc: 'Tames burst recoil on Armalite or Enfield.', note: 'Tames burst recoil on Armalite or Enfield.' }
            ],
            bTier: [
                { name: 'Quick Release Mag', slot: 'Magazine', desc: 'Decent alternative if Extended Mag is unavailable on your weapon.', note: 'Fallback when Extended Mag is unavailable.' }
            ],
            avoid: [
                { name: 'Heavy Bipod', slot: 'Underbarrel', desc: 'Stationary utility conflicts with agile evasion mechanics.', note: 'Stationary stability conflicts with agile evasion.' }
            ]
        }
    };

    function getArchetypeModPlan(goal) {
        if (goal === 'hank_def' || goal === 'baldr_def') return MOD_TIER_PLANS.def;
        if (goal === 'hank_str' || goal === 'baldr_str') return MOD_TIER_PLANS.str;
        if (goal === 'hank_spd' || goal === 'baldr_spd') return MOD_TIER_PLANS.spd;
        if (goal === 'pure_balanced') return MOD_TIER_PLANS.balanced;
        return MOD_TIER_PLANS.dex;
    }

    function initAdvisorLogic() {
        console.log('[TornWarAdvisor] Initializing advisor dashboard logic...');

        const redactUrl = (u) => String(u).replace(/([?&]key=)[^&\s]+/gi, '$1***');

        // Universal GM_xmlhttpRequest fetcher for both Torn API & TDup lol-manager.
        // Mirrors fetchGymLive: the GM bridge is preferred (it bypasses page
        // CORS), but every failure mode — bridge absent, silent, erroring or
        // timing out — recovers through a page-side fetch. Previously Analyze
        // had NO fallback, so one wedged GM bridge failed every panel at once.
        const TWA_FETCH_WATCHDOG_MS = 8000;
        const twaFetch = function(url) {
            return new Promise((resolve, reject) => {
                let settled = false;
                let pageFetchStarted = false;
                const done = function(fn, value) {
                    if (settled) return;
                    settled = true;
                    fn(value);
                };
                const parseAndCheck = function(text) {
                    try {
                        const data = JSON.parse(text);
                        if (data && data.error) {
                            done(reject, new Error(data.error.error || JSON.stringify(data.error)));
                        } else {
                            done(resolve, data);
                        }
                    } catch (e) {
                        done(reject, new Error('JSON parse error from Torn API.'));
                    }
                };
                const fail = function() {
                    done(reject, new Error('Torn API request failed. Check your connection and API key.'));
                };
                const viaPageFetch = function() {
                    if (pageFetchStarted) return;
                    pageFetchStarted = true;
                    if (typeof fetch !== 'function') { fail(); return; }
                    console.log('[TornWarAdvisor] GM bridge unavailable/silent — falling back to page fetch:', redactUrl(url));
                    fetch(url, { headers: { 'Accept': 'application/json' } })
                        .then(function(r) { return r.text(); })
                        .then(parseAndCheck)
                        .catch(fail);
                };

                if (typeof GM_xmlhttpRequest !== 'function') { viaPageFetch(); return; }

                console.log('[TornWarAdvisor] Requesting via GM_xmlhttpRequest:', redactUrl(url));
                const watchdog = setTimeout(function() {
                    if (settled || pageFetchStarted) return;
                    console.warn('[TornWarAdvisor] GM bridge silent — falling back to page fetch:', redactUrl(url));
                    viaPageFetch();
                }, TWA_FETCH_WATCHDOG_MS);
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: url,
                    headers: { 'Accept': 'application/json' },
                    timeout: 20000,
                    ontimeout: function() {
                        clearTimeout(watchdog);
                        viaPageFetch();
                    },
                    onload: function(res) {
                        clearTimeout(watchdog);
                        parseAndCheck(res.responseText);
                    },
                    onerror: function(err) {
                        clearTimeout(watchdog);
                        console.error('[TornWarAdvisor] GM_xmlhttpRequest failed:', err && err.status ? ('HTTP ' + err.status) : 'network error');
                        viaPageFetch();
                    }
                });
            });
        };

        const fetchWithFallback = twaFetch;

        // Direct GM_xmlhttpRequest helper for TDup lol-manager BSP API.
        // PRIVACY: this sends the user's Torn API key (in the URL path) to a
        // THIRD-PARTY server (www.lol-manager.com). Recommend that users run a
        // dedicated limited-access key here, not their full-access key.
        const twaBsp = function(apiKey, targetId) {
            return new Promise((resolve, reject) => {
                if (!apiKey || !targetId) {
                    return resolve(null);
                }
                console.log('[TornWarAdvisor] Requesting BSP stats via GM_xmlhttpRequest for target:', targetId);
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: 'https://www.lol-manager.com/api/battlestats/' + encodeURIComponent(apiKey) + '/' + encodeURIComponent(targetId) + '/1.0',
                    headers: { 'Accept': 'application/json' },
                    timeout: 20000,
                    ontimeout: function() {
                        resolve(null);
                    },
                    onload: function(res) {
                        try {
                            const data = JSON.parse(res.responseText);
                            resolve(data);
                        } catch (e) {
                            console.error('[TornWarAdvisor] Failed to parse BSP response.');
                            resolve(null);
                        }
                    },
                    onerror: function(err) {
                        console.error('[TornWarAdvisor] GM_xmlhttpRequest BSP error:', err && err.status ? ('HTTP ' + err.status) : 'network error');
                        resolve(null);
                    }
                });
            });
        };

        const requestBspFromExtension = twaBsp;

        // Auto-load saved Torn API key from GM_getValue (never leak key to localStorage)
        const savedKey = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_torn_key', '') : '') || '';
        const keyInput = document.getElementById('twa-apiKeyInput');
        if (keyInput && savedKey) {
            keyInput.value = savedKey;
        }

        // Bridge badge in userscript is always DIRECTLY CONNECTED
        const badge = document.getElementById('twa-bspBridgeBadge');
        if (badge) {
            badge.innerText = '⚡ Official BSP API Direct';
            badge.style.background = 'var(--accent-green)';
            badge.style.color = '#000';
        }
        const bspStatus = document.getElementById('twa-bspBridgeStatus');
        if (bspStatus) {
            bspStatus.innerHTML = '<span style=\"color:var(--accent-green);\">⚡ All-in-One Userscript connected directly to TDup BSP API (GM_xmlhttpRequest active).</span>';
        }

        // Save key on change (NOT on every keystroke) via GM_setValue only
        if (keyInput) {
            const saveHandler = () => {
                const val = keyInput.value.trim();
                if (typeof GM_setValue !== 'undefined') GM_setValue('twa_torn_key', val);
            };
            keyInput.addEventListener('change', saveHandler);
        }
// Resolve dashboard element IDs. Every dashboard ID is prefixed with "twa-"
    // so it cannot collide with torn.com's own IDs.
    function twaEl(id) {
        return document.getElementById('twa-' + id);
    }

    // Strip API keys from any text before logging or rendering it.
    function redactKey(text) {
        return String(text === null || text === undefined ? '' : text)
            // ?key=... / &key=... in URLs
            .replace(/([?&]key=)[^&\s]+/gi, '$1***')
            // Bare Torn API keys (16 alphanumerics containing at least one letter),
            // in case an upstream service echoes the key back in its message.
            .replace(/\b(?=[A-Za-z0-9]{16}\b)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{16}\b/g, '***');
    }

    // Battle Stat Score used by Torn's Fair Fight formula:
    // BSS = sqrt(Str) + sqrt(Def) + sqrt(Spd) + sqrt(Dex)
    function computeBss(stats) {
        stats = stats || {};
        return Math.sqrt(Math.max(0, Number(stats.strength) || 0))
             + Math.sqrt(Math.max(0, Number(stats.defense) || 0))
             + Math.sqrt(Math.max(0, Number(stats.speed) || 0))
             + Math.sqrt(Math.max(0, Number(stats.dexterity) || 0));
    }

    // FF = 1 + (8/3) * (defender BSS / attacker BSS), capped to 1x-3x.
    // When BSP only returns total stats, assume a balanced defender:
    // BSS = 4 * sqrt(total / 4) = 2 * sqrt(total).
    function estimateFairFight(myStats, targetTbs, targetBss) {
        const myBss = computeBss(myStats);
        if (!myBss) return 1;
        let bss = Number(targetBss);
        if (!Number.isFinite(bss) || bss <= 0) {
            bss = 2 * Math.sqrt(Math.max(0, Number(targetTbs) || 0));
        }
        const ff = 1 + (8 / 3) * (bss / myBss);
        return Math.min(3, Math.max(1, ff));
    }

    // Run one renderer without letting it abort the rest of the dashboard.
    function safeRender(label, fn) {
        try {
            fn();
        } catch (err) {
            console.error('[TornWarAdvisor] ' + label + ' render failed:', err);
        }
    }

    // Tab switching function
    function switchTwaTab(tabKey) {
        // Remove active class from all buttons and tabs
        document.getElementById('twa-app')?.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById('twa-app')?.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));

        const targetBtn = twaEl('tabBtn-' + tabKey);
        const targetTab = twaEl('tab-' + tabKey);

        if (targetBtn) targetBtn.classList.add('active');
        if (targetTab) targetTab.classList.add('active');
    }

    // Standalone-only block removed by the userscript build.

    let globalPlayerData = null;
    let globalEquipment = [];
    let globalAttacks = {};
    let globalRecentXan = null;
    let globalStockMarket = {};
    let globalPointPrice = 0;
    let globalBarsData = {};
    let globalMissionsData = [];

    const formatNumber = (num) => {
        const n = Number(num);
        return Number.isFinite(n) ? n.toLocaleString('en-US') : '0';
    };
    const formatShortNumber = (num) => {
        const n = Number(num);
        if (!Number.isFinite(n)) return '0';
        if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
        if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
        if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
        return n.toString();
    };
    const formatSeconds = (secs) => {
        secs = Math.max(0, Math.round(Number(secs) || 0));
        const d = Math.floor(secs / 86400);
        const h = Math.floor((secs % 86400) / 3600);
        const m = Math.floor((secs % 3600) / 60);
        const s = secs % 60;
        const parts = [];
        if (d) parts.push(d + 'd');
        if (h) parts.push(h + 'h');
        if (m) parts.push(m + 'm');
        if (!d && !h) parts.push(s + 's');
        return parts.join(' ');
    };

    // Standalone-only block removed by the userscript build.

    async function startAnalysis() {
        const key = twaEl('apiKeyInput').value.trim();
        if (!key) {
            alert('Please enter a valid Torn API key!');
            return;
        }

        // Permanently persist key in tampermonkey storage so user never has to re-enter it
        if (typeof GM_setValue !== 'undefined') {
            GM_setValue('twa_torn_key', key);
        }

        twaEl('loading').style.display = 'block';
        twaEl('results').style.display = 'none';

        try {
            const nowSec = Math.floor(Date.now() / 1000);
            const thirtyDaysAgo = nowSec - (30 * 86400);

            // Key is URL-encoded so a non-alphanumeric key can never truncate a
            // selection or leak into the query structure. `cooldowns,refills,
            // travel,workstats,properties` were dropped: they only fed five
            // globals that were assigned and never read.
            const encKey = encodeURIComponent(key);
            const v1Url = `https://api.torn.com/user/?selections=profile,battlestats,personalstats,weaponexp,merits,perks,attacks,education,networth,bars,missions,stocks,money,gym&key=${encKey}`;
            const v2EquipUrl = `https://api.torn.com/v2/user/equipment?key=${encKey}`;
            const histXanUrl = `https://api.torn.com/user/?selections=personalstats&timestamp=${thirtyDaysAgo}&stat=xantaken&key=${encKey}`;
            const marketItemsUrl = `https://api.torn.com/torn/530,532,533,553,554,555,985,986,987,367,206,366,197,330,331,329,106,364,365,368,369,370,817,818?selections=items&key=${encKey}`;
            // Live stock market: per-share prices + benefit share requirements,
            // so the stocks panel recommends real block costs instead of guesses.
            const stockMarketUrl = `https://api.torn.com/torn/?selections=stocks&key=${encKey}`;
            // Live points market (lowest listing per point) — prices PTS's
            // 100-point weekly payout exactly instead of a baked estimate.
            const pointsMarketUrl = `https://api.torn.com/market/?selections=pointsmarket&key=${encKey}`;

            const [data, equipData, histData, marketItemsData, stockMarketData, pointsMarketData] = await Promise.all([
                fetchWithFallback(v1Url),
                fetchWithFallback(v2EquipUrl).catch(() => ({ equipment: [] })),
                fetchWithFallback(histXanUrl).catch(() => ({ personalstats: {} })),
                fetchWithFallback(marketItemsUrl).catch(() => ({ items: {} })),
                fetchWithFallback(stockMarketUrl).catch(() => ({ stocks: {} })),
                fetchWithFallback(pointsMarketUrl).catch(() => null)
            ]);

            if (data.error) {
                alert('API Error: ' + redactKey(data.error.error || JSON.stringify(data.error)));
                twaEl('loading').style.display = 'none';
                return;
            }

            // Flatten->nested normalization BEFORE any consumer reads the
            // bars/perks/gym/battlestats/workstats keys off `data`.
            normalizeTornUserPayload(data);

            globalPlayerData = data;
            globalEquipment = equipData.equipment || [];
            globalItemPrices = marketItemsData.items || {};
            globalStockMarket = stockMarketData.stocks || {};
            // Lowest live price per point from the points market listings
            // (each listing = {price, quantity} bundle; divide to price/point,
            // keep the cheapest, sanity-banded so a malformed response can
            // never produce an absurd ROI).
            // Lowest live price per point from the points market listings.
            // The API field is `cost` (per point), not `price`; v1 returns an
            // object keyed by listing id. See twaParsePointPrice().
            globalPointPrice = twaParsePointPrice(pointsMarketData);
            globalBarsData = data.bars || {};
            globalPerksData = (data.perks && typeof data.perks === 'object') ? data.perks : {};

            // Cache data in GM storage for native in-page embeds (Ammo, Merits, Items)
            if (typeof GM_setValue !== 'undefined') {
                try {
                    GM_setValue('twa_cached_equipment', JSON.stringify(globalEquipment));
                    GM_setValue('twa_cached_merits', JSON.stringify(data.merits || {}));
                    GM_setValue('twa_cached_networth', JSON.stringify(data.networth || {}));
                    GM_setValue('twa_cached_stocks', JSON.stringify(data.stocks || {}));
                    // Torn's v1 'money' selection adds FLAT fields to the user
                    // object (money_onhand, vault_amount, city_bank{amount,
                    // time_left}, cayman_bank) — there is no data.money object.
                    // Normalize here; computeLiquidCash() reads this shape (and
                    // legacy fallbacks) everywhere money is displayed.
                    GM_setValue('twa_cached_money', JSON.stringify({
                        onhand: Number(data.money_onhand) || 0,
                        vault: Number(data.vault_amount) || 0,
                        cityBankAmount: Number(data.city_bank && data.city_bank.amount) || 0,
                        cityBankTimeLeft: Number(data.city_bank && data.city_bank.time_left) || 0,
                        cayman: (typeof data.cayman_bank === 'number') ? data.cayman_bank : (Number(data.cayman_bank && data.cayman_bank.balance) || 0),
                        wallet: Number(data.money && data.money.wallet) || 0,
                        bankBalance: Number(data.money && data.money.bank && data.money.bank.balance) || 0
                    }));
                    GM_setValue('twa_cached_stock_market', JSON.stringify(globalStockMarket));
                    GM_setValue('twa_stock_market_ts', Date.now());
                    GM_setValue('twa_cached_item_prices', JSON.stringify(globalItemPrices));
                    GM_setValue('twa_cached_point_price', JSON.stringify(globalPointPrice));
                    GM_setValue('twa_cached_bars', JSON.stringify(globalBarsData || {}));
                    GM_setValue('twa_cached_perks', JSON.stringify(data.perks || {}));
                    GM_setValue('twa_cached_gym', JSON.stringify(data.gym || {}));
                    GM_setValue('twa_cached_battlestats', JSON.stringify(data.battlestats || {
                        strength: data.strength || 0,
                        defense: data.defense || 0,
                        speed: data.speed || 0,
                        dexterity: data.dexterity || 0
                    }));
                } catch (e) {
                    console.warn('[TornWarAdvisor] Failed to cache embed data in GM_setValue:', e);
                }
            }

            // Extract missions gracefully whether Duke is array, object, or top-level list
            let extractedMissions = [];
            if (data.missions) {
                if (Array.isArray(data.missions.Duke)) extractedMissions = data.missions.Duke;
                else if (typeof data.missions.Duke === 'object' && data.missions.Duke !== null) extractedMissions = Object.values(data.missions.Duke);
                else if (Array.isArray(data.missions)) extractedMissions = data.missions;
                else if (typeof data.missions === 'object') extractedMissions = Object.values(data.missions).filter(m => typeof m === 'object' && m !== null && m.title);
            }
            globalMissionsData = extractedMissions;
            
            // Maintain persistent cached combat history across sessions.
            // Stored in GM storage (not localStorage) so it stays sandboxed —
            // with a one-time migration from the old localStorage key.
            let cachedArchive = {};
            try {
                const rawCache = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_attack_archive', null) : null);
                if (rawCache) cachedArchive = JSON.parse(rawCache);
            } catch (e) {}
            try {
                if (Object.keys(cachedArchive).length === 0) {
                    const legacy = localStorage.getItem('twa_combat_history_archive');
                    if (legacy) cachedArchive = JSON.parse(legacy);
                }
            } catch (e) {}

            globalAttacks = Object.assign({}, cachedArchive, data.attacks || {});
            // Prune to 100 entries so archive stays bounded
            try {
                const archiveEntries = Object.entries(globalAttacks);
                if (archiveEntries.length > 100) {
                    archiveEntries.sort((a, b) =>
                        (b[1].timestamp_ended || b[1].timestamp_started || 0) -
                        (a[1].timestamp_ended || a[1].timestamp_started || 0));
                    globalAttacks = {};
                    archiveEntries.slice(0, 100).forEach(([k, v]) => { globalAttacks[k] = v; });
                }
                if (typeof GM_setValue !== 'undefined') {
                    GM_setValue('twa_attack_archive', JSON.stringify(globalAttacks));
                }
                try {
                    localStorage.removeItem('twa_combat_history_archive');
                } catch (e2) {}
            } catch (e) {}

            globalRecentXan = histData?.personalstats?.xantaken !== undefined ? histData.personalstats.xantaken : null;

            renderCombatReport(data, globalEquipment, globalAttacks, globalRecentXan);
            updateGoalRoadmap();

            // Timestamp for the panels' "data X ago" freshness chips.
            if (typeof GM_setValue !== 'undefined') {
                GM_setValue('twa_last_analysis', Date.now());
            }

            // Fresh caches + fresh timestamp → rebuild the native embeds NOW.
            // Without this they only refreshed on SPA navigation, so Ammo /
            // Merits / Mods / Stocks / Inventory / Gym kept showing the
            // PREVIOUS Analyze until the user changed pages.
            twaNativePanelsRefresh();

            twaEl('loading').style.display = 'none';
            twaEl('results').style.display = 'block';
        } catch (err) {
            const msg = redactKey(err && err.message ? err.message : err);
            console.error('[TornWarAdvisor] Analysis failed:', msg);
            alert('Analysis failed: ' + msg);
            twaEl('loading').style.display = 'none';
        }
    }

    function renderCombatReport(d, equipment, attacks, pastMonthXan) {
        const name = d.name || 'Soldier';
        const lvl = d.level || 0;
        const bs = d.strength !== undefined ? d : (d.battlestats || {});
        const pstats = d.personalstats || {};

        const str = bs.strength || 0;
        const def = bs.defense || 0;
        const spd = bs.speed || 0;
        const dex = bs.dexterity || 0;
        const total = str + def + spd + dex;

        twaEl('playerName').innerText = `${name} [Lvl ${lvl}]`;
        twaEl('totalStatsDisplay').innerText = formatShortNumber(total);

        const maxStat = Math.max(str, def, spd, dex, 1);
        const minStat = Math.max(1, Math.min(str, def, spd, dex));
        const pct = (v) => total > 0 ? Math.round((v / total) * 100) : 0;
        const pct1 = (v) => total > 0 ? ((v / total) * 100).toFixed(1) : '0.0';
        twaEl('strVal').innerText = `${formatShortNumber(str)} (${pct(str)}%)`;
        twaEl('defVal').innerText = `${formatShortNumber(def)} (${pct(def)}%)`;
        twaEl('spdVal').innerText = `${formatShortNumber(spd)} (${pct(spd)}%)`;
        twaEl('dexVal').innerText = `${formatShortNumber(dex)} (${pct(dex)}%)`;

        twaEl('strBar').style.width = `${(str / maxStat) * 100}%`;
        twaEl('defBar').style.width = `${(def / maxStat) * 100}%`;
        twaEl('spdBar').style.width = `${(spd / maxStat) * 100}%`;
        twaEl('dexBar').style.width = `${(dex / maxStat) * 100}%`;

        // Normalized Ratio
        const rStr = (str / minStat).toFixed(2);
        const rDef = (def / minStat).toFixed(2);
        const rSpd = (spd / minStat).toFixed(2);
        const rDex = (dex / minStat).toFixed(2);

        twaEl('currentRatioBox').innerHTML = `
            <strong>Your Current Normalized Ratio:</strong><br>
            <span class="ratio-pill">${rStr} Str : ${rDef} Def : ${rSpd} Spd : ${rDex} Dex</span><br>
            <span style="color:#aaa; font-size:12px;">
                Percentage Shares: <b>${pct1(str)}% Str</b> | <b>${pct1(def)}% Def</b> | <b>${pct1(spd)}% Spd</b> | <b>${pct1(dex)}% Dex</b>
            </span>
        `;

        // Career Defend Stats
        const defWon = pstats.defendswon || 0;
        const defLost = pstats.defendslost || 0;
        const totalDef = defWon + defLost;
        const defRate = totalDef > 0 ? ((defWon / totalDef) * 100).toFixed(1) : 0;
        twaEl('defendRateDisplay').innerText = totalDef > 0 ? `${defRate}%` : 'N/A';
        
        const defStatusEl = twaEl('defendStatus');
        const explainerEl = twaEl('defendExplainerText');

        let explainerHtml = `<strong>Total Career Defends:</strong> ${formatNumber(totalDef)} (${formatNumber(defWon)} Won / ${formatNumber(defLost)} Lost)`;

        if (totalDef === 0) {
            // No defends on record: a 0% "Pinata" verdict would be misleading.
            defStatusEl.innerText = 'No Defend Data Yet';
            defStatusEl.style.color = 'var(--text-muted)';
            explainerHtml += `<details style="margin-top:6px;"><summary style="cursor:pointer; color:var(--text-muted); font-size:12px;">Why no rating?</summary><div style="font-size:12px; color:#aaa; margin-top:6px; line-height:1.5;">Torn has no defensive engagements on record for your account. This is normal for newer or low-profile players - it does <em>not</em> mean your defense is weak. Once you start taking defends, this panel grades your hold rate (10%-30% is the normal war range).</div></details>`;
        } else if (defRate < 10) {
            defStatusEl.innerText = '⚠️ Severe Defensive Liability (Pinata)';
            defStatusEl.style.color = 'var(--accent-red)';
            explainerHtml += `<details style="margin-top:6px;"><summary style="cursor:pointer; color:var(--text-muted); font-size:12px;">Why is your defend rate so low?</summary><div style="font-size:12px; color:#aaa; margin-top:6px; line-height:1.5;">In Torn, attackers enjoy massive advantages: they shoot first, throw temps (Pepper Spray, Flash, Smoke), and pick targets they know they can beat. A rate below 10% indicates you are a <em>ranked war target</em>: opponents exploit low defense or counterable stats and chain you for easy respect.</div></details>`;
        } else if (defRate < 30) {
            defStatusEl.innerText = 'Moderate Defensive Hold';
            defStatusEl.style.color = 'var(--accent-red)';
            explainerHtml += `<details style="margin-top:6px;"><summary style="cursor:pointer; color:var(--text-muted); font-size:12px;">What is the normal range?</summary><div style="font-size:12px; color:#aaa; margin-top:6px; line-height:1.5;">Winning 10%-30% is standard. You beat equal opponents, but higher stats and group attacks break through.</div></details>`;
        } else {
            defStatusEl.innerText = '🛡️ High Defensive Fortification';
            defStatusEl.style.color = 'var(--accent-green)';
            explainerHtml += `<details style="margin-top:6px;"><summary style="cursor:pointer; color:var(--text-muted); font-size:12px;">Why is this good?</summary><div style="font-size:12px; color:#aaa; margin-top:6px; line-height:1.5;">Over 30% defend wins is exceptional. You frequently waste enemy war energy and break chains.</div></details>`;
        }
        explainerEl.innerHTML = explainerHtml;

        // Recent 100 Attacks Audit
        auditRecentAttacks(attacks, d.player_id);

        // Archetype
        let archetype = 'Balanced Fighter';
        let badgeClass = 'badge-balanced';
        if (dex > total * 0.35 && def < total * 0.20) {
            archetype = 'Evasive Rogue (Dex Whore)';
            badgeClass = 'badge-rogue';
        } else if (def > total * 0.40) {
            archetype = 'Hank Tank (Defense Wall)';
            badgeClass = 'badge-tank';
        } else if (spd > total * 0.35 && str > total * 0.35) {
            archetype = 'Glass Cannon (Speed/Strength)';
            badgeClass = 'badge-glass';
        } else if (str > total * 0.40) {
            archetype = 'Strength Whore';
            badgeClass = 'badge-glass';
        }
        twaEl('archetypeBadge').innerHTML = `<span class="badge ${badgeClass}">${archetype}</span>`;

        // SE Threshold
        const highestStat = Math.max(str, def, spd, dex);
        const seTarget = 1.5e9;
        const seEl = twaEl('seThreshold');
        if (highestStat >= seTarget) {
            const gainPerSE = formatShortNumber(highestStat * 0.01);
            seEl.innerHTML = `<b style="color:var(--accent-green);">Ready for Stat Enhancers!</b> (+${gainPerSE} per SE)`;
        } else {
            seEl.innerText = `${formatShortNumber(seTarget - highestStat)} more stats in highest stat for SEs.`;
        }

        // Equipment, ammo, education, economy and missions
        // are independent: one bad API shape must not blank the whole dashboard.
        safeRender('Equipment & Ammo', () => renderEquipmentAndAmmo(equipment));
        safeRender('Education', () => auditEducation(d));
        safeRender('Booster & SE ROI', () => auditBoosterAndSeRoi(d));
        safeRender('Networth', () => auditNetworth(d));
        safeRender('Missions', () => renderMissions());

        // Goal-dependent cards (next buy, gear, merits, veteran) are rendered by
        // updateGoalRoadmap(), which startAnalysis() calls immediately after this.
    }

    function updateQuickNextBuy(d, equipment) {
        const titleEl = twaEl('nextBuyTitle');
        const tagEl = twaEl('nextBuyTag');
        const iconEl = twaEl('nextBuyIcon');
        if (!titleEl || !tagEl || !iconEl) return;

        const goal = twaEl('goalSelector')?.value || 'hank_dex';
        const nw = d.networth || {};
        const bank = nw.bank || 0;
        const stocks = nw.stockmarket || 0;
        const bs = d.strength !== undefined ? d : (d.battlestats || {});
        const str = bs.strength || 0;
        const def = bs.defense || 0;
        const spd = bs.speed || 0;
        const dex = bs.dexterity || 0;
        const highestStat = Math.max(str, def, spd, dex);
        const dominantName = str >= Math.max(def, spd, dex) ? 'Strength' :
                             def >= Math.max(spd, dex) ? 'Defense' :
                             spd >= dex ? 'Speed' : 'Dexterity';

        const isDexBuild = (goal === 'hank_dex' || goal === 'baldr_dex' || (goal === 'baldr_ratio' && dominantName === 'Dexterity'));

        const armorPieces = (equipment || []).filter(e => e.type === 'Armor');
        const hasRiotHelmet = armorPieces.some(a => a.name.includes('Riot Helmet'));

        // Filter out Riot Helmet when evaluating weakest piece to upgrade for Dex builds!
        const upgradablePieces = armorPieces.filter(a => !(isDexBuild && a.name.includes('Riot Helmet')));
        const weakestArmor = [...upgradablePieces].sort((a, b) => (a.stats?.armor || 0) - (b.stats?.armor || 0))[0];

        // 1. Priority #1: Max $2B City Bank
        if (bank < 2000000000) {
            const needed = 2000000000 - bank;
            iconEl.innerText = '🏦';
            titleEl.innerHTML = `Fill City Bank ($${formatShortNumber(bank)} / $2B)`;
            tagEl.innerText = `~$${formatShortNumber(needed)} to Cap • Top ROI`;
            tagEl.style.background = 'var(--accent-orange)';
            tagEl.style.color = '#000';
            return;
        }

        // 2. Priority #2: Tactical Riot Helmet for Dex builds (if missing)
        if (!hasRiotHelmet && isDexBuild) {
            iconEl.innerText = '🪖';
            titleEl.innerHTML = `Tactical Riot Helmet (Anti-Spray)`;
            tagEl.innerText = `~$15M • Essential Survival`;
            tagEl.style.background = 'var(--accent-green)';
            tagEl.style.color = '#000';
            return;
        }

        // 3. Priority #3: Next-highest-ROI stock block you don't fully own,
        // with affordability check against liquid cash (wallet + bank).
        // Owned-block aware — uses the same engine as the Stock Exchange panel
        // (buildStockPlan). Previously this hard-recommended SYM even when the
        // player already owned it.
        {
            const plan = buildStockPlan(d.stocks || {}, globalStockMarket, globalItemPrices, globalPointPrice);
            const nb = plan.next;
            if (nb && nb.marginalCost) {
                const liquid = computeLiquidCash({ onhand: d.money_onhand, vault: d.vault_amount, cityBankAmount: d.city_bank && d.city_bank.amount, cityBankTimeLeft: d.city_bank && d.city_bank.time_left, cayman: d.cayman_bank, wallet: d.money && d.money.wallet, bankBalance: d.money && d.money.bank && d.money.bank.balance });
                const cost = nb.marginalCost;
                const roi = nb.marginalRoi || nb.roiAnnual || 0;
                const label = nb.isPartial ? 'Stock Top-Up' : (nb.isOwned ? 'Next Stock Block' : 'Stock Block');
                iconEl.innerText = '📈';
                titleEl.innerHTML = `${nb.acronym} ${label} — ${nb.benefit.split('(')[0].trim()}`;
                if (liquid >= cost) {
                    tagEl.innerText = `~$${formatShortNumber(cost)} • ${(roi * 100).toFixed(1)}%/yr marginal ${nb.roiSource} • Affordable ✓`;
                    tagEl.style.background = 'var(--accent-green)';
                    tagEl.style.color = '#000';
                } else {
                    const gap = cost - liquid;
                    tagEl.innerText = `Save $${formatShortNumber(gap)} more → ${(roi * 100).toFixed(1)}%/yr marginal ${nb.roiSource}`;
                    tagEl.style.background = '#6a6a6a';
                    tagEl.style.color = '#fff';
                }
                return;
            }
        }

        // 4. Priority #4: Weakest Non-Riot Armor Slot Upgrade
        if (weakestArmor && (weakestArmor.stats?.armor || 0) < 44) {
            iconEl.innerText = '🛡️';
            titleEl.innerHTML = `Upgrade ${weakestArmor.name} → Assault (45+)`;
            tagEl.innerText = `~$25M–$45M • War Armor`;
            tagEl.style.background = 'var(--accent-blue)';
            tagEl.style.color = '#fff';
            return;
        }

        // 5. Priority #5: Stat Enhancers (if >= 1.5B)
        if (highestStat >= 1.5e9) {
            const seItemMap = { 'Strength': 'Boxing Gloves', 'Defense': 'Dumbbells', 'Speed': 'Skateboard', 'Dexterity': 'Parachute' };
            const seItem = seItemMap[dominantName] || 'Stat Enhancer';
            iconEl.innerText = '💊';
            titleEl.innerHTML = `${seItem} (+1% to ${dominantName})`;
            tagEl.innerText = `~$${(getSeMarketPrice(dominantName) / 1e6).toFixed(1)}M • +${formatShortNumber(highestStat * 0.01)} Stats`;
            tagEl.style.background = 'var(--accent-purple)';
            tagEl.style.color = '#fff';
            return;
        }

        // 6. Priority #6: Heavy Training Booster Pack (20e/25e Energy Cans)
        iconEl.innerText = '⚡';
        titleEl.innerHTML = `Bulk Energy Cans (Munster / Red Cow)`;
        tagEl.innerText = `~$1.4M–$1.9M/ea • Faster 1.5B SE Rush`;
        tagEl.style.background = 'var(--accent-orange)';
        tagEl.style.color = '#000';
    }

    function auditNetworth(d) {
        const nw = d.networth || {};
        const container = twaEl('networthBreakdown');
        if (!container) return;

        const total = nw.total || 0;
        const stocks = nw.stockmarket || 0;
        const bank = nw.bank || 0;
        const items = nw.items || 0;
        const wallet = nw.wallet || 0;
        const points = nw.points || 0;

        let nwAdvice = '';
        if (bank < 2000000000) {
            nwAdvice += `<div class="advice-item warning"><strong>Priority #1 — Max City Bank ($2B):</strong> You currently have $${Math.round(bank).toLocaleString('en-US')} in the City Bank. Maxing out the $2,000,000,000 cap on 3-month cycles (with 10/10 Bank Merits + TCI stock) is the highest guaranteed ROI in Torn.</div>`;
        } else {
            nwAdvice += `<div class="advice-item success"><strong>✅ City Bank Maxed ($2B+):</strong> Your bank investment is maxed out and compounding passively.</div>`;
        }

        if (wallet > 50000000) {
            nwAdvice += `<div class="advice-item warning"><strong>⚠️ High Wallet Cash ($${Math.round(wallet).toLocaleString('en-US')}):</strong> Carrying over $50M in your wallet makes you a prime mugging target during Ranked Wars. Vault it, buy stocks, or store it in faction/ghost trades!</div>`;
        }

        // Stock advice is driven by the same marginal-ROI engine as the Stock
        // Exchange panel. The old copy hardcoded "SYM → TCI → FHG → MCS" as
        // the "top-ROI core" (TCI is a passive perk with no ROI rank) and
        // called PRN "Job points" (it pays Erotic DVDs) — both wrong, and both
        // blind to what the player already owns.
        const stockPlan = buildStockPlan(d.stocks || {}, globalStockMarket, globalItemPrices, globalPointPrice);
        const liquidCash = computeLiquidCash({ onhand: d.money_onhand, vault: d.vault_amount, cityBankAmount: d.city_bank && d.city_bank.amount, cityBankTimeLeft: d.city_bank && d.city_bank.time_left, wallet: d.money && d.money.wallet, bankBalance: d.money && d.money.bank && d.money.bank.balance });
        const stockPicks = stockPlan.rows
            .filter(r => !r.perkOnly && r.marginalRoi > 0 && r.marginalCost > 0)
            .sort((a, b) => b.marginalRoi - a.marginalRoi)
            .slice(0, 5);
        const ownedCore = stockPlan.rows
            .filter(r => r.isOwned && !r.perkOnly && r.roiAnnual != null)
            .sort((a, b) => b.roiAnnual - a.roiAnnual)
            .slice(0, 5)
            .map(r => r.acronym);

        if (stocks < total * 0.4 && bank >= 2000000000) {
            const pickLines = stockPicks.length
                ? stockPicks.map((r, i) => `${i + 1}. <strong>${r.acronym}</strong> — ${r.isPartial ? 'top-up' : (r.isOwned ? 'next block' : 'first block')} ~$${formatShortNumber(r.marginalCost)} @ <strong>${(r.marginalRoi * 100).toFixed(1)}%/yr</strong> marginal`).join('<br>')
                : 'No priced blocks available yet — run Analyze on the dashboard.';
            nwAdvice += `<div class="advice-item"><strong>Top Stock Blocks by Marginal ROI:</strong> Every block is ranked by the return on the <em>next</em> purchase — new block, partial top-up, or the next doubling increment of a block you already own.<br>
            ${pickLines}<br>
            <span style="color:#bbb;">Pick the highest return you can actually afford${liquidCash ? ` with ~$${formatShortNumber(liquidCash)} liquid` : ''}. Shares are sellable, but selling costs a 0.1% fee.</span></div>`;
        } else if (stocks >= total * 0.5) {
            nwAdvice += `<div class="advice-item success"><strong>✅ Strong Stock Portfolio:</strong> Over 50% of your networth is working in the Stock Market. Your current top-ROI holdings: <strong>${ownedCore.length ? ownedCore.join(' → ') : 'none ranked yet'}</strong>. Before stacking lower-ROI blocks, compare the next block's marginal return in the Stock Exchange panel.</div>`;
        }

        if (items > 200000000) {
            nwAdvice += `<div class="advice-item warning"><strong>🧹 Inventory Cleanup Recommended ($${Math.round(items).toLocaleString('en-US')} in items):</strong> You have significant networth sitting idle in your inventory! Sell off unused <strong>plushies/flowers, extra clothing, low-tier weapons/armor, and unneeded consumables</strong> in your Bazaar/Item Market, then move that cash into high-ROI Stock Blocks. <em>(Keep only: Xanax, Meds, Temps, Points, and Energy/Happy boosters).</em></div>`;
        } else {
            nwAdvice += `<div class="advice-item success"><strong>✅ Lean Inventory:</strong> Your inventory value ($${Math.round(items).toLocaleString('en-US')}) is lean and not tying up excessive capital.</div>`;
        }

        container.innerHTML = `
            <div class="grid" style="margin-bottom:10px;">
                <div style="background:#383838; padding:12px; border-radius:0; border:1px solid #444444;">
                    <div style="font-size:11px; color:#aaa;">Total Networth</div>
                    <div style="font-size:18px; font-weight:bold; color:#ff5252;">$${Math.round(total).toLocaleString('en-US')}</div>
                </div>
                <div style="background:#383838; padding:12px; border-radius:0; border:1px solid #444444;">
                    <div style="font-size:11px; color:#aaa;">Stock Market Value</div>
                    <div style="font-size:18px; font-weight:bold; color:var(--accent-green);">$${Math.round(stocks).toLocaleString('en-US')}</div>
                </div>
                <div style="background:#383838; padding:12px; border-radius:0; border:1px solid #444444;">
                    <div style="font-size:11px; color:#aaa;">Inventory & Items Worth</div>
                    <div style="font-size:18px; font-weight:bold; color:var(--accent-blue);">$${Math.round(items).toLocaleString('en-US')}</div>
                </div>
            </div>
            <div class="advice-item">
                <strong>Liquid & Bank Breakdown:</strong> City Bank: <b>$${Math.round(bank).toLocaleString('en-US')}</b> | Points: <b>$${Math.round(points).toLocaleString('en-US')}</b> | Wallet: <b>$${Math.round(wallet).toLocaleString('en-US')}</b>
            </div>
            ${nwAdvice}
        `;
    }

    // ================= MISSIONS =================
    function renderMissions() {
        const container = twaEl('missionsTracker');
        if (!container) return;
        const missions = globalMissionsData || [];

        if (!missions.length) {
            container.innerHTML = '<div class="advice-item success"><strong>✅ No Active Duke Missions:</strong> You have no active Duke contracts or missions waiting right now.</div>';
            return;
        }

        const STATUS_STYLE = {
            notAccepted: { color: '#d5d5d5', label: 'Available' },
            accepted: { color: '#2196f3', label: 'In Progress' },
            failed: { color: '#f44336', label: 'Failed' },
            completed: { color: '#82c91e', label: 'Completed' }
        };

        let html = '<div class="data-grid">';
        let activeCount = 0;
        let completedCount = 0;
        missions.forEach(m => {
            const st = STATUS_STYLE[m.status] || { color: '#2196f3', label: m.status || 'Active' };
            if (m.status === 'accepted' || !m.status) activeCount++;
            if (m.status === 'completed') completedCount++;
            html += '<div class="data-cell">' +
                '<div class="label" style="color:' + st.color + ';">' + st.label + '</div>' +
                '<div class="value" style="font-size:13px;">' + escapeHtml(m.title || 'Mission') + '</div>' +
                '</div>';
        });
        html += '</div>';

        html += '<div class="advice-item ' + (activeCount > 0 ? 'warning' : 'success') + '">';
        html += '<strong>🎯 Mission Summary:</strong> ' + missions.length + ' total • ' + activeCount + ' in progress • ' + completedCount + ' completed.';
        if (activeCount > 0) {
            html += '<br><span style="font-size:12px;color:#aaa;">Complete active contracts to earn mission credits for books, special ammo, and weapon mods!</span>';
        }
        html += '</div>';

        // Detailed list
        html += '<div style="margin-top:10px;">';
        missions.forEach(m => {
            const st = STATUS_STYLE[m.status] || { color: '#2196f3', label: m.status || 'Active' };
            html += '<div class="mission-item">' +
                '<div class="m-title">' + escapeHtml(m.title || 'Mission') + '</div>' +
                '<div class="m-status">Status: <b style="color:' + st.color + ';">' + st.label + '</b>' +
                (m.description ? ' • ' + escapeHtml(m.description) : '') + '</div>' +
                '</div>';
        });
        html += '</div>';

        container.innerHTML = html;
    }

    function auditEducation(d) {
        const completedRaw = d.education_completed;
        const completed = Array.isArray(completedRaw)
            ? completedRaw.map(Number)
            : Object.keys(completedRaw || {}).map(Number);
        const perks = (Array.isArray(d.education_perks) ? d.education_perks : Object.values(d.education_perks || {})).join(' ').toLowerCase();
        const container = twaEl('educationAdvice');
        if (!container) return;

        // Accurate course IDs in Torn:
        // 51: Bachelor of Sports Science (+1% gym gains in all stats)
        // 87: Bachelor of Military Arts and Science (+100% weapon exp gain rate)
        // 41: BIO2380 - Intravenous Therapy (blood bags) & 42: Bachelor of Biology
        // 77: Bachelor of Self Defense (passive stats / combat defense)
        const checks = [
            { 
                name: 'Sports Science (Bachelor — +1% Gym Gains)', 
                pass: completed.includes(51) || perks.includes('gym gains') 
            },
            { 
                name: 'Combat Training (Bachelor of Military Arts — 2x Weapon Exp)', 
                pass: completed.includes(87) || perks.includes('weapon experience') || perks.includes('melee damage') 
            },
            { 
                name: 'Biology (Intravenous Therapy — Blood Bag Extraction)', 
                pass: completed.includes(41) || completed.includes(42) || perks.includes('withdraw and deliver blood') || perks.includes('medical item effectiveness') 
            },
            { 
                name: 'Self Defense (Bachelor of Self Defense — Passive Combat)', 
                pass: completed.includes(77) || perks.includes('passive strength') || perks.includes('passive defense') || perks.includes('passive dexterity') 
            }
        ];

        container.innerHTML = checks.map(c => `
            <div class="advice-item ${c.pass ? 'success' : 'warning'}">
                <strong>${c.pass ? '✅' : '⚠️'} ${c.name}:</strong> ${c.pass ? 'Completed!' : 'Missing key war/gym perks — prioritize these courses.'}
            </div>
        `).join('');
    }

    function auditBoosterAndSeRoi(d) {
        const container = twaEl('boosterRoiContainer');
        if (!container) return;

        const bs = d.strength !== undefined ? d : (d.battlestats || {});
        const str = bs.strength || 0;
        const def = bs.defense || 0;
        const spd = bs.speed || 0;
        const dex = bs.dexterity || 0;
        const highestStat = Math.max(str, def, spd, dex);
        const dominantName = str >= Math.max(def, spd, dex) ? 'Strength' :
                             def >= Math.max(spd, dex) ? 'Defense' :
                             spd >= dex ? 'Speed' : 'Dexterity';

        const seItemMap = {
            'Strength': { name: 'Boxing Gloves', id: 330 },
            'Defense': { name: 'Dumbbells', id: 331 },
            'Speed': { name: 'Skateboard', id: 329 },
            'Dexterity': { name: 'Parachute', id: 106 }
        };
        const seEntry = seItemMap[dominantName] || { name: 'Stat Enhancer', id: 330 };
        const seName = seEntry.name;
        const currentSeGain = highestStat * 0.01;

        // Dynamic Market Pricing from Torn API runtime
        const items = globalItemPrices || {};
        const getItemPrice = (id, fallback) => {
            return (items[id] && items[id].market_value && items[id].market_value > 0) ? items[id].market_value : fallback;
        };

        const seCost = getItemPrice(seEntry.id, 450000000);
        const currentSeCostPerStat = currentSeGain > 0 ? (seCost / currentSeGain).toFixed(2) : 0;
        const targetSeGainAt15B = 1500000000 * 0.01;
        const targetSeCostPerStat = (seCost / targetSeGainAt15B).toFixed(2);

        // Individual Energy Cans mapped to Torn item IDs and real energy values
        // 985: Goose Juice (5e)
        // 986: Damp Valley (10e)
        // 987: Crocozade (15e)
        // 530: Munster (20e)
        // 553: Santa Shooters (20e)
        // 532: Red Cow (25e)
        // 554: Rockstar Rudolph (25e)
        // 533: Taurine Elite (30e)
        // 555: X-MASS (30e)
        const canConfigs = [
            { id: 985, name: 'Can of Goose Juice', baseE: 5, defaultPrice: 260000, note: 'Ultra-budget daily training' },
            { id: 986, name: 'Can of Damp Valley', baseE: 10, defaultPrice: 550000, note: 'Steady entry-level volume' },
            { id: 987, name: 'Can of Crocozade', baseE: 15, defaultPrice: 870000, note: 'Solid mid-tier volume' },
            { id: 530, name: 'Can of Munster', baseE: 20, defaultPrice: 1400000, note: 'Great energy throughput' },
            { id: 553, name: 'Can of Santa Shooters', baseE: 20, defaultPrice: 1390000, note: 'Festive 20e alternative' },
            { id: 532, name: 'Can of Red Cow', baseE: 25, defaultPrice: 1880000, note: '⭐ Best balance of energy & speed' },
            { id: 554, name: 'Can of Rockstar Rudolph', baseE: 25, defaultPrice: 1890000, note: '25e alternative variant' },
            { id: 533, name: 'Can of Taurine Elite', baseE: 30, defaultPrice: 3600000, note: '🔥 Max cooldown density (Books/Rushes)' },
            { id: 555, name: 'Can of X-MASS', baseE: 30, defaultPrice: 3600000, note: '30e holiday variant' }
        ];

        // Compute runtime price, boosted energy (live perk multiplier — see
        // getEnergyDrinkMultiplier) and cost per energy point.
        const edMult = getEnergyDrinkMultiplier();
        const calculatedCans = canConfigs.map(c => {
            const price = getItemPrice(c.id, c.defaultPrice);
            const boostedE = c.baseE * edMult; // Voracity/Excursion +50% when owned, else base
            const costPerE = Math.round(price / boostedE);
            const dailyE = boostedE * 12; // 24h / 2h per can = 12 cans daily
            return {
                id: c.id,
                name: c.name,
                baseE: c.baseE,
                boostedE: boostedE,
                price: price,
                costPerE: costPerE,
                dailyE: dailyE,
                note: c.note
            };
        });

        // SORT CANS STRICTLY BY BEST VALUE ($/Energy ASCENDING)
        calculatedCans.sort((a, b) => a.costPerE - b.costPerE);

        const fhcBaseE = 150;
        const fhcPrice = getItemPrice(367, 14300000);
        const fhcCostPerE = Math.round(fhcPrice / fhcBaseE);

        let canRowsHtml = calculatedCans.map((c, index) => {
            const rankBadge = index === 0 
                ? '<span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">#1 BEST ROI</span>'
                : (index === 1 ? '<span class="badge" style="background:#2196f3; color:#fff; font-size:10px;">#2 VALUE</span>' : '');

            return `
                <tr style="border-bottom:1px solid #444444; font-size:12px; background:${index === 0 ? 'rgba(130, 201, 30, 0.08)' : 'transparent'};">
                    <td style="padding:8px 6px; font-weight:bold; color:#fff;">
                        ${c.name} ${rankBadge}
                    </td>
                    <td style="padding:8px 6px; text-align:center; color:#bbb;">${c.baseE}e <span style="color:var(--accent-green); font-weight:bold;">(${c.boostedE}e)</span></td>
                    <td style="padding:8px 6px; text-align:right; color:#ccc;">$${(c.price / 1e6).toFixed(2)}M</td>
                    <td style="padding:8px 6px; text-align:right; font-weight:bold; color:${c.costPerE <= 60000 ? 'var(--accent-green)' : (c.costPerE <= 75000 ? 'var(--accent-blue)' : 'var(--accent-red)')};">
                        $${c.costPerE.toLocaleString('en-US')}/e
                    </td>
                    <td style="padding:8px 6px; text-align:center; color:#ddd;">${c.dailyE}e / day</td>
                    <td style="padding:8px 6px; color:#aaa; font-size:11px;">${c.note}</td>
                </tr>
            `;
        }).join('');

        // Dynamic Happy Jump Costs based on live Torn market
        const happyJumpSoftCap = 400000;
        const happyJumpHardCap = 800000;
        const totalStats = str + def + spd + dex;
        const lowestStat = Math.min(str, def, spd, dex);

        const xanaxPrice = getItemPrice(206, 834000);
        const edvdPrice = getItemPrice(366, 3860000);
        const ecstPrice = getItemPrice(197, 40000);
        const costPerHappyJump = Math.round((xanaxPrice * 4) + (edvdPrice * 5) + ecstPrice + 1100000);
        const chocoJumpCost = 6500000;

        let happyJumpStatusHtml = '';

        if (highestStat < happyJumpHardCap) {
            // Player is in prime Happy Jump territory
            // Calculate how many jumps needed to reach 400k in all stats or 800k
            const remainingTo400k = Math.max(0, (happyJumpSoftCap * 4) - totalStats);
            const remainingTo800k = Math.max(0, (happyJumpHardCap * 4) - totalStats);

            // Average gain per 1000e EDVD jump around 50k-200k stats is ~40k - 80k stats
            const avgGainPerEdvdJump = Math.max(35000, Math.min(90000, Math.round(50000 + (highestStat * 0.08))));
            const jumpsTo400k = Math.ceil(remainingTo400k / avgGainPerEdvdJump);
            const jumpsTo800k = Math.ceil(remainingTo800k / avgGainPerEdvdJump);
            const costTo400k = jumpsTo400k * costPerHappyJump;
            const costPerStatGainedHJ = (costPerHappyJump / avgGainPerEdvdJump).toFixed(2);

            happyJumpStatusHtml = `
                <div class="advice-item success" style="border-left-color:var(--accent-green); background:rgba(130, 201, 30, 0.08); padding:12px; border-radius:0; margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <strong style="color:var(--accent-green); font-size:14px;">🚀 PRIME HAPPY JUMP TERRITORY (Under 800k Soft Cap)</strong>
                        <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">Highest Stat: ${formatShortNumber(highestStat)} / 800K</span>
                    </div>
                    <div style="font-size:12px; margin-top:6px; line-height:1.6; color:#ddd;">
                        Your highest stat is <strong>${formatShortNumber(highestStat)}</strong>. In Torn, gym gains scale exponentially with <strong>Happy</strong> below 400k–800k stats.<br>
                        • <strong>Cost per Happy Jump:</strong> ~$${(costPerHappyJump / 1e6).toFixed(1)}M (4x Xanax + 5x EDVDs + 1x Ecstasy + 150e Refill, live market prices).<br>
                        • <strong>Expected Yield per Jump:</strong> <strong>+${formatNumber(avgGainPerEdvdJump)} stats</strong>.<br>
                        • <strong>Cost per Stat Point:</strong> <strong>~$${costPerStatGainedHJ} / stat</strong> (⚡ Over 10x cheaper than buying Stat Enhancers!).<br>
                        • <strong>Recommended Path to 400K Milestone:</strong> ~<strong>${jumpsTo400k} Happy Jumps</strong> (~$${(costTo400k / 1e6).toFixed(1)}M total investment).<br>
                        • <strong>Budget Alternative (Choco Jump):</strong> If you cannot afford EDVDs, use <strong>48x Big Box of Chocolate</strong> with 1x Ecstasy (~$6.5M/jump, yields ~15k–25k stats).
                    </div>
                </div>
            `;
        } else {
            happyJumpStatusHtml = `
                <div class="advice-item" style="border-left-color:var(--accent-blue); background:rgba(33, 150, 243, 0.08); padding:12px; border-radius:0; margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <strong style="color:var(--accent-blue); font-size:14px;">✅ HAPPY JUMP PHASE COMPLETED (Past 800k Soft Cap)</strong>
                        <span class="badge" style="background:var(--accent-blue); color:#fff; font-size:10px;">Stats: ${formatShortNumber(highestStat)} &gt; 800K</span>
                    </div>
                    <div style="font-size:12px; margin-top:6px; line-height:1.6; color:#bbb;">
                        Your highest stat is <strong>${formatShortNumber(highestStat)}</strong>. You have graduated past the Happy Jump soft cap (400k–800k).<br>
                        • <strong>Why stop Happy Jumps?</strong> Beyond 800k per stat, raw gym gains from natural training equal and exceed the multiplier provided by Happy.<br>
                        • <strong>Optimal Strategy Now:</strong> Switch 100% to <strong>Steady 3x Xanax + 1x Refill daily (~1,000e/day)</strong> + Energy Cans. Spending money on EDVDs now gives fewer stats per dollar than buying Energy Cans.
                    </div>
                </div>
            `;
        }

        // =========================================================================
        // 2. LIFETIME PROGRESSION $/STAT COMPARISON INDEX (HAPPY JUMP VS CANS VS SE)
        // =========================================================================
        let seDiagnosis = '';
        if (highestStat >= 1.5e9) {
            seDiagnosis = `
                <div class="advice-item success">
                    <strong>🎉 1.5B Threshold Achieved for ${dominantName}!</strong><br>
                    Your ${dominantName} is <strong>${formatShortNumber(highestStat)}</strong>. Using a <strong>${seName} (+1%)</strong> now yields <strong>+${formatShortNumber(currentSeGain)} stats</strong> for ~$${(seCost / 1e6).toFixed(1)}M (<strong>~$${currentSeCostPerStat} / stat</strong>).<br>
                    👉 <strong>SEs are officially more cost-efficient than Cans and FHCs for your account.</strong> Start buying ${seName}s for your booster cooldown!
                </div>
            `;
        } else {
            const gap = 1.5e9 - highestStat;
            seDiagnosis = `
                <div class="advice-item warning">
                    <strong>⏳ Hold on Stat Enhancers (SEs) until 1.5B ${dominantName} (Gap: ${formatShortNumber(gap)}):</strong><br>
                    • <strong>Current SE Efficiency:</strong> 1 ${seName} gives <strong>+${formatShortNumber(currentSeGain)} stats</strong> @ ~$${(seCost / 1e6).toFixed(1)}M (<strong>$${currentSeCostPerStat} / stat point</strong>).<br>
                    • <strong>At 1.5B Milestone:</strong> 1 ${seName} will yield <strong>+15,000,000 stats</strong> (<strong>$${targetSeCostPerStat} / stat point</strong>).<br>
                    • <strong>Why Cans/FHCs Win Right Now:</strong> In a Specialist/George's gym with max perks, spending ~$${(seCost / 1e6).toFixed(1)}M on <strong>20e/25e Cans</strong> gives ~5,000–6,000 Energy, generating <strong>~12M–15M stats</strong>. Buying SEs right now wastes money compared to training energy boosters.
                </div>
            `;
        }

        container.innerHTML = `
            ${happyJumpStatusHtml}

            ${seDiagnosis}

            <!-- Lifetime Training Economy Comparison Matrix -->
            <div style="margin-top:14px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px; overflow-x:auto;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:8px;">
                    💰 Lifetime Torn Training Economy Matrix: Cost Per Stat Point ($/Gain)
                </div>
                <table style="width:100%; border-collapse:collapse; text-align:left; font-size:12px;">
                    <thead>
                        <tr style="border-bottom:2px solid #444444; color:#d5d5d5; font-size:11px; text-transform:uppercase;">
                            <th style="padding:6px;">Training Method</th>
                            <th style="padding:6px;">Target Stat Range</th>
                            <th style="padding:6px; text-align:right;">Avg Cost / Method</th>
                            <th style="padding:6px; text-align:right;">Gain per Method</th>
                            <th style="padding:6px; text-align:right;">Cost / Stat Point</th>
                            <th style="padding:6px;">Verdict for Your Account</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr style="border-bottom:1px solid #444444; background:${highestStat < 800000 ? 'rgba(130, 201, 30, 0.1)' : 'transparent'};">
                            <td style="padding:8px 6px; font-weight:bold; color:var(--accent-green);">Erotic DVD Happy Jump</td>
                            <td style="padding:8px 6px;">0 to 400k (Max 800k)</td>
                            <td style="padding:8px 6px; text-align:right;">~$${(costPerHappyJump / 1e6).toFixed(1)}M</td>
                            <td style="padding:8px 6px; text-align:right;">+40,000 to +80,000</td>
                            <td style="padding:8px 6px; text-align:right; font-weight:bold; color:var(--accent-green);">$350 – $650 / stat</td>
                            <td style="padding:8px 6px; font-size:11px;">${highestStat < 800000 ? '<span class="badge" style="background:var(--accent-green); color:#000;">RECOMMENDED NOW</span>' : '<span style="color:#888;">Outgrown (&gt;800k)</span>'}</td>
                        </tr>
                        <tr style="border-bottom:1px solid #444444; background:${highestStat >= 800000 && highestStat < 1.5e9 ? 'rgba(33, 150, 243, 0.1)' : 'transparent'};">
                            <td style="padding:8px 6px; font-weight:bold; color:var(--accent-blue);">3x Xanax + 20e/25e Cans</td>
                            <td style="padding:8px 6px;">800k to 1.50 Billion</td>
                            <td style="padding:8px 6px; text-align:right;">~$2.7M – $3.5M / can</td>
                            <td style="padding:8px 6px; text-align:right;">+600 to +2,500 / can</td>
                            <td style="padding:8px 6px; text-align:right; font-weight:bold; color:var(--accent-blue);">$1,400 – $2,500 / stat</td>
                            <td style="padding:8px 6px; font-size:11px;">${highestStat >= 800000 && highestStat < 1.5e9 ? '<span class="badge" style="background:var(--accent-blue); color:#fff;">RECOMMENDED NOW</span>' : (highestStat < 800000 ? '<span style="color:#888;">Save for post-800k</span>' : '<span style="color:#888;">Surpassed by SEs</span>')}</td>
                        </tr>
                        <tr style="border-bottom:1px solid #444444; background:${highestStat >= 1.5e9 ? 'rgba(130, 201, 30, 0.1)' : 'transparent'};">
                            <td style="padding:8px 6px; font-weight:bold; color:#ff5252;">${seName} (+1% SE)</td>
                            <td style="padding:8px 6px;">1.50 Billion to Infinity</td>
                            <td style="padding:8px 6px; text-align:right;">~$${(seCost / 1e6).toFixed(1)}M</td>
                            <td style="padding:8px 6px; text-align:right;">+15M+ stats / use</td>
                            <td style="padding:8px 6px; text-align:right; font-weight:bold; color:#ff5252;">~$${targetSeCostPerStat} / stat</td>
                            <td style="padding:8px 6px; font-size:11px;">${highestStat >= 1.5e9 ? '<span class="badge" style="background:var(--accent-orange); color:#000;">RECOMMENDED NOW</span>' : `<span style="color:var(--accent-red);">Wait (Current: $${currentSeCostPerStat}/stat)</span>`}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div style="margin-top:14px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px; overflow-x:auto;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:6px; display:flex; justify-content:space-between;">
                    <span>📊 Energy Cans & FHC Price-to-Energy (ROI) Index</span>
                    <span style="font-size:11px; color:#888;">*Energy ×${edMult.toFixed(2)} from your live perks (${edMult > 1 ? 'Voracity / Excursion active' : 'no energy-drink perk detected'})</span>
                </div>
                <table style="width:100%; border-collapse:collapse; text-align:left;">
                    <thead>
                        <tr style="border-bottom:2px solid #444444; color:#d5d5d5; font-size:11px; text-transform:uppercase;">
                            <th style="padding:6px;">Booster Item</th>
                            <th style="padding:6px; text-align:center;">Base (Boosted)</th>
                            <th style="padding:6px; text-align:right;">Market Price</th>
                            <th style="padding:6px; text-align:right;">Cost / Energy</th>
                            <th style="padding:6px; text-align:center;">24h Cooldown Yield</th>
                            <th style="padding:6px;">Recommendation & Role</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${canRowsHtml}
                        <tr style="border-top:2px solid #444444; background:rgba(33, 150, 243, 0.08); font-size:12px;">
                            <td style="padding:8px 6px; font-weight:bold; color:var(--accent-blue);">Feathery Hotel Coupon (FHC)</td>
                            <td style="padding:8px 6px; text-align:center; color:#fff;">150e <span style="font-size:10px; color:#aaa;">(Fixed)</span></td>
                            <td style="padding:8px 6px; text-align:right; color:#ccc;">$${(fhcPrice / 1e6).toFixed(2)}M</td>
                            <td style="padding:8px 6px; text-align:right; font-weight:bold; color:#ff5252;">$${fhcCostPerE.toLocaleString('en-US')}/e</td>
                            <td style="padding:8px 6px; text-align:center; color:#ddd;">600e / day <span style="font-size:10px; color:#aaa;">(4 FHCs @ 6h CD)</span></td>
                            <td style="padding:8px 6px; color:#90caf9; font-size:11px;">Fast burst energy, but worse $/e than 5e–25e cans.</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div class="grid" style="margin-top:12px; gap:10px;">
                <div style="background:#383838; border:1px solid #444444; padding:12px; border-radius:0; font-size:12px;">
                    <strong style="color:var(--accent-green);">💡 #1 Best Value Can (${calculatedCans[0].name}):</strong><br>
                    Currently lowest price per energy point at <strong>$${calculatedCans[0].costPerE.toLocaleString('en-US')}/e</strong> ($${(calculatedCans[0].price / 1e6).toFixed(2)}M / can). Top pick for budget training!
                </div>
                <div style="background:#383838; border:1px solid #444444; padding:12px; border-radius:0; font-size:12px;">
                    <strong style="color:var(--accent-blue);">⚖️ High-Density Sweet Spot (20e–25e):</strong><br>
                    Use <strong>Munster (20e)</strong> or <strong>Red Cow (25e)</strong> for higher daily energy volume without paying the extreme 30e premium.
                </div>
                <div style="background:#383838; border:1px solid #444444; padding:12px; border-radius:0; font-size:12px;">
                    <strong style="color:#ff5252;">🔥 30e Can Premium (Taurine Elite / X-MASS):</strong><br>
                    Yields up to 540e daily on 24h CD, but costs <strong>$${calculatedCans.find(c => c.baseE === 30)?.costPerE.toLocaleString('en-US') || '80,000'}+ / e</strong>. Best reserved for <strong>Gym Books (+20%)</strong> or SE rush sprints.
                </div>
            </div>
        `;
    }

    // Active War Scanner & Optimal FF / Respect Target Finder (100% Official TDup BSP Server)
    let isWarScanRunning = false;
    let warScanForceNext = false;
    async function scanActiveWarRoster() {
        if (isWarScanRunning) {
            const statusEl = twaEl('warScanStatus');
            if (statusEl) statusEl.innerHTML = '<span style="color:#ff5252;">A war scan is already running. Please wait for it to finish.</span>';
            return;
        }
        isWarScanRunning = true;
        // Second click while a fresh cached scan is shown = force a full re-scan.
        const force = warScanForceNext;
        warScanForceNext = false;
        const btn = twaEl('scanWarBtn');
        if (btn) {
            btn.disabled = true;
            btn.style.opacity = '0.6';
        }
        try {
            await scanActiveWarRosterInternal(force);
        } finally {
            isWarScanRunning = false;
            if (btn) {
                btn.disabled = false;
                btn.style.opacity = '';
            }
        }
    }

    async function scanActiveWarRosterInternal(force) {
        const key = twaEl('apiKeyInput').value.trim();
        const statusEl = twaEl('warScanStatus');
        const container = twaEl('warRosterContainer');

        if (!key) {
            statusEl.innerHTML = '<span style="color:var(--accent-red);">Please enter your Torn API key above first.</span>';
            return;
        }

        // Serve a fresh cached scan instantly: a full roster scan fires ~1 BSP
        // lookup per enemy member against the third-party service. Clicking
        // the button again while a cached scan is shown forces a fresh scan.
        if (!force) {
            let cachedScan = null;
            try {
                const raw = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_war_scan_cache', null) : null);
                if (raw) cachedScan = JSON.parse(raw);
            } catch (e) { cachedScan = null; }
            if (cachedScan && cachedScan.html && (Date.now() - cachedScan.ts) < 30 * 60 * 1000) {
                const ageMin = Math.round((Date.now() - cachedScan.ts) / 60000);
                statusEl.innerHTML = `⚡ <strong>Cached scan</strong> of <strong>${escapeHtml(cachedScan.enemyName || 'enemy faction')}</strong> from ${ageMin < 1 ? 'under a minute' : ageMin + ' min'} ago (${cachedScan.count || 0} targets — no BSP calls used). Click <strong>Scan War Targets</strong> again to force a fresh scan.`;
                container.innerHTML = cachedScan.html;
                return;
            }
        }

        statusEl.innerHTML = '🔍 Detecting active Ranked War from your faction logs...';
        container.innerHTML = '';

        try {
            // 1. Fetch user faction and active ranked wars
            const fUrl = `https://api.torn.com/faction/?selections=basic,rankedwars&key=${encodeURIComponent(key)}`;
            const fData = await fetchWithFallback(fUrl);

            if (fData.error) {
                statusEl.innerHTML = `<span style="color:var(--accent-red);">Faction Error: ${escapeHtml(fData.error.error)}</span>`;
                return;
            }

            const myFactionId = fData.ID;
            const myFactionName = fData.name || 'Your Faction';
            const rankedWars = fData.rankedwars || {};
            const warEntries = Object.entries(rankedWars);

            // Find ongoing war, else the most recent one by start date
            // (numeric object key order is not guaranteed to be chronological).
            let activeWar = null;

            for (const warObj of warEntries) {
                const war = warObj[1].war || {};
                if (war.end === 0 || war.winner === 0) {
                    activeWar = warObj[1];
                    break;
                }
            }

            if (!activeWar && warEntries.length > 0) {
                const mostRecent = warEntries
                    .slice()
                    .sort((a, b) => (((b[1].war || {}).start) || 0) - (((a[1].war || {}).start) || 0));
                activeWar = mostRecent[0][1];
            }

            if (!activeWar) {
                statusEl.innerHTML = `<div class="alert-banner alert-info">ℹ️ <div><strong>No Ranked War Found:</strong> Your faction (<strong>${escapeHtml(myFactionName)}</strong>) does not have an active or recent Ranked War logged in the API.</div></div>`;
                return;
            }

            const factionsObj = activeWar.factions || {};
            const factionIds = Object.keys(factionsObj);
            const enemyFactionId = factionIds.find(id => id != myFactionId) || factionIds[0];
            const enemyFactionName = factionsObj[enemyFactionId]?.name || `Enemy Faction [${enemyFactionId}]`;

            statusEl.innerHTML = `⚔️ Identified War against <strong>${escapeHtml(enemyFactionName)}</strong> (ID: ${escapeHtml(enemyFactionId)}). Fetching enemy roster...`;

            // 2. Fetch Enemy Faction Roster
            const enemyFactionUrl = `https://api.torn.com/faction/${enemyFactionId}?selections=basic&key=${encodeURIComponent(key)}`;
            const enemyFactionData = await fetchWithFallback(enemyFactionUrl);

            if (enemyFactionData.error) {
                statusEl.innerHTML = `<span style="color:var(--accent-red);">Could not load enemy roster: ${escapeHtml(enemyFactionData.error.error)}</span>`;
                return;
            }

            const members = enemyFactionData.members || {};
            const memberList = Object.entries(members).map(([id, m]) => ({
                id,
                name: m.name,
                level: m.level,
                daysInFaction: m.days_in_faction,
                lastAction: m.last_action?.relative || 'Unknown',
                status: m.last_action?.status || 'Offline',
                state: m.status?.state || 'Okay',
                stateDesc: m.status?.description || 'Okay'
            }));

            if (memberList.length === 0) {
                statusEl.innerHTML = `<span style="color:var(--accent-red);">No members found in enemy faction ${escapeHtml(enemyFactionName)}.</span>`;
                return;
            }

            // Determine player's battle stats for Fair Fight calculations
            let myTotal = 0;
            let myStats = null;
            if (globalPlayerData) {
                const myBs = globalPlayerData.strength !== undefined ? globalPlayerData : (globalPlayerData.battlestats || {});
                const calcTotal = (myBs.strength || 0) + (myBs.defense || 0) + (myBs.speed || 0) + (myBs.dexterity || 0);
                if (calcTotal > 0) {
                    myTotal = calcTotal;
                    myStats = myBs;
                }
            }

            if (!myTotal || myTotal === 0) {
                statusEl.innerHTML = `<span style="color:var(--accent-red);">Please click <strong>"Analyze Combat Profile"</strong> first so your battle stats can be loaded for Fair Fight calculations.</span>`;
                return;
            }

            const allMembers = [...memberList].sort((a, b) => b.level - a.level);
            statusEl.innerHTML = `Fetching live official BSP predictions directly from TDup's server for <strong>all ${allMembers.length} targets</strong> in <strong>${enemyFactionName}</strong>...`;

            let analyzedTargets = [];
            const batchSize = 3;

            for (let i = 0; i < allMembers.length; i += batchSize) {
                const batch = allMembers.slice(i, i + batchSize);
                statusEl.innerHTML = `Querying TDup BSP Server: <strong>${Math.min(i + batchSize, allMembers.length)} / ${allMembers.length}</strong> targets in <strong>${enemyFactionName}</strong>...`;

                const batchPromises = batch.map(async (m) => {
                    try {
                        let estStats = 0;

                        // Query TDup lol-manager API directly
                        const bspData = await requestBspFromExtension(key, m.id);
                        let parsedBsp = bspData;
                        if (typeof bspData === 'string') {
                            try { parsedBsp = JSON.parse(bspData); } catch (e) {}
                        }

                        if (parsedBsp && (parsedBsp.TBS || parsedBsp.TBS_Raw || parsedBsp.EstimatedStats || parsedBsp.Result)) {
                            estStats = Math.round(parsedBsp.TBS || parsedBsp.TBS_Raw || parsedBsp.EstimatedStats || parsedBsp.Result);
                        }

                        if (estStats > 0) {
                            const statRatio = estStats / Math.max(1, myTotal);

                            // BSS-based Fair Fight estimate (uses BSP's BSS when supplied).
                            const ff = estimateFairFight(myStats, estStats, parsedBsp && parsedBsp.BSS);

                            let tier = '';
                            let badgeColor = '';
                            let sortScore = 0;

                            if (statRatio > 1.25) {
                                tier = '⚠️ High Threat (Surpasses You)';
                                badgeColor = 'background:var(--accent-red); color:#fff;';
                                sortScore = 10;
                            } else if (ff >= 2.6) {
                                tier = '🔥 Max Respect Farm (2.6x–3.0x FF)';
                                badgeColor = 'background:var(--accent-orange); color:#000; font-weight:bold;';
                                sortScore = 100;
                            } else if (ff >= 2.0) {
                                tier = '⚡ Safe Farm (2.0x–2.5x FF)';
                                badgeColor = 'background:var(--accent-green); color:#000;';
                                sortScore = 80;
                            } else {
                                tier = 'Easy Chain Target (1.0x–1.9x FF)';
                                badgeColor = 'background:#444; color:#ccc;';
                                sortScore = 50;
                            }

                            return {
                                id: m.id,
                                name: m.name,
                                level: m.level,
                                state: m.state,
                                stateDesc: m.stateDesc,
                                estStats,
                                bspMin: Math.round(estStats * 0.85),
                                bspMax: Math.round(estStats * 1.15),
                                statRatio,
                                ff: ff.toFixed(2),
                                tier,
                                badgeColor,
                                sortScore
                            };
                        }
                    } catch (e) {
                        console.warn('[TornWarAdvisor] BSP lookup failed for target ' + m.id + ':', redactKey(e && e.message ? e.message : e));
                    }
                    return null;
                });

                const batchResults = await Promise.all(batchPromises);
                batchResults.filter(Boolean).forEach(res => analyzedTargets.push(res));
                await new Promise(r => setTimeout(r, 120));
            }

            let bestTargets = analyzedTargets.filter(t => t.statRatio <= 1.25 && parseFloat(t.ff) >= 2.0);
            if (bestTargets.length === 0) {
                bestTargets = analyzedTargets.filter(t => t.statRatio <= 1.30);
            }
            bestTargets.sort((a, b) => parseFloat(b.ff) - parseFloat(a.ff) || b.sortScore - a.sortScore || b.level - a.level);

            if (bestTargets.length === 0) {
                statusEl.innerHTML = `<div class="alert-banner alert-warning">⚠️ <div><strong>No farmable targets found.</strong> BSP returned no usable estimates for <strong>${escapeHtml(enemyFactionName)}</strong> (${analyzedTargets.length} of ${allMembers.length} members resolved). Try again later or check that your BSP access is active.</div></div>`;
                return;
            }

            statusEl.innerHTML = `
                <div style="color:var(--accent-green); margin-bottom:8px;">
                    ⚡ <strong>Live Official BSP Scan:</strong> Showing <strong>${bestTargets.length} Optimal Fair Fight (FF) Respect Targets</strong> in <strong>${escapeHtml(enemyFactionName)}</strong> directly from TDup's official server:
                </div>
            `;

            let tableRows = bestTargets.map(t => {
                const statusDot = t.state === 'Hospital' 
                    ? '<span style="color:#ff5252;">🏥 Hospital</span>' 
                    : (t.state === 'Okay' ? '<span style="color:var(--accent-green);">🟢 Okay</span>' : `<span style="color:var(--accent-blue);">${escapeHtml(t.state)}</span>`);

                return `
                    <tr style="border-bottom: 1px solid #444444; font-size:12px;">
                        <td style="padding:10px 8px;">
                            <strong>${escapeHtml(t.name)}</strong> <span style="font-size:11px; color:#888;">[${escapeHtml(t.id)}]</span>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">Lvl ${t.level}</td>
                        <td style="padding:10px 8px; text-align:center;">${statusDot}</td>
                        <td style="padding:10px 8px; text-align:right;">
                            <div style="font-weight:bold; color:#ff5252; font-size:13px;">~${formatShortNumber(t.estStats)}</div>
                            <div style="font-size:10px; color:#777;">Range: ${formatShortNumber(t.bspMin)}–${formatShortNumber(t.bspMax)}</div>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">
                            <span class="badge" style="background:#3a3a3a; border:1px solid #cc0000; color:#ff5252; font-size:10px;">⚡ Live BSP API</span>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">
                            <b style="color:#ff5252; font-size:15px;">${t.ff}x</b>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">
                            <span class="badge" style="${t.badgeColor}; font-size:10px; padding:3px 8px;">${t.tier}</span>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">
                            <button class="twa-strategy-btn" data-enemy-id="${escapeHtml(t.id)}" style="background:#3a3a3a; border:1px solid #555; color:#fff; padding:4px 10px; border-radius:0; font-size:11px; cursor:pointer;">
                                Strategy
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');

            container.innerHTML = `
                <table style="width:100%; border-collapse:collapse; margin-top:8px;">
                    <thead>
                        <tr style="border-bottom:2px solid #444444; color:#d5d5d5; font-size:11px; text-transform:uppercase;">
                            <th style="padding:8px; text-align:left;">Enemy Target</th>
                            <th style="padding:8px; text-align:center;">Level</th>
                            <th style="padding:8px; text-align:center;">Status</th>
                            <th style="padding:8px; text-align:right;">Official BSP Stats</th>
                            <th style="padding:8px; text-align:center;">Source</th>
                            <th style="padding:8px; text-align:center;">Fair Fight (FF)</th>
                            <th style="padding:8px; text-align:center;">Farming Recommendation</th>
                            <th style="padding:8px; text-align:center;">Combat Plan</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRows}
                    </tbody>
                </table>
            `;

            // Cache the rendered scan for 30 minutes (see cache check at top).
            if (typeof GM_setValue !== 'undefined') {
                try {
                    GM_setValue('twa_war_scan_cache', JSON.stringify({
                        ts: Date.now(),
                        enemyName: enemyFactionName,
                        count: bestTargets.length,
                        html: container.innerHTML
                    }));
                } catch (e) { /* storage full — scan still rendered */ }
            }

        } catch (e) {
            console.error('[TornWarAdvisor] War scan failed:', redactKey(e && e.message ? e.message : e));
            statusEl.innerHTML = `<span style="color:var(--accent-red);">Failed to scan active war roster: ${escapeHtml(redactKey(e.message || e))}</span>`;
        }
    }

    async function scoutEnemy() {
        const key = twaEl('apiKeyInput').value.trim();
        const enemyId = twaEl('enemyIdInput').value.trim();
        const out = twaEl('enemyScoutResult');
        if (!key || !enemyId) {
            out.innerHTML = '<span style="color:var(--accent-red);">Enter both your Torn API key and an Enemy Torn ID.</span>';
            return;
        }

        out.innerHTML = 'Scouting target profile & computing BSP prediction model...';
        try {
            const tornUrl = `https://api.torn.com/user/${enemyId}?selections=profile,personalstats&key=${encodeURIComponent(key)}`;
            const data = await fetchWithFallback(tornUrl);

            if (data.error) {
                out.innerHTML = `<span style="color:var(--accent-red);">Error: ${escapeHtml(data.error.error)}</span>`;
                return;
            }

            const pstats = data.personalstats || {};
            const rev = data.revivable === 1 
                ? '<b style="color:var(--accent-green);">YES (Can Revive to attack)</b>' 
                : '<b style="color:var(--accent-red);">NO (Revives Off)</b>';
            const statusColor = data.status?.color === 'green' ? 'var(--accent-green)' : (data.status?.color === 'red' ? 'var(--accent-red)' : 'var(--accent-red)');
            
            // Intelligence extraction
            const enemyLvl = data.level || 1;
            const enemyHp = data.life?.maximum || (enemyLvl * 50 + 100);
            const xanTaken = pstats.xantaken || 0;
            const refTaken = pstats.refills || 0;
            const defendsWon = pstats.defendswon || 0;
            const defendsLost = pstats.defendslost || 0;
            const defRate = (defendsWon + defendsLost) > 0 ? ((defendsWon / (defendsWon + defendsLost)) * 100).toFixed(1) : 0;
            const attacksStealthed = pstats.attacksstealthed || 0;
            const totalAttacksWon = pstats.attackswon || 1;
            const stealthRatio = (attacksStealthed / totalAttacksWon);
            const ageDays = Math.max(1, data.age || 1);

            // Fetch exact Battle Stats live from TDup's lol-manager server via Tampermonkey extension bridge:
            let bspEstimatedStats = 0;
            let bspSourceTag = 'TDup BSP Extension';

            try {
                const extData = await requestBspFromExtension(key, enemyId);
                let parsed = extData;
                if (typeof extData === 'string') {
                    try { parsed = JSON.parse(extData); } catch (e) {}
                }

                if (parsed && (parsed.TBS || parsed.TBS_Raw || parsed.EstimatedStats || parsed.Result)) {
                    const rawTbs = parsed.TBS || parsed.TBS_Raw || parsed.EstimatedStats || parsed.Result;
                    if (rawTbs && rawTbs > 0) {
                        bspEstimatedStats = Math.round(rawTbs);
                        bspSourceTag = '⚡ Live TDup BSP Extension (Exact)';
                    }
                }
            } catch (bridgeErr) {
                console.error('BSP fetch failed:', redactKey(bridgeErr && bridgeErr.message ? bridgeErr.message : bridgeErr));
            }

            if (!bspEstimatedStats || bspEstimatedStats === 0) {
                out.innerHTML = `
                    <div style="background:#383838; padding:14px; border-radius:0; border:1px solid #444444; margin-top:10px;">
                        <div style="font-size:16px; font-weight:bold; color:#fff; display:flex; justify-content:space-between; align-items:center;">
                            <span>${escapeHtml(data.name)} [${escapeHtml(data.player_id)}] — Lvl ${escapeHtml(data.level)}</span>
                            <span style="font-size:12px; color:#aaa;">Rank: ${escapeHtml(data.rank || 'Unknown')}</span>
                        </div>
                        <div style="margin-top:6px; font-size:12px; color:#ccc;">
                            Faction: <b style="color:#ff5252;">${escapeHtml(data.faction?.faction_name || 'None')}</b> [${escapeHtml(data.faction?.position || 'Member')}] | 
                            Company: <b>${escapeHtml(data.job?.company_name || 'None')}</b> [${escapeHtml(data.job?.position || 'None')}] | 
                            Last Action: <b>${escapeHtml(data.last_action?.relative || 'Unknown')}</b>
                        </div>
                        <div style="margin-top:12px; padding:12px; border-radius:0; background:rgba(255, 75, 75, 0.1); border:1px solid var(--accent-red); color:var(--accent-red); font-size:13px;">
                            <strong>⚠️ No BSP Battle Stats Available:</strong><br>
                            Unable to retrieve official battle stats from TDup's BSP server (lol-manager.com).<br>
                            Please ensure:
                            <ul style="margin:6px 0 0 16px; padding:0;">
                                <li>Your Torn API key has access and your BSP subscription is active on lol-manager.com.</li>
                                <li>The target ID is valid and has sufficient public log data for stat prediction.</li>
                            </ul>
                        </div>
                    </div>
                `;
                return;
            }

            // Dynamic Confidence Range (±15% for veteran models)
            const bspMin = Math.round(bspEstimatedStats * 0.85);
            const bspMax = Math.round(bspEstimatedStats * 1.15);

            const spyHtml = `
                <div style="margin-top:12px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                    <div style="font-weight:bold; color:#ff5252; font-size:13px; display:flex; justify-content:space-between; align-items:center;">
                        <span>🤖 BSP (Battle Stats Predictor) Model</span>
                        <span class="badge" style="background:#82c91e; color:#000; font-size:10px;">${bspSourceTag}</span>
                    </div>
                    <div style="font-size:12px; color:#bbb; margin-top:6px;">
                        Analyzed <strong>${formatNumber(xanTaken)} Xanax</strong>, <strong>${formatNumber(refTaken)} Refills</strong>, <strong>Level ${enemyLvl}</strong>, and <strong>${formatNumber(ageDays)} days</strong> of account progression:
                    </div>
                    <div style="margin:10px 0; background:#383838; padding:10px 14px; border-radius:0; display:flex; justify-content:space-between; align-items:center;">
                        <div>
                            <div style="font-size:11px; color:#888;">PREDICTED TOTAL BATTLE STATS (TBS)</div>
                            <div style="font-size:20px; font-weight:bold; color:#ff5252;">~${formatShortNumber(bspEstimatedStats)}</div>
                        </div>
                        <div style="text-align:right;">
                            <div style="font-size:11px; color:#888;">CONFIDENCE RANGE</div>
                            <div style="font-size:13px; font-weight:bold; color:#fff;">${formatShortNumber(bspMin)} – ${formatShortNumber(bspMax)}</div>
                        </div>
                    </div>
                    <div style="font-size:11px; color:#aaa;">
                        Career Defend Hold: <strong>${defRate}%</strong> (${defRate > 20 ? 'High Def/Armor Tank' : 'Vulnerable'})
                    </div>
                </div>
            `;

            // Tactical Matchup Strategy
            let strategyItems = [];

            if (globalPlayerData) {
                const myBs = globalPlayerData.strength !== undefined ? globalPlayerData : (globalPlayerData.battlestats || {});
                const myTotal = (myBs.strength || 0) + (myBs.defense || 0) + (myBs.speed || 0) + (myBs.dexterity || 0);
                const statRatio = (myTotal / Math.max(1, bspEstimatedStats)).toFixed(2);

                if (myTotal > bspMax * 1.3) {
                    strategyItems.push(`🟢 <strong>Dominant Stat Advantage:</strong> You out-stat their projected top range (~${formatShortNumber(myTotal)} vs ~${formatShortNumber(bspEstimatedStats)}). Easy 1–2 turn solo kill expected.`);
                } else if (bspMin > myTotal * 1.3) {
                    strategyItems.push(`🔴 <strong>High Risk / Stat Disadvantage:</strong> Target's projected stats (~${formatShortNumber(bspEstimatedStats)}) surpass your total (~${formatShortNumber(myTotal)}). <strong>Do NOT attack solo!</strong> Request group assist or debuff opener.`);
                } else {
                    strategyItems.push(`🟡 <strong>Competitive Matchup (${statRatio}x estimated ratio):</strong> Close match (~${formatShortNumber(myTotal)} vs ~${formatShortNumber(bspEstimatedStats)}). Tactical temporaries and special ammo will decide the outcome.`);
                }

                if (defRate > 22) {
                    strategyItems.push(`<strong>High Defend Rate (${defRate}%):</strong> Wins nearly a quarter of defends! Indicates heavy <strong>Defense</strong> or <strong>Dune/Assault Armor</strong>. <strong>Equip Piercing Ammo</strong> to bypass mitigation.`);
                } else {
                    strategyItems.push(`<strong>Low Defend Rate (${defRate}%):</strong> Low defensive hold rate. Vulnerable to fast burst damage.`);
                }

                if (stealthRatio > 0.35) {
                    strategyItems.push(`<strong>High Stealth Rogue:</strong> ${attacksStealthed} stealthed hits indicates high Speed & Dexterity. <strong>Throw Pepper Spray (-80% Dex) or Flash Grenade</strong> on Turn 1!`);
                }

                const specialRounds = Number(pstats.specialammoused)
                    || (Number(pstats.piercingammoused) || 0) + (Number(pstats.incendiaryammoused) || 0);
                if (specialRounds > 1000) {
                    strategyItems.push(`<strong>Special Ammo User:</strong> Enemy has fired ${formatNumber(specialRounds)} special rounds. Wear full 5/5 Armor and throw a <strong>Smoke Grenade (+25% Defense)</strong>.`);
                }

                strategyItems.push(`<strong>Target Max Life:</strong> ~${formatNumber(enemyHp)} HP.`);
            }

            // Status check
            let stateAdvice = '';
            if (data.status?.state === 'Hospital') {
                stateAdvice = `<div style="margin-top:6px; color:#ff5252;">🏥 <strong>Target is in Hospital:</strong> ${escapeHtml(data.status.details)} ${data.revivable === 1 ? '— You can have a faction reviver revive them for an immediate chain hit!' : '— Revives are OFF. Wait for them to exit.'}</div>`;
            } else if (data.status?.state === 'Okay') {
                stateAdvice = `<div style="margin-top:6px; color:var(--accent-green);">🟢 <strong>Target is ACTIVE & OKAY:</strong> Vulnerable to attack right now.</div>`;
            } else {
                stateAdvice = `<div style="margin-top:6px; color:var(--accent-blue);">✈️ <strong>Target Status:</strong> ${escapeHtml(data.status?.description)}</div>`;
            }

            // =========================================================================
            // Historical Attack Logs Match: On-Demand Deep Search for Target ID
            // =========================================================================
            const myId = globalPlayerData?.player_id || 0;
            
            // 1. Gather all fights already in globalAttacks / archive
            let targetFights = Object.values(globalAttacks || {}).filter(atk => 
                (atk.attacker_id == enemyId && atk.defender_id == myId) || 
                (atk.attacker_id == myId && atk.defender_id == enemyId)
            );

            // 2. If fewer than 10 fights found in current buffer, query Torn's attacksfull pages backward on demand!
            try {
                let toTimestamp = null;
                // Determine lowest timestamp in current globalAttacks
                const allTimestamps = Object.values(globalAttacks || {}).map(a => a.timestamp_started || a.timestamp_ended).filter(t => t > 0);
                if (allTimestamps.length > 0) {
                    toTimestamp = Math.min(...allTimestamps) - 1;
                }

                // Query up to 3 earlier attack blocks (~3,000 fights backward) specifically looking for this target
                let pageCount = 0;
                while (targetFights.length < 10 && pageCount < 3 && toTimestamp && toTimestamp > 1600000000) {
                    pageCount++;
                    const pageUrl = `https://api.torn.com/user/?selections=attacksfull&to=${toTimestamp}&key=${encodeURIComponent(key)}`;
                    const pageData = await fetchWithFallback(pageUrl).catch(() => ({ attacks: {} }));
                    const pageAttacks = pageData.attacks || {};
                    const pageList = Object.values(pageAttacks);
                    if (pageList.length === 0) break;

                    let oldestInPage = toTimestamp;
                    pageList.forEach(atk => {
                        const ts = atk.timestamp_started || atk.timestamp_ended || 0;
                        if (ts > 0 && ts < oldestInPage) oldestInPage = ts;

                        if ((atk.attacker_id == enemyId && atk.defender_id == myId) || 
                            (atk.attacker_id == myId && atk.defender_id == enemyId)) {
                            // Check for duplicates
                            if (!targetFights.some(f => (f.code && f.code === atk.code) || (f.timestamp_started === atk.timestamp_started))) {
                                targetFights.push(atk);
                            }
                        }
                    });

                    toTimestamp = oldestInPage - 1;
                }
            } catch (deepSearchErr) {
                console.warn('[TornWarAdvisor] Deep attack search error:', deepSearchErr);
            }

            // Sort fights chronologically descending (newest first)
            targetFights.sort((a, b) => (b.timestamp_started || b.timestamp_ended || 0) - (a.timestamp_started || a.timestamp_ended || 0));

            let logHistoryHtml = '';
            let logStrategyBonus = [];

            if (targetFights.length > 0) {
                let winsAgainstThem = 0;
                let lossesAgainstThem = 0;
                let defendedAgainstThem = 0;
                let defendsLostToThem = 0;
                let latestFight = targetFights[0];
                let latestFf = parseFloat(latestFight.modifiers?.fair_fight) || 1.0;

                targetFights.forEach(atk => {
                    const isMeAttacker = (atk.attacker_id == myId);
                    const attackerWon = ['Attacked', 'Mugged', 'Hospitalized', 'Arrested'].includes(atk.result);
                    if (isMeAttacker) {
                        if (attackerWon) winsAgainstThem++;
                        else if (atk.result === 'Lost') lossesAgainstThem++;
                    } else {
                        if (atk.result === 'Lost') defendedAgainstThem++; // They attacked you and lost!
                        else if (attackerWon) defendsLostToThem++; // They attacked you and won
                        // Stalemate / Timeout / Escape are neither wins nor losses.
                    }
                });

                // Derived battle log intelligence
                let historyVerdict = '';
                if (winsAgainstThem > 0 && lossesAgainstThem === 0) {
                    historyVerdict = `🟢 <strong>Proven Matchup Record:</strong> You have beaten ${escapeHtml(data.name)} in <strong>${winsAgainstThem}/${winsAgainstThem + lossesAgainstThem}</strong> past attacks! Highly safe repeat target.`;
                } else if (lossesAgainstThem > 0 && winsAgainstThem === 0) {
                    historyVerdict = `🔴 <strong>Confirmed Loss in Logs:</strong> You lost ${lossesAgainstThem} time(s) to ${escapeHtml(data.name)}. Do NOT attack without debuffs (Tear Gas/Flash) or group assist!`;
                } else if (winsAgainstThem > 0 && lossesAgainstThem > 0) {
                    historyVerdict = `🟡 <strong>Contested Matchup:</strong> ${winsAgainstThem} win(s), ${lossesAgainstThem} loss(es). Tactical temp items & turn 1 weapon selection are mandatory.`;
                } else if (defendedAgainstThem > 0 && defendsLostToThem === 0) {
                    historyVerdict = `🛡️ <strong>Defend Proven:</strong> You successfully repelled their attacks ${defendedAgainstThem} time(s). Your defensive stats hold against their build!`;
                } else if (defendsLostToThem > 0) {
                    historyVerdict = `⚠️ <strong>Attacked You:</strong> They defeated you in ${defendsLostToThem} past attacks (${defendedAgainstThem} defended). Retaliate with caution or use Piercing/Tracer ammo.`;
                } else {
                    historyVerdict = `⚔️ <strong>${targetFights.length} Historical Fights Found:</strong> Stalemate / inconclusive past encounters. Use proper weapon and temporary item openers.`;
                }

                // Fair Fight derived from actual combat (only if modifiers.fair_fight was present)
                if (latestFight.modifiers && latestFight.modifiers.fair_fight !== undefined) {
                    if (latestFf >= 2.5) {
                        logStrategyBonus.push(`🔥 <strong>Actual Combat Fair Fight (${latestFf}x):</strong> Historical logs confirm this target yields huge respect (${latestFf}x)! High priority war target.`);
                    } else if (latestFf <= 1.3) {
                        logStrategyBonus.push(`ℹ️ <strong>Low Combat Fair Fight (${latestFf}x):</strong> Past combat logs show low respect yield. Statistically, you heavily overpower this target.`);
                    }
                }

                // Build detailed list of past fights (up to 10 most recent)
                const fightRows = targetFights.slice(0, 10).map((atk, idx) => {
                    const isMeAttacker = (atk.attacker_id == myId);
                    const dateStr = atk.timestamp_started ? new Date(atk.timestamp_started * 1000).toLocaleDateString() : 'Past';
                    const roleBadge = isMeAttacker 
                        ? '<span class="badge" style="background:#cc0000; color:#fff; font-size:9px;">OFFENSE</span>' 
                        : '<span class="badge" style="background:#2196f3; color:#fff; font-size:9px;">DEFEND</span>';
                    
                    let resultBadge = '';
                    if (['Attacked', 'Hospitalized', 'Mugged', 'Arrested'].includes(atk.result)) {
                        resultBadge = isMeAttacker ? '<b style="color:var(--accent-green);">WON</b>' : '<b style="color:var(--accent-red);">LOST</b>';
                    } else if (atk.result === 'Lost') {
                        resultBadge = isMeAttacker ? '<b style="color:var(--accent-red);">LOST</b>' : '<b style="color:var(--accent-green);">DEFENDED</b>';
                    } else {
                        resultBadge = `<b style="color:#aaa;">${escapeHtml(atk.result || 'Stalemate')}</b>`;
                    }

                    const ffVal = atk.modifiers?.fair_fight ? `${atk.modifiers.fair_fight}x FF` : (atk.respect ? `${atk.respect} Resp` : '');

                    return `
                        <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 0; border-bottom:1px solid #3a3a3a; font-size:11px;">
                            <div>
                                ${roleBadge} <span style="color:#ccc; margin-left:4px;">${dateStr}</span> — ${resultBadge} (${atk.result || 'Fight'})
                            </div>
                            <div style="color:#ff5252; font-weight:bold;">
                                ${ffVal}
                            </div>
                        </div>
                    `;
                }).join('');

                logHistoryHtml = `
                    <div style="margin-top:12px; background:#383838; border:1px solid #444444; border-left:4px solid var(--accent-orange); border-radius:0; padding:12px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                            <span style="font-weight:bold; color:#ff5252; font-size:13px;">📜 Past Combat Log History (${targetFights.length} Fights Found)</span>
                            <span class="badge" style="background:#82c91e; color:#000; font-size:10px;">Exact Combat Proof</span>
                        </div>
                        <div style="font-size:12px; color:#ddd; line-height:1.5;">
                            ${historyVerdict}
                        </div>
                        <div style="font-size:11px; color:#d5d5d5; margin:6px 0 8px 0;">
                            Offensive Record: <strong>${winsAgainstThem}W - ${lossesAgainstThem}L</strong> | Defensive Record: <strong>${defendedAgainstThem} Defended - ${defendsLostToThem} Lost</strong>
                        </div>
                        <div style="margin-top:6px; background:#242424; padding:8px; border-radius:0; max-height:180px; overflow-y:auto;">
                            <div style="font-size:10px; text-transform:uppercase; color:#888; margin-bottom:4px; font-weight:bold;">Recent Direct Engagements (Up to 10):</div>
                            ${fightRows}
                        </div>
                    </div>
                `;
            } else {
                logHistoryHtml = `
                    <div style="margin-top:12px; background:#383838; border:1px solid #444444; border-radius:0; padding:10px; font-size:11px; color:#888;">
                        ℹ️ No direct fights against <strong>${escapeHtml(data.name)}</strong> found in your attack archives. Tactical suggestions are calculated using their live profile and official BSP predictor.
                    </div>
                `;
            }

            // Combine historical intelligence into strategyItems
            if (logStrategyBonus.length > 0) {
                strategyItems = [...logStrategyBonus, ...strategyItems];
            }

            out.innerHTML = `
                <div style="background:#383838; padding:14px; border-radius:0; border:1px solid #444444; margin-top:10px;">
                    <div style="font-size:16px; font-weight:bold; color:#fff; display:flex; justify-content:space-between; align-items:center;">
                        <span>${escapeHtml(data.name)} [${escapeHtml(data.player_id)}] — Lvl ${escapeHtml(data.level)}</span>
                        <span style="font-size:12px; color:#aaa;">Rank: ${escapeHtml(data.rank || 'Unknown')}</span>
                    </div>
                    <div style="margin-top:6px; font-size:12px; color:#ccc;">
                        Faction: <b style="color:#ff5252;">${escapeHtml(data.faction?.faction_name || 'None')}</b> [${escapeHtml(data.faction?.position || 'Member')}] | 
                        Company: <b>${escapeHtml(data.job?.company_name || 'None')}</b> [${escapeHtml(data.job?.position || 'None')}] | 
                        Last Action: <b>${escapeHtml(data.last_action?.relative || 'Unknown')}</b>
                    </div>
                    <div style="margin-top:6px; font-size:12px;">
                        Status: <b style="color:${statusColor};">${escapeHtml(data.status?.description || 'Unknown')}</b> | Revivable: ${rev}
                    </div>
                    ${stateAdvice}

                    ${spyHtml}

                    ${logHistoryHtml}

                    <div style="margin-top:12px; border-top:1px solid #444444; padding-top:10px;">
                        <div style="font-weight:bold; color:#ff5252; font-size:13px; margin-bottom:8px;">⚔️ Tactical Combat Strategy to Defeat ${escapeHtml(data.name)}:</div>
                        ${strategyItems.map(item => `<div class="advice-item" style="margin-bottom:8px;">${item}</div>`).join('')}
                    </div>
                </div>
            `;
        } catch (e) {
            console.error('[TornWarAdvisor] Scout failed:', redactKey(e && e.message ? e.message : e));
            out.innerHTML = `<span style="color:var(--accent-red);">Failed to scout enemy target: ${escapeHtml(redactKey(e.message || e))}</span>`;
        }
    }

    function copyDiscordSummary() {
        if (!globalPlayerData) return;
        const d = globalPlayerData;
        const bs = d.strength !== undefined ? d : (d.battlestats || {});
        const total = (bs.strength || 0) + (bs.defense || 0) + (bs.speed || 0) + (bs.dexterity || 0);
        const rev = d.revivable === 1 ? 'OPEN (Needs Fixing!)' : 'OFF (Secured)';
        const text = `**⚔️ Torn War Card: ${d.name} [${d.player_id}] (Lvl ${d.level})**\n` +
                     `• **Total Stats:** ${formatShortNumber(total)} (Str: ${formatShortNumber(bs.strength)} | Def: ${formatShortNumber(bs.defense)} | Spd: ${formatShortNumber(bs.speed)} | Dex: ${formatShortNumber(bs.dexterity)})\n` +
                     `• **Revivable:** ${rev}\n` +
                     `• **Equipped Armor:** ${globalEquipment.filter(e => e.type === 'Armor').length}/5 slots`;
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
            alert('Clipboard access is not available here. Please copy the card manually.');
            return;
        }
        navigator.clipboard.writeText(text)
            .then(() => alert('War Card copied! Paste it straight into Discord.'))
            .catch(err => {
                console.error('[TornWarAdvisor] Clipboard write failed:', err);
                alert('Could not copy the War Card. Please copy it manually.');
            });
    }

    function auditVeteranPrep(d, attacksObj, pastMonthXan, selectedGoal) {
        const container = twaEl('veteranPrepAdvice');
        const pstats = d.personalstats || {};
        const revivable = d.revivable;
        const currentXan = pstats.xantaken || 0;
        const age = Math.max(1, d.age || 1);
        const lifetimePace = (currentXan / age).toFixed(2);
        const company = d.job || {};
        const compName = company.company_name || 'Unemployed';
        const goal = selectedGoal || (twaEl('goalSelector')?.value || 'baldr_dex');

        let html = '';

        // 1. Revive Setting Check
        if (revivable === 1) {
            html += `
                <div class="advice-item warning">
                    <strong>⚠️ Revive Setting is OPEN (revivable: 1):</strong> Veteran Ranked War guides mandate setting Revives to <strong>"Nobody"</strong> in Preferences before war starts! Leaving revives open allows enemy revivers to pull you out of the hospital and farm you for free respect.
                </div>
            `;
        } else {
            html += `
                <div class="advice-item success">
                    <strong>✅ Revive Setting Secured:</strong> Your revives are turned off, preventing enemies from revive-farming you during wars.
                </div>
            `;
        }

        // 2. Recent Month Xanax Pace Calculation
        let xanHtml = '';
        if (pastMonthXan !== null && pastMonthXan !== undefined && pastMonthXan > 0) {
            const xan30Days = Math.max(0, currentXan - pastMonthXan);
            const recentPace = (xan30Days / 30).toFixed(2);
            const isGoodPace = recentPace >= 2.0;

            xanHtml = `
                <div class="advice-item ${isGoodPace ? 'success' : 'warning'}">
                    <strong>Recent 30-Day Xanax Pace:</strong> <strong>${xan30Days} Xanax taken in the last 30 days (~${recentPace}/day)</strong>.<br>
                    <span style="font-size:11px; color:#aaa;">(Lifetime Career: ${formatNumber(currentXan)} Xanax over ${age} days = ~${lifetimePace}/day)</span><br>
                    ${isGoodPace 
                        ? '🔥 <strong>Elite Veteran Training Pace!</strong> You are actively maintaining 2–3 Xanax/day. Keep stacking to <strong>1,000E</strong> right before wars.' 
                        : '⚠️ Your recent training pace is below the veteran benchmark of <strong>2.0+ Xanax/day</strong>. Try to consistently pop 3x Xanax/day to accelerate stat gains.'}
                </div>
            `;
        } else {
            xanHtml = `
                <div class="advice-item ${lifetimePace >= 2.0 ? 'success' : ''}">
                    <strong>Xanax Training Pace:</strong> ${formatNumber(currentXan)} total Xanax taken (~<strong>${lifetimePace}/day</strong> career average). Veteran benchmark is <strong>2–3 Xanax/day</strong> + stacking to <strong>1,000E</strong> before war starts.
                </div>
            `;
        }
        html += xanHtml;

        // 3. War Hit Type Check (Hosp vs Leave vs Mug)
        const attackList = Object.values(attacksObj || {});
        let warMugs = 0;
        attackList.forEach(a => {
            if (a.attacker_id == d.player_id && a.ranked_war === 1 && a.result === 'Mugged') {
                warMugs++;
            }
        });

        if (warMugs > 0) {
            html += `
                <div class="advice-item warning">
                    <strong>War Hit Discipline:</strong> You had <strong>${warMugs} Mug(s)</strong> in recent Ranked War hits. Unless ordered by leadership, avoid mugging in RW—it reduces respect earned. Use <strong>Hospitalize</strong> on active threats and <strong>Leave</strong> on offline/easy targets.
                </div>
            `;
        } else {
            html += `
                <div class="advice-item success">
                    <strong>War Hit Discipline:</strong> Clean war hits (no wasted RW mugs). Keep using <strong>Hosp</strong> for active threats and <strong>Leave</strong> for quick-farming.
                </div>
            `;
        }

        // 4. Veteran Hospital & Medical Protocol Card
        html += `
            <div style="margin-top:14px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:8px;">
                    🏥 Veteran Medical & Hospitalization Protocol (RW Standard)
                </div>
                <div style="font-size:12px; line-height:1.6;">
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Mandatory)</span> 
                        <strong>Blood Bags (20x in Bag):</strong> Carry 10–20 compatible Blood Bags (O-, A+, etc.) for instant 20–30% life replenishment after winning tough fights.
                    </div>
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Efficiency)</span> 
                        <strong>Small First Aid Kits (SFAKs):</strong> Use SFAKs to trim down small remaining hospital timers (10–25m) without wasting high medical cooldown hours.
                    </div>
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-blue); color:#fff; font-size:10px;">B-TIER (Long Stacks)</span> 
                        <strong>Morphine:</strong> Only pop Morphine when your hospital timer exceeds 3+ hours to clear bulk time in one shot.
                    </div>
                    <div>
                        <span class="badge" style="background:#555; color:#fff; font-size:10px;">CRITICAL RULE</span> 
                        <span style="color:#ff8a80;">Never take First Aid Kits if medical cooldown is near 6 hours unless an immediate war push is called by faction leaders.</span>
                    </div>
                </div>
            </div>
        `;

        // 5. Dynamic Veteran Company Specialization Hierarchy based on Selected Build
        let compFocusLabel = '';
        let compSTier = '';
        let compATier = '';
        let compBTier = '';

        if (goal.includes('dex')) {
            compFocusLabel = 'Dexterity Evasion Focus';
            compSTier = `<strong>10* Gents Strip Club:</strong> +25% passive Dexterity, 50e daily energy special • <strong>10* Ladies Strip Club:</strong> +25% passive Defense, 50e daily energy special.`;
            compATier = `<strong>10* Fitness Center:</strong> +3% all gym gains, -50% education time, +20e train special • <strong>10* Sweet Shop / Candle Shop:</strong> Steady energy/cans for daily volume.`;
            compBTier = `<strong>10* Mining Company:</strong> +30% passive Defense (helps patch up Dex rogue defense baseline).`;
        } else if (goal.includes('def')) {
            compFocusLabel = 'Defense Tank Focus';
            compSTier = `<strong>10* Mining Company:</strong> +30% passive Defense, +10% Def gym gains, 50e daily energy special. (The undisputed meta company for Defense tanks).`;
            compATier = `<strong>10* Fitness Center:</strong> +3% all gym gains, -50% education time, +20e train special • <strong>10* Oil Rig:</strong> +30% Strength (synergizes with secondary tank brawling).`;
            compBTier = `<strong>10* Sweet Shop / Candle Shop:</strong> High energy conversion for rapid training volume.`;
        } else if (goal.includes('str')) {
            compFocusLabel = 'Strength Brawler Focus';
            compSTier = `<strong>10* Oil Rig:</strong> +30% passive Strength, +10% Str gym gains, 50e daily energy special. (Peak damage multiplier for Strength one-punch builds).`;
            compATier = `<strong>10* Fitness Center:</strong> +3% all gym gains, -50% education time, +20e train special • <strong>10* Mining Company:</strong> +30% Defense to survive counter-strikes.`;
            compBTier = `<strong>10* Sweet Shop / Candle Shop:</strong> Continuous energy flow for daily heavy gym sets.`;
        } else if (goal.includes('spd')) {
            compFocusLabel = 'Speed Assassin Focus';
            compSTier = `<strong>10* Amusement Park:</strong> +10 Free Energy & +2 Nerve per day, +25% Speed gym gains, or <strong>10* Fitness Center:</strong> +3% all gym gains and +20e train special.`;
            compATier = `<strong>10* Gents Strip Club / Ladies Strip Club:</strong> High daily energy specials (50e) to accelerate Speed training in Total Rebound.`;
            compBTier = `<strong>10* Candle Shop / Sweet Shop:</strong> Steady energy/can supply for rapid gym unlocks.`;
        } else {
            // Pure balanced or auto-balanced
            compFocusLabel = 'Balanced Titan Focus (All-Around Multipliers)';
            compSTier = `<strong>10* Fitness Center:</strong> +3% all gym gains, -50% education time, +20e train special (perfect for 1:1:1:1 training across all 4 stats), or <strong>10* Sweet Shop / Candle Shop</strong> for maximum daily energy volume.`;
            compATier = `<strong>10* Mining Company (+30% Def)</strong> or <strong>10* Gents Strip Club (+25% Dex):</strong> Massive passive stat multipliers to boost overall tankiness in wars.`;
            compBTier = `<strong>10* Oil Rig:</strong> +30% passive Strength for extra punch.`;
        }

        html += `
            <div style="margin-top:12px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:8px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                    <span>🏢 Company Perk Hierarchy for Your Build (Current: ${escapeHtml(compName)})</span>
                    <span style="font-size:11px; color:#aaa;">${compFocusLabel}</span>
                </div>
                <div style="font-size:12px; line-height:1.6;">
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (${compFocusLabel})</span> 
                        ${compSTier}
                    </div>
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (High Synergy)</span> 
                        ${compATier}
                    </div>
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-blue); color:#fff; font-size:10px;">B-TIER (Support)</span> 
                        ${compBTier}
                    </div>
                    <div>
                        <span class="badge" style="background:#555; color:#fff; font-size:10px;">F-TIER (Dead End)</span> 
                        <span style="color:#aaa;">Grocery Store, Flower Shop, Adult Novelties without 10* (Low perk utility for combat stat scaling).</span>
                    </div>
                </div>
            </div>
        `;

        container.innerHTML = html;
    }

    // 1. Special Ammo Audit
    function renderEquipmentAndAmmo(equipment) {
        const gearGrid = twaEl('equippedGearGrid');
        const ammoAlert = twaEl('ammoAlertContainer');

        if (equipment.length === 0) {
            gearGrid.innerHTML = '<div style="color:#888; font-size:12px;">Could not load equipment (API v2 requires Minimal+ key).</div>';
            ammoAlert.innerHTML = '';
            return;
        }

        let ammoWarnings = [];
        let firearmCount = 0;
        let specialAmmoCount = 0;

        equipment.forEach(item => {
            if (isFirearmItem(item)) {
                firearmCount++;
                if (item.ammo) {
                    if (item.ammo.type === 'Standard') {
                        ammoWarnings.push(`Your <strong>${escapeHtml(item.name)}</strong> is loaded with <strong>Standard Ammo</strong>! Switch to <strong>Hollow Point</strong> (damage), <strong>Piercing</strong> (armor penetration), or <strong>Tracer</strong> (accuracy) for Ranked Wars.`);
                    } else if (item.ammo.type && item.ammo.type !== 'None') {
                        specialAmmoCount++;
                    }
                } else {
                    ammoWarnings.push(`Your <strong>${escapeHtml(item.name)}</strong> has no special ammo loaded! Equip special rounds from your inventory.`);
                }
            }
        });

        if (firearmCount === 0) {
            ammoAlert.innerHTML = `
                <div class="alert-banner alert-info">
                    ℹ️ <div><strong>No Firearms Equipped:</strong> No Primary or Secondary firearms equipped to check for special ammunition.</div>
                </div>
            `;
        } else if (ammoWarnings.length > 0) {
            ammoAlert.innerHTML = `
                <div class="alert-banner alert-warning">
                    ⚠️ <div>${ammoWarnings.join('<br>')}</div>
                </div>
            `;
        } else if (specialAmmoCount > 0) {
            ammoAlert.innerHTML = `
                <div class="alert-banner alert-info" style="color:var(--accent-green); border-color:var(--accent-green); background:rgba(130,201,30,0.1);">
                    ✅ <div><strong>Special Ammo Loaded:</strong> Your equipped firearms are loaded with special combat ammunition.</div>
                </div>
            `;
        } else {
            ammoAlert.innerHTML = `
                <div class="alert-banner alert-warning">
                    ⚠️ <div><strong>No Special Ammo Loaded:</strong> Equip special rounds (Piercing, Hollow Point, or Tracer) for Ranked Wars.</div>
                </div>
            `;
        }

        gearGrid.innerHTML = equipment.map(item => {
            const rarityClass = item.rarity ? `rarity-${String(item.rarity).replace(/[^a-z0-9_-]/gi, '').toLowerCase()}` : '';
            let statsText = '';
            if (item.stats) {
                if (item.stats.damage) statsText += `DMG: ${escapeHtml(item.stats.damage)} | ACC: ${escapeHtml(item.stats.accuracy)} `;
                if (item.stats.armor) statsText += `Armor: ${escapeHtml(item.stats.armor)} `;
                if (item.stats.quality) statsText += `| Q: ${escapeHtml(item.stats.quality)}%`;
            }
            const bonuses = (item.bonuses || []).map(b => `${escapeHtml(b.title)} (${escapeHtml(b.value)}%)`).join(', ');
            const ammo = item.ammo ? `Ammo: <b>${escapeHtml(item.ammo.type)}</b> (${escapeHtml(item.ammo.name)})` : '';
            const mods = (item.mods && item.mods.length) ? `Mods: ${item.mods.map(m => escapeHtml(m.name)).join(', ')}` : '';

            return `
                <div class="gear-item ${rarityClass}">
                    <div class="gear-name">${escapeHtml(item.name)} <span style="font-size:10px; color:#888; font-weight:normal;">(${escapeHtml(item.sub_type || item.type)})</span></div>
                    <div class="gear-meta">${statsText}</div>
                    ${ammo || mods ? `<div class="gear-meta">${[ammo, mods].filter(Boolean).join(' • ')}</div>` : ''}
                    ${bonuses ? `<div class="gear-bonus">★ ${bonuses}</div>` : ''}
                </div>
            `;
        }).join('');

        // Special Ammo Tactical Matchup Matrix
        gearGrid.innerHTML += `
            <div style="grid-column: 1 / -1; margin-top:14px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:8px;">
                    🎯 Veteran Special Ammo Matchup Strategy (When to Load What)
                </div>
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:10px; font-size:12px;">
                    <div style="background:#383838; padding:10px; border-radius:0; border-left:3px solid var(--accent-orange);">
                        <strong style="color:#ff5252;">Piercing Ammo</strong><br>
                        <span style="color:#aaa;">Target:</span> High-Defense Tanks & full Assault/Dune sets.<br>
                        <span style="color:#eee;">Effect:</span> Bypasses heavy armor mitigation. Prevents dealing single-digit damage.
                    </div>
                    <div style="background:#383838; padding:10px; border-radius:0; border-left:3px solid var(--accent-red);">
                        <strong style="color:var(--accent-red);">Hollow Point Ammo</strong><br>
                        <span style="color:#aaa;">Target:</span> Low-defense targets / Fast burst farm.<br>
                        <span style="color:#eee;">Effect:</span> Massive +Damage bonus to quickly 1-shot enemies.
                    </div>
                    <div style="background:#383838; padding:10px; border-radius:0; border-left:3px solid var(--accent-blue);">
                        <strong style="color:var(--accent-blue);">Tracer Ammo</strong><br>
                        <span style="color:#aaa;">Target:</span> High Dexterity / Evasion Rogues.<br>
                        <span style="color:#eee;">Effect:</span> Grants high hit accuracy to pierce through dodges.
                    </div>
                    <div style="background:#383838; padding:10px; border-radius:0; border-left:3px solid #777;">
                        <strong style="color:#888;">Standard Ammo</strong><br>
                        <span style="color:#f44336; font-weight:bold;">Ranked War Warning:</span> Zero damage or accuracy bonuses. Never take Standard ammo into an active war!
                    </div>
                </div>
            </div>
        `;
    }

    // 2. Recent Attacks Audit (Chaining & Farm Detection & Fair Fight Analysis)
    function auditRecentAttacks(attacksObj, myPlayerId) {
        const attackList = Object.values(attacksObj || {});
        const recentWarStatusEl = twaEl('recentWarStatus');
        const recentWarRateEl = twaEl('recentWarRateDisplay');
        const adviceContainer = twaEl('recentAttacksAdvice');

        if (attackList.length === 0) {
            recentWarRateEl.innerText = 'No Data';
            recentWarStatusEl.innerText = 'No recent attacks';
            adviceContainer.innerHTML = '<div class="advice-item">No recent attack log data returned from API.</div>';
            return;
        }

        let myAttacksWon = 0;
        let myAttacksLost = 0;
        let incomingDefendsLost = 0;
        let incomingDefendsWon = 0;
        let attackerCounts = {};
        let offensiveFfSum = 0;
        let offensiveFfCount = 0;
        let defensiveFfSum = 0;
        let defensiveFfCount = 0;

        attackList.forEach(atk => {
            const isAttacker = (atk.attacker_id == myPlayerId);
            const isDefender = (atk.defender_id == myPlayerId);
            const ff = parseFloat(atk.modifiers?.fair_fight) || 1.0;

            if (isAttacker) {
                if (['Attacked', 'Mugged', 'Hospitalized', 'Arrested'].includes(atk.result)) {
                    myAttacksWon++;
                    offensiveFfSum += ff;
                    offensiveFfCount++;
                } else if (atk.result === 'Lost') {
                    myAttacksLost++;
                    offensiveFfSum += ff;
                    offensiveFfCount++;
                }
            } else if (isDefender) {
                defensiveFfSum += ff;
                defensiveFfCount++;
                if (atk.result === 'Lost') {
                    incomingDefendsWon++; // Defender (you) won
                } else if (['Attacked', 'Mugged', 'Hospitalized', 'Arrested'].includes(atk.result)) {
                    incomingDefendsLost++;
                    const attacker = atk.attacker_name || 'Unknown';
                    attackerCounts[attacker] = (attackerCounts[attacker] || 0) + 1;
                }
                // Stalemate / Timeout / Escape are not defender losses.
            }
        });

        const totalOffensive = myAttacksWon + myAttacksLost;
        const offensiveWinRate = totalOffensive > 0 ? Math.round((myAttacksWon / totalOffensive) * 100) : 100;
        const avgOffensiveFf = offensiveFfCount > 0 ? (offensiveFfSum / offensiveFfCount).toFixed(2) : '1.00';
        const avgDefensiveFf = defensiveFfCount > 0 ? (defensiveFfSum / defensiveFfCount).toFixed(2) : '1.00';

        // The headline card is labeled "War Hits": count ranked-war hits only
        // (ranked_war is a top-level flag on the attacks selection). The full
        // analysis below still covers every logged attack.
        let warWon = 0;
        let warLost = 0;
        attackList.forEach(atk => {
            if (atk.ranked_war !== 1 || atk.attacker_id != myPlayerId) return;
            if (['Attacked', 'Mugged', 'Hospitalized', 'Arrested'].includes(atk.result)) warWon++;
            else if (atk.result === 'Lost') warLost++;
        });

        if (warWon + warLost > 0) {
            recentWarRateEl.innerText = `${Math.round((warWon / (warWon + warLost)) * 100)}% Win`;
            recentWarStatusEl.innerText = `${warWon}W - ${warLost}L in ranked wars (Avg FF: ${avgOffensiveFf}x)`;
        } else {
            recentWarRateEl.innerText = `${offensiveWinRate}% Win`;
            recentWarStatusEl.innerText = `${myAttacksWon}W - ${myAttacksLost}L (no ranked-war hits in recent log — all attacks shown)`;
        }

        // Check for chaining/farming
        let farmAlerts = [];
        Object.entries(attackerCounts).forEach(([enemy, count]) => {
            if (count >= 3) {
                farmAlerts.push(`<strong>${escapeHtml(enemy)}</strong> attacked and defeated you <strong>${count} times</strong> in recent logs!`);
            }
        });

        // Fair fight evaluation
        let ffAdviceHtml = '';
        const numFf = parseFloat(avgOffensiveFf);
        if (numFf >= 2.5) {
            ffAdviceHtml = `
                <div class="advice-item success">
                    <strong>🔥 Elite Fair Fight Average (${avgOffensiveFf}x):</strong> You are picking high-yield targets! In Torn, <strong>FF ranges from 1.0x to 3.0x</strong> and is based on Battle Stat Score (BSS), not raw totals. An average above <strong>2.5x</strong> means your targets' BSS is roughly 56%+ of yours, extracting near-maximum respect without bullying low-stat players.
                </div>
            `;
        } else if (numFf >= 1.8) {
            ffAdviceHtml = `
                <div class="advice-item">
                    <strong>Solid Fair Fight Average (${avgOffensiveFf}x):</strong> Your offensive target selection yields good respect (1.8x – 2.4x). To maximize faction war score, try pushing closer to <strong>2.7x – 3.0x</strong> on opponents you can safely defeat.
                </div>
            `;
        } else {
            ffAdviceHtml = `
                <div class="advice-item warning">
                    <strong>Low Fair Fight Average (${avgOffensiveFf}x):</strong> You are attacking opponents with much lower stats than you (low FF = minimal respect gained, down to 1.0x floor). Target opponents closer to your stat tier to double or triple your respect output!
                </div>
            `;
        }

        let html = `
            <div class="advice-item">
                <strong>Offensive Performance (Recent 100):</strong> Won <strong>${myAttacksWon}</strong> out of ${totalOffensive} attacks (${offensiveWinRate}%). Average Fair Fight Multiplier: <b style="color:#ff5252; font-size:14px;">${avgOffensiveFf}x</b>.
            </div>
            ${ffAdviceHtml}
            <div class="advice-item">
                <strong>Defensive Pressure & Incoming FF:</strong> Defended <strong>${incomingDefendsWon}</strong> times, Defeated <strong>${incomingDefendsLost}</strong> times. Average incoming enemy FF: <b>${avgDefensiveFf}x</b>.
                <div style="font-size:11px; color:#aaa; margin-top:3px;">(If incoming FF is 2.8x–3.0x, enemies with higher or equal stats are targeting you. If it's under 1.5x, weaker players are beating you via group attacks or weapon debuffs).</div>
            </div>
        `;

        if (farmAlerts.length > 0) {
            html += `
                <div class="advice-item warning">
                    <strong>⚠️ Chaining & Farm Alert Detected:</strong><br>
                    ${farmAlerts.join('<br>')}
                    <div style="margin-top:5px; color:#aaa; font-size:11px;">Enemies chain players with predictable stats or low defense during Ranked Wars. Shoring up your lowest defensive stat will stop these repeat attacks.</div>
                </div>
            `;
        } else {
            html += `
                <div class="advice-item success">
                    <strong>Clean War Record:</strong> No single opponent repeatedly farmed you in the recent logs.
                </div>
            `;
        }

        adviceContainer.innerHTML = html;
    }

    // 3. Merits & Combat Perks Audit (Full Veteran S-Tier & Weapon Matcher)
    function auditMeritsAndPerks(d, equipment, selectedGoal) {
        const container = twaEl('meritsAdvice');
        if (!container) return;

        const goal = selectedGoal || (twaEl('goalSelector')?.value || 'baldr_dex');

        const bs = d.strength !== undefined ? d : (d.battlestats || {});
        const str = bs.strength || 0;
        const def = bs.defense || 0;
        const spd = bs.speed || 0;
        const dex = bs.dexterity || 0;
        const nw = d.networth || {};
        const bank = nw.bank || 0;

        // Cumulative merits cost table for 10 ranks:
        // Rank 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10 => Total 55 merits for 10/10
        const meritsForRank = (r) => (r * (r + 1)) / 2;

        const merits = (d.merits && typeof d.merits === 'object') ? d.merits : {};
        const getMerit = (name) => Number(merits[name] || 0);

        // 1. Audit Core S-Tier Trees directly from d.merits dictionary
        const lifeRank = getMerit('Life Points');
        const critRank = getMerit('Critical Hit Rate');
        const bankRank = getMerit('Bank Interest');
        const eduRank = getMerit('Education Length');

        // 2. Audit Passive Stats directly from d.merits
        // Brawn = Strength, Protection = Defense, Sharpness = Speed, Evasion = Dexterity
        const passiveStr = getMerit('Brawn');
        const passiveDef = getMerit('Protection');
        const passiveSpd = getMerit('Sharpness');
        const passiveDex = getMerit('Evasion');

        // 3. Audit Weapon Masteries directly from d.merits
        const rifleMastery = getMerit('Rifle Mastery');
        const smgMastery = getMerit('SMG Mastery');
        const shotgunMastery = getMerit('Shotgun Mastery');
        const pistolMastery = getMerit('Pistol Mastery');
        const heavyMastery = getMerit('Heavy Artillery Mastery');
        const machineGunMastery = getMerit('Machine Gun Mastery');
        const clubbedMastery = getMerit('Club Mastery') || getMerit('Clubbed Mastery');
        const slashingMastery = getMerit('Slashing Mastery');
        const piercingMastery = getMerit('Piercing Mastery');
        const mechanicalMastery = getMerit('Mechanical Mastery');
        const tempMastery = getMerit('Temporary Mastery') || getMerit('Temporary Weapon Mastery');

        // 4. Audit Wasteful / Non-Combat Trees (Brawn is NOT wasteful! It is combat Strength)
        const awarenessRank = getMerit('Awareness');
        const mugRank = getMerit('Mugging');
        const stealthRank = getMerit('Stealth');
        const masterThiefRank = getMerit('Master Thief');

        // Calculate refundable merits from wasteful trees
        let wastedMeritsTotal = 0;
        let wastedItemsList = [];
        if (awarenessRank > 0) {
            const m = meritsForRank(awarenessRank);
            wastedMeritsTotal += m;
            wastedItemsList.push(`Awareness (${awarenessRank}/10 = ${m} merits)`);
        }
        if (mugRank > 0) {
            const m = meritsForRank(mugRank);
            wastedMeritsTotal += m;
            wastedItemsList.push(`Mug Amount (${mugRank}/10 = ${m} merits)`);
        }
        if (stealthRank > 0) {
            const m = meritsForRank(stealthRank);
            wastedMeritsTotal += m;
            wastedItemsList.push(`Stealth (${stealthRank}/10 = ${m} merits)`);
        }
        if (masterThiefRank > 0) {
            const m = meritsForRank(masterThiefRank);
            wastedMeritsTotal += m;
            wastedItemsList.push(`Master Thief (${masterThiefRank}/10 = ${m} merits)`);
        }

        // Weapon Matching Audit against equipped loadout
        const equippedWeapons = (equipment || []).filter(e => e.type === 'Weapon' && e.sub_type !== 'Temporary');
        let weaponAuditHtml = '';

        if (equippedWeapons.length > 0) {
            let weaponMatches = [];
            let weaponWarnings = [];

            equippedWeapons.forEach(w => {
                const wSub = (w.sub_type || '').toLowerCase();
                const wName = w.name;
                let activeRank = 0;
                let masteryName = '';

                if (wSub.includes('rifle') || wName.includes('Armalite') || wName.includes('Enfield')) {
                    masteryName = 'Rifle Mastery';
                    activeRank = rifleMastery;
                } else if (wSub.includes('smg')) {
                    masteryName = 'SMG Mastery';
                    activeRank = smgMastery;
                } else if (wSub.includes('shotgun')) {
                    masteryName = 'Shotgun Mastery';
                    activeRank = shotgunMastery;
                } else if (wSub.includes('pistol')) {
                    masteryName = 'Pistol Mastery';
                    activeRank = pistolMastery;
                } else if (wSub.includes('heavy') || wSub.includes('artillery')) {
                    masteryName = 'Heavy Artillery';
                    activeRank = heavyMastery;
                } else if (wSub.includes('machine gun')) {
                    masteryName = 'Machine Gun Mastery';
                    activeRank = machineGunMastery;
                } else if (wSub.includes('club') || wName.includes('Baseball') || wName.includes('Hammer')) {
                    masteryName = 'Clubbed Mastery';
                    activeRank = clubbedMastery;
                } else if (wSub.includes('slash') || wName.includes('Macana') || wName.includes('Katana') || wName.includes('Kama')) {
                    masteryName = 'Slashing Mastery';
                    activeRank = slashingMastery;
                } else if (wSub.includes('pierce') || wName.includes('Dagger') || wName.includes('Spear')) {
                    masteryName = 'Piercing Mastery';
                    activeRank = piercingMastery;
                }

                if (masteryName) {
                    if (activeRank >= 10) {
                        weaponMatches.push(`<strong>${escapeHtml(wName)} (${masteryName}):</strong> Fully backed by <strong>10/10 (+10% DMG, +10% ACC)</strong>!`);
                    } else if (activeRank > 0) {
                        weaponWarnings.push(`<strong>${escapeHtml(wName)} (${masteryName}):</strong> Currently only at <strong>${activeRank}/10</strong> (+${activeRank}% DMG/ACC). Push to 10/10 for max Ranked War lethality.`);
                    } else {
                        weaponWarnings.push(`⚠️ <strong>${escapeHtml(wName)} (${masteryName}):</strong> <strong>0/10 invested!</strong> You are wielding this weapon without any mastery damage/accuracy bonus!`);
                    }
                }
            });

            weaponAuditHtml = `
                <div class="advice-item ${weaponWarnings.length === 0 ? 'success' : 'warning'}">
                    <strong>🎯 Equipped Weapon Mastery Match:</strong><br>
                    ${weaponMatches.map(m => `<div>✅ ${m}</div>`).join('')}
                    ${weaponWarnings.map(w => `<div>${w}</div>`).join('')}
                </div>
            `;
        }

        // Bank investment advice
        let bankAdviceHtml = '';
        if (bankRank >= 10) {
            bankAdviceHtml = `<div class="advice-item success"><strong>✅ Bank Investment (10/10):</strong> Maxed! Compounding your $2B bank investment at Torn's peak passive yield.</div>`;
        } else {
            const missing = 55 - meritsForRank(bankRank);
            bankAdviceHtml = `
                <div class="advice-item warning">
                    <strong>⚠️ Bank Investment (${bankRank}/10):</strong> Bank merits give the highest guaranteed passive income ROI in Torn. ${missing} merits needed to max 10/10 (generates +$50M–$80M extra profit per 3-month cycle on $2B).
                </div>
            `;
        }

        // Life and Crit advice
        let lifeAdviceHtml = `
            <div class="advice-item ${lifeRank >= 10 ? 'success' : 'warning'}">
                <strong>❤️ Max Life Merits (${lifeRank}/10):</strong> ${lifeRank > 0 ? `+${lifeRank * 5}% Maximum Life` : '0/10 invested'}. 
                ${lifeRank < 10 
                    ? `⚠️ You are missing <strong>${55 - meritsForRank(lifeRank)} merits</strong> to max Life. In Ranked Wars, this is the difference between surviving a primary headshot or getting 1-shot into the hospital!` 
                    : 'Maxed at +50% Life! Elite Ranked War survivability.'}
            </div>
        `;

        let critAdviceHtml = `
            <div class="advice-item ${critRank >= 10 ? 'success' : 'warning'}">
                <strong>💥 Critical Hit Rate (${critRank}/10):</strong> ${critRank > 0 ? `+${(critRank * 0.5).toFixed(1)}% Critical Hit Rate` : '0/10 invested'}. 
                ${critRank < 10 
                    ? `Critical hits ignore a percentage of enemy armor mitigation (+0.5% per rank, up to +5.0% at 10/10). Essential for Ranked Wars against high-defense targets.` 
                    : 'Maxed at +5.0% Crit! Provides steady armor-piercing damage.'}
            </div>
        `;

        // Stat Passives Audit (Comparing with player stats & selected build)
        const effectiveDexBonus = (dex * (passiveDex * 0.03));
        const effectiveSpdBonus = (spd * (passiveSpd * 0.03));
        const effectiveDefBonus = (def * (passiveDef * 0.03));
        const effectiveStrBonus = (str * (passiveStr * 0.03));

        let passiveTip = '';
        if (goal.includes('dex')) {
            passiveTip = `For your Dexterity Whore build, maxing <strong>Passive Dexterity (10/10)</strong> and <strong>Passive Speed</strong> yields massive evasion and turn control in wars!`;
        } else if (goal.includes('def')) {
            passiveTip = `For your Defense Tank build, maxing <strong>Passive Defense (10/10)</strong> and <strong>Passive Strength</strong> maximizes damage reduction and counter-punches!`;
        } else if (goal.includes('str')) {
            passiveTip = `For your Strength Whore build, maxing <strong>Passive Strength (10/10)</strong> ensures devastating one-shot KO power in wars!`;
        } else if (goal.includes('spd')) {
            passiveTip = `For your Speed Whore build, maxing <strong>Passive Speed (10/10)</strong> guarantees 100% hit rate and uncounterable stealth hits!`;
        } else {
            passiveTip = `For your Balanced Titan build, distribute merits evenly across combat passives or focus on your highest stat pool for maximum effective combat multipliers.`;
        }

        let statPassiveHtml = `
            <div class="advice-item">
                <strong>📈 Combat Stat Passive Trees (+3% per rank):</strong><br>
                • <strong>Evasion / Dexterity (${passiveDex}/10):</strong> +${passiveDex * 3}% passive Dex (${passiveDex > 0 ? `+${formatShortNumber(effectiveDexBonus)} stats in combat` : '0 invested'}).<br>
                • <strong>Speed (${passiveSpd}/10):</strong> +${passiveSpd * 3}% passive Spd (${passiveSpd > 0 ? `+${formatShortNumber(effectiveSpdBonus)} stats in combat` : '0 invested'}).<br>
                • <strong>Defense (${passiveDef}/10):</strong> +${passiveDef * 3}% passive Def (${passiveDef > 0 ? `+${formatShortNumber(effectiveDefBonus)} stats in combat` : '0 invested'}).<br>
                • <strong>Strength (${passiveStr}/10):</strong> +${passiveStr * 3}% passive Str (${passiveStr > 0 ? `+${formatShortNumber(effectiveStrBonus)} stats in combat` : '0 invested'}).<br>
                <span style="font-size:11px; color:#aaa;">*Tip: ${passiveTip}</span>
            </div>
        `;

        // Refundable merits alert box
        let refundHtml = '';
        if (wastedMeritsTotal > 0) {
            refundHtml = `
                <div class="advice-item warning" style="border: 1px solid var(--accent-red); background: rgba(244, 67, 54, 0.12);">
                    <strong>🔄 Merit Reset Recommended: ${wastedMeritsTotal} Merits Trapped in Low-Impact Trees!</strong><br>
                    You have invested points in non-combat trees: <em>${wastedItemsList.join(', ')}</em>.<br>
                    👉 <strong>Action:</strong> Use a Merit Reset (in your Preferences/Points menu). You can immediately redirect these <strong>${wastedMeritsTotal} merits</strong> to max <strong>Life (10/10)</strong>, <strong>Critical Hit (10/10)</strong>, or your <strong>Primary Weapon Mastery</strong>!
                </div>
            `;
        }

        // Render everything with S-Tier checklist
        container.innerHTML = `
            ${refundHtml}
            ${weaponAuditHtml}
            ${lifeAdviceHtml}
            ${critAdviceHtml}
            ${bankAdviceHtml}
            ${statPassiveHtml}

            <!-- Veteran Merit Priority Tier List -->
            <div style="margin-top:14px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:8px;">
                    🏆 Veteran Combat Merit Priority Hierarchy (S-Tier to F-Tier)
                </div>
                <div style="font-size:12px; line-height:1.6;">
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Mandatory)</span> 
                        <strong>Life (10/10)</strong> • <strong>Bank Investment (10/10)</strong> • <strong>Critical Hit (10/10)</strong> • <strong>Equipped Primary Weapon Mastery (10/10)</strong>
                    </div>
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (High Impact)</span> 
                        <strong>Education Length (10/10)</strong> • <strong>Primary Stat Passive (10/10 on highest stat)</strong> • <strong>Secondary Weapon Mastery</strong>
                    </div>
                    <div style="margin-bottom:6px;">
                        <span class="badge" style="background:var(--accent-blue); color:#fff; font-size:10px;">B-TIER (Situational)</span> 
                        <strong>Temporary Weapon Mastery (for Flash/Smoke)</strong> • <strong>Addiction Mitigation</strong> • <strong>Nerve Bar (for faction OC/chains)</strong>
                    </div>
                    <div>
                        <span class="badge" style="background:#555; color:#fff; font-size:10px;">F-TIER (Reset Targets)</span> 
                        <span style="color:#aaa;">Awareness, Mugging Amount, Master Thief, Stealth (Pull these for combat resets!)</span>
                    </div>
                </div>
            </div>
        `;
    }

    // 4. Armor & Weapon Advice (Dynamically reactive to Selected Goal / Archetype!)
    function renderGearAdvice(equipment, d, selectedGoal) {
        if (!d) return;
        equipment = equipment || [];
        const goal = selectedGoal || (twaEl('goalSelector')?.value || 'hank_dex');
        const armorPieces = equipment.filter(e => e.type === 'Armor');
        let armorAdviceHtml = '';

        if (armorPieces.length < 5) {
            armorAdviceHtml += `
                <div class="advice-item warning">
                    <strong>Missing Armor Slots (${armorPieces.length}/5):</strong> You have empty armor slots! Cover all 5 slots (Helmet, Body, Pants, Gloves, Boots) so enemies don't land unmitigated hits on naked body parts.
                </div>
            `;
        }

        const sortedArmor = [...armorPieces].sort((a, b) => (a.stats?.armor || 0) - (b.stats?.armor || 0));

        // Archetype profile rules
        let archetypeTitle = '💨 Dexterity Rogue (Evasion Whore)';
        let helmetAdvice = '';
        let armorMetaAdvice = '';
        let weaponMetaAdvice = '';
        let tempMetaAdvice = '';
        let ammoMetaAdvice = '';

        if (goal === 'hank_def' || goal === 'baldr_def') {
            archetypeTitle = '🛡️ Defense Tank (Mr. Isoyama / Def Primary)';
            helmetAdvice = `
                <div class="advice-item success">
                    <strong>Helmet Strategy for Defense Tanks:</strong> You do <strong>NOT</strong> need a Riot Helmet! Pepper Spray debuffs Dexterity (which is your dump stat anyway). Wear a high base armor <strong>Assault Helmet (47+ armor)</strong> or endgame <strong>Dune Helmet</strong> for raw mitigation.
                </div>
            `;
            armorMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Tank God)</span> 
                    <strong>Vanguard Armor:</strong> Life Regeneration pairs insanely well with low incoming damage • <strong>Dune Armor:</strong> Peak base armor.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Ranked War Standard)</span> 
                    <strong>Full Assault Armor (45+ Armor)</strong> with <em>Impenetrable</em> (bullets) and <em>Impregnable</em> (melee). Absorbs chip damage down to 0–50 HP.
                </div>
            `;
            weaponMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Tank Finishers)</span> 
                    <strong>Execute:</strong> Because tanks fight long duels, Execute ends wounded enemies without risking late surprises • <strong>Bloodlust / Life Steal:</strong> Recovers 20–30% HP per hit while enemy deals double-digit damage.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Armor Bypass)</span> 
                    <strong>Penetrate:</strong> Defense tanks often dump Strength, so Penetrate ensures you don't hit enemy armor for zero damage.
                </div>
            `;
            tempMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-blue); color:#fff; font-size:10px;">MANDATORY TANK TEMP</span> 
                    <strong>Smoke Grenade (-67% Enemy Speed) / Serotonin (+300% Defense, +25% Life):</strong> Crushes enemy Speed so they cannot land critical hits on you, or massive defense boost.
                </div>
            `;
            ammoMetaAdvice = `
                <strong style="color:#ff5252;">Piercing Ammo:</strong> Tanks must run Piercing rounds on primary weapons to compensate for dumped Strength.
            `;
        } else if (goal === 'hank_str' || goal === 'baldr_str') {
            archetypeTitle = '🏋️ Strength One-Puncher (Gym 3000 / Str Whore)';
            helmetAdvice = `
                <div class="advice-item">
                    <strong>Helmet Strategy for Strength Whore:</strong> Focus on max damage mitigation with <strong>Assault</strong> or <strong>Marauder Helmet</strong>. You will trade blows while lining up your knockout shot.
                </div>
            `;
            armorMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Heavy Brawler)</span> 
                    <strong>Marauder Armor:</strong> Heavy mitigation and melee synergy • <strong>Dune Armor:</strong> Maximum survival.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Standard Brawler)</span> 
                    <strong>Assault Armor (45+ Armor):</strong> Solid all-round defense with <em>Impenetrable</em> to absorb incoming fire.
                </div>
            `;
            weaponMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Knockout Weapons)</span> 
                    <strong>Powerful (+XX% Damage) Armalite:</strong> One burst can 1-shot enemies • <strong>Wither / Irradiate:</strong> Shreds enemy stats on first contact.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Heavy Melee)</span> 
                    <strong>Macana / Diamond Bladed Knife:</strong> High damage melee finishers.
                </div>
            `;
            tempMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">MANDATORY ACCURACY TEMP</span> 
                    <strong>Flash Grenade (-80% Enemy Speed) or Smoke Grenade (-67% Enemy Speed):</strong> Since you dump Speed, throwing Flash or Smoke on Turn 1 reduces their Speed to 1/5th or 1/3rd, allowing your heavy hits to connect!
                </div>
            `;
            ammoMetaAdvice = `
                <strong style="color:var(--accent-blue);">Tracer Ammo (MANDATORY):</strong> Essential to compensate for dumped Speed and guarantee your devastating hits land.
            `;
        } else if (goal === 'hank_spd' || goal === 'baldr_spd') {
            archetypeTitle = '⚡ Speed Demon (Total Rebound / Spd Whore)';
            helmetAdvice = `
                <div class="advice-item">
                    <strong>Helmet Strategy for Speed Assassin:</strong> Pair <strong>Combat</strong> or <strong>Vanguard Helmet</strong>. You rely on 100% accuracy and stealth to dismantle opponents before they react.
                </div>
            `;
            armorMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Assassin Set)</span> 
                    <strong>Vanguard Armor:</strong> Light, agile, and offers life recovery.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Agile Standard)</span> 
                    <strong>Combat / Assault Armor (43+ Armor):</strong> Keeps incoming bullet damage mitigated during stealth runs.
                </div>
            `;
            weaponMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Crit & Bleed Synergy)</span> 
                    <strong>Deadeye (+Crit Damage):</strong> Speed demons have 100% hit rates; stacking Deadeye + 10/10 Crit merits bypasses low base Strength!
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Multi-Hit & Fast SMG)</span> 
                    <strong>BT MP9 / Enfield with Expose:</strong> Ensures 30–50% crit rate throughout the duel.
                </div>
            `;
            tempMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">MANDATORY SHUTDOWN TEMP</span> 
                    <strong>Pepper Spray (-80% Enemy Dex) or Tear Gas (-67% Enemy Dex):</strong> Completely strips away enemy Dexterity, ensuring high-accuracy stealth kills.
                </div>
            `;
            ammoMetaAdvice = `
                <strong style="color:var(--accent-red);">Hollow Point & Incendiary Ammo:</strong> Fixes dumped Strength by adding flat damage multipliers and fire burn.
            `;
        } else if (goal === 'pure_balanced') {
            archetypeTitle = '🛡️ Pure Balanced Titan (1:1:1:1 Equalizer — Zero Liabilities)';
            helmetAdvice = `
                <div class="advice-item success">
                    <strong>Helmet Strategy for Balanced Builds:</strong> Since you have both solid Defense and Dexterity, wear an <strong>Assault Helmet (47+ armor)</strong> or <strong>Dune Helmet</strong> for maximum mitigation, or a <strong>Tactical Riot Helmet</strong> if facing heavy Pepper Spray in Ranked Wars.
                </div>
            `;
            armorMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Balanced Titan)</span> 
                    <strong>Dune Armor / Vanguard Armor:</strong> High all-around mitigation and regeneration make a 1:1:1:1 build nearly impossible to counter.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (War Standard)</span> 
                    <strong>Assault Armor (45+ Armor)</strong> with <em>Impenetrable</em> and <em>Impregnable</em>.
                </div>
            `;
            weaponMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Versatile Combat)</span> 
                    <strong>Execute Armalite / Powerful Enfield:</strong> You don't have dumped stats, so standard high-damage and Execute primary weapons excel.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Stat Drain)</span> 
                    <strong>Wither / Irradiate / Plunder:</strong> Capitalize on balanced endurance by decaying the enemy's specialist stat.
                </div>
            `;
            tempMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">BALANCED TEMP STRATEGY</span> 
                    <strong>Flash Grenade (-80% Spd) / Smoke (-67% Spd) / Pepper Spray (-80% Dex):</strong> Throw Flash/Smoke against fast opponents or Pepper Spray against high-dexterity rogues to tilt the duel instantly in your favor.
                </div>
            `;
            ammoMetaAdvice = `
                <strong style="color:var(--accent-green);">Special Ammo Versatility:</strong> Use <strong>Piercing</strong> against tanks or <strong>Hollow Point</strong> against rogues; your balanced stats allow full ammo flexibility!
            `;
        } else {
            // Default: Dex Whore (baldr_dex, hank_dex, or auto-selected Dex)
            archetypeTitle = '💨 Dexterity Rogue (The Elites / Dex Whore)';
            helmetAdvice = `
                <div class="advice-item success">
                    <strong>Tactical Riot Helmet (MANDATORY for Dex):</strong> Grants 100% immunity to <em>Pepper Spray (-80% Dex)</em> and <em>Tear Gas</em>. A single Pepper Spray ruins an evasion build without this helmet!
                </div>
            `;
            armorMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Evasion Armor)</span> 
                    <strong>Dune Armor:</strong> Peak base armor • <strong>Vanguard Armor:</strong> Life recovery for close duels.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Ranked War Standard)</span> 
                    <strong>Assault Armor (45+ Armor) with Impenetrable:</strong> Bullet reduction is your safety net for the 5–10% of enemy shots that sneak past your dodge.
                </div>
            `;
            weaponMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Burst Lethality)</span> 
                    <strong>Powerful Armalite / Enfield:</strong> Massive clip size and raw +damage to blow enemies away before lucky hits land • <strong>Deadeye:</strong> Lethal crit bursts.
                </div>
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (Secondary Openers)</span> 
                    <strong>Expose Secondary:</strong> Raises crit chance before swapping to melee.
                </div>
            `;
            tempMetaAdvice = `
                <div style="margin-bottom:6px;">
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">MANDATORY EVASION TEMPS</span> 
                    <strong>Flash Grenade (-80% Enemy Speed) or Smoke Grenade (-67% Enemy Speed):</strong> Keeps your evasion advantage intact against fast opponents by gutting their speed.
                </div>
            `;
            ammoMetaAdvice = `
                <strong style="color:var(--accent-red);">Hollow Point Ammo:</strong> Turns high-accuracy hits into lethal burst damage.
            `;
        }

        const bs = d.strength !== undefined ? d : (d.battlestats || {});
        const isDexBuild = (goal === 'hank_dex' || goal === 'baldr_dex' || (goal === 'baldr_ratio' && (bs.dexterity || 0) >= Math.max(bs.strength || 0, bs.defense || 0)));

        // When evaluating weakest piece to upgrade, exclude Tactical Riot Helmet on Dex builds!
        const nonRiotPieces = armorPieces.filter(a => !(isDexBuild && a.name.includes('Riot Helmet')));
        const weakest = [...nonRiotPieces].sort((a, b) => (a.stats?.armor || 0) - (b.stats?.armor || 0))[0];

        if (weakest) {
            const wArmor = weakest.stats?.armor || 0;
            if (weakest.name.includes('Assault')) {
                armorAdviceHtml += `
                    <div class="advice-item">
                        <strong>Solid Mid-High Tier Set:</strong> Your Assault pieces (${wArmor}+ armor) are solid. Next step over time is higher tier sets like <strong>Dune, Vanguard, or Marauder</strong>.
                    </div>
                `;
            } else {
                armorAdviceHtml += `
                    <div class="advice-item">
                        <strong>Immediate Upgrade Target:</strong> Replace <strong>${escapeHtml(weakest.name)} (${escapeHtml(wArmor)} armor)</strong> with an <strong>Assault piece (45+ armor)</strong> with <em>Impenetrable</em> or <em>Impregnable</em>.
                    </div>
                `;
            }
        }

        // Add dynamically tailored archetype card
        armorAdviceHtml += `
            ${helmetAdvice}
            <div style="margin-top:14px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:8px; display:flex; justify-content:space-between;">
                    <span>🛡️ Ranked War Armor Meta for: ${archetypeTitle}</span>
                    <span style="font-size:11px; color:#aaa;">Tailored Strategy</span>
                </div>
                <div style="font-size:12px; line-height:1.6;">
                    ${armorMetaAdvice}
                    <div>
                        <span class="badge" style="background:#555; color:#fff; font-size:10px;">F-TIER (Scrap)</span> 
                        <span style="color:#aaa;">Heavy Armor, Liquid Body Armor, Flexible Body Armor, Motorcycle Helmet.</span>
                    </div>
                </div>
            </div>
        `;
        twaEl('defenseAdvice').innerHTML = armorAdviceHtml;

        // Weapons Audit & RW Bonus Hierarchy
        const wepExpRaw = d.weaponexp || [];
        const wepExp = Array.isArray(wepExpRaw) ? wepExpRaw : Object.values(wepExpRaw);
        const mastered = wepExp.filter(w => Number(w && w.exp) >= 90).map(w => escapeHtml(w.name));
        const equippedWeapons = equipment.filter(e => e.type === 'Weapon' && e.sub_type !== 'Temporary');

        let wepHtml = `
            <div class="advice-item">
                <strong>Mastered Weapons (90%+ Exp):</strong> ${mastered.length > 0 ? mastered.join(', ') : 'None yet.'}
            </div>
        `;

        if (equippedWeapons.length > 0) {
            const wNames = equippedWeapons.map(w => {
                const bonuses = (w.bonuses || []).map(b => `${escapeHtml(b.title)} ${escapeHtml(b.value)}%`).join(', ');
                return `<strong>${escapeHtml(w.name)}</strong> (${escapeHtml(w.sub_type || 'Weapon')}${bonuses ? ` — ★ ${bonuses}` : ''})`;
            }).join('<br>');
            wepHtml += `
                <div class="advice-item">
                    <strong>Equipped Arsenal:</strong><br>${wNames}
                </div>
            `;
        }

        // Tailored Weapon, Temp, and Ammo card
        wepHtml += `
            <div style="margin-top:14px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:8px;">
                    ⚔️ Ranked War Weapon & Cache Bonus Meta for: ${archetypeTitle}
                </div>
                <div style="font-size:12px; line-height:1.6;">
                    ${weaponMetaAdvice}
                    <div style="margin-top:4px;">
                        <span class="badge" style="background:#555; color:#fff; font-size:10px;">F-TIER</span> 
                        <span style="color:#aaa;">Slow on low-accuracy guns, Conserve, Disarm.</span>
                    </div>
                </div>
            </div>

            <!-- Tailored Turn 1 Temporary Weapon Protocol -->
            <div style="margin-top:12px; background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:8px;">
                    💣 "Turn 1" Temporary Item Protocol for ${archetypeTitle}
                </div>
                <div style="font-size:12px; line-height:1.6;">
                    ${tempMetaAdvice}
                    <div style="margin-top:6px; font-size:12px;">
                        <strong>Optimal Ammo for this Build:</strong> ${ammoMetaAdvice}
                    </div>
                </div>
            </div>
        `;
        twaEl('weaponAdvice').innerHTML = wepHtml;

        // Dynamic Weapon Mods Recommendation Engine
        renderWeaponModAdvice(equippedWeapons, d, goal, archetypeTitle);
    }

    // Dynamic Weapon Mods Advisor based on Playstyle Archetype & Equipped Mods
    // ===========================================================================

    function renderWeaponModAdvice(equippedWeapons, d, goal, archetypeTitle) {
        const modContainer = twaEl('weaponModAdvice');
        if (!modContainer) return;

        // Tier lists come from the shared MOD_TIER_PLANS source so this panel
        // can never drift from the native embed or the shop verdict. `.desc`
        // is the long copy used here; `.note` is the short embed copy.
        const plan = getArchetypeModPlan(goal);
        const archetypeBadge = plan.title;
        const tacticalSynergy = plan.synergy;
        const sTierMods = plan.sTier;
        const aTierMods = plan.aTier;
        const bTierMods = plan.bTier;
        const avoidMods = plan.avoid;

        // Audit Equipped Weapons for currently installed mods
        let equippedModsHtml = '';
        const firearms = equippedWeapons.filter(isFirearmItem);

        if (firearms.length === 0) {
            equippedModsHtml = `
                <div class="advice-item">
                    <em>No Primary or Secondary firearms detected in equipped gear. Equip an Armalite, Enfield, or secondary firearm to review weapon mods.</em>
                </div>
            `;
        } else {
            const firearmCards = firearms.map(wep => {
                const wepName = escapeHtml(wep.name || 'Firearm');
                const wepType = escapeHtml(wep.sub_type || 'Weapon');
                const installedMods = wep.mods || [];

                let modItemsHtml = '';
                if (installedMods.length === 0) {
                    modItemsHtml = `
                        <div style="color:#ff5252; font-size:12px; margin-top:4px;">
                            ⚠️ <strong>Zero Weapon Mods Attached!</strong> This weapon has empty mod slots. Purchase mods from Duke via Mission Credits or the Item Market to drastically boost Accuracy, Ammo Capacity, or Stealth.
                        </div>
                    `;
                } else {
                    const modPills = installedMods.map(m => {
                        const mName = escapeHtml(m.name || 'Mod');
                        // Check if installed mod is in S-Tier or Avoid list
                        const isSTier = sTierMods.some(s => mName.toLowerCase().includes(s.name.split(' ')[0].toLowerCase()));
                        const isAvoid = avoidMods.some(a => mName.toLowerCase().includes(a.name.split(' ')[0].toLowerCase()));
                        let badgeColor = 'background:#242424; color:#eee; border:1px solid #444;';
                        // Dark translucent fill -> light (on-palette green) text.
                        // The old red-on-green combo read as an error state on an
                        // S-tier mod and broke the light-fill/black-text rule.
                        if (isSTier) badgeColor = 'background:rgba(130, 201, 30, 0.18); color:#82c91e; border:1px solid #82c91e; font-weight:bold;';
                        if (isAvoid) badgeColor = 'background:rgba(244,67,54,0.2); color:var(--accent-red); border:1px solid var(--accent-red);';

                        return `<span class="badge" style="${badgeColor} font-size:11px; padding:3px 8px; margin:2px 4px 2px 0;">🔧 ${mName}</span>`;
                    }).join(' ');

                    modItemsHtml = `
                        <div style="margin-top:5px; display:flex; flex-wrap:wrap; align-items:center;">
                            ${modPills}
                        </div>
                    `;
                }

                return `
                    <div style="background:#383838; border:1px solid #444444; border-radius:0; padding:10px; margin-bottom:8px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                            <span style="font-weight:bold; color:#fff; font-size:13px;">🔫 ${wepName} <span style="font-size:11px; color:#888; font-weight:normal;">(${wepType})</span></span>
                            <span style="font-size:11px; color:#aaa;">Mods Installed: <strong>${installedMods.length}</strong></span>
                        </div>
                        ${modItemsHtml}
                    </div>
                `;
            }).join('');

            equippedModsHtml = firearmCards;
        }

        // Render full Weapon Mod Advisor card
        modContainer.innerHTML = `
            <!-- Currently Equipped Mods Audit -->
            <div style="margin-bottom:14px;">
                <div style="font-size:12px; font-weight:bold; color:#aaa; margin-bottom:6px; text-transform:uppercase; letter-spacing:0.5px;">
                    Equipped Firearm Mod Status
                </div>
                ${equippedModsHtml}
            </div>

            <!-- Dynamic Archetype Playstyle Synergy Banner -->
            <div style="background: linear-gradient(135deg, rgba(130, 201, 30,0.12), rgba(0,0,0,0.4)); border: 1px solid var(--accent-orange); border-radius:0; padding: 12px; margin-bottom: 14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div style="font-weight:bold; color:#ff5252; font-size:13px;">
                        🎯 Tactical Mod Synergy for: <span>${archetypeBadge}</span>
                    </div>
                    <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">Reactive to Goal Selection</span>
                </div>
                <div style="font-size:12px; color:#ddd; margin-top:6px; line-height:1.5;">
                    ${tacticalSynergy}
                </div>
            </div>

            <!-- Tiered Mod Recommendations Table -->
            <div style="background:#383838; border:1px solid #444444; border-radius:0; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:#ff5252; margin-bottom:10px;">
                    🏆 Recommended Weapon Mods Hierarchy for Your Build
                </div>
                <div style="font-size:12px; line-height:1.6;">
                    <!-- S-Tier -->
                    <div style="margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid #444444;">
                        <div style="margin-bottom:4px;">
                            <span class="badge" style="background:var(--accent-orange); color:#000; font-size:10px;">S-TIER (Core Essentials)</span>
                        </div>
                        ${sTierMods.map(m => `
                            <div style="margin-left:4px; margin-top:3px;">
                                <strong style="color:#fff;">• ${escapeHtml(m.name)}</strong> <span style="color:#888; font-size:11px;">[${escapeHtml(m.slot)}]</span>: <span style="color:#ccc;">${escapeHtml(m.desc)}</span>
                            </div>
                        `).join('')}
                    </div>

                    <!-- A-Tier -->
                    <div style="margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid #444444;">
                        <div style="margin-bottom:4px;">
                            <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">A-TIER (High Synergy)</span>
                        </div>
                        ${aTierMods.map(m => `
                            <div style="margin-left:4px; margin-top:3px;">
                                <strong style="color:#fff;">• ${escapeHtml(m.name)}</strong> <span style="color:#888; font-size:11px;">[${escapeHtml(m.slot)}]</span>: <span style="color:#ccc;">${escapeHtml(m.desc)}</span>
                            </div>
                        `).join('')}
                    </div>

                    <!-- B-Tier -->
                    ${bTierMods.length > 0 ? `
                        <div style="margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid #444444;">
                            <div style="margin-bottom:4px;">
                                <span class="badge" style="background:var(--accent-blue); color:#fff; font-size:10px;">B-TIER (Situational)</span>
                            </div>
                            ${bTierMods.map(m => `
                                <div style="margin-left:4px; margin-top:3px;">
                                    <strong style="color:#fff;">• ${escapeHtml(m.name)}</strong> <span style="color:#888; font-size:11px;">[${escapeHtml(m.slot)}]</span>: <span style="color:#ccc;">${escapeHtml(m.desc)}</span>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}

                    <!-- Avoid -->
                    <div>
                        <div style="margin-bottom:4px;">
                            <span class="badge" style="background:#555; color:#fff; font-size:10px;">NOT RECOMMENDED</span>
                        </div>
                        ${avoidMods.map(m => `
                            <div style="margin-left:4px; margin-top:3px;">
                                <strong style="color:#ff8a80;">• ${escapeHtml(m.name)}</strong> <span style="color:#888; font-size:11px;">[${escapeHtml(m.slot)}]</span>: <span style="color:#aaa;">${escapeHtml(m.desc)}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>

            <!-- Duke Mission Credits & Acquisition Advice -->
            <div style="margin-top:12px; background:#383838; border:1px solid #444444; border-radius:0; padding:10px 12px; font-size:11px; color:#aaa; line-height:1.5;">
                💡 <strong>How to Acquire Mods in Torn:</strong> Weapon mods cannot be bought from standard City shops. Complete daily <strong>Duke Contracts</strong> to earn <strong>Mission Credits</strong> and redeem them in the Duke Mission Shop, or buy pre-modded firearms directly from the <strong>Item Market</strong>.
            </div>
        `;
    }

    // 5. Gym Unlock Gate (<100M) & Dynamic Goal Generator
    function updateGoalRoadmap() {
        if (!globalPlayerData) return;

        const d = globalPlayerData;
        const bs = d.strength !== undefined ? d : (d.battlestats || {});
        const str = bs.strength || 0;
        const def = bs.defense || 0;
        const spd = bs.speed || 0;
        const dex = bs.dexterity || 0;
        const total = str + def + spd + dex;

        const goal = twaEl('goalSelector')?.value
            || (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_selected_goal', '') : '')
            || 'baldr_dex';
        if (typeof GM_setValue !== 'undefined') {
            GM_setValue('twa_selected_goal', goal);
        }
        const titleEl = twaEl('goalTitle');
        const adviceEl = twaEl('goalAdvice');
        const unlockBanner = twaEl('gymUnlockBanner');

        // Check if player has unlocked specialist gyms (< 100M total stats)
        if (total < 100e6) {
            unlockBanner.innerHTML = `
                <div class="alert-banner alert-info">
                    ℹ️ <div><strong>Gym Unlock Gate (<100M Stats):</strong> You currently have ${formatShortNumber(total)} total battle stats. Specialist gyms require unlocking <strong>Cha Cha's</strong> and <strong>George's Gym</strong> first. Maintain a balanced profile (1:1:1:1) in your highest available gym until George's is unlocked!</div>
                </div>
            `;
        } else {
            unlockBanner.innerHTML = '';
        }

        let html = '';

        // =========================================================================
        // GymIQ Mathematical Engine: Dynamic Deficit, Ratio Targets & "Train Next"
        // =========================================================================
        const targetPercents = getGoalTargetPercents(goal, { str, def, spd, dex });
        let ratioLabel = '';
        let gymPathText = '';
        let specialNotes = '';

        if (goal === 'baldr_dex') {
            titleEl.innerHTML = '💨 Baldr\'s Dex Whore (100 Dex : 80 Def : 72 Str : 72 Spd — ~30.9% / ~24.7% / ~22.2% / ~22.2%)';
            ratioLabel = '100 (Dex) : 80 (Def) : 72 (Str) : 72 (Spd)';
            gymPathText = '• Dex Primary in The Elites (8.0 dots) • Def + Dex Combo in Balboa\'s Gym (7.5 dots) • Str & Spd in George\'s Gym (7.3 dots).';
            specialNotes = 'Dex Whore with Baldr safety: Unlocks The Elites (Dex >= 1.25x Def) AND Balboa\'s Gym ((Def+Dex) >= 1.25x (Str+Spd)). High evasion with high defense baseline.';

        } else if (goal === 'baldr_def') {
            titleEl.innerHTML = '🛡️ Baldr\'s Defense Tank (100 Def : 80 Dex : 72 Str : 72 Spd — ~30.9% / ~24.7% / ~22.2% / ~22.2%)';
            ratioLabel = '100 (Def) : 80 (Dex) : 72 (Str) : 72 (Spd)';
            gymPathText = '• Def Primary in Mr. Isoyama\'s (8.0 dots) • Def + Dex Combo in Balboa\'s Gym (7.5 dots) • Str & Spd in George\'s Gym (7.3 dots).';
            specialNotes = 'Def Tank with Baldr safety: Unlocks Mr. Isoyama\'s (Def >= 1.25x Dex) AND Balboa\'s Gym ((Def+Dex) >= 1.25x (Str+Spd)). Heavy damage mitigation.';

        } else if (goal === 'baldr_str') {
            titleEl.innerHTML = '🏋️ Baldr\'s Strength Whore (100 Str : 80 Spd : 72 Def : 72 Dex — ~30.9% / ~24.7% / ~22.2% / ~22.2%)';
            ratioLabel = '100 (Str) : 80 (Spd) : 72 (Def) : 72 (Dex)';
            gymPathText = '• Str Primary in Gym 3000 (8.0 dots) • Str + Spd Combo in Frontline Fitness (7.5 dots) • Def & Dex in George\'s Gym (7.3 dots).';
            specialNotes = 'Knockout damage with Baldr safety: Unlocks Gym 3000 (Str >= 1.25x Spd) AND Frontline Fitness ((Str+Spd) >= 1.25x (Def+Dex)). Huge punch with high speed.';

        } else if (goal === 'baldr_spd') {
            titleEl.innerHTML = '⚡ Baldr\'s Speed Whore (100 Spd : 80 Str : 72 Def : 72 Dex — ~30.9% / ~24.7% / ~22.2% / ~22.2%)';
            ratioLabel = '100 (Spd) : 80 (Str) : 72 (Def) : 72 (Dex)';
            gymPathText = '• Spd Primary in Total Rebound (8.0 dots) • Str + Spd Combo in Frontline Fitness (7.5 dots) • Def & Dex in George\'s Gym (7.3 dots).';
            specialNotes = 'Anti-Dex assassin with Baldr safety: Unlocks Total Rebound (Spd >= 1.25x Str) AND Frontline Fitness ((Str+Spd) >= 1.25x (Def+Dex)). Guaranteed 100% Turn 1 hit rate.';

        } else if (goal === 'baldr_ratio') {
            titleEl.innerHTML = '⚖️ Baldr\'s Auto-Ratio (100 : 80 : 72 : 72 — 30.9% Primary / 24.7% Secondary / 22.2% & 22.2% Bottom)';
            // Identify player's highest two stats as primary & secondary
            const statPairs = [
                { name: 'Strength', key: 'str', val: str },
                { name: 'Defense', key: 'def', val: def },
                { name: 'Speed', key: 'spd', val: spd },
                { name: 'Dexterity', key: 'dex', val: dex }
            ].sort((a, b) => b.val - a.val);


            ratioLabel = `100 (${statPairs[0].name}) : 80 (${statPairs[1].name}) : 72 (${statPairs[2].name}) : 72 (${statPairs[3].name})`;
            gymPathText = `1. Primary (${statPairs[0].name}) in 8.0-dot specialist gym • 2. Secondary (${statPairs[1].name}) in matching combo gym • 3. Lower stats in George's Gym (7.3 dots).`;
            specialNotes = `Baldr's build unlocks 8.0-dot and 7.5-dot gyms without dumping stats, keeping bottom two stats at ~22.2% each so opponents cannot easily exploit a weakness.`;

        } else if (goal === 'pure_balanced') {
            titleEl.innerHTML = '🛡️ Pure Balanced Titan (1 : 1 : 1 : 1 — Equal 25% All Stats)';
            ratioLabel = '1 : 1 : 1 : 1 (Equal 25% across all 4 stats)';
            gymPathText = 'Train all stats in George\'s Gym (7.3 dots) or highest available multi-stat gym.';
            specialNotes = 'Sacrifices specialist gym access in exchange for having zero stat liabilities in Ranked Wars.';

        } else if (goal === 'gymi_heavy_specialist') {
            titleEl.innerHTML = '🥊 GymIQ Heavy Specialist (100 : 70 : 70 : 70 — 32.2% Primary / 22.6% Balanced Others)';
            const statPairs = [
                { name: 'Strength', key: 'str', val: str },
                { name: 'Defense', key: 'def', val: def },
                { name: 'Speed', key: 'spd', val: spd },
                { name: 'Dexterity', key: 'dex', val: dex }
            ].sort((a, b) => b.val - a.val);


            ratioLabel = `100 (${statPairs[0].name}) : 70 : 70 : 70`;
            gymPathText = `Primary (${statPairs[0].name}) in 8.0-dot specialist gym (requires 1.25x ratio over second-highest). Others in George's Gym.`;
            specialNotes = `Safe specialist setup: unlocks an 8.0 dot gym while keeping all three support stats completely equal at 70% of primary.`;

        } else if (goal === 'hank_dex') {
            titleEl.innerHTML = '💨 Hank\'s Dex Whore (100 : 80 : 80 : 28 Max — ~35% Dex / 28% Spd / 28% Str / ~9% Def)';
            ratioLabel = '100 (Dex) : 80 (Spd) : 80 (Str) : 28 max (Def dump)';
            gymPathText = '• Dex in The Elites (8.0 dots) • Str & Spd in Frontline Fitness (7.5 dots) • Def dumped at George\'s.';
            specialNotes = 'Unlocks THREE high-dot specialist gyms! Defense is dumped, so you rely on evasion and high-armor sets.';

        } else if (goal === 'hank_def') {
            titleEl.innerHTML = '🛡️ Hank\'s Defense Tank (100 : 80 : 80 : 28 Max — ~35% Def / 28% Str / 28% Spd / ~9% Dex)';
            ratioLabel = '100 (Def) : 80 (Str) : 80 (Spd) : 28 max (Dex dump)';
            gymPathText = '• Def in Mr. Isoyama\'s (8.0 dots) • Str & Spd in Frontline Fitness (7.5 dots) • Dex dumped at George\'s.';
            specialNotes = 'Unlocks Isoyama + Frontline. Extreme damage mitigation: enemy hits deal chip damage, breaking chains in Ranked Wars.';

        } else if (goal === 'hank_str') {
            titleEl.innerHTML = '🏋️ Hank\'s Strength Whore (100 : 80 : 80 : 28 Max — ~35% Str / 28% Def / 28% Dex / ~9% Spd)';
            ratioLabel = '100 (Str) : 80 (Def) : 80 (Dex) : 28 max (Spd dump)';
            gymPathText = '• Str in Gym 3000 (8.0 dots) • Def & Dex in Balboa\'s Gym (7.5 dots) • Spd dumped at George\'s.';
            specialNotes = 'Unlocks Gym 3000 + Balboa\'s. One-punch armor shredder. Pair with Tracer Ammo or Flash/Tear Gas to offset low Speed.';

        } else if (goal === 'hank_spd') {
            titleEl.innerHTML = '⚡ Hank\'s Speed Demon (100 : 80 : 80 : 28 Max — ~35% Spd / 28% Def / 28% Dex / ~9% Str)';
            ratioLabel = '100 (Spd) : 80 (Def) : 80 (Dex) : 28 max (Str dump)';
            gymPathText = '• Spd in Total Rebound (8.0 dots) • Def & Dex in Balboa\'s Gym (7.5 dots) • Str dumped at George\'s.';
            specialNotes = 'Unlocks Total Rebound + Balboa\'s. Guaranteed 100% accuracy, extreme stealth, and anti-Dex assassin capability.';

        } else if (goal === 'se_rush') {
            const dominantStatName = str >= Math.max(def, spd, dex) ? 'Strength' :
                                    def >= Math.max(spd, dex) ? 'Defense' :
                                    spd >= dex ? 'Speed' : 'Dexterity';
            const highestStat = Math.max(str, def, spd, dex);
            const needed = Math.max(0, 1.5e9 - highestStat);

            titleEl.innerHTML = `🚀 Stat Enhancer (SE) Rush: Push ${dominantStatName} to 1.5 Billion`;
            html = `
                <div class="advice-item">
                    <strong>The 1.5B Milestone:</strong> Your highest stat is <strong>${dominantStatName} (${formatShortNumber(highestStat)})</strong>. You need <strong>${formatShortNumber(needed)}</strong> more stats before SEs become cost-optimal.
                </div>
                <div class="advice-item">
                    <strong>Single-Stat Focus:</strong> Ignore other 3 stats. Dump 100% of your energy (3x Xanax + Refills + Cans) into ${dominantStatName}. Once it hits 1.5B, each SE gives +15,000,000+ per use!
                </div>
            `;
        }

        if (goal !== 'se_rush') {
            // Compute GymIQ Target Numbers and Deficits
            const stats = [
                { name: 'Strength', key: 'str', current: str, target: Math.round(total * targetPercents.str), pct: (targetPercents.str * 100).toFixed(1) },
                { name: 'Defense', key: 'def', current: def, target: Math.round(total * targetPercents.def), pct: (targetPercents.def * 100).toFixed(1) },
                { name: 'Speed', key: 'spd', current: spd, target: Math.round(total * targetPercents.spd), pct: (targetPercents.spd * 100).toFixed(1) },
                { name: 'Dexterity', key: 'dex', current: dex, target: Math.round(total * targetPercents.dex), pct: (targetPercents.dex * 100).toFixed(1) }
            ];

            // Calculate deficit: target - current
            stats.forEach(s => {
                s.deficit = s.target - s.current;
                s.currentPct = total > 0 ? ((s.current / total) * 100).toFixed(1) : '0.0';
            });

            // Find largest deficit -> GymIQ "Train Next" recommendation
            const trainNextStat = [...stats].sort((a, b) => b.deficit - a.deficit)[0];

            html = `
                <!-- GymIQ "Train Next" Highlight Card -->
                <div style="background: linear-gradient(135deg, rgba(130, 201, 30, 0.15), rgba(0, 0, 0, 0.5)); border: 2px solid var(--accent-orange); border-radius:0; padding: 14px; margin-bottom: 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div>
                        <div style="font-size:11px; text-transform:uppercase; letter-spacing:1px; color:#ff5252; font-weight:bold;">⚡ GymIQ Recommendation — Train Next:</div>
                        <div style="font-size:20px; font-weight:bold; color:#fff; margin-top:2px;">
                            Train <span style="color:#ff5252;">${trainNextStat.name}</span>
                            ${trainNextStat.deficit > 0 ? `<span style="font-size:13px; color:#ff9800; font-weight:normal;">(Deficit: ~${formatShortNumber(trainNextStat.deficit)} stats behind target)</span>` : '<span style="font-size:13px; color:var(--accent-green); font-weight:normal;">(Target Reached!)</span>'}
                        </div>
                    </div>
                    <div style="text-align:right;">
                        <span class="badge" style="background:var(--accent-orange); color:#000; font-size:11px; padding:6px 12px;">Target: ${trainNextStat.pct}% (${formatShortNumber(trainNextStat.target)})</span>
                    </div>
                </div>

                <div class="advice-item">
                    <strong>Target Ratio Profile:</strong> <code>${ratioLabel}</code><br>
                    ${specialNotes}
                </div>

                <!-- Stat Target & Deficit Breakdown Table -->
                <div class="advice-item" style="padding:0; border:none; margin-top:10px; overflow-x:auto;">
                    <table style="width:100%; border-collapse:collapse; font-size:12px; background:#383838; border-radius:0; overflow:hidden;">
                        <thead>
                            <tr style="background:#242424; color:#aaa; text-align:left;">
                                <th style="padding:8px 12px;">Stat</th>
                                <th style="padding:8px 12px;">Current (Actual %)</th>
                                <th style="padding:8px 12px;">Target (Goal %)</th>
                                <th style="padding:8px 12px;">GymIQ Gap / Deficit</th>
                                <th style="padding:8px 12px;">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${stats.map(s => {
                                const isDeficit = s.deficit > 0;
                                return `
                                    <tr style="border-top:1px solid #444444;">
                                        <td style="padding:8px 12px; font-weight:bold; color:#fff;">${s.name}</td>
                                        <td style="padding:8px 12px;">${formatShortNumber(s.current)} <span style="color:#888;">(${s.currentPct}%)</span></td>
                                        <td style="padding:8px 12px; color:#ff5252; font-weight:bold;">${formatShortNumber(s.target)} <span style="color:#aaa;">(${s.pct}%)</span></td>
                                        <td style="padding:8px 12px; font-weight:bold; color:${isDeficit ? 'var(--accent-red)' : 'var(--accent-green)'};">
                                            ${isDeficit ? `-${formatShortNumber(s.deficit)}` : `+${formatShortNumber(Math.abs(s.deficit))} (Surplus)`}
                                        </td>
                                        <td style="padding:8px 12px;">
                                            <span class="badge" style="background:${isDeficit ? 'rgba(255, 82, 82, 0.14)' : 'rgba(130, 201, 30, 0.14)'}; color:${isDeficit ? '#ff5252' : '#82c91e'}; border:1px solid #444444; font-size:10px;">
                                                ${isDeficit ? 'Needs Training' : 'Optimal'}
                                            </span>
                                        </td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>

                <div class="advice-item" style="margin-top:12px;">
                    <strong>Gym Path:</strong><br>${gymPathText}
                </div>
            `;
        }

        // Dynamic SE Timing Advice appended to every Goal Roadmap
        const highestStat = Math.max(str, def, spd, dex);
        const dominantName = str >= Math.max(def, spd, dex) ? 'Strength' :
                             def >= Math.max(spd, dex) ? 'Defense' :
                             spd >= dex ? 'Speed' : 'Dexterity';
        const seItemMap = {
            'Strength': 'Boxing Gloves',
            'Defense': 'Dumbbells',
            'Speed': 'Skateboard',
            'Dexterity': 'Parachute'
        };
        const seItem = seItemMap[dominantName];

        if (highestStat >= 1.5e9) {
            html += `
                <div class="advice-item success">
                    <strong>💊 Stat Enhancer (SE) Timing:</strong> Your <strong>${dominantName} (${formatShortNumber(highestStat)})</strong> is above 1.5B! Each <strong>${seItem}</strong> now gives <strong>+${formatShortNumber(highestStat * 0.01)}</strong> stats. Start cycling ${seItem}s whenever you have spare cash/booster cooldown.
                </div>
            `;
        } else {
            const seGap = 1.5e9 - highestStat;
            html += `
                <div class="advice-item">
                    <strong>💊 When to Take Your Next SE (${seItem}):</strong> Wait until your <strong>${dominantName}</strong> hits <strong>1.50B</strong> (you need <strong>${formatShortNumber(seGap)}</strong> more). Below 1.5B, Energy Cans/FHCs + 3x Xanax/day give more stats per dollar than SEs.
                </div>
            `;
        }

        adviceEl.innerHTML = html;

        // Re-render Gear, Weapon, Next Buy, Merits, and Veteran Company advice whenever Goal changes to match archetype!
        safeRender('Gear advice', () => renderGearAdvice(globalEquipment, globalPlayerData, goal));
        safeRender('Merits', () => auditMeritsAndPerks(globalPlayerData, globalEquipment, goal));
        safeRender('Veteran prep', () => auditVeteranPrep(globalPlayerData, globalAttacks, globalRecentXan, goal));
        safeRender('Next buy', () => updateQuickNextBuy(globalPlayerData, globalEquipment));
    }

    // =========================================================================
    // Update check: compares the installed TWA_VERSION against the version in
    // the GitHub-hosted script. Complements Tampermonkey's own updater, which
    // reads @updateURL/@downloadURL from the header (Utilities → Trigger
    // update, or the script's context menu → "Force update").
    // =========================================================================
    const TWA_SCRIPT_RAW_URL = 'https://raw.githubusercontent.com/puppetofhell/Torn-Sexy-Advisor/main/script.js';

    function compareVersions(a, b) {
        const pa = String(a).split('.').map(Number);
        const pb = String(b).split('.').map(Number);
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
            const na = pa[i] || 0;
            const nb = pb[i] || 0;
            if (na > nb) return 1;
            if (na < nb) return -1;
        }
        return 0;
    }

    function checkForScriptUpdate() {
        const btn = twaEl('updateCheckBtn');
        if (btn) btn.textContent = 'Checking…';
        if (typeof GM_xmlhttpRequest !== 'function') {
            if (btn) btn.textContent = '⟳ Update';
            alert('Update check unavailable (GM_xmlhttpRequest missing). Compare your version badge against the GitHub README instead.');
            return;
        }
        GM_xmlhttpRequest({
            method: 'GET',
            url: TWA_SCRIPT_RAW_URL + '?t=' + Date.now(),
            headers: { 'Cache-Control': 'no-cache' },
            timeout: 15000,
            onload: function(res) {
                if (btn) btn.textContent = '⟳ Update';
                const m = /@version\s+(\S+)/.exec(String(res && res.responseText) || '');
                if (!m) {
                    alert('Could not read the latest version from GitHub. Check your connection, or compare versions in the README.');
                    return;
                }
                const remote = m[1];
                const cmp = compareVersions(remote, TWA_VERSION);
                if (cmp > 0) {
                    alert('Update available: v' + remote + ' (you have v' + TWA_VERSION + ').\n\n' +
                        'To update: in Tampermonkey, use Utilities → Trigger update — or open this raw URL, select all, copy, and paste over your installed script:\n' +
                        TWA_SCRIPT_RAW_URL);
                } else if (cmp === 0) {
                    alert('You are on the latest version (v' + TWA_VERSION + ').');
                } else {
                    alert('Installed v' + TWA_VERSION + ' is NEWER than GitHub (v' + remote + ') — you are on a dev copy.');
                }
            },
            onerror: function() {
                if (btn) btn.textContent = '⟳ Update';
                alert('Update check failed (network error).');
            },
            ontimeout: function() {
                if (btn) btn.textContent = '⟳ Update';
                alert('Update check timed out.');
            }
        });
    }

    // Attach listeners once. Works both in the standalone page and inside the
    // userscript sandbox, where inline onclick handlers cannot see our functions.
    let advisorUiReady = false;
    function initAdvisorUI() {
        const app = document.getElementById('twa-app');
        if (!app || advisorUiReady) return;
        advisorUiReady = true;

        const on = (id, event, handler) => {
            const el = twaEl(id);
            if (el) el.addEventListener(event, handler);
        };

        on('analyzeBtn', 'click', (e) => { e.preventDefault(); startAnalysis(); });
        on('clearKeyBtn', 'click', (e) => {
            e.preventDefault();
            if (typeof GM_setValue !== 'undefined') GM_setValue('twa_torn_key', '');
            const input = twaEl('apiKeyInput');
            if (input) input.value = '';
            alert('Stored Torn API key cleared from Tampermonkey storage.');
        });
        on('updateCheckBtn', 'click', (e) => { e.preventDefault(); checkForScriptUpdate(); });
        on('copyDiscordBtn', 'click', (e) => { e.preventDefault(); copyDiscordSummary(); });
        on('scanWarBtn', 'click', (e) => { e.preventDefault(); scanActiveWarRoster(); });
        on('scoutBtn', 'click', (e) => { e.preventDefault(); scoutEnemy(); });
        on('goalSelector', 'change', () => {
            updateGoalRoadmap();
            // Every embed that reads twa_selected_goal (Gym FOCUS, Ammo,
            // Merits, Mods) must follow the ratio — not just the gym panel.
            twaNativePanelsRefresh();
        });

        app.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                switchTwaTab(btn.id.replace(/^twa-tabBtn-/, ''));
            });
        });

        // Delegated listener for the dynamic "Strategy" buttons in the war roster.
        const roster = twaEl('warRosterContainer');
        if (roster) {
            roster.addEventListener('click', (e) => {
                const btn = e.target.closest('.twa-strategy-btn');
                if (!btn) return;
                const enemyId = btn.getAttribute('data-enemy-id');
                if (!enemyId) return;
                const input = twaEl('enemyIdInput');
                if (input) input.value = enemyId;
                scoutEnemy();
                twaEl('enemyScoutResult')?.scrollIntoView({ behavior: 'smooth' });
            });
        }
    }

    // =========================================================================
    // Target Dossier engine — profile-page strategy bar.
    //
    // v5.6.18 replaces the old "stat ratio + generic tips" bar. Torn hides
    // battle stats, but a public profile leaks far more: career attack/defend
    // records, stealth-win and one-hit-kill rates, special-ammo habits,
    // activity, status timing, faction war context and your own head-to-head
    // archive. The engine fuses those into a threat score, a build inference
    // (with confidence), a concrete counter-loadout and an attack window —
    // and degrades honestly when any signal is missing (including BSP).
    // =========================================================================
    const PROFILE_WAR_CTX_KEY = 'twa_war_ctx_cache';
    const PROFILE_WAR_CTX_TTL = 10 * 60 * 1000;

    function twaFmtAgo(secs) {
        secs = Math.max(0, Math.round(Number(secs) || 0));
        if (secs < 60) return secs + 's ago';
        if (secs < 3600) return Math.round(secs / 60) + 'm ago';
        if (secs < 86400) return Math.round(secs / 3600) + 'h ago';
        return Math.round(secs / 86400) + 'd ago';
    }

    function twaLastActionSecs(profileData) {
        const ts = Number(profileData && profileData.last_action && profileData.last_action.timestamp) || 0;
        if (ts > 0) return Math.max(0, Math.floor(Date.now() / 1000) - ts);
        return null;
    }

    // Your own battle stats, even on a fresh page load where Analyze has not
    // run yet. Falls back to the GM cache the dashboard already writes.
    function getProfileMyStats() {
        const pick = function(src) {
            if (!src) return null;
            const bs = src.strength !== undefined ? src : (src.battlestats || {});
            const total = (Number(bs.strength) || 0) + (Number(bs.defense) || 0) +
                          (Number(bs.speed) || 0) + (Number(bs.dexterity) || 0);
            return total > 0 ? bs : null;
        };
        let bs = pick(globalPlayerData);
        if (bs) return bs;
        try {
            if (typeof GM_getValue === 'function') {
                bs = pick(JSON.parse(GM_getValue('twa_cached_battlestats', '{}') || '{}'));
            }
        } catch (e) { /* cache is best-effort */ }
        return bs || {};
    }

    // Merge the live buffer with the persisted archive so head-to-head works
    // immediately after a reload instead of waiting for another Analyze run.
    function getProfileAttackArchive() {
        let archive = Object.assign({}, globalAttacks || {});
        try {
            if (typeof GM_getValue === 'function') {
                const raw = GM_getValue('twa_attack_archive', null);
                if (raw) archive = Object.assign({}, JSON.parse(raw), archive);
            }
        } catch (e) { /* archive is best-effort */ }
        return archive;
    }

    // Viewer's active Ranked War, cached for 10 minutes so browsing many
    // profiles costs at most one extra API call per window. Any failure
    // returns the stale cache (or null) — the dossier then simply omits the
    // war signal instead of failing.
    async function getProfileWarContext(key) {
        let cached = null;
        try {
            const raw = (typeof GM_getValue === 'function' ? GM_getValue(PROFILE_WAR_CTX_KEY, 'null') : 'null') || 'null';
            cached = JSON.parse(raw);
        } catch (e) { cached = null; }
        if (cached && cached.ts && (Date.now() - cached.ts) < PROFILE_WAR_CTX_TTL) return cached;

        try {
            const fData = await twaFetch(`https://api.torn.com/faction/?selections=basic,rankedwars&key=${encodeURIComponent(key)}`);
            if (!fData || fData.error) return cached;

            const myFactionId = String(fData.ID || '');
            const wars = fData.rankedwars || {};
            let active = null;
            for (const warId of Object.keys(wars)) {
                const war = (wars[warId] && wars[warId].war) || {};
                if (war.end === 0 || war.winner === 0) { active = wars[warId]; break; }
            }

            const ctx = {
                ts: Date.now(),
                myFactionId: myFactionId,
                myFactionName: fData.name || '',
                active: !!active,
                enemyFactionId: '',
                enemyFactionName: ''
            };
            if (active) {
                const factions = active.factions || {};
                const enemyId = Object.keys(factions).find(function(id) { return String(id) !== myFactionId; });
                ctx.enemyFactionId = String(enemyId || '');
                ctx.enemyFactionName = (factions[enemyId] && factions[enemyId].name) || '';
            }
            if (typeof GM_setValue === 'function') {
                try { GM_setValue(PROFILE_WAR_CTX_KEY, JSON.stringify(ctx)); } catch (e) { /* cache is best-effort */ }
            }
            return ctx;
        } catch (e) {
            return cached;
        }
    }

    // Infer a build from PUBLIC career patterns. Every signal is optional: the
    // result carries confidence and evidence so a thin sample can never
    // masquerade as a confident read.
    function inferTargetBuild(pstats) {
        pstats = pstats || {};
        const num = function(k) { return Number(pstats[k]) || 0; };

        const won = num('attackswon');
        const lost = num('attackslost');
        const draws = num('attacksdraw');
        const defWon = num('defendswon');
        const defLost = num('defendslost');
        const defDraw = num('defendsstalemated');
        const stealth = num('attacksstealthed');
        const ohk = num('onehitkills');
        const crit = num('criticalhits');
        const hitCount = num('hits');
        const special = num('specialammoused');
        const piercing = num('piercingammoused');
        const hollow = num('hollowpointammoused');
        const tracer = num('tracerammoused');
        const incendiary = num('incendiaryammoused');

        const fights = won + lost + draws;
        const defends = defWon + defLost + defDraw;
        const defRate = defends > 0 ? defWon / defends : null;
        const stealthRate = won > 0 ? stealth / won : null;
        const ohkRate = won > 0 ? ohk / won : null;
        const critRate = hitCount > 0 ? crit / hitCount : null;
        const specialTotal = special || (piercing + hollow + tracer + incendiary);

        const scores = { tank: 0, rogue: 0, str: 0 };
        const evidence = [];
        const add = function(key, pts, text) {
            scores[key] += pts;
            if (text) evidence.push(text);
        };
        const pct = function(v) { return Math.round(v * 100) + '%'; };

        if (defends >= 40 && defRate !== null) {
            if (defRate >= 0.40) add('tank', 2, pct(defRate) + ' defend hold over ' + formatNumber(defends) + ' defends');
            else if (defRate >= 0.25) add('tank', 1, pct(defRate) + ' defend hold over ' + formatNumber(defends) + ' defends');
        }
        if (fights >= 60) {
            if (stealthRate !== null && stealthRate >= 0.22) {
                add('rogue', 2, pct(stealthRate) + ' of ' + formatNumber(won) + ' wins were stealth hits');
            }
            if (ohkRate !== null && ohkRate >= 0.06) {
                add('str', 2, pct(ohkRate) + ' of ' + formatNumber(won) + ' wins were one-hit kills');
            }
            if (critRate !== null && hitCount >= 100 && critRate >= 0.18) {
                add('rogue', 1, pct(critRate) + ' critical-hit rate across ' + formatNumber(hitCount) + ' hits');
            }
        }
        if (specialTotal >= 200) {
            const share = function(n) { return n / specialTotal; };
            if (share(piercing) >= 0.50) {
                add('tank', 1, pct(share(piercing)) + ' of special rounds were Piercing (armor-bypass habit)');
            }
            if (share(hollow) >= 0.50) {
                add('str', 1, pct(share(hollow)) + ' of special rounds were Hollow Point (damage habit)');
            }
            if (share(incendiary) >= 0.50) {
                add('str', 1, pct(share(incendiary)) + ' of special rounds were Incendiary (armor-burn habit)');
            }
        }

        let key = 'balanced';
        let best = 0;
        ['tank', 'rogue', 'str'].forEach(function(k) {
            if (scores[k] > best) { best = scores[k]; key = k; }
        });
        // Two equally strong, conflicting signals = no confident read.
        const tied = Object.keys(scores).filter(function(k) { return best > 0 && scores[k] === best; }).length;
        if (tied > 1) key = 'balanced';

        let confidence = 'low';
        const sample = fights + defends;
        if (best >= 3 && sample >= 300) confidence = 'high';
        else if (best >= 2 && sample >= 100) confidence = 'medium';
        else if (best >= 1 && sample >= 40) confidence = 'low';

        const labels = {
            tank: 'Defense Tank',
            rogue: 'Speed/Dex Rogue',
            str: 'Strength Bruiser',
            balanced: 'Balanced / Unknown'
        };
        return {
            key: key,
            label: labels[key],
            confidence: confidence,
            evidence: evidence,
            fights: fights,
            defends: defends,
            defRate: defRate,
            stealthRate: stealthRate,
            ohkRate: ohkRate,
            critRate: critRate,
            specialTotal: specialTotal,
            ammo: { piercing: piercing, hollow: hollow, tracer: tracer, incendiary: incendiary }
        };
    }

    // Threat score (0-100) with transparent components. Stat pressure is the
    // biggest single input, but durability, activity, war relevance and the
    // target's offensive record can push an otherwise-even target over the
    // line — exactly what a stat-only bar could never see.
    function computeTargetThreat(input) {
        const parts = [];
        let score = 0;

        let statPts = 25; // unknown stats = treat as an even matchup
        if (input.ratio !== null) {
            const r = input.ratio;
            statPts = r >= 2 ? 55 : r >= 1.5 ? 48 : r >= 1.25 ? 42 : r >= 1.0 ? 34 : r >= 0.75 ? 24 : r >= 0.5 ? 14 : 6;
        }
        score += statPts;
        parts.push({ label: input.ratio !== null ? 'Stat pressure' : 'Stats unknown (even assumed)', pts: statPts, max: 55 });

        let defPts = 2;
        if (input.defRate !== null) {
            const d = input.defRate;
            defPts = d >= 0.40 ? 15 : d >= 0.30 ? 12 : d >= 0.20 ? 9 : d >= 0.10 ? 5 : 2;
        }
        score += defPts;
        parts.push({ label: 'Defensive durability', pts: defPts, max: 15 });

        let actPts = 2;
        if (input.lastActionSecs !== null) {
            const s = input.lastActionSecs;
            actPts = s < 600 ? 12 : s < 3600 ? 9 : s < 21600 ? 6 : s < 86400 ? 4 : s < 604800 ? 2 : 0;
        }
        score += actPts;
        parts.push({ label: 'Activity', pts: actPts, max: 12 });

        let warPts = 0;
        if (input.warTarget) warPts = 8;
        else if (input.factionLeader) warPts = 4;
        score += warPts;
        if (warPts > 0) parts.push({ label: input.warTarget ? 'Active war target' : 'Faction leader', pts: warPts, max: 8 });

        let offPts = 2;
        if (input.attackWinRate !== null && input.attackSample >= 50) {
            const w = input.attackWinRate;
            offPts = w >= 0.75 ? 10 : w >= 0.60 ? 7 : w >= 0.45 ? 4 : 2;
        }
        score += offPts;
        parts.push({ label: 'Offensive record', pts: offPts, max: 10 });

        score = Math.max(0, Math.min(100, Math.round(score)));
        let band = 'FARM TARGET';
        let fill = '#82c91e';
        let ink = '#000';
        if (score >= 75) { band = 'AVOID SOLO'; fill = '#b71c1c'; ink = '#fff'; }
        else if (score >= 60) { band = 'DANGEROUS'; fill = '#c62828'; ink = '#fff'; }
        else if (score >= 45) { band = 'EVEN MATCH'; fill = '#1565c0'; ink = '#fff'; }
        else if (score >= 25) { band = 'FAVORABLE'; fill = '#82c91e'; ink = '#000'; }
        return { score: score, band: band, fill: fill, ink: ink, parts: parts };
    }

    // Matchup matrix: only shown when BOTH builds are known.
    function getMatchupNote(myBuildKey, targetBuildKey) {
        const notes = {
            'rogue|tank': 'Tough matchup: their armor blunts your low Strength. Only engage grouped or when they are already hurt.',
            'rogue|str': 'Favorable: they dump Speed, so your evasion holds while Pepper Spray + Hollow Point end it fast.',
            'rogue|rogue': 'Mirror match: Pepper Spray decides it and the first clean hit usually wins.',
            'rogue|balanced': 'Even: Pepper Spray + Hollow Point; avoid reload wars.',
            'tank|str': 'Favorable: their dumped Speed cannot crack your defense. Wear armor, load Piercing and outlast.',
            'tank|rogue': 'Even: their evasion vs your mitigation. Piercing + Flash to remove their Speed edge.',
            'tank|balanced': 'Favorable: outlast them; Piercing + armor wins the long fight.',
            'tank|glass': 'Favorable: their burst cannot crack you. Piercing and patience.',
            'str|tank': 'Rough: your burst vs their armor. Piercing is mandatory and Flash helps you land the big hit.',
            'str|rogue': 'Favorable: Flash/Smoke removes their evasion and one clean hit usually ends the fight.',
            'str|balanced': 'Even: Flash to land your burst; Piercing if they armor up.',
            'str|glass': 'Coin flip: whoever lands first. Flash + full armor.',
            'glass|tank': 'Bad matchup: low defense vs heavy armor. Do not solo — group or skip.',
            'glass|rogue': 'Tricky: their evasion vs your burst. Flash/Smoke first, then Hollow Point.',
            'glass|str': 'Coin flip: survive the opener with full armor, then race them.',
            'glass|balanced': 'Your low defense is exploitable — only engage with a temp advantage.',
            'balanced|tank': 'Even: Piercing + patience. Do not try to win a reload war.',
            'balanced|rogue': 'Even: Pepper Spray + Hollow Point; expect a fast fight.',
            'balanced|str': 'Even: Flash/Smoke + armor, then race them with Hollow Point.',
            'balanced|glass': 'Favorable: their defense is low; Hollow Point burst ends it.'
        };
        return notes[myBuildKey + '|' + targetBuildKey] || '';
    }

    function classifyMyBuild(bs) {
        bs = bs || {};
        const str = Number(bs.strength) || 0;
        const def = Number(bs.defense) || 0;
        const spd = Number(bs.speed) || 0;
        const dex = Number(bs.dexterity) || 0;
        const total = str + def + spd + dex;
        if (!total) return null;
        if (dex > total * 0.35 && def < total * 0.20) return { key: 'rogue', label: 'Dex Rogue' };
        if (def > total * 0.40) return { key: 'tank', label: 'Defense Tank' };
        if (spd > total * 0.35 && str > total * 0.35) return { key: 'glass', label: 'Glass Cannon' };
        if (str > total * 0.40) return { key: 'str', label: 'Strength' };
        return { key: 'balanced', label: 'Balanced' };
    }

    function twaStatusTiming(status) {
        const state = (status && status.state) || 'Okay';
        const until = Number(status && status.until) || 0;
        const now = Math.floor(Date.now() / 1000);
        if (until > now) {
            const secs = until - now;
            const at = new Date(until * 1000);
            const hh = String(at.getHours()).padStart(2, '0');
            const mm = String(at.getMinutes()).padStart(2, '0');
            const verb = state === 'Hospital' ? 'free at' : (state === 'Jail' ? 'released at' : 'available at');
            return { state: state, secs: secs, freeAt: hh + ':' + mm, text: state + ' for ' + formatSeconds(secs) + ' → ' + verb + ' ' + hh + ':' + mm };
        }
        return { state: state, secs: 0, freeAt: '', text: state === 'Okay' ? 'Okay now' : state };
    }

    function buildProfileH2H(targetId) {
        let w = 0;
        let l = 0;
        let d = 0;
        let last = null;
        let lastTs = -1;
        const attackerWonResults = ['Attacked', 'Mugged', 'Hospitalized', 'Arrested'];

        Object.values(getProfileAttackArchive()).forEach(function(atk) {
            const aId = String(atk.attacker_id || '');
            const dId = String(atk.defender_id || '');
            if (aId !== targetId && dId !== targetId) return;

            // This is YOUR archive, so in every fight involving the target you
            // are the other side. That removes any need to know your own id.
            const iAttacked = dId === targetId;
            const attackerWon = attackerWonResults.indexOf(atk.result) !== -1;
            let outcome;
            if (iAttacked) outcome = attackerWon ? 'win' : (atk.result === 'Lost' ? 'loss' : 'draw');
            else outcome = atk.result === 'Lost' ? 'win' : (attackerWon ? 'loss' : 'draw');

            if (outcome === 'win') w++;
            else if (outcome === 'loss') l++;
            else d++;

            const ts = Number(atk.timestamp_started || atk.timestamp || 0);
            if (ts >= lastTs) {
                lastTs = ts;
                const ff = Number(atk.modifiers && atk.modifiers.fair_fight) || 0;
                last = {
                    result: atk.result || 'Unknown',
                    outcome: outcome,
                    ff: ff,
                    secsAgo: ts ? Math.max(0, Math.floor(Date.now() / 1000) - ts) : null
                };
            }
        });

        const total = w + l + d;
        return total > 0 ? { w: w, l: l, d: d, total: total, last: last } : null;
    }

    // Temp selection is conditional, not a fixed "Flash turn 1" script. A temp
    // only earns its slot when the target can realistically act first or when
    // their build makes one specific stat the win condition. Against slow builds
    // (tanks/bruisers) you already move first, so a Flash is a wasted turn.
    function chooseTargetOpener(ctx, build) {
        const total = Number(ctx.myTotal) || 0;
        const spdShare = total > 0 ? (Number(ctx.myBs && ctx.myBs.speed) || 0) / total : 0;
        const ratio = ctx.ratio;
        let name = null;
        let why = '';

        // A big stat gap is not fixed by utility, and a safe farm does not need
        // to spend temps at all.
        if (ratio !== null && (ratio < 0.7 || ratio >= 1.25)) return { name: null, why: '' };

        if (build.key === 'rogue') {
            name = 'Pepper Spray';
            why = 'Dexterity is their whole defence — strip it and your accuracy stops being the bottleneck';
        } else if (spdShare < 0.28 && build.key !== 'tank' && build.key !== 'str') {
            name = 'Flash Grenade';
            why = 'their Speed is likely ahead of yours — take the opening turn back';
        } else if (build.key === 'tank' && ratio !== null && ratio >= 1.1) {
            name = 'Flash Grenade';
            why = 'a bigger tank wins a straight reload war — cut their Speed to steal the opener';
        }
        return { name: name, why: why };
    }

    // Stat-booster needles (wiki: Temporary / Needle). They buff YOUR build
    // rather than debuff theirs, so they are the right pick when a debuff temp
    // would not change the turn order. Requires BIO3420 Bachelor of Biology.
    const TWA_NEEDLES = {
        strength: {
            name: 'Epinephrine',
            effect: 'Strength +500% for 120 s',
            why: 'your biggest stat is Strength, so this is a straight damage multiplier'
        },
        speed: {
            name: 'Melatonin',
            effect: 'Speed +500% for 120 s',
            why: 'your biggest stat is Speed, so you land more hits — that is where your damage comes from'
        },
        dexterity: {
            name: 'Tyrosine',
            effect: 'Dexterity +500% for 120 s',
            why: 'your biggest stat is Dexterity, so you dodge more and stay in the fight longer'
        },
        defense: {
            name: 'Serotonin',
            effect: 'Defence +300% and +25% max life for 120 s',
            why: 'your biggest stat is Defence, so you outlast their burst'
        }
    };

    // Pick the needle that matches the player's own investment. A flat build
    // has no clear winner; Strength is still the damage stat, so default there.
    function chooseTargetBuff(ctx) {
        const bs = ctx.myBs;
        if (!bs) return null;
        const keys = ['strength', 'defense', 'speed', 'dexterity'];
        const stats = keys.map(function(k) { return { key: k, v: Number(bs[k]) || 0 }; });
        const total = stats.reduce(function(a, b) { return a + b.v; }, 0);
        if (!total) return null;
        stats.sort(function(a, b) { return b.v - a.v; });
        const top = stats[0];
        const share = top.v / total;
        // No dominant stat below 30% — recommend the damage stat instead.
        const pick = share >= 0.30 ? top.key : 'strength';
        return Object.assign({ stat: pick, share: share }, TWA_NEEDLES[pick]);
    }

    // Needles cost real money, so they only earn a slot when a 120-second stat
    // spike can actually decide the fight. A 56% target does not need one.
    function shouldSuggestBuff(ctx) {
        const ratio = ctx.ratio;
        if (ratio === null) return true;   // unknown matchup — a spike is a safe hedge
        if (ratio >= 0.9) return true;     // near-even or behind
        const h2h = ctx.h2h;
        return !!(h2h && h2h.l > 0);       // cheap on paper, but they have beaten you
    }

    // Ammo follows their defence, not a fixed default.
    function chooseTargetAmmo(build, ratio) {
        if (build.key === 'rogue') return 'Hollow Point';
        if (build.key === 'tank') return 'Piercing';
        if (build.defRate !== null && build.defRate >= 0.30) return 'Piercing';
        if (ratio !== null && ratio >= 1.05) return 'Piercing';
        if (build.defRate !== null && build.defRate < 0.15) return 'Hollow Point';
        return 'Piercing';
    }

    // The concrete "what do I actually do" line. Derived from the stat ratio,
    // the inferred build, your own build/speed share, prior fights against this
    // exact player, the live status and the war flag.
    function buildTargetPlan(ctx, build, warTarget, myBuild) {
        const ratio = ctx.ratio;
        const status = ctx.status || { state: 'Okay' };
        const idle = ctx.lastActionSecs !== null && ctx.lastActionSecs >= 21600;
        const online = ctx.lastActionSecs !== null && ctx.lastActionSecs < 900;
        const h2h = ctx.h2h || null;
        const proven = !!(h2h && h2h.w > 0 && h2h.l === 0);
        const opener = chooseTargetOpener(ctx, build);
        const buff = shouldSuggestBuff(ctx) ? chooseTargetBuff(ctx) : null;
        const ammo = chooseTargetAmmo(build, ratio);
        let plan;
        let h2hInPlan = false;

        if (ratio !== null && ratio >= 1.25) {
            if (proven) {
                plan = 'Risky on paper (' + ratio.toFixed(2) + '× your TBS) but you are ' + h2h.w + '-0 against them — you already have a line that works. ' +
                    'Repeat it with ' + ammo + ', and bail out if the first exchange goes badly.';
                h2hInPlan = true;
            } else {
                plan = 'Skip unless ordered. They hold ' + ratio.toFixed(2) + '× your TBS — no temp or ammo choice closes that gap. ' +
                    'Bring a faction assist, or wait until they are hospitalized and already damaged.';
            }
        } else if (ratio !== null && ratio < 0.5) {
            const farmTiming = (status.state === 'Hospital' || status.state === 'Jail' || status.state === 'Traveling' || status.state === 'Abroad')
                ? ''
                : idle ? ' They are idle — take the hit now.'
                    : online ? ' They are online — hit on their next hospital exit.'
                        : ' Hit after their next hospital exit.';
            plan = 'Farm hit: skip temps, load ' + ammo + ', and keep the cost down.' + farmTiming;
        } else {
            const verdict = ratio === null
                ? 'No reliable stat comparison, so play the build read rather than the ratio.'
                : ratio < 0.85
                    ? 'You hold the stat edge — save the debuff temps and take the cheap win.'
                    : ratio < 1.0
                        ? (opener.name
                            ? 'Near-even fight — one debuff temp earns its slot.'
                            : 'Near-even fight — you already move first, so a debuff temp buys nothing; boost your own damage instead.')
                        : (opener.name
                            ? 'Slightly behind — you need the opening turn, not a slugfest.'
                            : 'Slightly behind — you cannot win a straight slugfest, so buff your best stat and finish fast.');

            const opening = opener.name
                ? 'Turn 1: ' + opener.name + ' (' + opener.why + '). Turn 2: swap to your main weapon and load ' + ammo + '. '
                : buff
                    ? 'Turn 1: ' + buff.name + ' — ' + buff.effect + ', ' + buff.why + '. Then open into ' + ammo + '. '
                    : 'Turn 1: no temp — open straight into ' + ammo + ' ammo. ';

            const buffNote = !opener.name && buff
                ? ' (' + buff.name + ' needs Bachelor of Biology; the boost lasts 120 s, so spend it hitting, not reloading.)'
                : '';
            const cheapNote = !opener.name && !buff && ratio !== null && ratio < 0.85
                ? ' Skip the needle too — at ' + Math.round(ratio * 100) + '% of your TBS it costs more than it adds.'
                : '';

            const finish = build.key === 'tank'
                ? 'Turns 3+: do not reload-trade; keep armor fresh and chip with ' + ammo + '.'
                : (myBuild && myBuild.key === 'glass')
                    ? 'Turns 3+: you cannot eat a second burst — finish before they get another turn.'
                    : 'Turns 3+: stay on ' + ammo + ' and end it before their reload.';

            // Armor clause from their ammo habit and your own defensive share.
            let armorNote = '';
            const specialTotal = Number(build.specialTotal) || 0;
            if (specialTotal >= 200) {
                const piercingShare = (Number(build.ammo && build.ammo.piercing) || 0) / specialTotal;
                const hollowShare = (Number(build.ammo && build.ammo.hollow) || 0) / specialTotal;
                if (piercingShare >= 0.5) armorNote = 'Wear 5/5 armor — they are Piercing-heavy.';
                else if (hollowShare >= 0.5) armorNote = 'Wear 5/5 armor — their damage is Hollow Point.';
            }
            if (!armorNote && myBuild && myBuild.key === 'glass') {
                armorNote = 'Wear 5/5 armor — your Defense is the weak link.';
            }

            plan = verdict + ' ' + opening + finish + (armorNote ? ' ' + armorNote : '') + buffNote + cheapNote;
        }

        // Old fight logs decide how hard to push, and whether to repeat a plan.
        if (!h2hInPlan && h2h && h2h.total > 0) {
            if (h2h.l === 0) {
                plan += ' You are ' + h2h.w + '-0 against them — they have not solved you yet; repeat the approach that worked.';
            } else if (h2h.w === 0) {
                plan += ' You are 0-' + h2h.l + ' against them — do not repeat a straight damage race; re-engage with a temp and full armor, or in a group.';
            } else {
                plan += ' Head-to-head is ' + h2h.w + 'W-' + h2h.l + 'L — treat it as even and lean on the opener.';
            }
        }

        if (warTarget) plan += ' Ranked-war target: Hospitalize or Leave — mugs do not score.';
        if (status.state === 'Hospital' && status.secs > 0) {
            plan += ' They are hospitalized for ' + formatSeconds(status.secs) + ' — queue the hit for ' + status.freeAt + '.';
        } else if (status.state === 'Jail' && status.secs > 0) {
            plan += ' They are jailed for ' + formatSeconds(status.secs) + ' — be ready at ' + status.freeAt + '.';
        } else if (status.state === 'Traveling' || status.state === 'Abroad') {
            plan += ' They are ' + status.state.toLowerCase() + ' and cannot be attacked until they land.';
        } else if (online && !warTarget) {
            plan += ' They are online now — expect fast retaliation; keep a retreat plan.';
        }
        if (ctx.revivable) plan += ' Revives are open — line up a faction reviver for a re-hit.';
        if (build.confidence === 'low' && build.key !== 'balanced') {
            plan += ' Low-confidence build read — confirm it after the first exchange.';
        }
        return plan;
    }

    // Build the dossier card. The visible part stays compact (threat, chips,
    // plan); the full evidence, score breakdown and timing live in a
    // <details> so the profile page itself is not buried.
    function renderTargetDossier(wrapper, ctx) {
        const build = inferTargetBuild(ctx.pstats);
        const status = ctx.status;
        const activity = ctx.lastActionSecs === null ? 'unknown' : twaFmtAgo(ctx.lastActionSecs);
        const factionLeader = /leader/i.test(String((ctx.profileData.faction && ctx.profileData.faction.position) || ''));

        // Same-faction profiles get intel, not an attack plan.
        if (ctx.sameFaction) {
            wrapper.innerHTML = `
                <div style="background:#333333; border:1px solid #444444; border-left:3px solid #1565c0; border-radius:0; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <div style="color:#ddd;">
                        ⚔️ <strong style="color:#ff5252;">Torn Advisor:</strong>
                        <strong style="color:#fff;">${escapeHtml(ctx.name)}</strong> is in <strong style="color:#82c91e;">your own faction</strong>${ctx.warCtx && ctx.warCtx.myFactionName ? ' (' + escapeHtml(ctx.warCtx.myFactionName) + ')' : ''} — no attack strategy.
                        <span style="color:#888;">Build read: ${escapeHtml(build.label)} (${build.confidence}) • ${escapeHtml(status.text)} • last action ${escapeHtml(activity)}</span>
                    </div>
                    <button id="twa-profile-close-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer;" title="Hide for this profile">✕</button>
                </div>
            `;
            return;
        }

        const attackWon = Number(ctx.pstats.attackswon) || 0;
        const attackLost = Number(ctx.pstats.attackslost) || 0;
        const attackSample = attackWon + attackLost;
        const attackWinRate = attackSample > 0 ? attackWon / attackSample : null;

        const threat = computeTargetThreat({
            ratio: ctx.ratio,
            defRate: build.defRate,
            lastActionSecs: ctx.lastActionSecs,
            warTarget: ctx.warTarget,
            factionLeader: factionLeader,
            attackWinRate: attackWinRate,
            attackSample: attackSample
        });

        const myBuild = classifyMyBuild(ctx.myBs);
        const matchup = myBuild ? getMatchupNote(myBuild.key, build.key) : '';
        const plan = buildTargetPlan(ctx, build, ctx.warTarget, myBuild);

        // --- evidence bullets ---
        const bullets = [];

        if (ctx.tbs) {
            let edge = '';
            if (ctx.ratio !== null) {
                edge = ctx.ratio >= 1
                    ? ' — they hold a <strong>' + ctx.ratio.toFixed(2) + '×</strong> stat edge'
                    : ' — you hold a <strong>' + (1 / Math.max(0.01, ctx.ratio)).toFixed(2) + '×</strong> stat edge';
            }
            bullets.push('BSP projects <strong>~' + formatShortNumber(ctx.tbs) + ' TBS</strong> (±15%)' + edge +
                (ctx.myTotal ? ' vs your ' + formatShortNumber(ctx.myTotal) + '.' : '.'));
        } else {
            bullets.push('No BSP projection for this target — the plan below uses public career history, activity and war context only.');
        }

        if (build.evidence.length) {
            bullets.push('<strong>Build read: ' + build.label + '</strong> (' + build.confidence + ' confidence) — ' + build.evidence.join('; ') + '.');
        } else {
            bullets.push('Not enough public attack history to infer a build — treat them as balanced and verify with the first hit.');
        }

        const mySpeed = Number(ctx.myBs && ctx.myBs.speed) || 0;
        if (ctx.myTotal > 0 && mySpeed > 0) {
            const spdPct = Math.round((mySpeed / ctx.myTotal) * 100);
            const speedRead = spdPct >= 28
                ? 'you should move first against slow builds, so Flash is usually a wasted turn'
                : spdPct >= 22
                    ? 'roughly even — a temp only pays off against faster builds'
                    : 'you are likely slower, so a Speed/Dex temp earns its slot';
            bullets.push('Speed check: your Speed is <strong>' + spdPct + '%</strong> of your battle stats — ' + speedRead + '.');
        }

        if (build.defRate !== null) {
            const dr = Math.round(build.defRate * 100);
            bullets.push('Career defends: <strong>' + dr + '% hold</strong> over ' + formatNumber(build.defends) + ' fights — ' +
                (dr >= 30 ? 'durable: bring Piercing and patience.' : dr >= 15 ? 'average: standard openers work.' : 'soft: attackers beat them regularly.'));
        } else {
            bullets.push('No career defends recorded yet — durability unknown; assume they can hold a hit.');
        }

        if (attackSample >= 50) {
            bullets.push('Offensive record: <strong>' + Math.round((attackWinRate || 0) * 100) + '% win rate</strong> over ' + formatNumber(attackSample) + ' attacks — ' +
                (attackWinRate >= 0.70 ? 'active, successful attacker; expect retaliation.' : attackWinRate >= 0.50 ? 'average aggressor.' : 'loses a lot of fights; farmable when offline.'));
        } else if (attackSample > 0) {
            bullets.push('Small offensive sample (' + formatNumber(attackSample) + ' attacks) — the win-rate signal is weak.');
        } else {
            bullets.push('No recorded attacks — this may be a farm or storage account.');
        }

        if (build.specialTotal >= 200) {
            const ammo = build.ammo;
            const ranked = [
                ['Piercing', ammo.piercing],
                ['Hollow Point', ammo.hollow],
                ['Tracer', ammo.tracer],
                ['Incendiary', ammo.incendiary]
            ].filter(function(x) { return x[1] > 0; }).sort(function(a, b) { return b[1] - a[1]; });
            if (ranked.length) {
                const top = ranked[0];
                const share = Math.round((top[1] / build.specialTotal) * 100);
                const advice = top[0] === 'Piercing'
                    ? 'they build to punch through armor — wear armor and race damage'
                    : top[0] === 'Hollow Point'
                        ? 'damage-focused — full armor matters'
                        : top[0] === 'Tracer'
                            ? 'accuracy-focused — expect fewer misses'
                            : 'armor-burn — bring spare armor';
                bullets.push('Ammo habit: <strong>' + share + '% ' + top[0] + '</strong> across ' + formatNumber(build.specialTotal) + ' special rounds — ' + advice + '.');
            }
        }

        if (ctx.warTarget) {
            bullets.push('⚔️ <strong>Active Ranked War target</strong> — faction <strong>' + escapeHtml(ctx.warCtx.enemyFactionName || ('#' + ctx.factionId)) + '</strong>. War hits count; mugs do not.');
        }

        if (ctx.h2h && ctx.h2h.total > 0) {
            let h2hLine = '📜 Your record: <strong>' + ctx.h2h.w + 'W - ' + ctx.h2h.l + 'L</strong>' +
                (ctx.h2h.d ? ' (' + ctx.h2h.d + ' stalemate' + (ctx.h2h.d > 1 ? 's' : '') + ')' : '') + '.';
            if (ctx.h2h.last) {
                const lf = ctx.h2h.last;
                const outcome = lf.outcome === 'win' ? 'win' : (lf.outcome === 'loss' ? 'loss' : 'draw');
                h2hLine += ' Last: <strong>' + outcome + '</strong>' +
                    (lf.secsAgo !== null ? ' ' + twaFmtAgo(lf.secsAgo) : '') +
                    (lf.ff ? ' at ' + lf.ff.toFixed(2) + '× FF' : '') +
                    ' (' + escapeHtml(lf.result) + ').';
            }
            bullets.push(h2hLine);
        }

        bullets.push('Timing: <strong>' + escapeHtml(status.text) + '</strong>' +
            (ctx.lastActionSecs !== null ? ' • last action <strong>' + activity + '</strong>' : '') + '.');

        if (ctx.revivable) {
            bullets.push('⛔ <strong>Revives are OPEN</strong> — coordinate with a faction reviver for a re-hit after revive.');
        }

        if (ctx.ff) {
            bullets.push('Estimated respect: <strong>' + ctx.ff.toFixed(2) + '× FF</strong>' +
                (ctx.warTarget ? ' plus war score.' : (ctx.ff < 1.2 ? ' — near the 1.0× floor; use this for chains, not respect.' : '.')));
        }

        if (matchup) {
            bullets.push('<strong>Your ' + myBuild.label + ' vs their ' + build.label + ':</strong> ' + matchup);
        }

        const buff = shouldSuggestBuff(ctx) ? chooseTargetBuff(ctx) : null;
        if (buff) {
            bullets.push('<strong>Damage lever: ' + buff.name + '</strong> — ' + buff.effect + ', ' + buff.why + '. Needs Bachelor of Biology (BIO3420).');
        } else if (ctx.ratio !== null && ctx.ratio < 0.85) {
            bullets.push('Needles are pricey — at <strong>' + Math.round(ctx.ratio * 100) + '%</strong> of your TBS, skip them and bank the win.');
        }

        if (!ctx.myTotal) {
            bullets.push('Your battle stats are not cached yet — click <strong>Full Strategy</strong> once (or Analyze in the dashboard) to enable the ratio and Fair Fight estimate.');
        }

        const threatParts = threat.parts.map(function(x) {
            return x.label + ' ' + x.pts + '/' + x.max;
        }).join(' • ');

        const chips = [];
        chips.push('TBS ' + (ctx.tbs ? '~' + formatShortNumber(ctx.tbs) + ' <span style="color:#888;">(±15%)</span>' : 'N/A'));
        if (ctx.ratio !== null) chips.push('vs you ' + Math.round(ctx.ratio * 100) + '%');
        if (ctx.ff) chips.push('FF ~' + ctx.ff.toFixed(2) + '×');
        chips.push('Last action ' + escapeHtml(activity));
        chips.push('Status ' + escapeHtml(status.state));
        chips.push('Build ' + escapeHtml(build.label) + ' <span style="color:#888;">(' + build.confidence + ')</span>');
        if (ctx.warTarget) chips.push('<strong style="color:#ff5252;">⚔️ WAR TARGET</strong>');

        wrapper.innerHTML = `
            <div style="background:#333333; border:1px solid #444444; border-top:3px solid ${threat.fill}; border-radius:0; box-shadow:0 1px 4px rgba(0,0,0,0.4);">
                <div style="background:linear-gradient(180deg,#555555 0%,#333333 100%); padding:5px 10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; border-radius:0;">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span style="font-size:13px;">⚔️</span>
                        <strong style="color:#ff5252; font-size:11px; text-transform:uppercase; letter-spacing:0.5px;">Target Dossier:</strong>
                        <strong style="color:#fff; font-size:12px;">${escapeHtml(ctx.name)}</strong>
                        <span style="color:#888;">[${escapeHtml(ctx.targetId)}] Lvl ${escapeHtml(String(ctx.lvl))} • ${escapeHtml(ctx.rank)} • ${escapeHtml(ctx.faction)}</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <span style="display:inline-flex;align-items:center;background:${threat.fill}; color:${threat.ink}; font-weight:bold; font-size:10px; padding:0 8px; line-height:18px; border-radius:10px; white-space:nowrap;">THREAT ${threat.score}/100 • ${threat.band}</span>
                        <button id="twa-profile-full-strategy-btn" style="background:#82c91e; color:#000; font-weight:bold; font-size:10px; border:none; border-radius:0; padding:3px 8px; cursor:pointer; white-space:nowrap;">Full Strategy</button>
                        <button id="twa-profile-close-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer;" title="Hide for this profile">✕</button>
                    </div>
                </div>
                <div style="padding:8px 10px; border-top:1px solid #444444; background:#383838; border-radius:0;">
                    <div style="display:flex; flex-wrap:wrap; gap:12px; margin-bottom:6px; font-size:11px; color:#ddd;">
                        ${chips.map(function(c) { return twaPill(c); }).join('')}
                    </div>
                    <div style="font-size:12px; color:#f2f2f2; margin-bottom:4px; padding-left:10px; border-left:2px solid ${threat.fill};">
                        <strong style="color:#ff5252;">PLAN:</strong> ${escapeHtml(plan)}
                    </div>
                    <details style="margin-top:6px;">
                        <summary style="cursor:pointer; color:#d5d5d5; font-size:11px;">Why this plan? — evidence, threat score &amp; timing</summary>
                        <div style="margin-top:6px; color:#ccc; line-height:1.5; font-size:11px;">
                            ${bullets.map(function(b) { return '<div style="margin:3px 0; padding-left:10px; border-left:2px solid #444444;">• ' + b + '</div>'; }).join('')}
                            <div style="margin-top:6px; color:#888; font-size:10px;">Threat score: ${threatParts} = <strong style="color:#fff;">${threat.score}/100</strong>. Inferences are probabilistic — verify with the first hit.</div>
                        </div>
                    </details>
                </div>
            </div>
        `;
    }

    function wireProfileBarButtons(wrapper, targetId) {
        const fullBtn = wrapper.querySelector('#twa-profile-full-strategy-btn');
        if (fullBtn) {
            fullBtn.addEventListener('click', function(e) {
                e.preventDefault();
                const input = twaEl('enemyIdInput');
                if (input) input.value = targetId;
                toggleModal();
                switchTwaTab('war');
                scoutEnemy();
            });
        }
        const closeBtn = wrapper.querySelector('#twa-profile-close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', function(e) {
                e.preventDefault();
                dismissedProfileIds.add(targetId);
                wrapper.remove();
            });
        }
    }

    function profileBarError(message) {
        return `<div style="background:#333333; border:1px solid #444444; border-left:3px solid #f44336; border-radius:0; padding:8px 10px;">⚔️ <strong style="color:#f44336;">Torn Advisor:</strong> ${escapeHtml(redactKey(message || 'Profile lookup failed'))}</div>`;
    }

    // =========================================================================
    // Profile Page Strategy Bar — injected on torn.com/profiles.php?XID=<id>.
    // Shows target intel (BSP-predicted stats, Fair Fight, threat verdict) and
    // a concrete "how to beat them" plan. "Full Strategy" opens the dashboard
    // scout (with combat-log history) pre-filled with this target.
    // =========================================================================
    function checkAndInjectProfileBar() {
        if (!twaOnPage('profiles')) return; // profiles.php?XID=…

        const targetId = (new URL(window.location.href).searchParams.get('XID') || '').replace(/[^0-9]/g, '');
        if (!targetId) return;
        if (dismissedProfileIds.has(targetId)) return;

        // Don't render a "how to beat myself" bar on my own profile.
        const myId = globalPlayerData && globalPlayerData.player_id ? String(globalPlayerData.player_id) : null;
        if (myId && myId === targetId) return;

        const existing = document.getElementById('twa-profile-bar');
        if (existing) {
            if (existing.isConnected && existing.dataset.twaXid === targetId) return; // already showing this target
            existing.remove();
        }

        const targetContainer = findTornContentContainer();
        if (!targetContainer) return;

        const key = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_torn_key', '') : '') || '';

        const wrapper = document.createElement('div');
        wrapper.id = 'twa-profile-bar';
        wrapper.dataset.twaXid = targetId;
        wrapper.setAttribute('style', 'margin: 6px 0 10px 0; font-family: Arial, sans-serif; box-sizing: border-box; color: #f2f2f2; font-size: 11px;');
        wrapper.innerHTML = `<div style="background:#333333; border:1px solid #444444; border-left:3px solid #82c91e; border-radius:0; padding:8px 10px;">⚔️ <strong style="color:#ff5252;">Torn Advisor:</strong> Building target dossier for ID ${escapeHtml(targetId)}…</div>`;

        if (targetContainer.firstChild) {
            targetContainer.insertBefore(wrapper, targetContainer.firstChild);
        } else {
            targetContainer.appendChild(wrapper);
        }

        if (!key) {
            wrapper.innerHTML = `<div style="background:#333333; border:1px solid #444444; border-left:3px solid #f44336; border-radius:0; padding:8px 10px;">⚔️ <strong style="color:#f44336;">Torn Advisor:</strong> Enter your Torn API key in the ⚔️ Torn Advisor dashboard to see target strategy bars.</div>`;
            return;
        }

        renderProfileStrategyBar(wrapper, targetId, key);
    }

    async function renderProfileStrategyBar(wrapper, targetId, key) {
        const render = function(html) { wrapper.innerHTML = html; };

        try {
            const [profileResult, bspResult] = await Promise.allSettled([
                twaFetch(`https://api.torn.com/user/${encodeURIComponent(targetId)}?selections=profile,personalstats&key=${encodeURIComponent(key)}`),
                twaBsp(key, targetId)
            ]);

            if (profileResult.status !== 'fulfilled' || !profileResult.value) {
                const reason = profileResult.status === 'rejected' && profileResult.reason ? profileResult.reason.message : 'Profile lookup failed';
                render(profileBarError(reason));
                return;
            }

            const profileData = profileResult.value;
            if (profileData.error) {
                render(profileBarError(profileData.error.error || 'Profile lookup failed'));
                return;
            }

            // --- target predicted stats (TDup BSP); failure is not fatal ---
            let parsedBsp = bspResult.status === 'fulfilled' ? bspResult.value : null;
            if (typeof parsedBsp === 'string') {
                try { parsedBsp = JSON.parse(parsedBsp); } catch (e) { parsedBsp = null; }
            }
            let tbs = 0;
            let bspBss = 0;
            if (parsedBsp) {
                tbs = Math.round(Number(parsedBsp.TBS || parsedBsp.TBS_Raw || parsedBsp.EstimatedStats || parsedBsp.Result) || 0);
                bspBss = Number(parsedBsp.BSS) || 0;
            }

            // --- my reference stats (live session or the GM cache) ---
            const myBs = getProfileMyStats();
            const myTotal = (Number(myBs.strength) || 0) + (Number(myBs.defense) || 0) +
                            (Number(myBs.speed) || 0) + (Number(myBs.dexterity) || 0);

            let ratio = null;
            let ff = null;
            if (myTotal > 0 && tbs > 0) {
                ratio = tbs / myTotal;
                ff = estimateFairFight(myBs, tbs, bspBss);
            }

            const factionId = String((profileData.faction && profileData.faction.faction_id) || '');
            const warCtx = await getProfileWarContext(key);
            const myFactionId = String(
                (warCtx && warCtx.myFactionId) ||
                (globalPlayerData && globalPlayerData.faction && globalPlayerData.faction.faction_id) ||
                ''
            );

            const ctx = {
                name: profileData.name || ('Player ' + targetId),
                targetId: String(targetId),
                lvl: profileData.level || '?',
                rank: profileData.rank || 'Unknown',
                faction: (profileData.faction && profileData.faction.faction_name) || 'No faction',
                factionId: factionId,
                profileData: profileData,
                pstats: profileData.personalstats || {},
                tbs: tbs,
                bspBss: bspBss,
                ratio: ratio,
                ff: ff,
                myBs: myBs,
                myTotal: myTotal,
                status: twaStatusTiming(profileData.status),
                lastActionSecs: twaLastActionSecs(profileData),
                revivable: profileData.revivable === 1,
                warCtx: warCtx,
                warTarget: !!(warCtx && warCtx.active && factionId && factionId === String(warCtx.enemyFactionId)),
                sameFaction: !!(myFactionId && factionId === myFactionId),
                h2h: buildProfileH2H(String(targetId))
            };

            renderTargetDossier(wrapper, ctx);
            wireProfileBarButtons(wrapper, targetId);
        } catch (err) {
            console.error('[TornWarAdvisor] Profile bar failed:', redactKey(err && err.message ? err.message : err));
            render(profileBarError(err && err.message ? err.message : err));
        }
    }


    initAdvisorUI();

        // Register the profile-page strategy bar with the SPA observer
        // (top-level runEmbedChecks picks this up after SPA navigation).
        profileBarInjector = checkAndInjectProfileBar;

        // Single, minimal, namespaced bridge for the native Torn-page embeds.
        // Generic helpers (raw fetcher, BSP requester) are deliberately NOT
        // exported: page scripts must not be able to spend the user's API key
        // or reach for the whole fetch pipeline via window.
        window.TornWarAdvisor = Object.freeze({
            version: TWA_VERSION,
            getPlayerData: () => globalPlayerData,
            getEquipment: () => globalEquipment,
            getStocks: () => (globalPlayerData && globalPlayerData.stocks ? globalPlayerData.stocks : {}),
            getStockMarket: () => globalStockMarket,
            getBars: () => globalBarsData || {},
            getBattlestats: () => (typeof GM_getValue === 'function' ? JSON.parse(GM_getValue('twa_cached_battlestats', '{}') || '{}') : {}),
            getPerks: () => (globalPlayerData && globalPlayerData.perks ? globalPlayerData.perks : (typeof GM_getValue === 'function' ? JSON.parse(GM_getValue('twa_cached_perks', '{}') || '{}') : {})),
            getActiveGym: () => (globalPlayerData && globalPlayerData.gym ? globalPlayerData.gym : (typeof GM_getValue === 'function' ? JSON.parse(GM_getValue('twa_cached_gym', '{}') || '{}') : {})),
            openDashboard: (tab) => {
                toggleModal();
                if (tab) setTimeout(() => switchTwaTab(tab), 100);
            },
            refresh: () => startAnalysis()
        });

    }

    // =========================================================================
    // Native Torn UI Embed: Weapon Mods Recommendation on itemsMods page
    // URL: https://www.torn.com/page.php?sid=itemsMods
    // =========================================================================
    // Mod-tier view for the native embed and the ammo-shop verdict. Reads the
    // shared MOD_TIER_PLANS source (see getArchetypeModPlan) — no second copy
    // of the tier lists lives here any more.
    function getModSynergyData(goal) {
        const plan = getArchetypeModPlan(goal);
        return {
            title: plan.title,
            // Short copy for the compact in-page embed.
            tacticalSynergy: plan.synergyShort,
            sTier: plan.sTier,
            aTier: plan.aTier,
            bTier: plan.bTier,
            avoid: plan.avoid
        };
    }

    function checkAndInjectItemsModsAdvisor() {
        if (!twaOnPage('itemsmods')) return;
        const existing = document.getElementById('twa-native-mods-advisor');
        if (existing) {
            if (existing.isConnected) return;
            existing.remove(); // stale leftover from a page swap — rebuild it
        }

        const targetContainer = findTornContentContainer();
        if (!targetContainer) return;

        console.log('[TornWarAdvisor] Detected itemsMods page. Injecting Torn-themed Weapon Mods Advisor...');

        const savedGoal = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_selected_goal', '') : '') || 'baldr_dex';
        let isExpanded = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_mods_expanded', false) : false);

        const wrapper = document.createElement('div');
        wrapper.id = 'twa-native-mods-advisor';
        wrapper.setAttribute('style', 'margin: 6px 0 10px 0; font-family: Arial, sans-serif; box-sizing: border-box;');

        function renderNativeAdvisor(currentGoal) {
            const data = getModSynergyData(currentGoal);
            const sTierQuickSummary = data.sTier.map(m => m.name.split('/')[0].trim()).join(' • ');

            wrapper.innerHTML = `
                <div style="background: #333333; border: 1px solid #444444; border-top: 3px solid #82c91e; border-radius:0; box-shadow: 0 1px 4px rgba(0,0,0,0.4); color: #f2f2f2; font-size: 11px;">
                    <!-- Ultra Compact Top Bar (Always Visible) -->
                    <div style="background: linear-gradient(180deg, #555555 0%, #333333 100%); padding: 5px 10px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-size:13px;">🔧</span>
                            <strong style="color:#ff5252; text-transform:uppercase; letter-spacing:0.5px; font-size:11px;">Mods Advisor:</strong>
                            <select id="twa-native-goal-select" style="background:#191919; color:#fff; border:1px solid #444; border-radius:0; padding:2px 6px; font-size:11px; cursor:pointer;">
                                <option value="baldr_dex" ${currentGoal.includes('dex') ? 'selected' : ''}>💨 Dex Rogue</option>
                                <option value="baldr_def" ${currentGoal.includes('def') ? 'selected' : ''}>🛡️ Def Tank</option>
                                <option value="baldr_str" ${currentGoal.includes('str') ? 'selected' : ''}>🏋️ Str One-Punch</option>
                                <option value="baldr_spd" ${currentGoal.includes('spd') ? 'selected' : ''}>⚡ Speed Demon</option>
                                <option value="pure_balanced" ${currentGoal === 'pure_balanced' ? 'selected' : ''}>⚖️ Balanced (1:1:1:1)</option>
                            </select>
                            ${twaPill('<span style="color:#b3b3b3;">Best</span> <strong style="color:#ff8a80;">' + sTierQuickSummary + '</strong>')}
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <button id="twa-toggle-details-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer; font-weight:bold;">
                                ${isExpanded ? '▲ Hide Details' : '▼ Details'}
                            </button>
                            <button id="twa-open-dashboard-btn" style="background:#82c91e; color:#000; font-weight:bold; font-size:10px; border:none; border-radius:0; padding:3px 8px; cursor:pointer;">
                                Dashboard
                            </button>
                        </div>
                    </div>

                    <!-- Collapsible Details Panel (Hidden by default or toggled) -->
                    <div id="twa-native-details" style="display: ${isExpanded ? 'block' : 'none'}; padding: 8px 10px; border-top: 1px solid #444444; background: #383838;">
                        <div style="color: #bbb; font-size: 11px; margin-bottom: 6px; line-height: 1.4;">
                            <span style="color:#ff5252; font-weight:bold;">Tactical Synergy:</span> ${data.tacticalSynergy}
                        </div>

                        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 6px;">
                            <!-- S-Tier -->
                            <div style="background: #383838; border: 1px solid #4a4a4a; border-left: 2px solid #82c91e; border-radius:0; padding: 6px 8px;">
                                <div style="font-weight:bold; color:#ff5252; font-size:10px; margin-bottom:3px; text-transform:uppercase;">
                                    ★ S-Tier (Mandatory)
                                </div>
                                ${data.sTier.map(m => `
                                    <div style="margin-bottom:3px; line-height:1.3;">
                                        <strong style="color:#fff;">${m.name}</strong> <span style="color:#888; font-size:10px;">[${m.slot}]</span>
                                        <div style="color:#aaa; font-size:10px;">${m.note}</div>
                                    </div>
                                `).join('')}
                            </div>

                            <!-- A-Tier -->
                            <div style="background: #383838; border: 1px solid #4a4a4a; border-left: 2px solid #82c91e; border-radius:0; padding: 6px 8px;">
                                <div style="font-weight:bold; color:#82c91e; font-size:10px; margin-bottom:3px; text-transform:uppercase;">
                                    ✓ A-Tier (High Synergy)
                                </div>
                                ${data.aTier.map(m => `
                                    <div style="margin-bottom:3px; line-height:1.3;">
                                        <strong style="color:#fff;">${m.name}</strong> <span style="color:#888; font-size:10px;">[${m.slot}]</span>
                                        <div style="color:#aaa; font-size:10px;">${m.note}</div>
                                    </div>
                                `).join('')}
                            </div>

                            <!-- Avoid -->
                            <div style="background: #383838; border: 1px solid #4a4a4a; border-left: 2px solid #f44336; border-radius:0; padding: 6px 8px;">
                                <div style="font-weight:bold; color:#f44336; font-size:10px; margin-bottom:3px; text-transform:uppercase;">
                                    ✕ Avoid
                                </div>
                                ${data.avoid.map(m => `
                                    <div style="margin-bottom:3px; line-height:1.3;">
                                        <strong style="color:#ff8a80;">${m.name}</strong> <span style="color:#888; font-size:10px;">[${m.slot}]</span>
                                        <div style="color:#888; font-size:10px;">${m.note}</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                </div>
            `;

            // Attach event listeners inside the native advisor
            const selectEl = wrapper.querySelector('#twa-native-goal-select');
            if (selectEl) {
                selectEl.addEventListener('change', (e) => {
                    const newGoal = e.target.value;
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_selected_goal', newGoal);
                    renderNativeAdvisor(newGoal);
                    // Same as #goalSelector: the Gym Advisor panel reads the
                    // goal for FOCUS, so it must re-render on this path too.
                    if (typeof twaGymPanelRefresh === 'function') twaGymPanelRefresh();
                });
            }

            const toggleBtn = wrapper.querySelector('#twa-toggle-details-btn');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    isExpanded = !isExpanded;
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_mods_expanded', isExpanded);
                    renderNativeAdvisor(currentGoal);
                });
            }

            const openBtn = wrapper.querySelector('#twa-open-dashboard-btn');
            if (openBtn) {
                openBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.TornWarAdvisor) window.TornWarAdvisor.openDashboard('gear');
                });
            }
        }

        renderNativeAdvisor(savedGoal);

        // Prepend above the weapon mods list
        if (targetContainer.firstChild) {
            targetContainer.insertBefore(wrapper, targetContainer.firstChild);
        } else {
            targetContainer.appendChild(wrapper);
        }
    }

    // Keep the launcher & native embeds present through Torn's SPA navigation.
    // =========================================================================
    // Native Embed Helpers: Data Retrieval from Cache / Runtime
    // =========================================================================
    function getStoredData(key, fallback) {
        if (typeof GM_getValue !== 'undefined') {
            const raw = GM_getValue(key, null);
            if (raw) {
                try { return JSON.parse(raw); } catch (e) { return fallback; }
            }
        }
        return fallback;
    }

    // =========================================================================
    // =========================================================================
    // Re-render hook for the Gym Advisor panel.
    //
    // renderGymCard() is declared INSIDE checkAndInjectGymAdvisor(), so the
    // dashboard's goal/ratio change handler (initAdvisorUI) cannot call it
    // directly — it is simply not in scope there. The panel registers itself
    // here instead; this binding is top-level so both sides can see it.
    // Stays null until the panel has been injected (e.g. off the gym page).
    // =========================================================================
    let twaGymPanelRefresh = null;

    // Goal -> target stat percentages. SINGLE SOURCE OF TRUTH shared by the
    // GymIQ engine (advisor "Train Next") and the Gym Advisor panel (FOCUS),
    // so the two can never disagree about which stat is most behind.
    //
    // MUST stay at TOP-LEVEL scope: the gym panel lives outside the dashboard
    // closure (same trap as normalizeTornUserPayload / getDataAgeHtml below).
    //
    // bs = { str, def, spd, dex } current values. Unknown or empty goal falls
    // back to equal 25%, which reproduces the old "lowest raw stat" behaviour.
    // =========================================================================
    function getGoalTargetPercents(goal, bs) {
        const str = Number(bs && bs.str) || 0;
        const def = Number(bs && bs.def) || 0;
        const spd = Number(bs && bs.spd) || 0;
        const dex = Number(bs && bs.dex) || 0;
        const equal = { str: 0.25, def: 0.25, spd: 0.25, dex: 0.25 };

        switch (String(goal || '')) {
            // Baldr 100 : 80 : 72 : 72  ->  /324
            case 'baldr_dex':  return { dex: 100/324, def: 80/324, str: 72/324, spd: 72/324 };
            case 'baldr_def':  return { def: 100/324, dex: 80/324, str: 72/324, spd: 72/324 };
            case 'baldr_str':  return { str: 100/324, spd: 80/324, def: 72/324, dex: 72/324 };
            case 'baldr_spd':  return { spd: 100/324, str: 80/324, def: 72/324, dex: 72/324 };

            case 'pure_balanced': return equal;

            // Hank 100 : 80 : 80 : 28 max (dump stat at 9%)
            case 'hank_dex':   return { dex: 0.35, spd: 0.28, str: 0.28, def: 0.09 };
            case 'hank_def':   return { def: 0.35, str: 0.28, spd: 0.28, dex: 0.09 };
            case 'hank_str':   return { str: 0.35, def: 0.28, dex: 0.28, spd: 0.09 };
            case 'hank_spd':   return { spd: 0.35, def: 0.28, dex: 0.28, str: 0.09 };

            // Goals whose primary/secondary follow the player's own stat order.
            case 'baldr_ratio':
            case 'gymi_heavy_specialist': {
                const pairs = [
                    { key: 'str', val: str }, { key: 'def', val: def },
                    { key: 'spd', val: spd }, { key: 'dex', val: dex }
                ].sort((a, b) => b.val - a.val);
                if (String(goal) === 'baldr_ratio') {
                    equal[pairs[0].key] = 100/324;
                    equal[pairs[1].key] = 80/324;
                    equal[pairs[2].key] = 72/324;
                    equal[pairs[3].key] = 72/324;
                } else {
                    equal[pairs[0].key] = 0.322;
                    equal[pairs[1].key] = 0.226;
                    equal[pairs[2].key] = 0.226;
                    equal[pairs[3].key] = 0.226;
                }
                return equal;
            }

            // 'se_rush' and anything unrecognised: single-stat advice lives in
            // updateGoalRoadmap's own branch, so keep the neutral default here.
            default:
                return equal;
        }
    }

    // Torn's v1 user endpoint returns bars/perks/gym/workstats/battlestats as
    // FLAT top-level fields (energy, happy, active_gym, education_perks,
    // manual_labor, strength, ...), NOT nested under data.bars / data.perks /
    // data.gym / data.workstats / data.battlestats. Both the dashboard and the
    // gym panel read the nested shape, so normalize once at the transport
    // boundary - the money selection already needed this (see the
    // money_onhand comment in startAnalysis), and these five did not get it.
    // Idempotent: never overwrites a response that already carries the key.
    // MUST stay at TOP-LEVEL scope: fetchGymLive (gym panel) lives outside the
    // dashboard closure and would throw ReferenceError otherwise.
    function normalizeTornUserPayload(data) {
        if (!data || typeof data !== 'object' || data.error) return data;
        if (!data.bars && (data.energy || data.nerve || data.happy || data.life)) {
            data.bars = {
                energy: data.energy || {},
                nerve: data.nerve || {},
                happy: data.happy || {},
                life: data.life || {}
            };
        }
        if (!data.battlestats && (data.strength != null || data.dexterity != null)) {
            data.battlestats = {
                strength: data.strength || 0,
                defense: data.defense || 0,
                speed: data.speed || 0,
                dexterity: data.dexterity || 0
            };
        }
        if (!data.gym && data.active_gym != null) {
            data.gym = { active_gym: data.active_gym };
        }
        if (!data.perks) {
            // Flat <bucket>_perks arrays -> one buckets object keyed the way
            // computeGymModifiers / GYM_PERK_SOURCE_LABELS expect.
            const PERK_BUCKETS = {
                book_perks: 'book', education_perks: 'education',
                enhancer_perks: 'enhancer', faction_perks: 'faction',
                job_perks: 'job', merit_perks: 'merits',
                property_perks: 'property', hobby_perks: 'hobby',
                stock_perks: 'stock'
            };
            const perks = {};
            let any = false;
            Object.entries(PERK_BUCKETS).forEach(([flatKey, bucket]) => {
                if (Array.isArray(data[flatKey])) { perks[bucket] = data[flatKey]; any = true; }
            });
            if (any) data.perks = perks;
        }
        if (!data.workstats && (data.manual_labor != null || data.intelligence != null || data.endurance != null)) {
            data.workstats = {
                manual_labor: data.manual_labor || 0,
                intelligence: data.intelligence || 0,
                endurance: data.endurance || 0
            };
        }
        return data;
    }

    // "Data X ago" chip for native panels: they render from the GM cache, so
    // users should know how old that data is (and when to re-run Analyze).
    // NOTE: must stay at TOP-LEVEL scope — the native panels (ammo, merits,
    // items, stocks) call this from outside the dashboard closure. Losing this
    // definition made exactly those four panels crash on injection.
    function getDataAgeHtml() {
        const ts = Number((typeof GM_getValue !== 'undefined' ? GM_getValue('twa_last_analysis', 0) : 0)) || 0;
        if (!ts) return twaPill('<span style="color:#ffb74d;">no data yet</span> <span style="color:#b3b3b3;">run Analyze</span>', TWA_CHIP_WARN);
        const mins = Math.round((Date.now() - ts) / 60000);
        const label = mins < 1 ? 'just now' : (mins < 60 ? mins + 'm ago' : Math.round(mins / 60) + 'h ago');
        return twaPill('<span style="color:#b3b3b3;">data ' + label + '</span>');
    }

    // =========================================================================
    // Stock plan engine: owned-block detection + TornStats-style ROI ranking.
    // Methodology mirrors tornstats.com/stocks/rankings (login-gated, so we
    // replicate it with official API data instead of scraping): weekly benefit
    // value ÷ benefit-block cost (requirement × live share price). Benefits we
    // can price from cached market data (FHG/PRN item payouts, MCS energy via
    // energy-can prices) are COMPUTED; the rest fall back to conservative
    // community tier estimates so ordering stays sensible offline.
    //
    // REGRESSION NOTE: the pre-5.4 stock-ID map was from the OLD (pre-2019)
    // stock market and was wrong for every benefit stock (e.g. it claimed
    // SYM=11/FHG=19; the real market IDs are SYM=16/FHG=15). A later partial
    // fix still shifted IDs 20+ (BAG was mapped to 24, MCS to 26) and kept the
    // retired TNG/TNE tickers at 28/29. Rebuilt in 5.6.19 from two independent
    // live-API consumers (R4G3RUNN3R's Stock Investment Advisor and the
    // "Live Stock Roi" script), which agree on all 35 IDs. Live data from
    // torn/?selections=stocks is keyed by stock ID and includes the acronym —
    // it is always authoritative; this map is only for offline caches.
    // =========================================================================
    const TORN_STOCK_ID_FALLBACK = {
        1: 'TSB', 2: 'TCI', 3: 'SYS', 4: 'LAG', 5: 'IOU', 6: 'GRN',
        7: 'THS', 8: 'YAZ', 9: 'TCT', 10: 'CNC', 11: 'MSG', 12: 'TMI',
        13: 'TCP', 14: 'IIL', 15: 'FHG', 16: 'SYM', 17: 'LSC', 18: 'PRN',
        19: 'EWM', 20: 'TCM', 21: 'ELT', 22: 'HRG', 23: 'TGP', 24: 'MUN',
        25: 'WSU', 26: 'IST', 27: 'BAG', 28: 'EVL', 29: 'MCS', 30: 'WLT',
        31: 'TCC', 32: 'ASS', 33: 'CBD', 34: 'LOS', 35: 'PTS'
    };

    // Benefit-block share requirements, verified against the Torn wiki
    // (wiki.torn.com/wiki/Stock_Market, checked 2026-11). All 35 stocks that
    // offer a benefit are listed here — the pre-5.6.19 table covered only 22,
    // so BAG (owned by many players for the ammo pack) and the newer CBD were
    // invisible, and eleven passive perks never appeared at all. The live API
    // benefit.requirement overrides these whenever available.
    const TORN_BENEFIT_REQUIREMENTS = {
        // active dividends
        SYM: 500000, FHG: 2000000, LSC: 500000, MCS: 350000, EVL: 100000,
        TCT: 100000, PRN: 1000000, ASS: 1000000, MUN: 5000000, PTS: 10000000,
        HRG: 10000000, GRN: 500000, IOU: 3000000, TMI: 6000000, CNC: 7500000,
        TSB: 3000000, EWM: 1000000, THS: 150000, LAG: 750000, TCC: 7500000,
        BAG: 3000000, CBD: 350000,
        // passive perks (one block, binary)
        TCI: 1500000, IST: 100000, ELT: 5000000, IIL: 1000000, LOS: 7500000,
        MSG: 300000, SYS: 3000000, TCP: 1000000, TCM: 1000000, TGP: 2500000,
        WSU: 1000000, WLT: 9000000, YAZ: 1000000
    };

    // Offline fallback (%/yr) used ONLY before the first Analyze (no live
    // block cost available), or when the API key cannot read prices. Refreshed
    // in 5.6.19 from the 30 Nov 2026 market snapshot — the old table held six
    // stale entries (SYM was listed at 26.9% when the live block yielded 60.9%,
    // TCT 19.6% vs 36.7%), which reordered the list on a fresh install.
    const TORN_STOCK_FALLBACK_ANNUAL_ROI = {
        MCS: 0.767, SYM: 0.609, FHG: 0.405, TCT: 0.367, PRN: 0.312,
        GRN: 0.284, IOU: 0.264, THS: 0.262, MUN: 0.261,
        TMI: 0.217, HRG: 0.198, EWM: 0.190, TSB: 0.170, LSC: 0.165,
        CNC: 0.151, EVL: 0.125, ASS: 0.101, LAG: 0.039, TCC: 0.014
    };

    // The benefit stocks this advisor ranks. Order here is irrelevant — the
    // engine sorts by ROI.
    // Benefit stocks ranked by annual ROI. Two accuracy tiers:
    //  - "computed": annual benefit value derived from LIVE cached market
    //    prices (FHG/PRN item payouts, MCS energy via cheapest energy can).
    //  - "value est.": community-researched annual dollar value (Torn Stock
    //    Advisor 1.19.0 BENEFIT_VALUES + Torn wiki), divided by the live block
    //    cost. Replaces the old thin percentage guesses.
    //  - perkOnly stocks (TCI/IST and the constant-company perks): value
    //    depends on the player's own bank/education/company usage, so no honest
    //    single ROI exists — shown unranked instead of fake percentages.
    const TORN_STOCK_BENEFITS = [
        { acronym: 'MCS', name: 'Mc Smoogle Corporation', benefit: '+100 Energy every 7 days (accelerates training; caps at 10 blocks; valued via cheapest energy can at your live energy-drink perk multiplier)', computed: 'energy', maxIncrements: 10 },
        { acronym: 'FHG', name: 'Feathery Hotels Group', benefit: '1x Feathery Hotel Coupon (FHC) every 7 days', computed: 367 },
        { acronym: 'SYM', name: 'Symbiotic Ltd.', benefit: '1x Drug Pack every 7 days (10x Xanax or 10x Vicodin)', computed: 370, annualValue: 225422019, valueNote: 'fallback est.; live Drug Pack price used after Analyze' },
        { acronym: 'PRN', name: 'Performance Ribaldry', benefit: '1x Erotic DVD every 7 days', computed: 366 },
        { acronym: 'TSB', name: 'Torn & Shanghai Banking', benefit: '$50,000,000 cash every 31 days', computed: 'cash', cashPerCycle: 50000000 },
        { acronym: 'HRG', name: 'Home Retail Group', benefit: '1x Random Property every 31 days (equal 1/13 chance: Trailer → Private Island)', annualValue: 535207398, valueNote: 'E[wiki estate prices]×0.75 resale ÷13 ≈ $45.4M per 31d payout' },
        { acronym: 'THS', name: 'Torn City Health Service', benefit: '1x Box of Medical Supplies every 7 days', computed: 365 },
        { acronym: 'CNC', name: 'Crude & Co', benefit: '$80,000,000 cash every 31 days', computed: 'cash', cashPerCycle: 80000000 },
        { acronym: 'GRN', name: 'Grain', benefit: '$4,000,000 cash every 31 days', computed: 'cash', cashPerCycle: 4000000 },
        { acronym: 'TMI', name: 'TC Music Industries', benefit: '$25,000,000 cash every 31 days', computed: 'cash', cashPerCycle: 25000000 },
        { acronym: 'EWM', name: 'Eaglewood Mercenary', benefit: '1x Box of Grenades every 7 days', computed: 364 },
        { acronym: 'IOU', name: 'Insured On Us', benefit: '$12,000,000 cash every 31 days', computed: 'cash', cashPerCycle: 12000000 },
        { acronym: 'TCT', name: 'The Torn City Times', benefit: '$1,000,000 cash every 31 days', computed: 'cash', cashPerCycle: 1000000 },
        { acronym: 'MUN', name: 'Munster Beverage Corp.', benefit: '1x Six Pack of Energy Drink every 7 days', computed: 818, annualValue: 708852161, valueNote: 'fallback est.; live six-pack price used after Analyze' },
        { acronym: 'LSC', name: 'Lucky Shots Casino', benefit: '1x Lottery Voucher every 7 days', computed: 369, annualValue: 50685516, valueNote: 'fallback est.; live voucher market price used after Analyze' },
        { acronym: 'TCC', name: 'Torn City Clothing', benefit: '1x Clothing Cache every 31 days', annualValue: 53869716, valueNote: 'cache value (community/FFScouter-derived; not live-priced)' },
        { acronym: 'ASS', name: 'Alcoholics Synonymous', benefit: '1x Six Pack of Alcohol every 7 days', computed: 817, annualValue: 36628584, valueNote: 'fallback est.; live six-pack price used after Analyze' },
        { acronym: 'PTS', name: 'PointLess', benefit: '100 Points every 7 days', computed: 'points', valueNote: 'priced from the live points market; shows no data until a price refresh or Analyze' },
        { acronym: 'EVL', name: 'Evil Ducks Candy Corp', benefit: '1000 Happy every 7 days (valued at the live Ecstasy price — 250 happy per pill)', computed: 197, itemQty: 4 },
        { acronym: 'BAG', name: "Big Al's Gun Shop", benefit: '1x Ammunition Pack every 7 days (special ammo pack)', unpriced: true, valueNote: 'the pack has no stable market price — cost and ownership are tracked, ROI is not ranked' },
        { acronym: 'CBD', name: 'Herbal Releaf Co.', benefit: '50 Nerve every 7 days', unpriced: true, valueNote: 'nerve has no direct market price — cost and ownership are tracked, ROI is not ranked' },
        { acronym: 'TCI', name: 'Torn City Investments', benefit: '+10% Bank Interest — worth 10% of YOUR bank interest/yr (max-bank ≈ $4.8M/yr)', perkOnly: true },
        { acronym: 'IST', name: 'International School TC', benefit: 'All education courses free (constant)', perkOnly: true },
        { acronym: 'LAG', name: 'Legal Authorities Group', benefit: '1x Lawyer Business Card every 7 days', computed: 368 },
        { acronym: 'ELT', name: 'Empty Lunchbox Traders', benefit: '10% discount on all home upgrades (constant)', perkOnly: true },
        { acronym: 'IIL', name: 'I Industries Ltd.', benefit: '50% faster virus coding (constant)', perkOnly: true },
        { acronym: 'LOS', name: 'Lo Squalo Waste', benefit: '+25% mission credits and mission money (constant)', perkOnly: true },
        { acronym: 'MSG', name: 'Messaging Inc.', benefit: 'Free classified advertising (constant)', perkOnly: true },
        { acronym: 'SYS', name: 'Syscore MFG', benefit: 'Advanced firewall for you and your company (constant)', perkOnly: true },
        { acronym: 'TCP', name: 'TC Media Productions', benefit: 'Company sales boost (constant)', perkOnly: true },
        { acronym: 'TCM', name: 'Torn City Motors', benefit: '+10% racing skill gain (constant)', perkOnly: true },
        { acronym: 'TGP', name: 'Tell Group Plc.', benefit: 'Company advertising boost (constant)', perkOnly: true },
        { acronym: 'WSU', name: 'West Side University', benefit: '−10% education course time (constant)', perkOnly: true },
        { acronym: 'WLT', name: 'Wind Lines Travel', benefit: 'Private jet access — immune to flight-delay company specials (constant)', perkOnly: true },
        { acronym: 'YAZ', name: 'Yazoo', benefit: 'Free banner advertising (constant)', perkOnly: true }
    ];

    // ── Liquid cash ─────────────────────────────────────────
    // Torn's v1 'money' selection adds FLAT fields to the user object
    // (money_onhand, vault_amount, city_bank{amount, time_left}, cayman_bank);
    // there is no {wallet, bank:{balance}} object — verified against the
    // open-source Torn Stock Advisor's live parsing of the same API.
    function pickMoneyNumber() {
        for (let i = 0; i < arguments.length; i++) {
            const n = Number(arguments[i]);
            if (Number.isFinite(n) && n > 0) return n;
        }
        return 0;
    }
    function computeLiquidCash(money) {
        if (!money || typeof money !== 'object') return 0;
        const onhand = pickMoneyNumber(money.onhand, money.money_onhand, money.wallet);
        const vault = pickMoneyNumber(money.vault, money.vault_amount);
        const cityAmount = pickMoneyNumber(money.cityBankAmount, money.city_bank && money.city_bank.amount);
        const cityTimeLeft = Number(money.cityBankTimeLeft != null ? money.cityBankTimeLeft : (money.city_bank && money.city_bank.time_left)) || 0;
        const legacyBank = pickMoneyNumber(money.bankBalance, money.bank && money.bank.balance);
        // Liquid = spendable right now: on-hand cash + personal vault + a
        // MATURED city-bank investment (time_left 0). Locked city-bank terms
        // and Cayman (7-day withdrawal delay) are capital but not spendable.
        const maturedCity = (cityAmount > 0 && cityTimeLeft === 0) ? cityAmount : 0;
        return onhand + vault + maturedCity + legacyBank;
    }

    // ── Stock-price freshness ───────────────────────────────
    // The stock panel used to wait for a full dashboard Analyze before it had
    // any prices, so a fresh install ranked blocks from a stale hardcoded
    // table. If a key is stored, fetch the two cheap selections the panel
    // needs (market + the 15 payout items) at most once per 30 minutes and
    // re-render. Kept at top level: the native stocks panel calls it outside
    // the dashboard closure.
    const TWA_STOCK_MARKET_TTL_MS = 30 * 60 * 1000;
    const TWA_STOCK_ITEM_IDS = '364,365,366,367,368,369,370,197,817,818,985,986,987,530,532,533';

    // Parse a Torn pointsmarket payload into the cheapest per-point price.
    // v2 rows are an array of {cost, quantity, total_cost} where `cost` is the
    // per-point price; v1 returns an object keyed by listing id with the same
    // fields. Legacy payloads that only expose price+quantity (a bundle total)
    // fall back to price/quantity. Returns 0 when no usable listing exists.
    function twaParsePointPrice(payload) {
        const raw = payload && payload.pointsmarket;
        const rows = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? Object.values(raw) : []);
        let best = 0;
        rows.forEach((l) => {
            if (!l) return;
            let per = Number(l.cost);   // per-point price (v1 + v2)
            if (!(per > 0)) {
                const p = Number(l.price) || 0;
                const q = Number(l.quantity) || 0;
                per = (p > 0 && q > 0) ? p / q : 0;   // bundle total / qty
            }
            if (per > 0 && per >= 5000 && per <= 1000000 && (!best || per < best)) best = per;
        });
        return best;
    }

    function twaFetchMarketJson(url) {
        return new Promise((resolve, reject) => {
            if (typeof GM_xmlhttpRequest === 'function') {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: url,
                    timeout: 10000,
                    onload: (res) => {
                        try {
                            const data = JSON.parse((res && res.responseText) || '{}');
                            if (data && data.error) reject(new Error(data.error.error || 'API error'));
                            else resolve(data);
                        } catch (e) { reject(e); }
                    },
                    onerror: () => reject(new Error('network error')),
                    ontimeout: () => reject(new Error('timeout'))
                });
            } else if (typeof fetch === 'function') {
                fetch(url).then(r => r.json()).then(resolve, reject);
            } else {
                reject(new Error('no transport'));
            }
        });
    }

    function twaRefreshStockMarket(onDone, force) {
        if (typeof GM_getValue !== 'function' || typeof GM_setValue !== 'function') return false;
        const key = GM_getValue('twa_torn_key', '') || '';
        if (!key) return false;
        const ts = Number(GM_getValue('twa_stock_market_ts', 0)) || 0;
        const cached = getStoredData('twa_cached_stock_market', {});
        if (!force && cached && Object.keys(cached).length && (Date.now() - ts) < TWA_STOCK_MARKET_TTL_MS) return false;
        if (twaRefreshStockMarket._busy) return false;
        twaRefreshStockMarket._busy = true;
        const encKey = encodeURIComponent(key);
        const finish = () => { twaRefreshStockMarket._busy = false; };
        Promise.all([
            twaFetchMarketJson(`https://api.torn.com/torn/?selections=stocks&key=${encKey}`),
            twaFetchMarketJson(`https://api.torn.com/torn/${TWA_STOCK_ITEM_IDS}?selections=items&key=${encKey}`),
            twaFetchMarketJson(`https://api.torn.com/market/?selections=pointsmarket&key=${encKey}`)
        ]).then(([stockRes, itemRes, pointsRes]) => {
            if (stockRes && stockRes.stocks && Object.keys(stockRes.stocks).length) {
                // Cache only — globalStockMarket lives inside initAdvisorLogic,
                // which this top-level function cannot reach. The panel now
                // prefers the cache, so fresh prices still win.
                GM_setValue('twa_cached_stock_market', JSON.stringify(stockRes.stocks));
            }
            if (itemRes && itemRes.items && Object.keys(itemRes.items).length) {
                // Merge, don't replace: Analyze caches the full item list, and
                // this panel only re-fetches the payout items it needs.
                Object.assign(globalItemPrices, itemRes.items);
                const cachedItems = getStoredData('twa_cached_item_prices', {}) || {};
                Object.assign(cachedItems, itemRes.items);
                GM_setValue('twa_cached_item_prices', JSON.stringify(cachedItems));
            }
            // Refresh PTS's per-point valuation too, so the panel can rank it
            // without a full Analyze.
            const pp = twaParsePointPrice(pointsRes);
            if (pp > 0) GM_setValue('twa_cached_point_price', JSON.stringify(pp));
            GM_setValue('twa_stock_market_ts', Date.now());
            if (typeof onDone === 'function') onDone();
        }).catch((e) => {
            console.warn('[TornWarAdvisor] Stock price refresh failed:', e && e.message ? e.message : e);
        }).then(finish, finish);
        return true;
    }

    function buildStockPlan(userStocks, marketData, itemPrices, pointPrice) {
        const marketById = {};
        const marketByAcronym = {};
        Object.entries(marketData || {}).forEach(([id, s]) => {
            if (s && s.acronym) {
                marketById[String(id)] = s;
                marketByAcronym[String(s.acronym).toUpperCase()] = s;
            }
        });
        const priceOf = (id) => (itemPrices && itemPrices[id] && Number(itemPrices[id].market_value) > 0) ? Number(itemPrices[id].market_value) : 0;

        // Cheapest verified energy-can cost per energy point at the player's
        // LIVE energy-drink perk multiplier (Voracity/Excursion +50% when
        // owned, 1.0 otherwise), used to price MCS's 100-energy payout.
        const edMult = getEnergyDrinkMultiplier();
        let bestCanCostPerE = 0;
        [[985, 5], [986, 10], [987, 15], [530, 20], [532, 25], [533, 30]].forEach(([id, e]) => {
            const p = priceOf(id);
            if (p) {
                const cpe = p / (e * edMult);
                if (!bestCanCostPerE || cpe < bestCanCostPerE) bestCanCostPerE = cpe;
            }
        });

        // Owned positions by acronym. User stocks come keyed by numeric stock
        // ID (plus possible summary keys like "profit"/"total", which are
        // skipped). Stocks 3.0 API entries carry 'total_shares' (current) or
        // 'shares' (legacy) — when both are absent, fall back to summing the
        // 'transactions' history. This triple fallback mirrors the open-source
        // Torn Stock Advisor's battle-tested parsing of the same endpoint; a
        // shares-only parser reads real portfolios as EMPTY ("no blocks yet").
        const sharesByAcronym = {};
        const positionsByAcronym = {};
        const addPosition = (acr, entry) => {
            if (!acr || !entry || typeof entry !== 'object') return;
            let txnShares = 0;
            const txns = entry.transactions;
            if (txns && typeof txns === 'object') {
                Object.values(txns).forEach((t) => { txnShares += Number(t && t.shares) || 0; });
            }
            const direct = (entry.total_shares != null) ? Number(entry.total_shares)
                : (entry.shares != null) ? Number(entry.shares)
                : NaN;
            const total = (Number.isFinite(direct) && direct > 0) ? direct : (txnShares > 0 ? txnShares : 0);
            if (!total) return;
            const a = String(acr).toUpperCase();
            sharesByAcronym[a] = (sharesByAcronym[a] || 0) + total;
            if (!positionsByAcronym[a]) positionsByAcronym[a] = entry;
        };
        if (Array.isArray(userStocks)) {
            userStocks.forEach((s) => {
                if (!s) return;
                if (s.acronym) addPosition(s.acronym, s);
                else if (s.stock_id !== undefined) {
                    addPosition((marketById[String(s.stock_id)] || {}).acronym || TORN_STOCK_ID_FALLBACK[s.stock_id], s);
                }
            });
        } else if (userStocks && typeof userStocks === 'object') {
            Object.entries(userStocks).forEach(([k, s]) => {
                if (!/^\d+$/.test(k) || !s || typeof s !== 'object') return;
                const acr = (s.acronym && String(s.acronym).toUpperCase())
                    || (marketById[k] || {}).acronym
                    || (marketById[String(s.stock_id)] || {}).acronym
                    || TORN_STOCK_ID_FALLBACK[s.stock_id] || TORN_STOCK_ID_FALLBACK[k];
                addPosition(acr, s);
            });
        }

        const rows = TORN_STOCK_BENEFITS.map((st) => {
            const live = marketByAcronym[st.acronym];
            const price = live && Number(live.current_price) > 0 ? Number(live.current_price) : 0;
            const req = (live && live.benefit && Number(live.benefit.requirement) > 0) ? Number(live.benefit.requirement)
                : (TORN_BENEFIT_REQUIREMENTS[st.acronym] || 0);
            const blockCost = (price > 0 && req > 0) ? Math.round(req * price) : null;
            const posEntry = positionsByAcronym[st.acronym] || null;
            // 'active' benefits stack in doubling increments; 'passive' ones are
            // binary — one block, extra shares earn nothing (API field
            // benefit.type, Torn wiki). When the API omits `type` (older v1
            // responses, cached payloads), fall back to our own table: every
            // ranked dividend stock is active, every perk is passive.
            const apiType = live && live.benefit && live.benefit.type;
            const benefitType = apiType
                ? (apiType === 'active' ? 'active' : 'passive')
                : (st.perkOnly ? 'passive' : 'active');
            const ownedShares = sharesByAcronym[st.acronym] || 0;
            const isOwned = req > 0 && ownedShares >= req;
            const isPartial = !isOwned && ownedShares > 0 && req > 0;
            const freqDays = (live && live.benefit && Number(live.benefit.frequency) > 0)
                ? Number(live.benefit.frequency)
                : (st.cashPerCycle ? 31 : 7);

            let annualValue = null;
            let roiSource = 'est.';
            if (st.computed && blockCost) {
                if (st.computed === 'energy') {
                    if (bestCanCostPerE) { annualValue = 100 * bestCanCostPerE * 52; roiSource = 'computed'; }
                } else if (st.computed === 'cash' && Number(st.cashPerCycle) > 0) {
                    // Known cash dividend (wiki-documented payout) — an exact
                    // value, not an estimate; annualized by the LIVE cycle
                    // length from the API (cash stocks pay every 31 days).
                    annualValue = st.cashPerCycle * (365 / freqDays);
                    roiSource = 'computed';
                } else if (st.computed === 'points') {
                    // PTS pays 100 points/week — price them at the live
                    // points-market rate when available.
                    const pp = Number(pointPrice) || 0;
                    if (pp > 0) { annualValue = 100 * pp * 52; roiSource = 'computed'; }
                } else if (Number(st.computed) > 0) {   // benefit item ID (FHC 367, EDVD 366 — verified)
                    const v = priceOf(Number(st.computed));
                    // itemQty > 1 for multi-item payouts (EVL's 1000 happy =
                    // 4 Ecstasy pills at 250 happy each). Pre-5.6.19 this
                    // multiplier was declared but never applied, so EVL was
                    // understated 4× whenever live prices were available.
                    if (v) { annualValue = v * (Number(st.itemQty) || 1) * 52; roiSource = 'computed'; }
                }
            }
            if (annualValue === null && st.annualValue && blockCost) {
                annualValue = st.annualValue;
                roiSource = 'value est.';
            }
            // No live block cost -> last-known market %/yr, clearly labelled.
            let roiAnnual = (blockCost && annualValue) ? annualValue / blockCost : null;
            if (roiAnnual === null && TORN_STOCK_FALLBACK_ANNUAL_ROI[st.acronym]) {
                roiAnnual = TORN_STOCK_FALLBACK_ANNUAL_ROI[st.acronym];
                roiSource = 'fallback est.';
            }
            // Honest labels for unranked states. Pre-5.6.19 every stock without
            // a live price was stamped "(perk)", so plain cash dividends looked
            // like usage-dependent perks.
            if (roiAnnual === null) {
                roiSource = st.perkOnly ? 'perk' : (st.unpriced ? 'unpriced' : 'no data');
            }
            // Benefit stacking: for 'active' benefits the cumulative shares of N
            // blocks = req × (2^N − 1), so bbCount = floor(log2(shares/req + 1));
            // 'passive' benefits are binary (one block max).
            let incrementsOwned = 0;
            let sharesAboveBlock = 0;
            if (req > 0 && ownedShares >= req) {
                incrementsOwned = benefitType === 'active' ? Math.floor(Math.log2(ownedShares / req + 1)) : 1;
                const cumulative = req * (Math.pow(2, incrementsOwned) - 1);
                sharesAboveBlock = Math.max(0, ownedShares - cumulative);
            }
            const maxedOut = !!(st.maxIncrements && benefitType === 'active' && incrementsOwned >= st.maxIncrements);
            // Next spend: the top-up REMAINDER for a partial block; the doubled
            // next increment for a stackable (active) owned block, minus shares
            // already banked toward it; nothing for a completed passive block
            // or a maxed-out stack (extra shares earn nothing).
            let nextIncrementCost = null;
            let sharesToNext = 0;
            if (blockCost && price > 0) {
                if (isPartial) {
                    nextIncrementCost = Math.round((req - ownedShares) * price) || blockCost;
                } else if (isOwned && benefitType === 'active' && !maxedOut) {
                    sharesToNext = req * Math.pow(2, incrementsOwned) - sharesAboveBlock;
                    nextIncrementCost = Math.round(sharesToNext * price) || null;
                } else if (!isOwned && !st.perkOnly) {
                    nextIncrementCost = blockCost;
                }
            }
            // Marginal ROI of the NEXT purchase — the number that actually
            // decides where the next dollar goes. A partial top-up earns the
            // whole block for the remainder cost; an owned active block earns
            // one more increment for the doubled share count; a new block earns
            // its first increment. Pre-5.6.19 the panel ranked first blocks
            // only, so a fresh 36%-ROI stock beat a 38% increment the player
            // already held, and top-ups were shown at full-block ROI.
            let marginalCost = null;
            let marginalRoi = null;
            if (nextIncrementCost && !st.perkOnly && !maxedOut) {
                const gainPerIncrement = annualValue || (roiAnnual && blockCost ? roiAnnual * blockCost : 0);
                if (gainPerIncrement > 0) {
                    marginalCost = nextIncrementCost;
                    marginalRoi = gainPerIncrement / nextIncrementCost;
                }
            }
            // Dividend timer straight from the user's position entry (Stocks
            // 3.0 user stocks carry dividend: {ready, progress, frequency}).
            const div = posEntry && posEntry.dividend ? posEntry.dividend : null;
            const dividendReady = div ? (Number(div.ready) || 0) : 0;
            const dividendProgress = div ? `${Number(div.progress) || 0}/${Number(div.frequency) || 7}d` : null;
            return Object.assign({}, st, { req, price, blockCost, isLive: price > 0, ownedShares, isOwned, isPartial, benefitType, incrementsOwned, sharesAboveBlock, sharesToNext, maxedOut, nextIncrementCost, marginalCost, marginalRoi, dividendReady, dividendProgress, annualValue, roiAnnual, roiSource, freqDays });
        });

        // Rank by ROI descending. The card shows the marginal (next-block)
        // return, so that is the primary key; fall back to headline annual ROI
        // when a stock has no purchasable increment. Unpriced stocks (BAG/CBD)
        // cannot be ranked and perks depend on usage, so both sink below the
        // ranked list — but they are still listed with cost and ownership.
        const tier = (r) => r.perkOnly ? 2 : (r.roiAnnual == null ? 1 : 0);
        const shownRoi = (r) => (r.marginalRoi != null ? r.marginalRoi : r.roiAnnual);
        const sorted = rows.slice().sort((a, b) =>
            tier(a) - tier(b)
            || (shownRoi(b) || 0) - (shownRoi(a) || 0)
            || (b.roiAnnual || 0) - (a.roiAnnual || 0));
        // The next dollar: highest marginal ROI among every purchasable
        // increment (new block, partial top-up, or an owned block's next
        // doubling), not merely the best first block.
        const next = sorted
            .filter(r => r.marginalRoi > 0 && r.marginalCost > 0)
            .sort((a, b) => b.marginalRoi - a.marginalRoi || a.marginalCost - b.marginalCost)[0] || null;
        return { rows: sorted, next: next, hasPrices: rows.some(r => r.blockCost), sharesByAcronym: sharesByAcronym };
    }

    // Bulletproof container locator across all Torn layouts & SPA views
    function findTornContentContainer() {
        const candidates = [
            '.content-wrapper',
            '#mainContainer',
            '.main-wrap',
            '#skip-to-content',
            '.content',
            '#body-container',
            '.middle-wrap'
        ];
        for (let sel of candidates) {
            const els = document.querySelectorAll(sel);
            for (const el of els) {
                // Skip containers that are currently hidden/zero-size so panels
                // never get injected into an invisible wrapper.
                if (el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0) return el;
            }
        }
        return document.querySelector('main') || document.body;
    }

    function checkAndInjectAmmoAdvisor() {
        if (!twaOnPage('ammo')) return; // ammo locker: page.php?sid=ammo
        const existing = document.getElementById('twa-native-ammo-advisor');
        if (existing) {
            if (existing.isConnected) return;
            existing.remove(); // stale leftover from a page swap — rebuild it
        }

        const targetContainer = findTornContentContainer();
        if (!targetContainer) return;

        let isExpanded = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_ammo_expanded', false) : false);
        const goal = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_selected_goal', '') : '') || 'baldr_dex';

        const wrapper = document.createElement('div');
        wrapper.id = 'twa-native-ammo-advisor';
        wrapper.setAttribute('style', 'margin: 6px 0 10px 0; font-family: Arial, sans-serif; box-sizing: border-box;');

        function renderAmmoCard() {
            // Retrieve equipped weapons from runtime or cached storage
            const runtimeEquip = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getEquipment === 'function' ? window.TornWarAdvisor.getEquipment() : []);
            const equipment = (runtimeEquip && runtimeEquip.length) ? runtimeEquip : getStoredData('twa_cached_equipment', []);
            const firearms = equipment.filter(isFirearmItem);

            let weaponRecommendationsHtml = '';
            let quickSummary = '';

            if (firearms.length === 0) {
                weaponRecommendationsHtml = `
                    <div style="background:#383838; border:1px solid #4a4a4a; border-left:3px solid #82c91e; border-radius:0; padding:6px 8px; font-size:11px; color:#aaa;">
                        ℹ️ <em>No equipped firearms detected yet. Click "Dashboard" to run analysis or equip Primary/Secondary guns in Torn!</em>
                    </div>
                `;
                quickSummary = 'Piercing vs Tanks • Hollow Point for Burst • Tracer vs Rogues';
            } else {
                const recRows = firearms.map(w => {
                    const wName = w.name || 'Firearm';
                    const wSlot = w.sub_type || w.type || 'Weapon';
                    const curAmmo = w.ammo ? `${w.ammo.type} (${w.ammo.name})` : 'Standard / None';
                    const isStandard = !w.ammo || w.ammo.type === 'Standard' || w.ammo.type === 'None';

                    let optimalAmmo = 'Piercing Ammo';
                    let optimalReason = 'Bypasses enemy armor damage mitigation.';

                    if (goal.includes('str')) {
                        optimalAmmo = 'Tracer Ammo';
                        optimalReason = 'Mandatory for Strength builds! Fixes low Speed so your knockout hits connect.';
                    } else if (goal.includes('spd') || goal.includes('dex')) {
                        if (wSlot === 'Primary') {
                            optimalAmmo = 'Hollow Point Ammo';
                            optimalReason = 'Amplifies weapon damage (+20%–+35%) to capitalize on high hit rate & evasion.';
                        } else {
                            optimalAmmo = 'Piercing Ammo';
                            optimalReason = 'Bypasses enemy armor if target is a high-defense tank.';
                        }
                    } else if (goal.includes('def')) {
                        optimalAmmo = 'Piercing Ammo';
                        optimalReason = 'Tanks dump Strength, so Piercing is mandatory to avoid zero-damage hits.';
                    } else {
                        optimalAmmo = 'Piercing or Hollow Point';
                        optimalReason = 'Balanced stats allow flexible ammo selection.';
                    }

                    return `
                        <div style="background:#383838; border:1px solid #4a4a4a; border-left:3px solid ${isStandard ? 'var(--accent-red, #f44336)' : 'var(--accent-green, #82c91e)'}; border-radius:0; padding:6px 8px; margin-bottom:5px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
                                <strong style="color:#fff; font-size:11px;">🔫 ${escapeHtml(wName)} <span style="font-size:10px; color:#888;">(${escapeHtml(wSlot)})</span></strong>
                                <span style="font-size:10px; color:${isStandard ? '#ff8a80' : '#81c784'};">Current: <strong>${escapeHtml(curAmmo)}</strong></span>
                            </div>
                            <div style="font-size:10px; color:#ddd; margin-top:2px;">
                                👉 Recommended: <strong style="color:#ff5252;">${optimalAmmo}</strong> — <span style="color:#aaa;">${optimalReason}</span>
                            </div>
                        </div>
                    `;
                });

                weaponRecommendationsHtml = recRows.join('');
                quickSummary = firearms.map(w => `${w.name.split(' ')[0]}: ${goal.includes('str') ? 'Tracer' : (goal.includes('def') ? 'Piercing' : 'HP/Pierce')}`).join(' • ');
            }

            wrapper.innerHTML = `
                <div style="background: #333333; border: 1px solid #444444; border-top: 3px solid #82c91e; border-radius:0; box-shadow: 0 1px 4px rgba(0,0,0,0.4); color: #f2f2f2; font-size: 11px;">
                    <!-- Compact Top Bar -->
                    <div style="background: linear-gradient(180deg, #555555 0%, #333333 100%); padding: 5px 10px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-size:13px;">🎯</span>
                            <strong style="color:#ff5252; text-transform:uppercase; letter-spacing:0.5px; font-size:11px;">Equipped Ammo Matcher:</strong>
                            ${twaPill('<span style="color:#b3b3b3;">' + quickSummary + '</span>')} ${getDataAgeHtml()}
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <button id="twa-toggle-ammo-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer; font-weight:bold;">
                                ${isExpanded ? '▲ Hide Equipped Setup' : '▼ Equipped Weapon Setup'}
                            </button>
                            <button id="twa-ammo-dashboard-btn" style="background:#82c91e; color:#000; font-weight:bold; font-size:10px; border:none; border-radius:0; padding:3px 8px; cursor:pointer;">
                                Dashboard
                            </button>
                        </div>
                    </div>

                    <!-- Collapsible Details -->
                    <div id="twa-native-ammo-details" style="display: ${isExpanded ? 'block' : 'none'}; padding: 8px 10px; border-top: 1px solid #444444; background: #383838;">
                        <div style="margin-bottom:6px; font-size:11px; font-weight:bold; color:#ff5252; text-transform:uppercase; letter-spacing:0.5px;">
                            Weapon-Specific Ammo Recommendations for Your Loadout:
                        </div>
                        ${weaponRecommendationsHtml}
                        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 6px; margin-top:8px;">
                            <div style="background:#383838; border-left:2px solid #82c91e; padding:4px 6px; font-size:10px; color:#bbb;">
                                <strong style="color:#ff5252;">Piercing:</strong> Equips on primary/secondary against defense tanks.
                            </div>
                            <div style="background:#383838; border-left:2px solid #f44336; padding:4px 6px; font-size:10px; color:#bbb;">
                                <strong style="color:#f44336;">Hollow Point:</strong> Equips on primary burst weapons for fast 1-turn KOs.
                            </div>
                            <div style="background:#383838; border-left:2px solid #2196f3; padding:4px 6px; font-size:10px; color:#bbb;">
                                <strong style="color:#2196f3;">Tracer:</strong> Mandatory on low-Speed or high-Strength loadouts.
                            </div>
                        </div>
                    </div>
                </div>
            `;

            const toggleBtn = wrapper.querySelector('#twa-toggle-ammo-btn');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    isExpanded = !isExpanded;
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_ammo_expanded', isExpanded);
                    renderAmmoCard();
                });
            }

            const openBtn = wrapper.querySelector('#twa-ammo-dashboard-btn');
            if (openBtn) {
                openBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.TornWarAdvisor) window.TornWarAdvisor.openDashboard('gear');
                });
            }
        }

        renderAmmoCard();

        if (targetContainer.firstChild) {
            targetContainer.insertBefore(wrapper, targetContainer.firstChild);
        } else {
            targetContainer.appendChild(wrapper);
        }

        // The ammo locker re-renders late (React-style SPA view) and can wipe
        // freshly injected nodes: re-check briefly so the panel survives paint.
        let stickTries = 0;
        const stickTimer = setInterval(() => {
            stickTries++;
            if (wrapper.isConnected || stickTries > 10) {
                clearInterval(stickTimer);
            } else {
                checkAndInjectAmmoAdvisor();
            }
        }, 800);
    }

    // =========================================================================
    // Mission Shop Buy Advisor (page.php?sid=missions)
    //
    // Sits between Duke's mission list (#missionsMainContainer) and the
    // buyable-items shop (#viewMissionsRewardsContainer) and gives ONE verdict
    // per reward row — BUY / MAYBE / SKIP / AVOID:
    //   • Ammo        playstyle fit (same rules as the Ammo Locker) + rounds we
    //                 already hold + does it even fit the guns we have out
    //   • Weapon mod  playstyle tier (getModSynergyData) AND strictly better
    //                 stats than the mod we already own on that line + gear fit
    //   • Item        market value per credit vs. how many we already own
    //
    // Everything is same-origin — no API key, no third party:
    //   shop rows    DOM   .rewards-list > li + data-ammo-info JSON
    //   owned items  POST  /item.php step=getNotAllItemsListWithoutGroups
    //   owned mods   GET   /page.php?sid=itemsModsData&step=getUserUpgrades
    //   mod catalog  GET   /page.php?sid=itemsModsData&step=getAllUpgrades
    // The last two need the rfc_v cookie forwarded as `rfcv` plus the
    // X-Requested-With header, which also lifts Torn's "direct request" guard.
    // =========================================================================
    let twaShopMountTimer = null;
    let twaShopStickTimer = null;

    function checkAndInjectMissionShopAdvisor() {
        if (!twaOnPage('missions')) return; // mission shop: page.php?sid=missions
        const existing = document.getElementById('twa-native-shop-advisor');
        if (existing) {
            if (existing.isConnected) return;
            existing.remove(); // stale leftover from a page swap — rebuild it
        }

        const contentWrapper = document.querySelector('.content-wrapper.autumn') ||
                               document.querySelector('.content-wrapper') ||
                               findTornContentContainer();
        if (!contentWrapper) return;

        const INV_TTL = 15 * 60 * 1000;
        const MOD_TTL = 15 * 60 * 1000;
        const CAT_TTL = 24 * 60 * 60 * 1000;
        const AMMO_LABEL = { tracer: 'Tracer', piercing: 'Piercing', hollowpoint: 'Hollow Point', incendiary: 'Incendiary', standard: 'Standard' };
        const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
        const ammoLabel = (t) => AMMO_LABEL[t] || cap(t);

        const state = {
            goal: (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_selected_goal', '') : '') || 'baldr_dex',
            inv: getStoredData('twa_cached_shop_inventory', null),
            mods: getStoredData('twa_cached_shop_mods', null),
            catalog: getStoredData('twa_cached_mod_catalog', null),
            loading: false,
            error: ''
        };

        function setStored(key, value) {
            if (typeof GM_setValue === 'undefined') return;
            try {
                GM_setValue(key, typeof value === 'string' ? value : JSON.stringify(value));
            } catch (e) { /* storage full / disabled — panel still works from cache */ }
        }

        // ---------------------------------------------------------------- data
        async function loadInventory() {
            const map = {};
            let start = 0;
            for (let page = 0; page < 8; page++) {
                const body = new URLSearchParams({ step: 'getNotAllItemsListWithoutGroups', start: String(start), queue: 'All' });
                const resp = await fetch('/item.php', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: body.toString()
                });
                if (!resp.ok) throw new Error('inventory HTTP ' + resp.status);
                const json = await resp.json();
                const doc = new DOMParser().parseFromString('<ul>' + (json.html || '') + '</ul>', 'text/html');
                doc.querySelectorAll('li[data-item]').forEach((li) => {
                    const name = li.getAttribute('data-sort') || '';
                    if (!name) return;
                    map[name.toLowerCase()] = {
                        name: name,
                        id: li.getAttribute('data-item') || '',
                        qty: Number(String(li.getAttribute('data-qty') || '0').replace(/[^\d]/g, '')) || 0,
                        cat: li.getAttribute('data-category') || ''
                    };
                });
                const next = Number(json.start);
                if (!next || next <= start) break;
                start = next;
            }
            state.inv = { ts: Date.now(), map: map };
            setStored('twa_cached_shop_inventory', state.inv);
        }

        // Torn's mod endpoints reject cookie-only requests, so the rfc_v cookie
        // travels as an explicit `rfcv` query token and the request carries the
        // X-Requested-With header that marks it as same-page AJAX.
        async function fetchTornJson(url) {
            const token = (document.cookie.match(/(?:^|;\s*)rfc_v=([^;]*)/) || [])[1] || '';
            const sep = url.indexOf('?') === -1 ? '?' : '&';
            const resp = await fetch(url + (token ? sep + 'rfcv=' + encodeURIComponent(token) : ''), {
                credentials: 'include',
                headers: { 'X-Requested-With': 'XMLHttpRequest' }
            });
            if (!resp.ok) throw new Error('HTTP ' + resp.status);
            const data = await resp.json();
            if (data && data.success === false) throw new Error(data.error || 'rejected');
            return data;
        }

        async function loadOwnedMods() {
            const list = await fetchTornJson('/page.php?sid=itemsModsData&step=getUserUpgrades');
            state.mods = { ts: Date.now(), list: Array.isArray(list) ? list : [] };
            setStored('twa_cached_shop_mods', state.mods);
        }

        async function loadModCatalog() {
            const list = await fetchTornJson('/page.php?sid=itemsModsData&step=getAllUpgrades');
            state.catalog = { ts: Date.now(), list: Array.isArray(list) ? list : [] };
            setStored('twa_cached_mod_catalog', state.catalog);
        }

        function ensureData() {
            const now = Date.now();
            const invFresh = state.inv && (now - state.inv.ts) < INV_TTL;
            const modsFresh = state.mods && (now - state.mods.ts) < MOD_TTL;
            const catFresh = state.catalog && (now - state.catalog.ts) < CAT_TTL;
            if (invFresh && modsFresh && catFresh) {
                render();
                return;
            }
            if (state.loading) return;
            state.loading = true;
            state.error = '';
            render();

            const jobs = [];
            if (!invFresh) jobs.push(loadInventory());
            if (!modsFresh) jobs.push(loadOwnedMods());
            if (!catFresh) jobs.push(loadModCatalog());
            Promise.allSettled(jobs).then((results) => {
                state.loading = false;
                state.error = results.some(r => r.status === 'rejected')
                    ? 'Some owned-data could not be refreshed — verdicts use the last cached read.'
                    : '';
                if (wrapper.isConnected) render();
            });
        }

        // ------------------------------------------------------------ scanning
        function parseMoney(text) {
            const m = String(text || '').match(/\$\s*([\d.,]+)\s*([kmb])?/i);
            if (!m) return null;
            let v = Number(String(m[1]).replace(/,/g, ''));
            if (!isFinite(v)) return null;
            const suffix = (m[2] || '').toLowerCase();
            if (suffix === 'k') v *= 1e3;
            else if (suffix === 'm') v *= 1e6;
            else if (suffix === 'b') v *= 1e9;
            return Math.round(v);
        }

        function readCredits() {
            const el = document.querySelector('#viewMissionsRewardsContainer .title-black');
            if (!el) return null;
            const m = el.textContent.match(/Available\s+Rewards\s*([\d,]+)/i);
            return m ? Number(m[1].replace(/,/g, '')) : null;
        }

        function scanShopRows() {
            const rows = [];
            document.querySelectorAll('.rewards-list > li').forEach((li) => {
                let info = {};
                try { info = JSON.parse(li.getAttribute('data-ammo-info') || '{}'); } catch (e) { info = {}; }

                const basic = String(info.basicType || '');
                const kind = basic === 'Ammo' ? 'ammo' : (basic === 'Upgrade' ? 'mod' : 'item');

                const titleEl = li.querySelector('.title');
                const costMatch = titleEl ? titleEl.textContent.match(/\d[\d,]*/) : null;
                const ownedEl = li.querySelector('.tt-mission-reward-owned');
                const ownedMatch = ownedEl ? ownedEl.textContent.match(/\d[\d,]*/) : null;
                const cvEl = li.querySelector('.tt-mission-reward-points');
                const cvMatch = cvEl ? cvEl.textContent.match(/\$([\d,]+)/) : null;
                const totalEl = li.querySelector('.tt-mission-reward-total');
                const timeEl = li.querySelector('.short-time');

                const amount = Number(info.amount) || 0;
                let name = String(info.title || info.name || 'Unknown reward');
                let sub = '';
                if (kind === 'ammo') {
                    name = String(info.nameShort || info.name || 'Ammo') + ' ' + String(info.ammoType || info.type || '');
                    if (amount) sub = 'x' + amount + ' rounds';
                } else if (amount > 1) {
                    sub = 'x' + amount;
                }

                rows.push({
                    kind: kind,
                    name: name.replace(/\s+/g, ' ').trim(),
                    sub: sub,
                    info: info,
                    cost: costMatch ? Number(costMatch[0].replace(/,/g, '')) : (Number(info.points) || 0),
                    owned: ownedMatch ? Number(ownedMatch[0].replace(/,/g, '')) : null,
                    creditValue: cvMatch ? Number(cvMatch[1].replace(/,/g, '')) : null,
                    totalValue: totalEl ? parseMoney(totalEl.textContent) : null,
                    timeLeft: timeEl ? timeEl.textContent.trim() : ''
                });
            });
            return rows;
        }

        // Original casing is kept: these names are shown to the user in the
        // "Fits: …" line, so only the comparison may be case-folded.
        function equippedFirearmNames() {
            const runtime = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getEquipment === 'function')
                ? window.TornWarAdvisor.getEquipment() : [];
            const equipment = (runtime && runtime.length) ? runtime : getStoredData('twa_cached_equipment', []);
            return (Array.isArray(equipment) ? equipment : [])
                .filter(isFirearmItem)
                .map(e => String(e.name || '').trim())
                .filter(Boolean);
        }

        function nameMatches(a, b) {
            if (!a || !b) return false;
            return a === b || a.indexOf(b) !== -1 || b.indexOf(a) !== -1;
        }

        // `weaponNames` must already be lower-cased; the returned names keep
        // their original casing for display.
        function gunsMatching(guns, weaponNames) {
            return guns.filter((g) => {
                const lowered = String(g).toLowerCase();
                return weaponNames.some(w => nameMatches(w, lowered));
            });
        }

        // ----------------------------------------------------------- verdicts
        function preferredAmmoTypes() {
            const g = state.goal;
            if (g.indexOf('str') !== -1) return ['tracer'];
            if (g.indexOf('def') !== -1) return ['piercing'];
            if (g.indexOf('spd') !== -1 || g.indexOf('dex') !== -1) return ['hollowpoint', 'piercing'];
            return ['piercing', 'hollowpoint'];
        }

        function normAmmo(t) {
            const v = String(t || '').toLowerCase().replace(/[\s_-]+/g, '');
            if (v === 'hp' || v === 'hollow' || v === 'hollowpoint') return 'hollowpoint';
            if (v === 'pierce' || v === 'piercing') return 'piercing';
            if (v.indexOf('incend') === 0) return 'incendiary';
            if (v === 'standard') return 'standard';
            return v;
        }

        function ammoVerdict(row, guns) {
            const type = normAmmo(row.info.type || row.info.ammoType);
            const pref = preferredAmmoTypes();
            const weaponNames = (row.info.weapons || []).map(w => String(w.name || '').toLowerCase()).filter(Boolean);
            const usable = gunsMatching(guns, weaponNames);

            if (guns.length && weaponNames.length && !usable.length) {
                return { level: 'skip', label: 'SKIP', why: 'None of your equipped guns fire this.' };
            }
            if (pref.indexOf(type) !== -1) {
                if (row.owned !== null && row.owned >= 1000) {
                    return { level: 'skip', label: 'SKIP', why: 'You already hold ' + row.owned.toLocaleString() + ' rounds — no restock needed.' };
                }
                const reason = type === 'tracer'
                    ? 'Strength builds need Tracer to fix low Speed so knockout hits connect.'
                    : (type === 'piercing'
                        ? 'Piercing ignores armor — the safe pick for your build.'
                        : 'Hollow Point multiplies damage while your hit rate stays high.');
                const fits = usable.length ? ' Fits: ' + usable.slice(0, 2).map(cap).join(', ') + '.' : '';
                return { level: 'buy', label: 'BUY', why: reason + fits };
            }
            if (type === 'incendiary') {
                return { level: 'skip', label: 'SKIP', why: 'Flat damage + burn is off-plan; your build wants ' + pref.map(ammoLabel).join(' / ') + '.' };
            }
            if (type === 'standard') {
                return { level: 'skip', label: 'SKIP', why: 'Standard rounds — upgrade to ' + pref.map(ammoLabel).join(' / ') + ' instead.' };
            }
            return { level: 'skip', label: 'SKIP', why: 'Your build wants ' + pref.map(ammoLabel).join(' / ') + '.' };
        }

        // Which tier of the CURRENT build does this mod belong to? Returns the
        // tier entry itself so the verdict can quote its note verbatim.
        function modFit(title, goal) {
            const data = getModSynergyData(goal);
            const t = String(title || '').toLowerCase();
            const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3);
            const hitOne = (raw) => {
                const names = String(raw).toLowerCase().split('/').map(s => s.trim()).filter(Boolean);
                return names.some(n => t === n || t.indexOf(n) !== -1 || n.indexOf(t) !== -1 ||
                                       words(n).some(w => t.indexOf(w) !== -1));
            };
            // `matchNames` carries the alternate phrasings a plan entry may be
            // known by (e.g. the balanced avoid entry's "gimmick specialty
            // mods"), so renaming the display copy cannot silently drop the
            // shop's verdict matching.
            const hit = (entry) => hitOne(entry.name) ||
                (Array.isArray(entry.matchNames) && entry.matchNames.some(hitOne));
            if (data.sTier.some(hit)) return { tier: 's', entry: data.sTier.find(hit) };
            if (data.aTier.some(hit)) return { tier: 'a', entry: data.aTier.find(hit) };
            if (data.bTier && data.bTier.some(hit)) return { tier: 'b', entry: data.bTier.find(hit) };
            if (data.avoid.some(hit)) return { tier: 'avoid', entry: data.avoid.find(hit) };
            return { tier: null, entry: null };
        }

        function modVerdict(row, guns) {
            const title = String(row.info.name || row.info.title || '');
            const lower = (s) => String(s || '').toLowerCase();
            const catalog = (state.catalog && state.catalog.list) || [];
            const ownedMods = (state.mods && state.mods.list) || [];

            // Gear fit first: a mod no gun of ours accepts is never a buy.
            const weaponNames = (row.info.weapons || []).map(w => lower(w.name)).filter(Boolean);
            const usable = gunsMatching(guns, weaponNames);
            if (guns.length && weaponNames.length && !usable.length) {
                return { level: 'skip', label: 'SKIP', why: 'No gun you have equipped takes this mod.' };
            }

            if (ownedMods.some(m => lower(m.title) === lower(title))) {
                return { level: 'skip', label: 'SKIP', why: 'You already own this mod.' };
            }

            const entry = catalog.find(m => lower(m.title) === lower(title)) || null;
            if (!entry) {
                return { level: 'skip', label: 'SKIP', why: 'Not in Torn\u2019s mod catalogue — stats cannot be verified.' };
            }

            const fit = modFit(title, state.goal);
            if (fit.tier === 'avoid') {
                return { level: 'avoid', label: 'AVOID', why: 'Off-plan for your build \u2014 ' + (fit.entry ? fit.entry.note : 'no synergy') };
            }
            if (!fit.tier) {
                return { level: 'skip', label: 'SKIP', why: 'No ' + getModSynergyData(state.goal).title + ' synergy.' };
            }

            // Strictly-better test against the best mod we already own on this
            // line (type x subType) — the shop only sells tiers you lack.
            // "Strictly better" runs on `stage`, not `value`: value is only
            // populated for some lines (brakes, suppressors, lights and grips
            // all store 0, sights all store 1), so it cannot order a line.
            // stage is Torn's own tier counter and rises with quality.
            const lineKey = String(entry.type) + 'x' + String(entry.subType);
            const tierOf = (m) => ({ stage: Number(m.stage) || 0, value: Number(m.value) || 0 });
            let best = null;
            ownedMods.forEach((m) => {
                const c = catalog.find(x => Number(x.ID) === Number(m.upgradeID || m.ID));
                if (!c) return;
                if (String(c.type) + 'x' + String(c.subType) !== lineKey) return;
                if (!best) { best = { c: c, o: m }; return; }
                const a = tierOf(c);
                const b = tierOf(best.c);
                if (a.stage > b.stage || (a.stage === b.stage && a.value > b.value)) best = { c: c, o: m };
            });
            if (best) {
                const shopTier = tierOf(entry);
                const ownedTier = tierOf(best.c);
                const better = shopTier.stage > ownedTier.stage ||
                               (shopTier.stage === ownedTier.stage && shopTier.value > ownedTier.value);
                if (!better) {
                    return { level: 'skip', label: 'SKIP', why: 'Your ' + best.c.title + ' (' + (best.c.effectDesc || 'same tier') + ') is at least as good.' };
                }
            }

            const beats = best ? ('beats your ' + best.c.title) : 'fills an empty slot on your guns';
            const fitNote = fit.tier === 's' ? 'S-tier for your build'
                : fit.tier === 'b' ? 'B-tier for your build'
                : 'A-tier for your build';
            return {
                level: 'buy',
                label: 'BUY',
                why: (entry.effectDesc || row.info.effectDesc || 'Stat upgrade') + ' \u2014 ' + beats + '. ' + fitNote + '.'
            };
        }

        function ownedQtyOf(row, invMap) {
            const rec = invMap[String(row.info.title || row.info.name || '').toLowerCase()];
            return rec ? (Number(rec.qty) || 0) : 0;
        }

        function itemVerdict(row, bestCv, invMap) {
            const ownedQty = ownedQtyOf(row, invMap);
            if (ownedQty >= 100) {
                return { level: 'skip', label: 'SKIP', why: 'Already stocked \u2014 ' + ownedQty.toLocaleString() + ' on hand.' };
            }
            const cv = row.creditValue;
            if (cv === null) {
                return ownedQty === 0
                    ? { level: 'maybe', label: 'MAYBE', why: 'No market value listed and you own none yet.' }
                    : { level: 'skip', label: 'SKIP', why: 'No market value listed to compare.' };
            }
            if (bestCv && cv >= bestCv * 0.95) {
                return { level: 'buy', label: 'BUY', why: '$' + cv.toLocaleString() + ' of market value per credit \u2014 top of this shop.' };
            }
            if (ownedQty === 0) {
                return { level: 'maybe', label: 'MAYBE', why: 'You own none yet; $' + cv.toLocaleString() + ' per credit is fair.' };
            }
            return { level: 'skip', label: 'SKIP', why: 'Better value elsewhere ($' + (bestCv || 0).toLocaleString() + ' per credit).' };
        }

        function detailOf(row) {
            const bits = [];
            if (row.kind === 'ammo') {
                const n = (row.info.weapons || []).length;
                if (n) bits.push('fits ' + n + ' weapons');
                if (row.sub) bits.push(row.sub);
            } else if (row.kind === 'mod') {
                if (row.info.effectDesc) bits.push(row.info.effectDesc);
                if (row.info.compatibility) bits.push('fits ' + row.info.compatibility);
            } else {
                if (row.totalValue) bits.push('$' + row.totalValue.toLocaleString() + ' total value');
                if (row.creditValue) bits.push('$' + row.creditValue.toLocaleString() + ' per credit');
                if (row.sub) bits.push(row.sub);
            }
            return bits.join(' \u2022 ');
        }

        // -------------------------------------------------------------- render
        function render() {
            const rows = scanShopRows();
            const guns = equippedFirearmNames();
            const invMap = (state.inv && state.inv.map) || {};
            const credits = readCredits();
            const bestCv = rows.reduce((m, r) => (r.kind === 'item' && r.creditValue !== null ? Math.max(m, r.creditValue) : m), 0);

            const judged = rows.map((r) => {
                let v;
                try {
                    v = r.kind === 'ammo' ? ammoVerdict(r, guns)
                      : r.kind === 'mod' ? modVerdict(r, guns)
                      : itemVerdict(r, bestCv, invMap);
                } catch (err) {
                    console.error('[TornWarAdvisor] Shop verdict failed for ' + r.name + ':', err);
                    v = { level: 'skip', label: 'SKIP', why: 'Could not evaluate this reward.' };
                }
                if (v.level === 'buy' && credits !== null && r.cost > credits) {
                    v = { level: 'skip', label: 'SKIP', why: 'Needs ' + r.cost.toLocaleString() + ' credits \u2014 you only have ' + credits.toLocaleString() + '.' };
                }
                return { row: r, level: v.level, label: v.label, why: v.why };
            });

            const buys = judged.filter(j => j.level === 'buy').length;
            const maybes = judged.filter(j => j.level === 'maybe').length;

            const rowsHtml = judged.map((j) => {
                const r = j.row;
                const accent = j.level === 'buy' ? '#82c91e'
                             : j.level === 'avoid' ? '#cc0000'
                             : j.level === 'maybe' ? '#6a6a6a' : '#4a4a4a';
                const badgeBg = (j.level === 'buy') ? '#82c91e' : (j.level === 'avoid' ? '#cc0000' : '#6a6a6a');
                const badgeFg = j.level === 'buy' ? '#000000' : '#ffffff';
                const icon = r.kind === 'ammo' ? '\uD83D\uDD2B' : (r.kind === 'mod' ? '\uD83D\uDD27' : '\uD83D\uDCE6');
                const kindLabel = r.kind === 'ammo' ? 'AMMO' : (r.kind === 'mod' ? 'WEAPON MOD' : 'ITEM');
                const ownedLabel = r.kind === 'ammo' && r.owned !== null
                    ? 'Owned ' + r.owned.toLocaleString()
                    : (r.kind === 'item' ? 'Owned ' + ownedQtyOf(r, invMap).toLocaleString() : '');
                const detail = detailOf(r);
                return `
                    <div style="background:#383838; border:1px solid #4a4a4a; border-left:3px solid ${accent}; border-radius:0; padding:6px 8px; margin-bottom:5px; display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                        <div style="flex:1; min-width:0;">
                            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                <strong style="color:#fff; font-size:11px;">${icon} ${escapeHtml(r.name)}</strong>
                                <span style="background:#444444; color:#cccccc; font-size:9px; padding:1px 4px; border-radius:0;">${kindLabel}</span>
                                <span style="color:#82c91e; font-size:10px; font-weight:bold;">${r.cost.toLocaleString()} cr</span>
                                ${ownedLabel ? `<span style="color:#888888; font-size:10px;">${escapeHtml(ownedLabel)}</span>` : ''}
                                ${r.timeLeft ? `<span style="color:#888888; font-size:10px;">ends ${escapeHtml(r.timeLeft)}</span>` : ''}
                            </div>
                            ${detail ? `<div style="color:#888888; font-size:10px; margin-top:2px;">${escapeHtml(detail)}</div>` : ''}
                            <div style="color:#dddddd; font-size:10px; margin-top:2px;">${escapeHtml(j.why)}</div>
                        </div>
                        <span style="background:${badgeBg}; color:${badgeFg}; font-size:10px; font-weight:bold; padding:3px 8px; border-radius:0; white-space:nowrap;">${j.label}</span>
                    </div>
                `;
            }).join('');

            const statusBits = [];
            if (state.loading) statusBits.push(twaPill('<span style="color:#b3b3b3;">↻ refreshing owned data…</span>'));
            if (state.error) statusBits.push(twaPill(`<span style="color:#ff8a80;">${escapeHtml(state.error)}</span>`, TWA_CHIP_BAD));
            if (!judged.length) statusBits.push(twaPill('<span style="color:#b3b3b3;">No rewards on offer right now.</span>'));

            wrapper.innerHTML = `
                <div style="background: #333333; border: 1px solid #444444; border-top: 3px solid #82c91e; border-radius:0; box-shadow: 0 1px 4px rgba(0,0,0,0.4); color: #f2f2f2; font-size: 11px;">
                    <div style="background: linear-gradient(180deg, #555555 0%, #333333 100%); padding: 5px 10px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-size:13px;">\uD83D\uDED2</span>
                            <strong style="color:#ff5252; text-transform:uppercase; letter-spacing:0.5px; font-size:11px;">Mission Shop Advisor:</strong>
                            <select id="twa-native-shop-goal-select" style="background:#191919; color:#fff; border:1px solid #444; border-radius:0; padding:2px 6px; font-size:11px; cursor:pointer;">
                                <option value="baldr_dex" ${state.goal.includes('dex') ? 'selected' : ''}>\uD83D\uDCA8 Dex Rogue</option>
                                <option value="baldr_def" ${state.goal.includes('def') ? 'selected' : ''}>\uD83D\uDEE1\uFE0F Def Tank</option>
                                <option value="baldr_str" ${state.goal.includes('str') ? 'selected' : ''}>\uD83C\uDFCB\uFE0F Str One-Punch</option>
                                <option value="baldr_spd" ${state.goal.includes('spd') ? 'selected' : ''}>\u26A1 Speed Demon</option>
                                <option value="pure_balanced" ${state.goal === 'pure_balanced' ? 'selected' : ''}>\u2696\uFE0F Balanced (1:1:1:1)</option>
                            </select>
                            ${twaPill(`<strong style="color:#a6e22e;">${buys}</strong> <span style="color:#b3b3b3;">of ${judged.length} worth buying</span>`)}
                            ${maybes ? twaPill(`<span style="color:#ffb74d;">${maybes} maybe</span>`, TWA_CHIP_WARN) : ''}
                            ${credits !== null ? twaPill(`<strong style="color:#f2f2f2;">${credits.toLocaleString()}</strong> <span style="color:#b3b3b3;">cr available</span>`) : ''}
                            ${statusBits.join('')}
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <button id="twa-shop-refresh-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer; font-weight:bold;">
                                \u21BB Refresh
                            </button>
                            <button id="twa-shop-dashboard-btn" style="background:#82c91e; color:#000; font-weight:bold; font-size:10px; border:none; border-radius:0; padding:3px 8px; cursor:pointer;">
                                Dashboard
                            </button>
                        </div>
                    </div>

                    <div style="padding: 8px 10px; border-top: 1px solid #444444; background: #383838;">
                        ${rowsHtml}
                        <details style="margin-top:6px;">
                            <summary style="cursor:pointer; color:#aaaaaa; font-size:10px;">How these verdicts are decided</summary>
                            <div style="color:#888888; font-size:10px; margin-top:4px; line-height:1.5;">
                                Ammo follows your selected build: Strength&rarr;Tracer, Speed/Dex&rarr;Hollow Point on primaries and Piercing on secondaries, Defense&rarr;Piercing.<br>
                                Mods are bought only when they sit in your build&rsquo;s S or A tier, fit a gun you actually have equipped, and strictly beat the mod you already own on that slot.<br>
                                Items are ranked by market value per credit and skipped once you already hold a stockpile.<br>
                                Owned counts are read from your Torn inventory \u2014 Refresh reloads them.
                            </div>
                        </details>
                    </div>
                </div>
            `;

            const goalSelect = wrapper.querySelector('#twa-native-shop-goal-select');
            if (goalSelect) {
                goalSelect.addEventListener('change', (e) => {
                    const newGoal = e.target.value;
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_selected_goal', newGoal);
                    state.goal = newGoal;
                    render();
                    // The Gym Advisor panel reads the goal for FOCUS too.
                    if (typeof twaGymPanelRefresh === 'function') twaGymPanelRefresh();
                });
            }

            const refreshBtn = wrapper.querySelector('#twa-shop-refresh-btn');
            if (refreshBtn) {
                refreshBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    setStored('twa_cached_shop_inventory', '');
                    setStored('twa_cached_shop_mods', '');
                    setStored('twa_cached_mod_catalog', '');
                    state.inv = null;
                    state.mods = null;
                    state.catalog = null;
                    ensureData();
                });
            }

            const dashBtn = wrapper.querySelector('#twa-shop-dashboard-btn');
            if (dashBtn) {
                dashBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.TornWarAdvisor) window.TornWarAdvisor.openDashboard('missions');
                });
            }
        }

        const wrapper = document.createElement('div');
        wrapper.id = 'twa-native-shop-advisor';
        wrapper.setAttribute('style', 'margin: 6px 0 10px 0; font-family: Arial, sans-serif; box-sizing: border-box;');

        // ------------------------------------------------------------- mounting
        // The shop block re-renders late on SPA entry, so park the panel between
        // the mission list and the shop as soon as that anchor exists.
        function mount() {
            const anchor = document.getElementById('viewMissionsRewardsContainer');
            if (anchor && anchor.parentElement) {
                anchor.parentElement.insertBefore(wrapper, anchor);
                return true;
            }
            return false;
        }

        function armStick() {
            let stickTries = 0;
            if (twaShopStickTimer) clearInterval(twaShopStickTimer);
            twaShopStickTimer = setInterval(() => {
                stickTries++;
                if (wrapper.isConnected || stickTries > 12) {
                    clearInterval(twaShopStickTimer);
                    twaShopStickTimer = null;
                } else {
                    checkAndInjectMissionShopAdvisor();
                }
            }, 800);
        }

        ensureData();

        if (mount()) {
            armStick();
        } else {
            let mountTries = 0;
            if (twaShopMountTimer) clearInterval(twaShopMountTimer);
            twaShopMountTimer = setInterval(() => {
                if (mount()) {
                    clearInterval(twaShopMountTimer);
                    twaShopMountTimer = null;
                    armStick();
                } else if (++mountTries > 20) {
                    // Last resort: show it at the bottom rather than not at all.
                    clearInterval(twaShopMountTimer);
                    twaShopMountTimer = null;
                    if (!wrapper.isConnected) contentWrapper.appendChild(wrapper);
                    armStick();
                }
            }, 500);
        }
    }

    function checkAndInjectMeritsAdvisor() {
        // Merits live on awards.php (#merits tab); merit resets/purchases on
        // points.php — the audit is most useful in both places. twaOnPage
        // covers both `points.php` and the current `page.php?sid=points`.
        if (!twaOnPage('awards') && !twaOnPage('points') && !twaOnPage('merits')) return;
        const existing = document.getElementById('twa-native-merits-advisor');
        if (existing) {
            if (existing.isConnected) return;
            existing.remove(); // stale leftover from a page swap — rebuild it
        }

        const targetContainer = findTornContentContainer();
        if (!targetContainer) return;

        let isExpanded = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_merits_expanded', false) : false);
        const goal = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_selected_goal', '') : '') || 'baldr_dex';

        const wrapper = document.createElement('div');
        wrapper.id = 'twa-native-merits-advisor';
        wrapper.setAttribute('style', 'margin: 6px 0 10px 0; font-family: Arial, sans-serif; box-sizing: border-box;');

        function renderMeritsCard() {
            const player = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getPlayerData === 'function' ? window.TornWarAdvisor.getPlayerData() : null);
            const merits = (player && player.merits) ? player.merits : getStoredData('twa_cached_merits', {});
            const getMerit = (name) => Number(merits[name] || 0);
            const meritsForRank = (r) => (r * (r + 1)) / 2;

            // Audit wasteful non-combat trees
            const awarenessRank = getMerit('Awareness');
            const mugRank = getMerit('Mugging');
            const stealthRank = getMerit('Stealth');
            const masterThiefRank = getMerit('Master Thief');

            // Audit passive combat stats vs goal playstyle
            const passiveStr = getMerit('Brawn');
            const passiveDef = getMerit('Protection');
            const passiveSpd = getMerit('Sharpness');
            const passiveDex = getMerit('Evasion');

            let wastedMeritsTotal = 0;
            let wastedItems = [];

            if (awarenessRank > 0) {
                const m = meritsForRank(awarenessRank);
                wastedMeritsTotal += m;
                wastedItems.push(`Awareness (${awarenessRank}/10 = ${m}m)`);
            }
            if (mugRank > 0) {
                const m = meritsForRank(mugRank);
                wastedMeritsTotal += m;
                wastedItems.push(`Mug Amount (${mugRank}/10 = ${m}m)`);
            }
            if (stealthRank > 0) {
                const m = meritsForRank(stealthRank);
                wastedMeritsTotal += m;
                wastedItems.push(`Stealth (${stealthRank}/10 = ${m}m)`);
            }
            if (masterThiefRank > 0) {
                const m = meritsForRank(masterThiefRank);
                wastedMeritsTotal += m;
                wastedItems.push(`Master Thief (${masterThiefRank}/10 = ${m}m)`);
            }

            // Playstyle specific misallocations (e.g. Dex whore putting 10/10 into dumped Strength before maxing Evasion)
            let playstyleMisallocation = '';
            let playstyleRecommended = '';

            if (goal.includes('dex')) {
                playstyleRecommended = 'Max Evasion (10/10) & Sharpness (10/10) first';
                if (passiveStr > 5 && passiveDex < 10) {
                    playstyleMisallocation = `You invested ${passiveStr}/10 in Brawn (Strength), but your primary stat is Dexterity (${passiveDex}/10)! Max Evasion first.`;
                }
            } else if (goal.includes('def')) {
                playstyleRecommended = 'Max Protection (10/10) & Brawn (10/10) first';
                if (passiveDex > 5 && passiveDef < 10) {
                    playstyleMisallocation = `You invested ${passiveDex}/10 in Evasion (Dexterity), but your primary stat is Defense (${passiveDef}/10)! Max Protection first.`;
                }
            } else if (goal.includes('str')) {
                playstyleRecommended = 'Max Brawn (10/10) & Critical Hit (10/10) first';
                if (passiveSpd > 5 && passiveStr < 10) {
                    playstyleMisallocation = `You invested ${passiveSpd}/10 in Sharpness (Speed), but your build dumps Speed! Max Brawn (Strength) first.`;
                }
            } else if (goal.includes('spd')) {
                playstyleRecommended = 'Max Sharpness (10/10) & Critical Hit Rate first';
                if (passiveStr > 5 && passiveSpd < 10) {
                    playstyleMisallocation = `You invested ${passiveStr}/10 in Brawn (Strength), but your primary stat is Speed (${passiveSpd}/10)! Max Sharpness first.`;
                }
            } else {
                playstyleRecommended = 'Distribute evenly across Combat Passives & Life Points';
            }

            const lifeRank = getMerit('Life Points');
            const critRank = getMerit('Critical Hit Rate');
            const bankRank = getMerit('Bank Interest');

            let whereToInvestList = [];
            if (lifeRank < 10) whereToInvestList.push(`<strong>Life Points (${lifeRank}/10)</strong> (+${(10 - lifeRank) * 5}% HP needed)`);
            if (critRank < 10) whereToInvestList.push(`<strong>Critical Hit Rate (${critRank}/10)</strong> (+${((10 - critRank) * 0.5).toFixed(1)}% crit needed)`);
            if (bankRank < 10) whereToInvestList.push(`<strong>Bank Investment (${bankRank}/10)</strong> (adds +${(10 - bankRank) * 1}% passive interest)`);
            whereToInvestList.push(`<strong>Primary Stat Passive</strong> (${playstyleRecommended})`);

            let headerSummary = '';
            const hasMeritData = !!(player && player.merits) || Object.keys(merits || {}).length > 0;
            if (wastedMeritsTotal > 0) {
                headerSummary = `<span style="color:var(--accent-red, #f44336); font-weight:bold;">⚠️ ${wastedMeritsTotal} Wasted Merits</span> in ${wastedItems.slice(0, 2).join(', ')}`;
            } else if (!hasMeritData) {
                // Empty cache would otherwise fake a "clean allocation" verdict.
                headerSummary = `<span style="color:#cc0000; font-weight:bold;">⏳ No merit data yet</span> • Run Analyze Combat Profile first`;
            } else {
                headerSummary = `<span style="color:var(--accent-green, #82c91e); font-weight:bold;">✅ Zero Wasted Merits</span> • Invest in Life, Bank & Combat Passives`;
            }

            wrapper.innerHTML = `
                <div style="background: #333333; border: 1px solid #444444; border-top: 3px solid #82c91e; border-radius:0; box-shadow: 0 1px 4px rgba(0,0,0,0.4); color: #f2f2f2; font-size: 11px;">
                    <!-- Compact Bar -->
                    <div style="background: linear-gradient(180deg, #555555 0%, #333333 100%); padding: 5px 10px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-size:13px;">🎖️</span>
                            <strong style="color:#ff5252; text-transform:uppercase; letter-spacing:0.5px; font-size:11px;">Playstyle Merits Audit:</strong>
                            ${twaPill(headerSummary)} ${getDataAgeHtml()}
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <button id="twa-toggle-merits-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer; font-weight:bold;">
                                ${isExpanded ? '▲ Hide Analysis' : '▼ Merit Reset & Reinvest Plan'}
                            </button>
                            <button id="twa-merits-dashboard-btn" style="background:#82c91e; color:#000; font-weight:bold; font-size:10px; border:none; border-radius:0; padding:3px 8px; cursor:pointer;">
                                Full Audit
                            </button>
                        </div>
                    </div>

                    <!-- Collapsible Priority Breakdown -->
                    <div id="twa-native-merits-details" style="display: ${isExpanded ? 'block' : 'none'}; padding: 8px 10px; border-top: 1px solid #444444; background: #383838;">
                        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px;">
                            <!-- Where merits are being wasted -->
                            <div style="background:#383838; border:1px solid #4a4a4a; border-left:3px solid var(--accent-red, #f44336); border-radius:0; padding:6px 8px;">
                                <div style="font-weight:bold; color:var(--accent-red, #f44336); font-size:11px; text-transform:uppercase; margin-bottom:4px;">
                                    🔄 Where You Are Wasting Merits
                                </div>
                                ${wastedMeritsTotal > 0 ? `
                                    <div style="color:#fff; font-size:11px;">
                                        You have <strong>${wastedMeritsTotal} merits</strong> trapped in non-combat trees:
                                        <br><span style="color:#ff8a80;">• ${wastedItems.join('<br>• ')}</span>
                                    </div>
                                ` : `
                                    <div style="color:#81c784; font-size:11px;">
                                        No merits found in F-Tier trees (Awareness, Mugging, Stealth, Master Thief). Clean allocation!
                                    </div>
                                `}
                                ${playstyleMisallocation ? `
                                    <div style="margin-top:5px; color:#cc0000; font-size:10px; border-top:1px dashed #444; padding-top:4px;">
                                        ⚠️ <strong>Build Mismatch:</strong> ${playstyleMisallocation}
                                    </div>
                                ` : ''}
                            </div>

                            <!-- Where you should invest instead -->
                            <div style="background:#383838; border:1px solid #4a4a4a; border-left:3px solid var(--accent-green, #82c91e); border-radius:0; padding:6px 8px;">
                                <div style="font-weight:bold; color:var(--accent-green, #82c91e); font-size:11px; text-transform:uppercase; margin-bottom:4px;">
                                    🎯 Where You Should Invest Instead
                                </div>
                                <div style="color:#ddd; font-size:10px; line-height:1.4;">
                                    Redirect refunded merits into mandatory S-Tier trees:
                                    <div style="margin-top:3px; color:#eee;">
                                        • ${whereToInvestList.join('<br>• ')}
                                    </div>
                                </div>
                                <div style="margin-top:6px; font-size:10px; color:#aaa;">
                                    💡 <em>Use a Merit Reset in your Points/Preferences menu to immediately unlock trapped combat power!</em>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            const toggleBtn = wrapper.querySelector('#twa-toggle-merits-btn');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    isExpanded = !isExpanded;
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_merits_expanded', isExpanded);
                    renderMeritsCard();
                });
            }

            const openBtn = wrapper.querySelector('#twa-merits-dashboard-btn');
            if (openBtn) {
                openBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.TornWarAdvisor) window.TornWarAdvisor.openDashboard('merits');
                });
            }
        }

        renderMeritsCard();

        if (targetContainer.firstChild) {
            targetContainer.insertBefore(wrapper, targetContainer.firstChild);
        } else {
            targetContainer.appendChild(wrapper);
        }
    }

    function checkAndInjectInventoryCleaner() {
        const href = window.location.href.toLowerCase();
        // Inventory page: Torn uses item.php / items.php depending on layout —
        // match both. (The v5.0.1 'item.php'-only check silently broke the
        // panel on the plural URL.)
        if (!/\/items?\.php/.test(href)) return;
        const existing = document.getElementById('twa-native-inventory-cleaner');
        if (existing) {
            if (existing.isConnected) return;
            existing.remove(); // stale leftover from a page swap — rebuild it
        }

        const targetContainer = findTornContentContainer();
        if (!targetContainer) return;

        let isExpanded = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_items_expanded', false) : false);

        const wrapper = document.createElement('div');
        wrapper.id = 'twa-native-inventory-cleaner';
        wrapper.setAttribute('style', 'margin: 6px 0 10px 0; font-family: Arial, sans-serif; box-sizing: border-box;');

        function renderInventoryCleaner() {
            const player = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getPlayerData === 'function' ? window.TornWarAdvisor.getPlayerData() : null);
            const nw = (player && player.networth) ? player.networth : getStoredData('twa_cached_networth', {});
            const itemsVal = nw.items || 0;
            const bankVal = nw.bank || 0;

            // In Torn, typical players keep ~10%-15% in essential combat stock (Blood, SFAKs, Temp, Special Ammo)
            // and 85%-90% of item networth is idle junk/assets (plushies, flowers, duplicates, non-combat items).
            const estimatedEssentialCombatWorth = Math.min(itemsVal, 25000000); // ~25M in combat med/ammo
            const estimatedJunkWorth = Math.max(0, itemsVal - estimatedEssentialCombatWorth);

            let junkText = estimatedJunkWorth > 0 
                ? ('~$<strong>' + (estimatedJunkWorth >= 1e6 ? (estimatedJunkWorth / 1e6).toFixed(1) + 'M' : estimatedJunkWorth.toLocaleString('en-US')) + '</strong> in cleanable junk/liquidatable items') 
                : 'Inventory Clean';

            let itemsTotalText = itemsVal > 0 
                ? ('Total Inventory: $' + (itemsVal >= 1e6 ? (itemsVal / 1e6).toFixed(1) + 'M' : itemsVal.toLocaleString('en-US'))) 
                : 'Active Valuation';

            wrapper.innerHTML = `
                <div style="background: #333333; border: 1px solid #444444; border-top: 3px solid #82c91e; border-radius:0; box-shadow: 0 1px 4px rgba(0,0,0,0.4); color: #f2f2f2; font-size: 11px;">
                    <!-- Compact Top Bar -->
                    <div style="background: linear-gradient(180deg, #555555 0%, #333333 100%); padding: 5px 10px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-size:13px;">📦</span>
                            <strong style="color:#2196f3; text-transform:uppercase; letter-spacing:0.5px; font-size:11px;">Junk Cleaner & Liquidation:</strong>
                            ${twaPill(`<span style="color:#ddd;">${junkText}</span> <span style="color:#888;">(${itemsTotalText})</span>`)} ${getDataAgeHtml()}
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <button id="twa-toggle-items-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer; font-weight:bold;">
                                ${isExpanded ? '▲ Hide Breakdown' : '▼ Liquidation & Keep List'}
                            </button>
                            <button id="twa-items-dashboard-btn" style="background:#2196f3; color:#fff; font-weight:bold; font-size:10px; border:none; border-radius:0; padding:3px 8px; cursor:pointer;">
                                Networth Tab
                            </button>
                        </div>
                    </div>

                    <!-- Collapsible Inventory Guidance -->
                    <div id="twa-native-items-details" style="display: ${isExpanded ? 'block' : 'none'}; padding: 8px 10px; border-top: 1px solid #444444; background: #383838;">
                        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 6px;">
                            <!-- Liquidate Junk -->
                            <div style="background:#383838; border:1px solid #4a4a4a; border-left:3px solid #82c91e; border-radius:0; padding:6px 8px;">
                                <div style="font-weight:bold; color:#ff5252; font-size:11px; margin-bottom:3px; display:flex; justify-content:space-between;">
                                    <span>💰 Junk to Liquidate (~$${(estimatedJunkWorth / 1e6).toFixed(1)}M)</span>
                                </div>
                                <div style="color:#ccc; font-size:10px; line-height:1.4;">
                                    Sell to bazaar, traders, or item market:
                                    <br>• <strong>Plushies & Exotic Flowers:</strong> Bulk liquidate to traders.
                                    <br>• <strong>Scrap Armor & Weapons:</strong> Liquid body armor, heavy helmets, and duplicate guns.
                                    <br>• <strong>Non-Training Alcohol / Candy:</strong> Turn into liquid cash.
                                    <br>• <strong>Viruses & Electronic Trash:</strong> Zero combat utility.
                                </div>
                            </div>

                            <!-- Keep in Bag -->
                            <div style="background:#383838; border:1px solid #4a4a4a; border-left:3px solid #82c91e; border-radius:0; padding:6px 8px;">
                                <div style="font-weight:bold; color:#82c91e; font-size:11px; margin-bottom:3px;">
                                    🔒 Essential Combat Stock to Keep
                                </div>
                                <div style="color:#ccc; font-size:10px; line-height:1.4;">
                                    Never liquidate these war essentials:
                                    <br>• <strong>15–20x Blood Bags:</strong> Rapid post-combat HP recovery.
                                    <br>• <strong>20x SFAKs:</strong> Trim small hospital stays without high med cooldown.
                                    <br>• <strong>500+ Piercing & Hollow Point Ammo:</strong> Ranked War ammunition.
                                    <br>• <strong>War Temporaries:</strong> Flash/Smoke Grenades & Pepper Spray.
                                </div>
                            </div>

                            <!-- What to do with the money -->
                            <div style="background:#383838; border:1px solid #4a4a4a; border-left:3px solid #2196f3; border-radius:0; padding:6px 8px;">
                                <div style="font-weight:bold; color:#2196f3; font-size:11px; margin-bottom:3px;">
                                    🏦 Reinvestment Strategy
                                </div>
                                <div style="color:#ccc; font-size:10px; line-height:1.4;">
                                    ${bankVal < 2e9 
                                        ? `Liquidate this <strong>~$${(estimatedJunkWorth / 1e6).toFixed(1)}M</strong> in idle clutter to help cap your <strong>City Bank at $2.0B</strong>! (You need <strong>$${((2e9 - bankVal) / 1e6).toFixed(1)}M</strong> more).` 
                                        : `City Bank is maxed at $2.0B! Reinvest liquidated item capital into <strong>Symbiote (SYM) stock</strong> or daily <strong>Energy Cans</strong> for training!`}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            const toggleBtn = wrapper.querySelector('#twa-toggle-items-btn');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    isExpanded = !isExpanded;
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_items_expanded', isExpanded);
                    renderInventoryCleaner();
                });
            }

            const openBtn = wrapper.querySelector('#twa-items-dashboard-btn');
            if (openBtn) {
                openBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.TornWarAdvisor) window.TornWarAdvisor.openDashboard('economy');
                });
            }
        }

        renderInventoryCleaner();

        if (targetContainer.firstChild) {
            targetContainer.insertBefore(wrapper, targetContainer.firstChild);
        } else {
            targetContainer.appendChild(wrapper);
        }
    }

    function checkAndInjectStocksAdvisor() {
        // Stock exchange: page.php?sid=stocks is current, stockexchange.php is
        // the legacy URL — match both (plus the older stockmarket.php form).
        if (!twaOnPage('stocks') && !twaOnPage('stockexchange') && !twaOnPage('stockmarket')) return;
        const existing = document.getElementById('twa-native-stocks-advisor');
        if (existing) {
            if (existing.isConnected) return;
            existing.remove(); // stale leftover from a page swap — rebuild it
        }

        const targetContainer = findTornContentContainer();
        if (!targetContainer) return;

        console.log('[TornWarAdvisor] Detected stocks page. Injecting Stock ROI Advisor...');
        let isExpanded = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_stocks_expanded', false) : false);

        const wrapper = document.createElement('div');
        wrapper.id = 'twa-native-stocks-advisor';
        wrapper.setAttribute('style', 'margin: 6px 0 10px 0; font-family: Arial, sans-serif; box-sizing: border-box;');

        function renderStocksCard() {
            // Prefer the GM cache: Analyze writes it, and the panel's own
            // price refresh updates it. The runtime getters are only a fallback
            // for the (unlikely) case where the cache write failed.
            const runtimeStocks = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getStocks === 'function' ? window.TornWarAdvisor.getStocks() : {});
            const cachedStocks = getStoredData('twa_cached_stocks', {});
            const stocksData = (cachedStocks && Object.keys(cachedStocks).length) ? cachedStocks : (runtimeStocks || {});

            // Live stock market data (per-share prices + benefit requirements),
            // fetched during Analyze or by this panel's refresh.
            const runtimeMarket = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getStockMarket === 'function' ? window.TornWarAdvisor.getStockMarket() : {});
            const cachedMarket = getStoredData('twa_cached_stock_market', {});
            const marketData = (cachedMarket && Object.keys(cachedMarket).length) ? cachedMarket : (runtimeMarket || {});

            const itemPrices = getStoredData('twa_cached_item_prices', {});
            const plan = buildStockPlan(stocksData, marketData, itemPrices, getStoredData('twa_cached_point_price', 0));
            const stockStatusList = plan.rows;

            // PORTFOLIO ANALYSIS: what you own, what it cost, what liquid cash
            // you have (wallet + bank balance), and whether the next-best
            // purchase is actually affordable right now.
            const money = getStoredData('twa_cached_money', {});
            const liquid = computeLiquidCash(money);
            const shortMoney = (n) => {
                const v = Number(n) || 0;
                if (v >= 1e9) return '$' + (v / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B';
                if (v >= 1e6) return '$' + (v / 1e6).toFixed(v >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'M';
                if (v >= 1e3) return '$' + Math.round(v / 1e3) + 'k';
                return '$' + Math.round(v);
            };
            const shortShares = (n) => {
                const v = Number(n) || 0;
                if (v >= 1e6) return (v / 1e6).toFixed(v % 1e6 ? 1 : 0).replace(/\.0$/, '') + 'M';
                if (v >= 1e3) return Math.round(v / 1e3) + 'k';
                return String(v);
            };
            const holdings = stockStatusList.filter(s => s.ownedShares > 0);
            const investedValue = holdings.reduce((sum, s) => sum + s.ownedShares * (s.price || 0), 0);
            // At-a-glance summary: total held value + liquid cash only. The
            // per-stock portfolio list was redundant with the cards below.
            const pill = twaPill;
            const portfolioSummary =
                (investedValue ? pill(`<strong style="color:#f2f2f2;">~${shortMoney(investedValue)}</strong> <span style="color:#b3b3b3;">held</span>`) : '') +
                pill(`<strong style="color:#f2f2f2;">${shortMoney(liquid)}</strong> <span style="color:#b3b3b3;">liquid</span>`);

            // Recommend the highest MARGINAL return per dollar — a partial
            // top-up or an owned block's next doubling increment can easily
            // beat a brand-new block.
            const nextStockToBuy = plan.next;
            let bestAffordable = null;
            if (nextStockToBuy && nextStockToBuy.marginalCost && liquid >= nextStockToBuy.marginalCost) {
                nextStockToBuy.affordable = true;
            } else if (nextStockToBuy) {
                bestAffordable = stockStatusList
                    .filter(s => s !== nextStockToBuy && s.marginalCost && s.marginalCost <= liquid)
                    .sort((a, b) => b.marginalRoi - a.marginalRoi)[0] || null;
            }
            const actLabel = (s) => s.isPartial ? 'top-up ' : (s.isOwned ? 'add block ' : '');
            const nextRoi = nextStockToBuy ? (nextStockToBuy.marginalRoi || nextStockToBuy.roiAnnual) : null;
            const pricesChip = (() => {
                const hasMarket = marketData && Object.keys(marketData).length > 0;
                if (!hasMarket) return pill('<span style="color:#ffb74d;">prices not cached</span>', 'background:rgba(255,183,77,0.10);border-color:rgba(255,183,77,0.30);');
                const ts = Number(typeof GM_getValue !== 'undefined' ? GM_getValue('twa_stock_market_ts', 0) : 0) || 0;
                if (!ts) return pill('<span style="color:#b3b3b3;">prices from last Analyze</span>');
                const mins = Math.round((Date.now() - ts) / 60000);
                const label = mins < 1 ? 'just now' : (mins < 60 ? mins + 'm ago' : Math.round(mins / 60) + 'h ago');
                return pill(`<span style="color:#b3b3b3;">prices ${label}</span>`);
            })();

            // Recommendation rendered as separate chips so the acronym, cost,
            // ROI and affordability each read at a glance instead of one long
            // run-on sentence.
            const recHtml = (() => {
                if (!nextStockToBuy) {
                    return plan.hasPrices
                        ? pill('<strong style="color:#a6e22e;">All ROI blocks owned</strong>', 'background:rgba(130,201,30,0.12);border-color:rgba(130,201,30,0.35);')
                        : pill('<strong style="color:#ffb74d;">Prices not cached</strong> <span style="color:#ddd;">run Analyze or press Prices</span>', 'background:rgba(255,183,77,0.10);border-color:rgba(255,183,77,0.30);');
                }
                const act = actLabel(nextStockToBuy).trim();
                const cost = nextStockToBuy.marginalCost;
                let html = '<span style="color:#777;padding:0 2px;">—</span>' +
                    `<span style="white-space:nowrap;"><strong style="color:#ff8a80;">${nextStockToBuy.acronym}</strong>` +
                    (act ? ` <span style="color:#ddd;">${act}</span>` : '') +
                    (cost ? ` <strong style="color:#f2f2f2;">~${shortMoney(cost)}</strong>` : '') +
                    '</span>';
                if (cost && nextRoi) {
                    html += `<span style="white-space:nowrap;"><strong style="color:#82c91e;">${(nextRoi * 100).toFixed(1)}%/yr</strong> <span style="color:#b3b3b3;">marginal</span></span>`;
                    html += nextStockToBuy.affordable
                        ? pill('<span style="color:#a6e22e;">✓ affordable now</span>', 'background:rgba(130,201,30,0.12);border-color:rgba(130,201,30,0.35);')
                        : pill(`<span style="color:#ffb74d;">need ${shortMoney(Math.max(0, cost - liquid))} more</span>`, 'background:rgba(255,183,77,0.10);border-color:rgba(255,183,77,0.30);');
                } else {
                    html += '<span style="color:#aaa;">cost data unavailable — press Prices or run Analyze</span>';
                }
                if (bestAffordable) {
                    html += '<span style="color:#777;padding:0 2px;">·</span>' +
                        `<span style="white-space:nowrap;color:#b3b3b3;">best: <strong style="color:#82c91e;">${bestAffordable.acronym}</strong> ${actLabel(bestAffordable).trim()} ~${shortMoney(bestAffordable.marginalCost)} @ ${(bestAffordable.marginalRoi * 100).toFixed(1)}%/yr</span>`;
                }
                return html;
            })();
            const topBarRecommendation = portfolioSummary + recHtml;

            wrapper.innerHTML = `
                <div style="background: #333333; border: 1px solid #444444; border-top: 3px solid #82c91e; border-radius:0; box-shadow: 0 1px 4px rgba(0,0,0,0.4); color: #f2f2f2; font-size: 11px;">
                    <!-- Compact Top Bar -->
                    <div style="background: linear-gradient(180deg, #555555 0%, #333333 100%); padding: 5px 10px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-size:13px;">📈</span>
                            <strong style="color:#ff8a80; text-transform:uppercase; letter-spacing:0.5px; font-size:11px;">Stock ROI Advisor:</strong>
                            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; font-size:11px; color:#ddd;">
                                ${topBarRecommendation} ${pricesChip} ${getDataAgeHtml()}
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <button id="twa-toggle-stocks-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer; font-weight:bold;">
                                ${isExpanded ? '▲ Hide ROI Hierarchy' : '▼ Stock ROI Hierarchy'}
                            </button>
                            <button id="twa-stocks-refresh-btn" style="background:#3f6b3f; color:#fff; border:1px solid #4f8b4f; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer; font-weight:bold;" title="Fetch live stock + payout prices now">
                                ↻ Prices
                            </button>
                            <button id="twa-stocks-dashboard-btn" style="background:#82c91e; color:#000; font-weight:bold; font-size:10px; border:none; border-radius:0; padding:3px 8px; cursor:pointer;">
                                Networth
                            </button>
                        </div>
                    </div>

                    <!-- Collapsible Stock Recommendations -->
                    <div id="twa-native-stocks-details" style="display: ${isExpanded ? 'block' : 'none'}; padding: 8px 10px; border-top: 1px solid #444444; background: #383838;">
                        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 6px;">
                            ${stockStatusList.map((s, idx) => {
                                const isNext = (nextStockToBuy && nextStockToBuy.acronym === s.acronym);
                                let borderClass = 'border:1px solid #4a4a4a; border-left:3px solid #666;';
                                let badgeHtml = '<span style="background:#444444; color:#ccc; font-size:9px; padding:1px 5px; border-radius:0;">Unowned</span>';

                                if (s.perkOnly) {
                                    badgeHtml = '<span style="background:#242424; color:#90caf9; font-size:9px; padding:1px 5px; border-radius:0;">PERK (value varies)</span>';
                                } else if (s.isOwned) {
                                    borderClass = 'border:1px solid #2e4432; border-left:3px solid var(--accent-green, #82c91e); background:#18201a;';
                                    badgeHtml = '<span style="background:var(--accent-green, #82c91e); color:#000; font-weight:bold; font-size:9px; padding:1px 5px; border-radius:0;">✓ OWNED' + (isNext ? ' · BEST NEXT' : '') + (s.maxedOut ? ' · MAX' : '') + '</span>';
                                } else if (s.isPartial) {
                                    borderClass = 'border:1px solid #82c91e; border-left:4px solid #82c91e; background:#24200f;';
                                    badgeHtml = '<span style="background:#82c91e; color:#000; font-weight:bold; font-size:9px; padding:1px 6px; border-radius:0;">⚡ TOP UP</span>';
                                } else if (isNext) {
                                    borderClass = 'border:1px solid #82c91e; border-left:4px solid #82c91e; background:#1e2f16;';
                                    badgeHtml = '<span style="background:#82c91e; color:#000; font-weight:800; font-size:9px; padding:1px 6px; border-radius:0;">⚡ BEST NEXT BUY</span>';
                                } else if (s.unpriced) {
                                    badgeHtml = '<span style="background:#333333; color:#ffb74d; border:1px solid #665522; font-size:9px; padding:1px 5px; border-radius:0;">UNPRICED</span>';
                                }

                                const rankLabel = s.roiAnnual != null ? '#' + (idx + 1) : '—';
                                // Only the block that is buyable RIGHT NOW and
                                // its ROI. Purchased blocks, their share counts,
                                // costs and block-level ROI are deliberately not
                                // shown — the badge already conveys ownership.
                                const isStack = s.benefitType === 'active';
                                const buyBlockLabel = (() => {
                                    if (s.maxedOut) return '<strong>Max blocks owned</strong>';
                                    if (s.isOwned && !isStack) return '<strong>Owned</strong> · no further blocks';
                                    if (s.isPartial) {
                                        return s.marginalCost
                                            ? `Buy remaining: <strong>${shortMoney(s.marginalCost)}</strong>`
                                            : 'Top-up price unavailable';
                                    }
                                    if (!s.blockCost) return '<strong>N/A</strong> <span style="color:#b3b3b3;">(no price data)</span>';
                                    if (s.isOwned && (!s.marginalCost || !s.sharesToNext)) {
                                        return '<span style="color:#b3b3b3;">next block price unavailable</span>';
                                    }
                                    const label = s.isOwned ? `Buy ×${s.incrementsOwned + 1}` : 'Buy 1st block';
                                    const cost = s.isOwned ? s.marginalCost : s.blockCost;
                                    const liveTag = s.isLive ? '' : ' <span style="color:#b3b3b3;">(fallback)</span>';
                                    return `${label}: <strong>${shortMoney(cost)}</strong>${liveTag}`;
                                })();
                                const buyable = !s.maxedOut && !(s.isOwned && !isStack) && s.marginalRoi && s.marginalCost;
                                const roiHtml = buyable
                                    ? `<strong style="color:var(--accent-green, #82c91e);">ROI ${(s.marginalRoi * 100).toFixed(2)}%/yr</strong> <span style="color:#b3b3b3;">(${s.roiSource})</span>`
                                    : '';

                                return `
                                    <div style="${borderClass} border-radius:0; padding:6px 8px;">
                                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
                                            <div>
                                                <strong style="color:#fff; font-size:11px;">${rankLabel} ${escapeHtml(s.acronym)}</strong>
                                                <span style="color:#b3b3b3; font-size:10px;">(${escapeHtml(s.name)})</span>
                                            </div>
                                            <div>${badgeHtml}</div>
                                        </div>
                                        <div style="font-size:10px; color:#ddd;">
                                            ${buyBlockLabel}${roiHtml ? ' · ' + roiHtml : ''}
                                        </div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>
            `;

            const toggleBtn = wrapper.querySelector('#twa-toggle-stocks-btn');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    isExpanded = !isExpanded;
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_stocks_expanded', isExpanded);
                    renderStocksCard();
                });
            }

            const openBtn = wrapper.querySelector('#twa-stocks-dashboard-btn');
            if (openBtn) {
                openBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.TornWarAdvisor) window.TornWarAdvisor.openDashboard('economy');
                });
            }

            const refreshBtn = wrapper.querySelector('#twa-stocks-refresh-btn');
            if (refreshBtn) {
                refreshBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (refreshBtn.disabled) return;
                    refreshBtn.disabled = true;
                    refreshBtn.textContent = '…';
                    const started = twaRefreshStockMarket(renderStocksCard, true);
                    // Restore the label even if the request fails or the key is
                    // missing; a successful refresh re-renders first.
                    setTimeout(() => {
                        const btn = wrapper.querySelector('#twa-stocks-refresh-btn');
                        if (btn) { btn.disabled = false; btn.textContent = '↻ Prices'; }
                    }, started ? 12000 : 0);
                });
            }
        }

        renderStocksCard();

        if (targetContainer.firstChild) {
            targetContainer.insertBefore(wrapper, targetContainer.firstChild);
        } else {
            targetContainer.appendChild(wrapper);
        }

        // Refresh live prices in the background (30-min TTL) and re-render once
        // they arrive; the first paint above already shows cached data.
        twaRefreshStockMarket(renderStocksCard, false);

        // Same late-paint wipe protection as the ammo panel.
        let stickTries = 0;
        const stickTimer = setInterval(() => {
            stickTries++;
            if (wrapper.isConnected || stickTries > 10) {
                clearInterval(stickTimer);
            } else {
                checkAndInjectStocksAdvisor();
            }
        }, 800);
    }

    // ── Gym Advisor ─────────────────────────────────────────
    // Wiki gym-gains formula (the most accurate public model):
    //   gain = GymDots × E/train × [ (a·ln(happy+b) + c)·stat + d·(happy+b) + e ]
    // a = 3.480061091e-7, b = 250, c = 3.091619094e-6,
    // d = 6.82775184551527e-5, e = -0.0301431777 (torn wiki "Gym").
    // GymDots = the wiki/API "gains" value ÷ 10 (George's = 7.3). Books,
    // steadfast, education and company perks stack on top — applied by the
    // caller as a multiplier, not inside this function.
    //
    // POST-50M STAT CAP (Chedburn, 02/08/22): the constants above were fitted
    // when gym gains hard-stopped at 50,000,000 per stat. The cap was removed
    // and replaced with diminishing weight, so feeding a raw high stat straight
    // into the linear stat term over-predicts badly — a 507M Strength read as
    // +257K/train instead of the true ~+27.6K (≈9x too high). Invert
    // Chedburn's published monthly-growth table for the effective stat:
    //   S_eff = 50M + (S - 50M) / (8.77635 * log10(S))   for S > 50M
    // Lands within ~4-6% of his published figures across 50M-1T (the residual
    // is the happy assumption in the replay, not the curve shape), and matches
    // independent post-cap calculators to <0.01%.
    // Below 50M the cap never applied, so the raw stat passes through.
    function gymEffectiveStat(statValue) {
        const s = Number(statValue) || 0;
        if (s <= 50000000) return s;
        return 50000000 + (s - 50000000) / (8.77635 * Math.log10(s));
    }
    function computeGymGain(statValue, happy, gymDots, energyPerTrain) {
        const a = 3.480061091e-7, b = 250, c = 3.091619094e-6;
        const d = 6.82775184551527e-5, e = -0.0301431777;
        const stat = gymEffectiveStat(statValue);
        const inner = (a * Math.log((happy || 0) + b) + c) * stat + d * ((happy || 0) + b) + e;
        return Math.max(0, inner * gymDots * energyPerTrain);
    }
    // Standard gym ladder (torn wiki "Gym"). dots = per-stat gains (÷10 API
    // value; null = not trainable); cumE ≈ cumulative energy to unlock the
    // NEXT gym (wiki "Estimate E for next gym").
    const TORN_GYMS = [
        { name: 'Premier Fitness',    str: 2.0, spd: 2.0, def: 2.0, dex: 2.0, ept: 5,  cumE: 200 },
        { name: 'Average Joes',       str: 2.4, spd: 2.4, def: 2.8, dex: 2.4, ept: 5,  cumE: 500 },
        { name: "Woody's Workout",    str: 2.8, spd: 3.2, def: 3.0, dex: 2.8, ept: 5,  cumE: 1000 },
        { name: 'Beach Bods',         str: 3.2, spd: 3.2, def: 3.2, dex: null, ept: 5, cumE: 2000 },
        { name: 'Silver Gym',         str: 3.4, spd: 3.6, def: 3.4, dex: 3.2, ept: 5,  cumE: 2750 },
        { name: 'Pour Femme',         str: 3.4, spd: 3.6, def: 3.6, dex: 3.8, ept: 5,  cumE: 3000 },
        { name: 'Davies Den',         str: 3.7, spd: null, def: 3.7, dex: 3.7, ept: 5, cumE: 3500 },
        { name: 'Global Gym',         str: 4.0, spd: 4.0, def: 4.0, dex: 4.0, ept: 5,  cumE: 4000 },
        { name: 'Knuckle Heads',      str: 4.8, spd: 4.4, def: 4.0, dex: 4.2, ept: 10, cumE: 6000 },
        { name: 'Pioneer Fitness',    str: 4.4, spd: 4.5, def: 4.8, dex: 4.4, ept: 10, cumE: 7000 },
        { name: 'Anabolic Anomalies', str: 5.0, spd: 4.5, def: 5.2, dex: 4.5, ept: 10, cumE: 8000 },
        { name: 'Core',               str: 5.0, spd: 5.2, def: 5.0, dex: 5.0, ept: 10, cumE: 11000 },
        { name: 'Racing Fitness',     str: 5.0, spd: 5.4, def: 4.8, dex: 5.2, ept: 10, cumE: 12420 },
        { name: 'Complete Cardio',    str: 5.5, spd: 5.8, def: 5.5, dex: 5.2, ept: 10, cumE: 18000 },
        { name: 'Legs, Bums and Tums',str: null, spd: 5.6, def: 5.6, dex: 5.8, ept: 10, cumE: 18100 },
        { name: 'Deep Burn',          str: 6.0, spd: 6.0, def: 6.0, dex: 6.0, ept: 10, cumE: 24140 },
        { name: 'Apollo Gym',         str: 6.0, spd: 6.2, def: 6.4, dex: 6.2, ept: 10, cumE: 31260 },
        { name: 'Gun Shop',           str: 6.6, spd: 6.4, def: 6.2, dex: 6.2, ept: 10, cumE: 36610 },
        { name: 'Force Training',     str: 6.4, spd: 6.6, def: 6.4, dex: 6.8, ept: 10, cumE: 46640 },
        { name: "Cha Cha's",          str: 6.4, spd: 6.4, def: 6.8, dex: 7.0, ept: 10, cumE: 56520 },
        { name: 'Atlas',              str: 7.0, spd: 6.4, def: 6.4, dex: 6.6, ept: 10, cumE: 67775 },
        { name: 'Last Round',         str: 6.8, spd: 6.6, def: 7.0, dex: 6.6, ept: 10, cumE: 84535 },
        { name: 'The Edge',           str: 6.8, spd: 7.0, def: 7.0, dex: 6.8, ept: 10, cumE: 106305 },
        { name: "George's",           str: 7.3, spd: 7.3, def: 7.3, dex: 7.3, ept: 10, cumE: null },
        { name: 'Balboas Gym',        str: null, spd: null, def: 7.5, dex: 7.5, ept: 25, cumE: null, spec: 'DEF+DEX 25% > STR+SPD' },
        { name: 'Frontline Fitness',  str: 7.5, spd: 7.5, def: null, dex: null, ept: 25, cumE: null, spec: 'STR+SPD 25% > DEF+DEX' },
        { name: 'Gym 3000',           str: 8.0, spd: null, def: null, dex: null, ept: 50, cumE: null, spec: 'STR 25% > 2nd stat' },
        { name: 'Mr. Isoyamas',       str: null, spd: null, def: 8.0, dex: null, ept: 50, cumE: null, spec: 'DEF 25% > 2nd stat' },
        { name: 'Total Rebound',      str: null, spd: 8.0, def: null, dex: null, ept: 50, cumE: null, spec: 'SPD 25% > 2nd stat' },
        { name: 'Elites',             str: null, spd: null, def: null, dex: 8.0, ept: 50, cumE: null, spec: 'DEX 25% > 2nd stat' },
        { name: 'The Sports Science Lab', str: 9.0, spd: 9.0, def: 9.0, dex: 9.0, ept: 25, cumE: null, spec: '≤150 xan+ext total' },
        { name: 'Fight Club',         str: 10.0, spd: 10.0, def: 10.0, dex: 10.0, ept: 10, cumE: null, spec: 'invite only' }
    ];
    // Specialist-gym stat-ratio qualification, computable from battlestats
    // alone (George's/Cha Cha's unlock state + xan caps are not in the API —
    // the check says nothing about those).
    function gymSpecialistQualification(stats) {
        const s = stats.strength || 0, p = stats.speed || 0, f = stats.defense || 0, x = stats.dexterity || 0;
        const secondHigh = [s, p, f, x].sort((m, n) => n - m)[1] || 0;
        return {
            'Balboas Gym': (f + x) >= 1.25 * (s + p),
            'Frontline Fitness': (s + p) >= 1.25 * (f + x),
            'Gym 3000': s >= 1.25 * secondHigh,
            'Mr. Isoyamas': f >= 1.25 * secondHigh,
            'Total Rebound': p >= 1.25 * secondHigh,
            'Elites': x >= 1.25 * secondHigh
        };
    }
    // Gym-gain modifiers from the API 'perks' selection, using the matching
    // rules validated by community tools against real API strings:
    // must NOT be a gym-"experience" perk, must mention "gym" or "training",
    // and must read as a gain ("gain"/"bonus"/"increase"/"boost") — e.g.
    // "Increases speed gym gains by 20%" (Steadfast), "1% bonus to speed gains
    // in the gym" (Sports Science), "Increases all gym gains by 20% for 31 days"
    // (books). Perks naming a stat boost that stat only; perks naming none
    // boost all four.
    // MULTIPLICATIVE per the Vladar V2.0 formula: mod = (1+all%)×(1+stat%).
    const GYM_PERK_SOURCE_LABELS = { book: '📚 Book', education: '🎓 Education', faction: '🛡️ Steadfast', company: '💼 Company', job: '💼 Job', merits: '🎖️ Merits', enhancer: '👟 Enhancer', property: '🏠 Property', hobby: '🎯 Hobby' };
    function computeGymModifiers(perks) {
        const res = { allPct: 0, strPct: 0, spdPct: 0, defPct: 0, dexPct: 0, chips: [], matched: false };
        const STAT_WORDS = { str: 'strength', spd: 'speed', def: 'defense', dex: 'dexterity' };
        const totals = { all: [], str: [], spd: [], def: [], dex: [] };
        Object.entries(perks || {}).forEach(([bucket, list]) => {
            if (!Array.isArray(list)) return;
            list.forEach((raw) => {
                const s = String(raw || '').toLowerCase();
                if (s.indexOf('experience') !== -1) return; // gym XP, not a stat gain
                // Must be a gym/training modifier. Accept the common phrasings
                // ("gains", "bonus", "increases", "boost") so a perk that never
                // uses the literal word "gain" is not silently dropped — the old
                // hard requirement on "gain" skipped valid entries.
                const inGymContext = s.indexOf('gym') !== -1 || s.indexOf('training') !== -1;
                const isGainPerk = s.indexOf('gain') !== -1 || s.indexOf('bonus') !== -1 ||
                                   s.indexOf('increase') !== -1 || s.indexOf('boost') !== -1;
                if (!inGymContext || !isGainPerk) return;
                // Canonical phrasing is "…gains by 20%". When a string carries
                // more than one percentage, prefer the one governed by "by"
                // instead of blindly taking whichever appears first.
                const byMatch = s.match(/by\s+(\d+(?:\.\d+)?)\s*%/);
                const firstMatch = s.match(/(\d+(?:\.\d+)?)\s*%/);
                const m = byMatch || firstMatch;
                if (!m) return;
                const pct = parseFloat(m[1]);
                if (!Number.isFinite(pct) || pct <= 0) return;
                let stat = null;
                for (const [k, w] of Object.entries(STAT_WORDS)) {
                    if (s.indexOf(w) !== -1) { stat = k; break; }
                }
                totals[stat || 'all'].push(pct);
                res.matched = true;
                res.chips.push({ bucket, pct, stat, text: (String(raw).length > 60 ? String(raw).slice(0, 57) + '…' : String(raw)) });
            });
        });
        const sum = (arr) => arr.reduce((a, b) => a + b, 0);
        res.allPct = sum(totals.all);
        res.strPct = sum(totals.str);
        res.spdPct = sum(totals.spd);
        res.defPct = sum(totals.def);
        res.dexPct = sum(totals.dex);
        return res;
    }
    // Live self-fetch for the gym panel: bars + perks + gym (+battlestats
    // refresh) in ONE light user call. Deliberately independent of the big
    // Analyze — if that chain fails for any reason (key level, transient API
    // error, old caches), the panel recovers on its own and SURFACES errors
    // instead of nagging "run Analyze" forever. Mirrors the battle-tested
    // twaFetch transport exactly (Accept header, 20s timeout, console
    // diagnostics) and adds a watchdog: if the GM bridge never calls back
    // (permission prompt pending, manager quirk), the UI recovers instead of
    // showing "Fetching…" eternally.
    const GYM_FETCH_WATCHDOG_MS = (typeof window !== 'undefined' && window.TWA_GYM_WATCHDOG_MS) || 8000;
    function fetchGymLive(onDone) {
        const key = (typeof GM_getValue === 'function' ? GM_getValue('twa_torn_key', '') : '') || '';
        if (!key) {
            onDone({ error: 'no API key saved — open the advisor (⚙️) and save your key' });
            return;
        }
        const url = 'https://api.torn.com/user/?selections=bars,perks,gym,battlestats&key=' + encodeURIComponent(key) + '&comment=TornWarAdvisor';
        let settled = false;
        let gmTimer = null;
        const finish = (payload) => {
            if (settled) return;
            settled = true;
            if (gmTimer) clearTimeout(gmTimer);
            if (payload && payload.error) console.warn('[TornWarAdvisor] Gym panel fetch failed:', payload.error);
            else console.log('[TornWarAdvisor] Gym panel fetch OK');
            try { onDone(payload); } catch (e) {
                console.error('[TornWarAdvisor] Gym panel callback failed:', e);
            }
        };
        // Same flat→nested normalization as startAnalysis: the panel reads
        // data.bars / data.perks / data.gym / data.battlestats off this payload.
        const handle = (data) => finish(data && !data.error ? normalizeTornUserPayload(data) : { error: (data && data.error && (data.error.error || data.error)) || 'unknown API error' });
        const viaPageFetch = () => {
            // api.torn.com serves permissive CORS headers (browser tools like
            // FFScouter fetch it page-side), so when the GM bridge is wedged
            // the page's own fetch recovers the call.
            try {
                if (typeof fetch !== 'function') throw new Error('fetch unavailable');
                fetch(url, { headers: { 'Accept': 'application/json' } })
                    .then((r) => r.json())
                    .then((data) => handle(data))
                    .catch(() => finish({ error: 'request bridge silent AND page fetch failed — run Analyze from the advisor (⚙️), or check your connection' }));
            } catch (e) {
                finish({ error: 'request bridge silent AND page fetch unavailable — run Analyze from the advisor (⚙️)' });
            }
        };
        if (typeof GM_xmlhttpRequest === 'function') {
            console.log('[TornWarAdvisor] Gym panel requesting via GM_xmlhttpRequest');
            gmTimer = setTimeout(() => {
                if (!settled) {
                    console.warn('[TornWarAdvisor] Gym panel: GM bridge silent — falling back to page fetch…');
                    viaPageFetch();
                }
            }, GYM_FETCH_WATCHDOG_MS);
            GM_xmlhttpRequest({
                method: 'GET', url, timeout: 20000,
                headers: { 'Accept': 'application/json' },
                onload: (r) => { try { handle(JSON.parse(r.responseText)); } catch (e) { finish({ error: 'unreadable API response' }); } },
                onerror: () => { if (!settled) { console.warn('[TornWarAdvisor] Gym panel: GM bridge error — falling back to page fetch…'); viaPageFetch(); } },
                ontimeout: () => { if (!settled) { console.warn('[TornWarAdvisor] Gym panel: GM bridge timeout — falling back to page fetch…'); viaPageFetch(); } }
            });
        } else {
            viaPageFetch();
        }
    }
    function checkAndInjectGymAdvisor() {
        // Per-injection state for the self-fetch (reset when the panel is
        // rebuilt after Analyze / cache changes).
        const gymLive = { attempted: false, error: null, fetching: false };
        // Local short-number formatter — the global formatShortNumber const
        // lives in an inner scope (dashboard renderer) not visible here.
        const formatShortNumber = (num) => {
            const n = Number(num);
            if (!Number.isFinite(n)) return '0';
            if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
            if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
            if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
            return n.toString();
        };
        if (!twaOnPage('gym')) return; // gym.php
        const existing = document.getElementById('twa-native-gym-advisor');
        if (existing) {
            if (existing.isConnected) return;
            existing.remove();
        }
        const targetContainer = findTornContentContainer();
        if (!targetContainer) return;

        console.log('[TornWarAdvisor] Detected gym page. Injecting Gym Advisor...');
        let isExpanded = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_gym_expanded', false) : false);

        // Publish the re-render hook so the advisor's ratio selector can
        // refresh FOCUS. renderGymCard is hoisted within this function, so it
        // is safe to bind here even though its declaration sits further down.
        // Guarded so a stale hook (panel detached after navigating away) is a
        // no-op rather than a crash.
        twaGymPanelRefresh = function () {
            if (!document.getElementById('twa-native-gym-advisor')) return;
            renderGymCard();
        };

        const wrapper = document.createElement('div');
        wrapper.id = 'twa-native-gym-advisor';
        wrapper.setAttribute('style', 'margin: 6px 0 10px 0; font-family: Arial, sans-serif; box-sizing: border-box;');

        function renderGymCard() {
            const runtimeStats = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getBattlestats === 'function') ? (window.TornWarAdvisor.getBattlestats() || {}) : {};
            const stats = (runtimeStats && runtimeStats.strength) ? runtimeStats : getStoredData('twa_cached_battlestats', {});
            const runtimeBars = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getBars === 'function') ? (window.TornWarAdvisor.getBars() || {}) : {};
            const bars = (runtimeBars && runtimeBars.happy) ? runtimeBars : getStoredData('twa_cached_bars', {});
            const happyLive = Number(bars && bars.happy && bars.happy.current) || 0;
            const happyKnown = happyLive > 0;
            const energyNow = Number(bars && bars.energy && bars.energy.current) || 0;
            const energyMax = Number(bars && bars.energy && bars.energy.maximum) || 0;
            const perks = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getPerks === 'function') ? (window.TornWarAdvisor.getPerks() || {}) : {};
            const mods = computeGymModifiers(perks);
            const gymApi = (window.TornWarAdvisor && typeof window.TornWarAdvisor.getActiveGym === 'function') ? (window.TornWarAdvisor.getActiveGym() || {}) : {};

            // Per-source data status, shown as chips so "run Analyze" nags
            // become a precise, actionable diagnosis.
            const statsOK = !!(stats && stats.strength);
            const barsOK = !!(bars && bars.happy);
            // Perks count as present once the cache key exists — an API-fetch
            // that legitimately returns no perk buckets must not re-trigger
            // fetching on every render.
            const perksOK = (typeof GM_getValue === 'function' && GM_getValue('twa_cached_perks', null) != null);
            const gymOK = !!(gymApi && (gymApi.active_gym || gymApi.name));
            const needFetch = !statsOK || !barsOK || !perksOK || !gymOK;
            const hasKey = !!(typeof GM_getValue === 'function' && GM_getValue('twa_torn_key', ''));
            if (needFetch && hasKey && !gymLive.attempted) {
                gymLive.attempted = true;
                gymLive.fetching = true;
                fetchGymLive((data) => {
                    if (!data.error) {
                        if (typeof GM_setValue === 'function') {
                            try {
                                if (data.bars) GM_setValue('twa_cached_bars', JSON.stringify(data.bars));
                                if (data.perks) GM_setValue('twa_cached_perks', JSON.stringify(data.perks));
                                if (data.gym) GM_setValue('twa_cached_gym', JSON.stringify(data.gym));
                                if (data.battlestats && data.battlestats.strength) GM_setValue('twa_cached_battlestats', JSON.stringify(data.battlestats));
                            } catch (e) { /* storage full — status chips still show state */ }
                        }
                        gymLive.error = null;
                    } else {
                        gymLive.error = String(data.error);
                    }
                    gymLive.fetching = false;
                    renderGymCard();
                });
            }

            // Active gym from the API (user/?selections=gym): active_gym is a
            // 1-based index over the 24 standard gyms (community-verified); a
            // name field, when present, is matched by normalization with
            // aliases. The user's manual pick (GM) always wins over detection.
            const normGymName = (s) => String(s).toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
            const detectedGym = (() => {
                const idx = Number(gymApi.active_gym);
                if (idx >= 1 && idx <= 24 && TORN_GYMS[idx - 1] && !TORN_GYMS[idx - 1].spec) return TORN_GYMS[idx - 1].name;
                if (gymApi && gymApi.name) {
                    const n = normGymName(gymApi.name);
                    const hit = TORN_GYMS.find(x => normGymName(x.name) === n || normGymName(x.name).indexOf(n) === 0 || n.indexOf(normGymName(x.name)) === 0);
                    if (hit) return hit.name;
                }
                return null;
            })();
            const savedPref = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_gym_selected', '') : '');
            const selName = savedPref || detectedGym || "George's";
            const gym = TORN_GYMS.find(g => g.name === selName) || TORN_GYMS.find(g => g.name === "George's");
            const s = Number(stats.strength) || 0, p = Number(stats.speed) || 0, f = Number(stats.defense) || 0, x = Number(stats.dexterity) || 0;
            const total = s + p + f + x;
            const happyEff = happyKnown ? happyLive : 1000;
            const happyLabel = happyKnown ? happyLive.toLocaleString('en-US') : '1,000 (assumed — run Analyze)';
            const entries = [
                { key: 'str', label: 'Strength', v: s, dots: gym.str },
                { key: 'spd', label: 'Speed', v: p, dots: gym.spd },
                { key: 'def', label: 'Defense', v: f, dots: gym.def },
                { key: 'dex', label: 'Dexterity', v: x, dots: gym.dex }
            ].map(e => {
                const statPct = e.key === 'str' ? mods.strPct : e.key === 'spd' ? mods.spdPct : e.key === 'def' ? mods.defPct : e.key === 'dex' ? mods.dexPct : 0;
                // Multiplicative (Vladar V2.0): all-gains perks and stat perks each factor in.
                e.mod = (1 + mods.allPct / 100) * (1 + statPct / 100);
                e.perTrain = (e.dots && e.v) ? computeGymGain(e.v, happyEff, e.dots, gym.ept) * e.mod : null;
                e.per100E = e.perTrain != null ? e.perTrain * (100 / gym.ept) : null;
                return e;
            });
            const topStat = Math.max(s, p, f, x);
            // Focus follows the SELECTED RATIO, using the same engine as the
            // GymIQ "Train Next" card in the advisor. Previously this was just
            // `sort by lowest raw stat`, which ignored goalSelector entirely
            // and so always recommended the smallest-numbered stat (Defense for
            // most builds) no matter which ratio was chosen.
            // No/empty saved goal -> equal 25% -> largest deficit == lowest raw
            // stat, i.e. the old behaviour is preserved as the fallback.
            const focusGoal = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_selected_goal', '') : '');
            const focusTargets = getGoalTargetPercents(focusGoal, { str: s, def: f, spd: p, dex: x });
            const focus = total > 0
                ? entries.slice().map(e => {
                    e.deficit = (total * focusTargets[e.key]) - e.v; // >0 = behind target
                    return e;
                }).sort((m, n) => n.deficit - m.deficit)[0]
                : null;
            const specQual = gymSpecialistQualification({ strength: s, speed: p, defense: f, dexterity: x });
            const trainsPerBar = gym.ept > 0 ? Math.floor(energyMax / gym.ept) : 0;
            const monthlyFocus = (focus && focus.dots && energyMax > 0) ? computeGymGain(focus.v, happyEff, focus.dots, gym.ept) * (focus.mod || 1) * trainsPerBar * 30 : null;

            wrapper.innerHTML = `
                <div style="background: #333333; border: 1px solid #444444; border-top: 3px solid #82c91e; border-radius:0; box-shadow: 0 1px 4px rgba(0,0,0,0.4); color: #f2f2f2; font-size: 11px;">
                    <div style="background: linear-gradient(180deg, #555555 0%, #333333 100%); padding: 5px 10px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-size:13px;">🏋️</span>
                            <strong style="color:#82c91e; text-transform:uppercase; letter-spacing:0.5px; font-size:11px;">Gym Advisor:</strong>
                            ${twaPill(`<strong style="color:#fff;">${escapeHtml(gym.name)}</strong>${total ? ` <span style="color:#b3b3b3;">· ${formatShortNumber(total)} stats</span>` : ''}${focus && total ? ` <span style="color:#b3b3b3;">·</span> <strong style="color:#82c91e;">${focus.label}</strong>` : ''}${savedPref && detectedGym && savedPref !== detectedGym ? ` <span style="color:#888;">(pref ${escapeHtml(savedPref)})</span>` : ''}`)} ${getDataAgeHtml()}
                            <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap; font-size:9px;">
                                ${twaPill(`<span style="color:${statsOK ? '#a6e22e' : '#ff8a80'};">Stats${statsOK ? '✓' : '✗'}</span>`, statsOK ? TWA_CHIP_OK : TWA_CHIP_BAD)}
                                ${twaPill(`<span style="color:${barsOK ? '#a6e22e' : '#ff8a80'};">Happy/E${barsOK ? '✓' : '✗'}</span>`, barsOK ? TWA_CHIP_OK : TWA_CHIP_BAD)}
                                ${twaPill(`<span style="color:${perksOK ? '#a6e22e' : '#ff8a80'};">Perks${perksOK ? '✓' : '✗'}</span>`, perksOK ? TWA_CHIP_OK : TWA_CHIP_BAD)}
                                ${twaPill(`<span style="color:${gymOK ? '#a6e22e' : '#ff8a80'};">Gym${gymOK ? '✓' : '✗'}</span>`, gymOK ? TWA_CHIP_OK : TWA_CHIP_BAD)}
                                ${needFetch ? `<button id="twa-gym-fetch-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:10px; padding:0 7px; line-height:16px; font-size:9px; cursor:pointer;">${gymLive.fetching ? 'Fetching…' : gymLive.error ? '↻ Retry fetch' : '↻ Fetch live data'}</button>` : ''}
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <select id="twa-gym-select" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 4px; font-size:10px;">
                                ${TORN_GYMS.map(g => `<option value="${escapeHtml(g.name)}" ${g.name === gym.name ? 'selected' : ''}>${escapeHtml(g.name)}${g.spec ? ' ★' : ''}${g.name === detectedGym ? ' (current)' : ''}</option>`).join('')}
                            </select>
                            <button id="twa-toggle-gym-btn" style="background:#6a6a6a; color:#ccc; border:1px solid #444; border-radius:0; padding:2px 8px; font-size:10px; cursor:pointer; font-weight:bold;">
                                ${isExpanded ? '▲ Hide Details' : '▼ Perks & Monthly'}
                            </button>
                        </div>
                    </div>
                    <div style="padding: 8px 10px; border-top: 1px solid #444444;">
                        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px;">
                            ${entries.map(e => `
                                <div style="border:1px solid #4a4a4a; border-left:3px solid ${e.dots ? '#82c91e' : '#666'}; border-radius:0; padding:6px 8px;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
                                        <strong style="color:#fff; font-size:11px;">${e.label}</strong>
                                        ${focus && focus.key === e.key && total ? '<span style="background:#82c91e; color:#000; font-weight:bold; font-size:9px; padding:1px 5px; border-radius:0;">FOCUS</span>' : ''}
                                    </div>
                                    <div style="font-size:15px; font-weight:bold; color:#82c91e; line-height:1.25;">
                                        ${e.dots ? `+${formatShortNumber(Math.round(e.perTrain))}` : '—'}
                                    </div>
                                    <div style="font-size:9px; color:#d5d5d5;">
                                        ${e.dots ? `per train · ${formatShortNumber(Math.round(e.per100E))}/100E` : 'not trainable here'}
                                    </div>
                                    <div style="font-size:9px; color:#777; margin-top:1px;">
                                        ${e.v ? formatShortNumber(e.v) : '—'}${total ? ` (${((e.v / total) * 100).toFixed(0)}%)` : ''}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                    <div id="twa-native-gym-details" style="display: ${isExpanded ? 'block' : 'none'}; padding: 8px 10px; border-top: 1px solid #444444; background: #383838;">
                        <div style="margin-bottom:8px; font-size:10px; color:#ccc; display:flex; flex-wrap:wrap; gap:4px; align-items:center;">
                            <strong style="color:#888; margin-right:2px;">Active gym factors:</strong>
                            ${mods.matched
                                ? mods.chips.slice(0, 10).map(c => `<span title="${escapeHtml(c.text)}" style="background:#23303a; border:1px solid #2e4453; color:#90caf9; border-radius:0; padding:1px 6px; font-size:9px;">${GYM_PERK_SOURCE_LABELS[c.bucket] || 'Perk'} +${c.pct}% ${c.stat ? c.stat.toUpperCase() : 'all'}</span>`).join('')
                                : (gymLive.error
                                    ? `<span style="color:#ff8a80;">fetch failed: ${escapeHtml(gymLive.error)} — retry with the button above</span>`
                                    : (!hasKey
                                        ? '<span style="color:#888;">none detected — save your API key in the advisor (⚙️) so the panel can pull your perks</span>'
                                        : (gymLive.fetching ? '<span style="color:#888;">fetching your perks…</span>' : '<span style="color:#888;">none detected in your API perks (no book/education/steadfast/company gym bonuses active)</span>')))}
                        </div>
                        <div style="margin-top:6px; font-size:10px; color:#888;">
                            ${energyMax && monthlyFocus && focus ? `💡 Full bar/day ≈ <strong style="color:#82c91e;">+${formatShortNumber(Math.round(monthlyFocus))} ${focus.label}/month</strong> (before refills).` : '💡 Run Analyze for live energy/happy values.'}${gym.cumE ? ` · Next gym ≈ ${gym.cumE.toLocaleString('en-US')}E EXP` : (gym.name === "George's" ? ' · Final standard gym' : '')}
                        </div>
                    </div>
                </div>
            `;

            const sel = wrapper.querySelector('#twa-gym-select');
            if (sel) {
                sel.addEventListener('change', (e) => {
                    e.preventDefault();
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_gym_selected', e.target.value);
                    renderGymCard();
                });
            }
            const fetchBtn = wrapper.querySelector('#twa-gym-fetch-btn');
            if (fetchBtn) {
                fetchBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    gymLive.attempted = true;
                    gymLive.error = null;
                    gymLive.fetching = true;
                    fetchBtn.textContent = 'Fetching…';
                    fetchGymLive((data) => {
                        if (!data.error) {
                            if (typeof GM_setValue === 'function') {
                                try {
                                    if (data.bars) GM_setValue('twa_cached_bars', JSON.stringify(data.bars));
                                    if (data.perks) GM_setValue('twa_cached_perks', JSON.stringify(data.perks));
                                    if (data.gym) GM_setValue('twa_cached_gym', JSON.stringify(data.gym));
                                    if (data.battlestats && data.battlestats.strength) GM_setValue('twa_cached_battlestats', JSON.stringify(data.battlestats));
                                } catch (err) { /* ignore */ }
                            }
                            gymLive.error = null;
                            gymLive.attempted = false; // success → allow future auto-refresh
                        } else {
                            gymLive.error = String(data.error);
                        }
                        gymLive.fetching = false;
                        renderGymCard();
                    });
                });
            }
            const toggleBtn = wrapper.querySelector('#twa-toggle-gym-btn');
            if (toggleBtn) {
                toggleBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    isExpanded = !isExpanded;
                    if (typeof GM_setValue !== 'undefined') GM_setValue('twa_gym_expanded', isExpanded);
                    renderGymCard();
                });
            }
        }

        renderGymCard();

        if (targetContainer.firstChild) {
            targetContainer.insertBefore(wrapper, targetContainer.firstChild);
        } else {
            targetContainer.appendChild(wrapper);
        }

        let stickTries = 0;
        const stickTimer = setInterval(() => {
            stickTries++;
            if (wrapper.isConnected || stickTries > 10) {
                clearInterval(stickTimer);
            } else {
                checkAndInjectGymAdvisor();
            }
        }, 800);
    }

    // Keep the launcher & native embeds present through Torn's SPA navigation.
    // Run every native-embed page check, isolating failures: one broken renderer
    // must never blank the remaining embeds (or kill the observer chain).
    function runEmbedChecks() {
        [checkAndInjectItemsModsAdvisor, checkAndInjectAmmoAdvisor, checkAndInjectMeritsAdvisor,
         checkAndInjectInventoryCleaner, checkAndInjectStocksAdvisor, checkAndInjectGymAdvisor,
         checkAndInjectMissionShopAdvisor].forEach((fn) => {
            try {
                fn();
            } catch (err) {
                console.error('[TornWarAdvisor] Embed check failed (' + (fn.name || 'anonymous') + '):', err);
            }
        });
        // Profile strategy bar (registered from inside initAdvisorLogic).
        if (typeof profileBarInjector === 'function') {
            try {
                profileBarInjector();
            } catch (err) {
                console.error('[TornWarAdvisor] Profile bar check failed:', err);
            }
        }
    }

    // Force the native embeds to pick up the CURRENT GM caches / goal.
    //
    // Why this exists: every checkAndInject* bails out while its wrapper is
    // still connected (`if (existing.isConnected) return;`), and runEmbedChecks
    // only ran on load + SPA navigation. So after Analyze rewrote
    // twa_cached_*, the embeds kept rendering the PREVIOUS run until the user
    // navigated away — and a goal change from the dashboard never reached the
    // Ammo/Merits/Mods embeds at all (they read twa_selected_goal).
    //
    // Two strategies, on purpose:
    //   • Gym  -> in-place twaGymPanelRefresh() (renderGymCard re-reads the
    //     caches on every call). Removing the wrapper would reset the
    //     per-injection gymLive latch and could re-arm fetchGymLive, costing
    //     an extra API round-trip.
    //   • Other 6 -> detach first (their guard would otherwise no-op), then
    //     runEmbedChecks() re-injects them from cache. Five are pure
    //     getStoredData() renders — zero API calls. The Mission Shop advisor
    //     re-reads its own same-origin inventory/mod caches instead (15 min
    //     TTL), so a goal change never costs an extra round-trip either. The
    //     gym injector's own href gate makes this a no-op off the gym page, and
    //     Analyze leaves bars/perks/gym/battlestats warm so its needFetch check
    //     stays false.
    //
    // Top-level scope (same trap as normalizeTornUserPayload): startAnalysis
    // and the goal handlers all call it from inside separate closures.
    function twaNativePanelsRefresh() {
        ['twa-native-mods-advisor', 'twa-native-ammo-advisor', 'twa-native-merits-advisor',
         'twa-native-inventory-cleaner', 'twa-native-stocks-advisor',
         'twa-native-shop-advisor'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.remove();
        });
        if (typeof twaGymPanelRefresh === 'function') twaGymPanelRefresh();
        runEmbedChecks();
    }

    function ensureUI() {
        initLauncher();
        // Pre-create modal silently in background so advisor logic is ready and API key is loaded
        if (!modalOverlay) {
            createModal();
        }
        runEmbedChecks();

        // If we have a saved API key but cached player data is missing, auto-fetch
        // in background — but at most once per TTL window, so we don't burn the
        // Torn API rate limit on every page load.
        const savedKey = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_torn_key', '') : '') || '';
        const cachedPlayer = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_cached_merits', null) : null);
        const lastSync = Number((typeof GM_getValue !== 'undefined' ? GM_getValue('twa_last_sync', 0) : 0)) || 0;
        const SYNC_TTL_MS = 15 * 60 * 1000;
        // Trigger a background sync not only when player data is missing,
        // but also when the gym-advisor caches (bars/perks/active gym) are
        // missing — a key saved on an older script version leaves those
        // empty, and entering a key alone never fetches anything.
        const gymCachesMissing = (function () {
            if (typeof GM_getValue !== 'function') return false;
            return !GM_getValue('twa_cached_bars', null) ||
                   !GM_getValue('twa_cached_perks', null) ||
                   !GM_getValue('twa_cached_gym', null);
        })();
        if (savedKey && (gymCachesMissing || !cachedPlayer) && Date.now() - lastSync > SYNC_TTL_MS &&
            window.TornWarAdvisor && typeof window.TornWarAdvisor.refresh === 'function') {
            if (typeof GM_setValue !== 'undefined') GM_setValue('twa_last_sync', Date.now());
            const keyInput = document.getElementById('twa-apiKeyInput');
            if (keyInput) keyInput.value = savedKey;
            window.TornWarAdvisor.refresh().then(() => {
                // Fresh caches landed → drop the stale gym panel so the embed
                // observer rebuilds it with real happy/perks/gym data.
                const staleGymPanel = document.getElementById('twa-native-gym-advisor');
                if (staleGymPanel) staleGymPanel.remove();
            }).catch(e => console.warn('[TornWarAdvisor] Initial background sync error:', e));
        }

        if (document.body) {
            // Debounced: Torn's SPA mutates the DOM constantly (chat ticks, bar
            // timers, feeds). Run the cheap page checks at most every 400 ms
            // instead of once per mutation.
            let embedChecksScheduled = null;
            const scheduleEmbedChecks = () => {
                if (embedChecksScheduled) return;
                embedChecksScheduled = setTimeout(() => {
                    embedChecksScheduled = null;
                    runEmbedChecks();
                }, 400);
            };
            const observer = new MutationObserver(() => {
                initLauncher();
                scheduleEmbedChecks();
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureUI);
    } else {
        ensureUI();
    }
})();
