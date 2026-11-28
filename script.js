// ==UserScript==
// @name         Torn Advisor (All-In-One Edition)
// @namespace    https://github.com/tdup-torn/userscripts
// @version      5.0
// @description  Full in-game Torn City advisor dashboard: Ranked War & Fair Fight optimizer, gear/ammo/merit audits, gym ratios, activity & bars, property & income, faction ops, and mission tracking. Powered by official TDup BSP stats.
// @author       Dexter
// @match        https://www.torn.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      api.torn.com
// @connect      www.lol-manager.com
// @connect      lol-manager.com
// @noframes
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/puppetofhell/Torn-Sexy-Advisor/main/script.js
// @downloadURL  https://raw.githubusercontent.com/puppetofhell/Torn-Sexy-Advisor/main/script.js
// ==/UserScript==

(function() {
    'use strict';

    console.log('[TornWarAdvisor] Initializing All-in-One UserScript v5.0...');

    // 1. Inject Floating Launcher Button into Torn City UI
    function initLauncher() {
        if (document.getElementById('twa-launcher-btn')) return;

        const btn = document.createElement('div');
        btn.id = 'twa-launcher-btn';
        btn.innerHTML = '⚔️ Torn Advisor';
        btn.setAttribute('style', 'position: fixed; bottom: 25px; right: 25px; background: linear-gradient(135deg, #ff9900, #ff6600); color: #000; font-weight: 800; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 13px; padding: 10px 18px; border-radius: 30px; cursor: pointer; box-shadow: 0 4px 15px rgba(255, 153, 0, 0.45); z-index: 9999999; display: flex; align-items: center; gap: 8px; border: 2px solid #fff; transition: all 0.2s ease; user-select: none;');

        btn.onmouseover = () => {
            btn.style.transform = 'scale(1.06)';
            btn.style.boxShadow = '0 6px 20px rgba(255, 153, 0, 0.65)';
        };
        btn.onmouseout = () => {
            btn.style.transform = 'scale(1)';
            btn.style.boxShadow = '0 4px 15px rgba(255, 153, 0, 0.45)';
        };
        btn.onclick = toggleModal;

        if (document.body) {
            document.body.appendChild(btn);
        } else if (document.documentElement) {
            document.documentElement.appendChild(btn);
        }
    }

    // 2. Modal Overlay Container
    let modalOverlay = null;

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
        modalBox.setAttribute('style', 'width: 95vw; max-width: 1050px; height: 90vh; background: #121214; color: #f0f0f5; border-radius: 12px; border: 1px solid #2e2e38; box-shadow: 0 10px 30px rgba(0,0,0,0.9); display: flex; flex-direction: column; overflow: hidden; position: relative; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; box-sizing: border-box;');

        // Header bar with Close button
        const topBar = document.createElement('div');
        topBar.setAttribute('style', 'padding: 12px 20px; background: #18181d; border-bottom: 1px solid #2e2e38; display: flex; justify-content: space-between; align-items: center; flex-shrink: 0; box-sizing: border-box;');
        topBar.innerHTML = '<div style="display:flex; align-items:center; gap:10px;"><span style="font-size:18px; font-weight:bold; color:#ff9900;">⚔️ Torn Advisor</span><span style="font-size:11px; background:#222; border:1px solid #444; border-radius:12px; padding:2px 8px; color:#aaa;">In-Game v5.0</span></div><button id="twa-close-btn" style="background: transparent; border: none; color: #aaa; font-size: 26px; font-weight: bold; cursor: pointer; line-height: 1; padding: 4px 8px;">&times;</button>';

        const scrollContent = document.createElement('div');
        scrollContent.id = 'twa-scroll-content';
        scrollContent.setAttribute('style', 'flex: 1; overflow-y: auto; padding: 20px; box-sizing: border-box;');

        // Inject the strictly scoped CSS styles
        const styleEl = document.createElement('style');
        styleEl.id = 'twa-custom-styles';
        styleEl.textContent = '#twa-modal-overlay * { box-sizing: border-box; }\n' + TWA_EMBEDDED_CSS;

        modalBox.appendChild(topBar);
        modalBox.appendChild(scrollContent);
        modalOverlay.appendChild(styleEl);
        modalOverlay.appendChild(modalBox);
        document.body.appendChild(modalOverlay);

        // Inject HTML into scrollable body
        scrollContent.innerHTML = TWA_EMBEDDED_HTML;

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

    const TWA_EMBEDDED_CSS = "#twa-modal-overlay { --bg-dark: #121214;\n            --card-bg: #1e1e24;\n            --border-color: #2e2e38;\n            --accent-orange: #ff9900;\n            --accent-green: #4caf50;\n            --accent-red: #f44336;\n            --accent-blue: #2196f3;\n            --accent-purple: #9c27b0;\n            --text-main: #f0f0f5;\n            --text-muted: #9595a5; }\r\n#twa-modal-overlay .container { width: 100%;\n            max-width: 950px; }\r\n#twa-modal-overlay .header { text-align: center;\n            margin-bottom: 25px; }\r\n#twa-modal-overlay .header h1 { color: var(--accent-orange);\n            margin: 0 0 8px 0;\n            font-size: 26px; }\r\n#twa-modal-overlay .header p { color: var(--text-muted);\n            margin: 0;\n            font-size: 14px; }\r\n#twa-modal-overlay .api-card { background: var(--card-bg);\n            border: 1px solid var(--border-color);\n            border-radius: 10px;\n            padding: 20px;\n            margin-bottom: 25px;\n            box-shadow: 0 4px 15px rgba(0,0,0,0.4);\n            display: flex;\n            gap: 10px;\n            flex-wrap: wrap; }\r\n#twa-modal-overlay .api-input { flex-grow: 1;\n            background: #141418;\n            border: 1px solid #3e3e4a;\n            color: #fff;\n            padding: 12px 16px;\n            border-radius: 6px;\n            font-size: 14px;\n            letter-spacing: 1px;\n            outline: none; }\r\n#twa-modal-overlay .api-input:focus { border-color: var(--accent-orange); }\r\n#twa-modal-overlay .btn-analyze { background: var(--accent-orange);\n            color: #000;\n            border: none;\n            padding: 12px 24px;\n            font-weight: bold;\n            font-size: 14px;\n            border-radius: 6px;\n            cursor: pointer;\n            transition: 0.2s; }\r\n#twa-modal-overlay .btn-analyze:hover { opacity: 0.9;\n            transform: translateY(-1px); }\r\n#twa-modal-overlay #results { display: none; }\r\n#twa-modal-overlay .grid { display: grid;\n            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));\n            gap: 15px;\n            margin-bottom: 20px; }\r\n#twa-modal-overlay .card { background: var(--card-bg);\n            border: 1px solid var(--border-color);\n            border-radius: 10px;\n            padding: 18px;\n            box-shadow: 0 4px 12px rgba(0,0,0,0.3); }\r\n#twa-modal-overlay .card-title { font-size: 13px;\n            text-transform: uppercase;\n            letter-spacing: 0.5px;\n            color: var(--text-muted);\n            margin-bottom: 10px;\n            display: flex;\n            justify-content: space-between; }\r\n#twa-modal-overlay .card-value { font-size: 22px;\n            font-weight: bold;\n            margin-bottom: 5px; }\r\n#twa-modal-overlay .badge { display: inline-block;\n            padding: 4px 10px;\n            border-radius: 20px;\n            font-size: 12px;\n            font-weight: bold;\n            text-transform: uppercase; }\r\n#twa-modal-overlay .badge-rogue { background: #9c27b0; color: #fff; }\r\n#twa-modal-overlay .badge-tank { background: #2196f3; color: #fff; }\r\n#twa-modal-overlay .badge-balanced { background: #4caf50; color: #fff; }\r\n#twa-modal-overlay .badge-glass { background: #f44336; color: #fff; }\r\n#twa-modal-overlay .stat-bar-container { margin: 10px 0; }\r\n#twa-modal-overlay .stat-label { display: flex;\n            justify-content: space-between;\n            font-size: 12px;\n            margin-bottom: 4px; }\r\n#twa-modal-overlay .stat-progress { height: 8px;\n            background: #2a2a35;\n            border-radius: 4px;\n            overflow: hidden; }\r\n#twa-modal-overlay .stat-fill { height: 100%;\n            border-radius: 4px; }\r\n#twa-modal-overlay .fill-str { background: #f44336; }\r\n#twa-modal-overlay .fill-def { background: #2196f3; }\r\n#twa-modal-overlay .fill-spd { background: #ff9800; }\r\n#twa-modal-overlay .fill-dex { background: #9c27b0; }\r\n#twa-modal-overlay .ratio-box { background: #16161c;\n            border: 1px solid #2e2e38;\n            border-radius: 8px;\n            padding: 14px;\n            margin-top: 15px;\n            font-size: 13px; }\r\n#twa-modal-overlay .ratio-pill { display: inline-block;\n            background: #23232e;\n            padding: 4px 10px;\n            border-radius: 4px;\n            font-family: monospace;\n            font-weight: bold;\n            color: var(--accent-orange);\n            margin: 3px 0; }\r\n#twa-modal-overlay .goal-selector-card { background: #17171d;\n            border: 1px solid var(--border-color);\n            border-radius: 10px;\n            padding: 18px;\n            margin-bottom: 20px; }\r\n#twa-modal-overlay .goal-selector-card select { width: 100%;\n            padding: 11px 14px;\n            background: #23232c;\n            color: #fff;\n            border: 1px solid #444;\n            border-radius: 6px;\n            font-size: 14px;\n            outline: none;\n            margin-top: 8px;\n            cursor: pointer; }\r\n#twa-modal-overlay .goal-selector-card select:focus { border-color: var(--accent-orange); }\r\n#twa-modal-overlay .advice-box { background: var(--card-bg);\n            border: 1px solid var(--border-color);\n            border-radius: 10px;\n            padding: 20px;\n            margin-bottom: 20px; }\r\n#twa-modal-overlay .advice-box h3 { margin-top: 0;\n            color: var(--accent-orange);\n            font-size: 16px;\n            display: flex;\n            align-items: center;\n            gap: 8px; }\r\n#twa-modal-overlay .advice-item { margin-bottom: 12px;\n            padding-left: 15px;\n            border-left: 3px solid var(--accent-orange);\n            font-size: 13px;\n            line-height: 1.5; }\r\n#twa-modal-overlay .advice-item.warning { border-left-color: var(--accent-red); }\r\n#twa-modal-overlay .advice-item.success { border-left-color: var(--accent-green); }\r\n#twa-modal-overlay .advice-item strong { color: #fff; }\r\n#twa-modal-overlay .defend-explainer { background: #16161b;\n            padding: 14px;\n            border-radius: 6px;\n            font-size: 12px;\n            color: #b0b0c0;\n            line-height: 1.6;\n            margin-top: 10px;\n            border: 1px dashed #3a3a48; }\r\n#twa-modal-overlay .gear-grid { display: grid;\n            grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));\n            gap: 10px;\n            margin-top: 10px; }\r\n#twa-modal-overlay .gear-item { background: #15151a;\n            border: 1px solid #2c2c36;\n            border-radius: 6px;\n            padding: 10px 12px;\n            font-size: 12px; }\r\n#twa-modal-overlay .gear-item.rarity-yellow { border-left: 3px solid #fdd835; }\r\n#twa-modal-overlay .gear-item.rarity-orange { border-left: 3px solid #fb8c00; }\r\n#twa-modal-overlay .gear-item.rarity-red { border-left: 3px solid #e53935; }\r\n#twa-modal-overlay .gear-name { font-weight: bold;\n            color: #fff;\n            font-size: 13px;\n            margin-bottom: 3px; }\r\n#twa-modal-overlay .gear-meta { color: var(--text-muted);\n            font-size: 11px;\n            line-height: 1.4; }\r\n#twa-modal-overlay .gear-bonus { color: var(--accent-orange);\n            font-weight: 500;\n            margin-top: 3px;\n            font-size: 11px; }\r\n#twa-modal-overlay .alert-banner { padding: 10px 14px;\n            border-radius: 6px;\n            font-size: 12px;\n            margin-bottom: 15px;\n            display: flex;\n            align-items: center;\n            gap: 10px; }\r\n#twa-modal-overlay .alert-warning { background: rgba(244, 67, 54, 0.15);\n            border: 1px solid var(--accent-red);\n            color: #ff8a80; }\r\n#twa-modal-overlay .alert-info { background: rgba(33, 150, 243, 0.15);\n            border: 1px solid var(--accent-blue);\n            color: #90caf9; }\r\n#twa-modal-overlay .loading-spinner { text-align: center;\n            padding: 40px;\n            font-size: 16px;\n            color: var(--text-muted);\n            display: none; }\r\n#twa-modal-overlay /* Modern Tabs Navigation */\n        .tab-bar { display: flex;\n            gap: 8px;\n            margin: 20px 0 16px 0;\n            border-bottom: 2px solid #2e2e38;\n            padding-bottom: 2px;\n            overflow-x: auto; }\r\n#twa-modal-overlay .tab-btn { background: #17171d;\n            border: 1px solid #33333f;\n            border-bottom: none;\n            color: #aaa;\n            padding: 10px 18px;\n            font-size: 13px;\n            font-weight: bold;\n            border-radius: 8px 8px 0 0;\n            cursor: pointer;\n            transition: all 0.2s ease;\n            white-space: nowrap;\n            display: flex;\n            align-items: center;\n            gap: 6px; }\r\n#twa-modal-overlay .tab-btn:hover { color: #fff;\n            background: #22222c; }\r\n#twa-modal-overlay .tab-btn.active { background: var(--card-bg);\n            color: var(--accent-orange);\n            border-color: var(--accent-orange);\n            border-bottom: 2px solid var(--card-bg);\n            margin-bottom: -2px; }\r\n#twa-modal-overlay .tab-content { display: none; }\r\n#twa-modal-overlay .tab-content.active { display: block; }\r\n#twa-modal-overlay .data-grid { display: grid;\n            grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));\n            gap: 10px;\n            margin-bottom: 14px; }\\r\\n#twa-modal-overlay .data-cell { background: #15151a;\n            padding: 12px;\n            border-radius: 6px;\n            border: 1px solid #2c2c36; }\\r\\n#twa-modal-overlay .data-cell .label { font-size: 11px;\n            color: #9595a5;\n            text-transform: uppercase;\n            letter-spacing: 0.5px;\n            margin-bottom: 4px; }\\r\\n#twa-modal-overlay .data-cell .value { font-size: 17px;\n            font-weight: bold;\n            color: #fff; }\\r\\n#twa-modal-overlay .bar-track { height: 12px;\n            background: #2a2a35;\n            border-radius: 6px;\n            overflow: hidden;\n            margin-top: 5px; }\\r\\n#twa-modal-overlay .bar-fill { height: 100%;\n            border-radius: 6px;\n            transition: width 0.3s ease; }\\r\\n#twa-modal-overlay .bar-fill.energy { background: #4caf50; }\\r\\n#twa-modal-overlay .bar-fill.nerve { background: #ff9800; }\\r\\n#twa-modal-overlay .bar-fill.happy { background: #e91e63; }\\r\\n#twa-modal-overlay .bar-fill.life { background: #f44336; }\\r\\n#twa-modal-overlay .bar-fill.chain { background: #9c27b0; }\\r\\n#twa-modal-overlay .pill-row { display: flex;\n            flex-wrap: wrap;\n            gap: 6px;\n            margin-top: 8px; }\\r\\n#twa-modal-overlay .stat-pill { display: inline-flex;\n            align-items: center;\n            gap: 5px;\n            background: #17171d;\n            border: 1px solid #33333f;\n            border-radius: 14px;\n            padding: 4px 10px;\n            font-size: 12px;\n            color: #ccc; }\\r\\n#twa-modal-overlay .stat-pill b { color: #fff; }\\r\\n#twa-modal-overlay .kv-list { display: grid;\n            grid-template-columns: 1fr 1fr;\n            gap: 6px 18px;\n            font-size: 13px; }\\r\\n#twa-modal-overlay .kv-list .kv { display: flex;\n            justify-content: space-between;\n            padding: 4px 0;\n            border-bottom: 1px solid #23232e; }\\r\\n#twa-modal-overlay .kv-list .kv span:first-child { color: #9595a5; }\\r\\n#twa-modal-overlay .kv-list .kv span:last-child { color: #fff;\n            font-weight: bold; }\\r\\n#twa-modal-overlay .member-row { display: flex;\n            align-items: center;\n            justify-content: space-between;\n            padding: 7px 0;\n            border-bottom: 1px solid #23232e;\n            font-size: 13px; }\\r\\n#twa-modal-overlay .member-row .m-name { font-weight: bold;\n            color: #fff; }\\r\\n#twa-modal-overlay .member-row .m-meta { color: #9595a5;\n            font-size: 11px; }\\r\\n#twa-modal-overlay .mission-item { background: #15151a;\n            border: 1px solid #2c2c36;\n            border-radius: 6px;\n            padding: 10px 12px;\n            margin-bottom: 8px;\n            font-size: 13px; }\\r\\n#twa-modal-overlay .mission-item .m-title { font-weight: bold;\n            color: #fff;\n            margin-bottom: 3px; }\\r\\n#twa-modal-overlay .mission-item .m-status { font-size: 11px;\n            color: #9595a5; }\\r\\n#twa-modal-overlay @media (max-width: 640px) {\r\\n    #twa-modal-overlay .container { max-width: 100%; }\\r\\n    #twa-modal-overlay .tab-btn { padding: 8px 12px;\n            font-size: 12px; }\\r\\n    #twa-modal-overlay .grid { grid-template-columns: 1fr 1fr; }\\r\\n    #twa-modal-overlay .kv-list { grid-template-columns: 1fr; }\\r\\n    #twa-modal-overlay .advice-box { padding: 14px; }\\r\\n}";

    const TWA_EMBEDDED_HTML = "<div class=\"container\">\n    <div class=\"header\">\n        <h1>⚔️ Torn Advisor — All-In-One</h1>\n        <p>Complete Torn City dashboard: Ranked War & Fair Fight optimizer, gear/ammo/merit audits, gym ratios, activity & bars, property, faction ops & missions.</p>\n    </div>\n\n    <div class=\"api-card\">\n        <input type=\"password\" id=\"apiKeyInput\" class=\"api-input\" placeholder=\"Paste 16-character Torn API Key...\" autocomplete=\"off\">\n        <button id=\"analyzeBtn\" class=\"btn-analyze\" onclick=\"startAnalysis()\">Analyze Combat Profile</button>\n    </div>\n\n    <div id=\"loading\" class=\"loading-spinner\">Auditing profile, war stats, equipment, ammo, merits, activity, property, faction & missions...</div>\n\n    <div id=\"results\">\n        <!-- Profile Overview Action Bar -->\n        <div style=\"display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; gap:12px; flex-wrap:wrap;\">\n            <!-- Quick Next Buy Recommendation Card -->\n            <div id=\"quickNextBuyCard\" style=\"flex:1; min-width:280px; background:#1b1b22; border:1px solid #363644; border-radius:8px; padding:10px 14px; display:flex; align-items:center; justify-content:space-between; gap:10px; box-shadow: 0 2px 8px rgba(0,0,0,0.3);\">\n                <div style=\"display:flex; align-items:center; gap:10px;\">\n                    <div style=\"font-size:22px;\" id=\"nextBuyIcon\">🛒</div>\n                    <div>\n                        <div style=\"font-size:11px; text-transform:uppercase; letter-spacing:0.5px; color:#9595a5;\">Recommended Next Buy</div>\n                        <div id=\"nextBuyTitle\" style=\"font-size:13px; font-weight:bold; color:#fff;\">Analyzing profile...</div>\n                    </div>\n                </div>\n                <div id=\"nextBuyTag\" style=\"background:var(--accent-orange); color:#000; font-size:11px; font-weight:bold; padding:4px 10px; border-radius:20px; white-space:nowrap;\">\n                    Value: Evaluating\n                </div>\n            </div>\n\n            <!-- Discord War Card Copy Button -->\n            <button id=\"copyDiscordBtn\" style=\"background:#5865F2; color:#fff; border:none; padding:11px 18px; border-radius:8px; font-weight:bold; cursor:pointer; font-size:13px; height:100%; white-space:nowrap; display:flex; align-items:center; gap:6px;\">\n                📋 Copy War Card for Discord\n            </button>\n        </div>\n        <div class=\"grid\">\n            <div class=\"card\">\n                <div class=\"card-title\">Combat Identity</div>\n                <div class=\"card-value\" id=\"playerName\">-</div>\n                <div id=\"archetypeBadge\"></div>\n            </div>\n            <div class=\"card\">\n                <div class=\"card-title\">Total Battle Stats</div>\n                <div class=\"card-value\" id=\"totalStatsDisplay\" style=\"color: var(--accent-orange);\">-</div>\n                <div id=\"seThreshold\" style=\"font-size: 12px; color: var(--text-muted);\">SE Threshold: Calculating...</div>\n            </div>\n            <div class=\"card\">\n                <div class=\"card-title\">Career Defend Rate</div>\n                <div class=\"card-value\" id=\"defendRateDisplay\">-</div>\n                <div id=\"defendStatus\" style=\"font-size: 12px;\">Evaluating...</div>\n            </div>\n            <div class=\"card\">\n                <div class=\"card-title\">Recent 100 War Hits</div>\n                <div class=\"card-value\" id=\"recentWarRateDisplay\" style=\"color: var(--accent-blue);\">-</div>\n                <div id=\"recentWarStatus\" style=\"font-size: 12px;\">Analyzing attacks...</div>\n            </div>\n        </div>\n\n        <!-- Career Defend Explainer Box -->\n        <div class=\"card\" style=\"margin-bottom: 20px;\">\n            <div class=\"card-title\">Defend Win Rate Breakdown & Explanation</div>\n            <div class=\"defend-explainer\" id=\"defendExplainerText\">\n                Loading career defend analysis...\n            </div>\n        </div>\n\n        <!-- Stat Distribution & Current Ratio Card -->\n        <div class=\"card\" style=\"margin-bottom: 20px;\">\n            <div class=\"card-title\">Current Battle Stats & Ratio Breakdown</div>\n            <div class=\"stat-bar-container\">\n                <div class=\"stat-label\"><span>Strength</span><b id=\"strVal\">-</b></div>\n                <div class=\"stat-progress\"><div id=\"strBar\" class=\"stat-fill fill-str\" style=\"width: 25%\"></div></div>\n            </div>\n            <div class=\"stat-bar-container\">\n                <div class=\"stat-label\"><span>Defense</span><b id=\"defVal\">-</b></div>\n                <div class=\"stat-progress\"><div id=\"defBar\" class=\"stat-fill fill-def\" style=\"width: 25%\"></div></div>\n            </div>\n            <div class=\"stat-bar-container\">\n                <div class=\"stat-label\"><span>Speed</span><b id=\"spdVal\">-</b></div>\n                <div class=\"stat-progress\"><div id=\"spdBar\" class=\"stat-fill fill-spd\" style=\"width: 25%\"></div></div>\n            </div>\n            <div class=\"stat-bar-container\">\n                <div class=\"stat-label\"><span>Dexterity</span><b id=\"dexVal\">-</b></div>\n                <div class=\"stat-progress\"><div id=\"dexBar\" class=\"stat-fill fill-dex\" style=\"width: 25%\"></div></div>\n            </div>\n\n            <div class=\"ratio-box\" id=\"currentRatioBox\">\n                Loading ratio analysis...\n            </div>\n        </div>\n\n        <!-- 5-Tab Navigation System for Clean Readability -->\n        <div class=\"tab-bar\">\n            <button class=\"tab-btn active\" id=\"tabBtn-war\" onclick=\"switchTwaTab('war')\">⚔️ War & Targets</button>\n            <button class=\"tab-btn\" id=\"tabBtn-gym\" onclick=\"switchTwaTab('gym')\">🏋️ Gym & Build (GymIQ)</button>\n            <button class=\"tab-btn\" id=\"tabBtn-gear\" onclick=\"switchTwaTab('gear')\">🎒 Gear & Loadout</button>\n            <button class=\"tab-btn\" id=\"tabBtn-merits\" onclick=\"switchTwaTab('merits')\">🎖️ Merits & Discipline</button>\n            <button class=\"tab-btn\" id=\"tabBtn-economy\" onclick=\"switchTwaTab('economy')\">💰 Economy & Networth</button>\n            <button class=\"tab-btn\" id=\"tabBtn-activity\" onclick=\"switchTwaTab('activity')\">⚡ Activity & Lifestyle</button>\n            <button class=\"tab-btn\" id=\"tabBtn-property\" onclick=\"switchTwaTab('property')\">🏠 Property & Income</button>\n            <button class=\"tab-btn\" id=\"tabBtn-faction\" onclick=\"switchTwaTab('faction')\">🏰 Faction Ops</button>\n            <button class=\"tab-btn\" id=\"tabBtn-missions\" onclick=\"switchTwaTab('missions')\">🎯 Missions</button>\n        </div>\n\n        <!-- ==================== TAB 1: WAR & TARGETS ==================== -->\n        <div id=\"tab-war\" class=\"tab-content active\">\n            <!-- Active War Targets & Doable FF Roster Scanner -->\n            <div class=\"advice-box\" style=\"border-color: var(--accent-orange); background: #13131a;\">\n                <div style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;\">\n                    <div>\n                        <h3 style=\"margin:0; color:var(--accent-orange);\">⚔️ Active Ranked War Target Scanner (Best Fair Fight & Respect Farm)</h3>\n                        <div style=\"font-size:12px; color:#aaa; margin-top:4px;\">\n                            Scans the enemy faction roster in your active Ranked War, computes predicted stats via BSP, and sorts targets by <strong>Optimal Fair Fight (FF) & Respect Yield</strong>.\n                        </div>\n                    </div>\n                    <button onclick=\"scanActiveWarRoster()\" class=\"btn-analyze\" style=\"background:var(--accent-orange); color:#000; font-weight:bold; padding:8px 18px; border-radius:6px; cursor:pointer;\">\n                        🔄 Scan War Targets\n                    </button>\n                </div>\n                <div id=\"warScanStatus\" style=\"margin-top:12px; font-size:12px; color:#ccc;\">\n                    Click <strong>\"Scan War Targets\"</strong> to detect your active war and rank enemy faction members by farmability.\n                </div>\n                <div id=\"warRosterContainer\" style=\"margin-top:12px; overflow-x:auto;\"></div>\n            </div>\n\n            <!-- Enemy Target Spy / Quick Compare -->\n            <div class=\"advice-box\" style=\"border-color: var(--accent-blue);\">\n                <div style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;\">\n                    <h3 style=\"margin:0;\">🎯 Enemy Target Scout (BSP Stat Predictor Engine)</h3>\n                    <div style=\"display:flex; gap:6px;\">\n                        <span id=\"bspBridgeBadge\" class=\"badge\" style=\"background:#222; color:#aaa; border:1px solid #444; font-size:10px;\">Checking BSP Bridge...</span>\n                        <span class=\"badge\" style=\"background:var(--accent-orange); color:#000; font-size:10px;\">TDup Machine Model</span>\n                    </div>\n                </div>\n                <p style=\"font-size:12px; color:#aaa; margin:6px 0 12px 0;\">\n                    Enter an enemy Torn User ID to calculate or pull their <strong>Predicted Total Battle Stats (TBS)</strong> directly from your installed BSP userscript cache or mathematical energy model:\n                </p>\n                <div style=\"display:flex; gap:10px; margin-bottom:8px;\">\n                    <input type=\"text\" id=\"enemyIdInput\" class=\"api-input\" placeholder=\"Enemy Torn ID (e.g. 2899019)\" style=\"padding:10px 14px; flex:1;\">\n                    <button onclick=\"scoutEnemy()\" class=\"btn-analyze\" style=\"background:var(--accent-blue); color:#fff; padding:10px 20px;\">Scout & Predict Stats</button>\n                </div>\n                <div id=\"bspBridgeStatus\" style=\"font-size:11px; color:#888; margin-bottom:8px;\"></div>\n                <div id=\"enemyScoutResult\" style=\"font-size:13px; color:#ddd;\"></div>\n            </div>\n        </div>\n\n        <!-- ==================== TAB 2: GYM & BUILD (GYMIQ) ==================== -->\n        <div id=\"tab-gym\" class=\"tab-content\">\n            <!-- Target Goal Selector with GymIQ Standards -->\n            <div class=\"goal-selector-card\">\n                <div style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;\">\n                    <div style=\"font-weight: bold; font-size: 14px; color: var(--accent-orange);\">🎯 Select Your Combat & Gym Target Ratio:</div>\n                    <span class=\"badge\" style=\"background:#ff9900; color:#000; font-size:10px;\">⚡ Powered by GymIQ Standards</span>\n                </div>\n                <div style=\"font-size: 12px; color: var(--text-muted); margin-top: 4px;\">\n                    Calculates exact stat targets, deficits, gym unlocks, and live <strong>GymIQ \"Train Next\"</strong> recommendations:\n                </div>\n                <select id=\"goalSelector\" onchange=\"updateGoalRoadmap()\">\n                    <optgroup label=\"⚖️ Baldr's Specialist Ratios (100 Primary : 80 Secondary : 72 : 72)\">\n                        <option value=\"baldr_dex\">💨 Baldr's Dex Whore (100 Dex : 80 Def : 72 Str : 72 Spd — The Elites + Balboa's)</option>\n                        <option value=\"baldr_def\">🛡️ Baldr's Defense Tank (100 Def : 80 Dex : 72 Str : 72 Spd — Isoyama + Balboa's)</option>\n                        <option value=\"baldr_str\">🏋️ Baldr's Strength Whore (100 Str : 80 Spd : 72 Def : 72 Dex — Gym 3000 + Frontline)</option>\n                        <option value=\"baldr_spd\">⚡ Baldr's Speed Whore (100 Spd : 80 Str : 72 Def : 72 Dex — Total Rebound + Frontline)</option>\n                        <option value=\"baldr_ratio\">⚖️ Baldr's Auto-Balanced (Auto-Pick Top 2 Stats as Primary & Secondary)</option>\n                        <option value=\"pure_balanced\">🛡️ Pure Balanced Titan (1 : 1 : 1 : 1 — Equal 25% All Stats)</option>\n                    </optgroup>\n                    <optgroup label=\"🥊 GymIQ Heavy Specialist (100 : 70 : 70 : 70)\">\n                        <option value=\"gymi_heavy_specialist\">🥊 GymIQ Heavy Specialist (100 Primary : 70 : 70 : 70 Balanced Others)</option>\n                    </optgroup>\n                    <optgroup label=\"🔥 Hank's Extreme Specialist Ratios (100 : 80 : 80 : 28 Max Dump)\">\n                        <option value=\"hank_dex\">💨 Hank's Dex Whore (100 Dex : 80 Spd : 80 Str : 28 Def Dump)</option>\n                        <option value=\"hank_def\">🛡️ Hank's Defense Tank (100 Def : 80 Str : 80 Spd : 28 Dex Dump)</option>\n                        <option value=\"hank_str\">🏋️ Hank's Strength Whore (100 Str : 80 Def : 80 Dex : 28 Spd Dump)</option>\n                        <option value=\"hank_spd\">⚡ Hank's Speed Demon (100 Spd : 80 Def : 80 Dex : 28 Str Dump)</option>\n                    </optgroup>\n                    <optgroup label=\"🚀 GymIQ Late-Game Scaling\">\n                        <option value=\"se_rush\">🚀 Stat Enhancer (SE) Rush: Fast-Track 1.5B in Highest Stat</option>\n                    </optgroup>\n                </select>\n            </div>\n\n            <!-- Target Goal Strategy Roadmap -->\n            <div class=\"advice-box\" id=\"goalRoadmapBox\" style=\"border: 2px solid var(--accent-orange);\">\n                <h3 id=\"goalTitle\">🎯 Calculated Gym Ratio & Roadmap</h3>\n                <div id=\"gymUnlockBanner\"></div>\n                <div id=\"goalAdvice\"></div>\n            </div>\n\n            <!-- Training Progression Economy: Happy Jumps vs Energy Cans vs Stat Enhancers (SE) -->\n            <div class=\"advice-box\" style=\"border: 2px solid var(--accent-orange); background: #15151c;\">\n                <div style=\"display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;\">\n                    <h3 style=\"margin:0; color:var(--accent-orange);\">⚡ Training Progression Economy: Happy Jumps, Energy Cans & Stat Enhancers</h3>\n                    <span class=\"badge\" style=\"background:#ff9900; color:#000;\">Full Lifetime ROI Engine</span>\n                </div>\n                <p style=\"font-size:12px; color:var(--text-muted); margin:8px 0 14px 0;\">\n                    Tailored for every stage of your Torn journey: Early-game <strong>Happy Jumps (&lt;400k-800k threshold)</strong>, Mid-game <strong>3x Xanax + Energy Cans (to 1.5B)</strong>, and Late-game <strong>Stat Enhancers (1.5B+)</strong> with exact cost-per-stat ($/gain) comparisons.\n                </p>\n                <div id=\"boosterRoiContainer\"></div>\n            </div>\n        </div>\n\n        <!-- ==================== TAB 3: GEAR & LOADOUT ==================== -->\n        <div id=\"tab-gear\" class=\"tab-content\">\n            <!-- Equipped Gear & Ammo Audit Card -->\n            <div class=\"advice-box\">\n                <h3>🎒 Equipped Arsenal & Special Ammo (Live from API v2)</h3>\n                <div id=\"ammoAlertContainer\"></div>\n                <div id=\"equippedGearGrid\" class=\"gear-grid\"></div>\n            </div>\n\n            <!-- Weapons Advice -->\n            <div class=\"advice-box\">\n                <h3>🎯 Weapon Mastery & Loadout Audit</h3>\n                <div id=\"weaponAdvice\"></div>\n            </div>\n\n            <!-- General War & Defensive Advice -->\n            <div class=\"advice-box\">\n                <h3>🛡️ Armor & Next-Step Gear Upgrades</h3>\n                <div id=\"defenseAdvice\"></div>\n            </div>\n        </div>\n\n        <!-- ==================== TAB 4: MERITS & DISCIPLINE ==================== -->\n        <div id=\"tab-merits\" class=\"tab-content\">\n            <!-- Recent Attacks & Chaining Audit -->\n            <div class=\"advice-box\">\n                <h3>⚔️ Recent 100 Attacks & Chaining Analysis</h3>\n                <div id=\"recentAttacksAdvice\"></div>\n            </div>\n\n            <!-- Veteran War Prep & Discipline -->\n            <div class=\"advice-box\">\n                <h3>🎖️ Veteran War Prep & Discipline (Revives, Xanax & Hit Types)</h3>\n                <div id=\"veteranPrepAdvice\"></div>\n            </div>\n\n            <!-- Education & Gym Courses Checklist -->\n            <div class=\"advice-box\">\n                <h3>🎓 Mandatory Combat & Gym Education Checklist</h3>\n                <div id=\"educationAdvice\"></div>\n            </div>\n\n            <!-- Merits & Perk Optimization -->\n            <div class=\"advice-box\">\n                <h3>✨ Merits & Combat Perks Audit</h3>\n                <div id=\"meritsAdvice\"></div>\n            </div>\n        </div>\n\n        <!-- ==================== TAB 5: ECONOMY & NETWORTH ==================== -->\n        <div id=\"tab-economy\" class=\"tab-content\">\n            <!-- Networth, Stocks & Inventory Valuation -->\n            <div class=\"advice-box\">\n                <h3>🏦 Networth, Stocks & Inventory Valuation</h3>\n                <div id=\"networthBreakdown\"></div>\n            </div>\n        </div>\n\n        <!-- ==================== TAB 6: ACTIVITY & LIFESTYLE ==================== -->\n        <div id=\"tab-activity\" class=\"tab-content\">\n            <div class=\"advice-box\">\n                <h3>⚡ Bars & Energy Management</h3>\n                <div id=\"activityBars\"></div>\n            </div>\n            <div class=\"advice-box\">\n                <h3>🔄 Cooldowns & Refills</h3>\n                <div id=\"activityCooldowns\"></div>\n            </div>\n            <div class=\"advice-box\">\n                <h3>✈️ Travel Status</h3>\n                <div id=\"activityTravel\"></div>\n            </div>\n            <div class=\"advice-box\">\n                <h3>📊 Work Stats & Personal Activity</h3>\n                <div id=\"activityWorkStats\"></div>\n            </div>\n        </div>\n\n        <!-- ==================== TAB 7: PROPERTY & INCOME ==================== -->\n        <div id=\"tab-property\" class=\"tab-content\">\n            <div class=\"advice-box\">\n                <h3>🏠 Properties & Income</h3>\n                <div id=\"propertyBreakdown\"></div>\n            </div>\n        </div>\n\n        <!-- ==================== TAB 8: FACTION OPERATIONS ==================== -->\n        <div id=\"tab-faction\" class=\"tab-content\">\n            <div class=\"advice-box\">\n                <h3>🏰 Faction Dashboard</h3>\n                <div id=\"factionDashboard\"></div>\n            </div>\n            <div class=\"advice-box\">\n                <h3>👥 Faction Members</h3>\n                <div id=\"factionMembers\"></div>\n            </div>\n        </div>\n\n        <!-- ==================== TAB 9: MISSIONS ==================== -->\n        <div id=\"tab-missions\" class=\"tab-content\">\n            <div class=\"advice-box\">\n                <h3>🎯 Mission Tracker</h3>\n                <div id=\"missionsTracker\"></div>\n            </div>\n        </div>\n    </div>\n</div>";

    function initAdvisorLogic() {
        console.log('[TornWarAdvisor] Initializing advisor dashboard logic...');

        // Universal GM_xmlhttpRequest fetcher for both Torn API & TDup lol-manager
        const twaFetch = function(url) {
            return new Promise((resolve, reject) => {
                console.log('[TornWarAdvisor] Requesting via GM_xmlhttpRequest:', url);
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: url,
                    headers: { 'Accept': 'application/json' },
                    timeout: 20000,
                    ontimeout: function() {
                        console.error('[TornWarAdvisor] GM_xmlhttpRequest timed out, trying direct fetch:', url);
                        fetch(url)
                            .then(r => r.json())
                            .then(resolve)
                            .catch(e => reject(new Error('Request timed out: ' + url)));
                    },
                    onload: function(res) {
                        try {
                            const data = JSON.parse(res.responseText);
                            if (data && data.error) {
                                reject(new Error(data.error.error || JSON.stringify(data.error)));
                            } else {
                                resolve(data);
                            }
                        } catch (e) {
                            reject(new Error('JSON parse error: ' + res.responseText));
                        }
                    },
                    onerror: function(err) {
                        console.error('[TornWarAdvisor] GM_xmlhttpRequest failed, trying direct fetch:', err);
                        fetch(url)
                            .then(r => r.json())
                            .then(resolve)
                            .catch(e => reject(err));
                    }
                });
            });
        };

        window.fetchWithFallback = twaFetch;

        // Direct GM_xmlhttpRequest helper for TDup lol-manager BSP API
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
                        console.error('[TornWarAdvisor] BSP request timed out for target:', targetId);
                        resolve(null);
                    },
                    onload: function(res) {
                        try {
                            const data = JSON.parse(res.responseText);
                            console.log('[TornWarAdvisor] BSP response received:', data);
                            resolve(data);
                        } catch (e) {
                            console.error('[TornWarAdvisor] Failed to parse BSP response:', res.responseText);
                            resolve(null);
                        }
                    },
                    onerror: function(err) {
                        console.error('[TornWarAdvisor] GM_xmlhttpRequest BSP error:', err);
                        resolve(null);
                    }
                });
            });
        };

        const requestBspFromExtension = twaBsp;
        const requestBspDirect = twaBsp;
        window.requestBspDirect = twaBsp;
        window.requestBspFromExtension = twaBsp;

        // Auto-load saved Torn API key from GM_getValue (never leak key to localStorage)
        const savedKey = (typeof GM_getValue !== 'undefined' ? GM_getValue('twa_torn_key', '') : '') || '';
        const keyInput = document.getElementById('apiKeyInput');
        if (keyInput && savedKey) {
            keyInput.value = savedKey;
        }

        // Bridge badge in userscript is always DIRECTLY CONNECTED
        const badge = document.getElementById('bspBridgeBadge');
        if (badge) {
            badge.innerText = '⚡ Official BSP API Direct';
            badge.style.background = 'var(--accent-green)';
            badge.style.color = '#000';
        }
        const bspStatus = document.getElementById('bspBridgeStatus');
        if (bspStatus) {
            bspStatus.innerHTML = '<span style=\"color:var(--accent-green);\">⚡ All-in-One Userscript connected directly to TDup BSP API (GM_xmlhttpRequest active).</span>';
        }

        // Save key on change or input via GM_setValue only
        if (keyInput) {
            const saveHandler = () => {
                const val = keyInput.value.trim();
                if (typeof GM_setValue !== 'undefined') GM_setValue('twa_torn_key', val);
            };
            keyInput.addEventListener('change', saveHandler);
            keyInput.addEventListener('input', saveHandler);
        }
// Sanitize untrusted strings to prevent XSS
    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // Tab switching function
    function switchTwaTab(tabKey) {
        // Remove active class from all buttons and tabs
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));

        const targetBtn = document.getElementById('tabBtn-' + tabKey);
        const targetTab = document.getElementById('tab-' + tabKey);

        if (targetBtn) targetBtn.classList.add('active');
        if (targetTab) targetTab.classList.add('active');
    }
    window.switchTwaTab = switchTwaTab;

    let isBspBridgeActive = false;

    // Native userscript uses direct GM_xmlhttpRequest

    // Check if any bridge data is already stored
    window.addEventListener('DOMContentLoaded', () => {
        const badge = document.getElementById('bspBridgeBadge');
        if (badge) {
            badge.style.background = 'var(--accent-green)';
            badge.style.color = '#000';
            badge.innerText = '⚡ BSP Bridge Ready';
        }
    });

    let globalPlayerData = null;
    let globalEquipment = [];
    let globalAttacks = {};
    let globalRecentXan = null;
    let globalItemPrices = {};
    let globalFactionData = null;
    let globalBarsData = {};
    let globalCooldownsData = {};
    let globalRefillsData = {};
    let globalTravelData = null;
    let globalWorkStatsData = {};
    let globalPropertiesData = {};
    let globalMissionsData = [];

    const formatNumber = (num) => Number(num).toLocaleString('en-US');
    const formatShortNumber = (num) => {
        if (num >= 1e9) return (num / 1e9).toFixed(2) + 'B';
        if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M';
        if (num >= 1e3) return (num / 1e3).toFixed(1) + 'K';
        return num.toString();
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

    // fetchWithFallback handled by GM_xmlhttpRequest

    // requestBspFromExtension handled by GM_xmlhttpRequest twaBsp

    async function startAnalysis() {
        const key = document.getElementById('apiKeyInput').value.trim();
        if (!key) {
            alert('Please enter a valid Torn API key!');
            return;
        }

        document.getElementById('loading').style.display = 'block';
        document.getElementById('results').style.display = 'none';

        try {
            const nowSec = Math.floor(Date.now() / 1000);
            const thirtyDaysAgo = nowSec - (30 * 86400);

            const v1Url = `https://api.torn.com/user/?selections=profile,battlestats,personalstats,weaponexp,merits,perks,attacks,education,networth,bars,cooldowns,refills,travel,workstats,properties,missions&key=${key}`;
            const v2EquipUrl = `https://api.torn.com/v2/user/equipment?key=${key}`;
            const histXanUrl = `https://api.torn.com/user/?selections=personalstats&timestamp=${thirtyDaysAgo}&stat=xantaken&key=${key}`;
            const marketItemsUrl = `https://api.torn.com/torn/530,532,533,553,554,555,985,986,987,367,206,366,197,330,331,329,106?selections=items&key=${key}`;
            const factionUrl = `https://api.torn.com/faction/?selections=basic,stats&key=${key}`;

            const [data, equipData, histData, marketItemsData, factionData] = await Promise.all([
                fetchWithFallback(v1Url),
                fetchWithFallback(v2EquipUrl).catch(() => ({ equipment: [] })),
                fetchWithFallback(histXanUrl).catch(() => ({ personalstats: {} })),
                fetchWithFallback(marketItemsUrl).catch(() => ({ items: {} })),
                fetchWithFallback(factionUrl).catch(() => ({ error: 'faction unavailable' }))
            ]);

            if (data.error) {
                alert('API Error: ' + (data.error.error || JSON.stringify(data.error)));
                document.getElementById('loading').style.display = 'none';
                return;
            }

            globalPlayerData = data;
            globalEquipment = equipData.equipment || [];
            globalItemPrices = marketItemsData.items || {};
            globalFactionData = factionData && !factionData.error ? factionData : null;
            globalBarsData = data.bars || {};
            globalCooldownsData = data.cooldowns || {};
            globalRefillsData = data.refills || {};
            globalTravelData = data.travel || null;
            globalWorkStatsData = data.workstats || {};
            globalPropertiesData = data.properties || {};
            // Missions API returns { Duke: [{title, status}, ...] }
            globalMissionsData = (data.missions && Array.isArray(data.missions.Duke)) ? data.missions.Duke : [];

            // Maintain persistent cached combat history across sessions
            let cachedArchive = {};
            try {
                const rawCache = localStorage.getItem('twa_combat_history_archive');
                if (rawCache) cachedArchive = JSON.parse(rawCache);
            } catch (e) {}

            globalAttacks = Object.assign({}, cachedArchive, data.attacks || {});
            // Keep only the most recent 100 attacks so the archive never grows unbounded across sessions.
            try {
                const archiveEntries = Object.entries(globalAttacks);
                if (archiveEntries.length > 100) {
                    archiveEntries.sort((a, b) =>
                        (b[1].timestamp_ended || b[1].timestamp_started || 0) -
                        (a[1].timestamp_ended || a[1].timestamp_started || 0));
                    globalAttacks = {};
                    archiveEntries.slice(0, 100).forEach(([k, v]) => { globalAttacks[k] = v; });
                }
                localStorage.setItem('twa_combat_history_archive', JSON.stringify(globalAttacks));
            } catch (e) {}

            globalRecentXan = histData?.personalstats?.xantaken !== undefined ? histData.personalstats.xantaken : null;

            renderCombatReport(data, globalEquipment, globalAttacks, globalRecentXan);
            updateGoalRoadmap();

            document.getElementById('loading').style.display = 'none';
            document.getElementById('results').style.display = 'block';
        } catch (err) {
            console.error(err);
            alert('Failed to connect to Torn API: ' + (err.message || err));
            document.getElementById('loading').style.display = 'none';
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
        const total = str + def + spd + dex || 1; // guard against 0 -> NaN percentages

        document.getElementById('playerName').innerText = `${name} [Lvl ${lvl}]`;
        document.getElementById('totalStatsDisplay').innerText = formatShortNumber(total);

        const maxStat = Math.max(str, def, spd, dex, 1);
        const minStat = Math.max(1, Math.min(str, def, spd, dex));
        document.getElementById('strVal').innerText = `${formatShortNumber(str)} (${Math.round((str/total)*100)}%)`;
        document.getElementById('defVal').innerText = `${formatShortNumber(def)} (${Math.round((def/total)*100)}%)`;
        document.getElementById('spdVal').innerText = `${formatShortNumber(spd)} (${Math.round((spd/total)*100)}%)`;
        document.getElementById('dexVal').innerText = `${formatShortNumber(dex)} (${Math.round((dex/total)*100)}%)`;

        document.getElementById('strBar').style.width = `${(str / maxStat) * 100}%`;
        document.getElementById('defBar').style.width = `${(def / maxStat) * 100}%`;
        document.getElementById('spdBar').style.width = `${(spd / maxStat) * 100}%`;
        document.getElementById('dexBar').style.width = `${(dex / maxStat) * 100}%`;

        // Normalized Ratio
        const rStr = (str / minStat).toFixed(2);
        const rDef = (def / minStat).toFixed(2);
        const rSpd = (spd / minStat).toFixed(2);
        const rDex = (dex / minStat).toFixed(2);

        document.getElementById('currentRatioBox').innerHTML = `
            <strong>Your Current Normalized Ratio:</strong><br>
            <span class="ratio-pill">${rStr} Str : ${rDef} Def : ${rSpd} Spd : ${rDex} Dex</span><br>
            <span style="color:#aaa; font-size:12px;">
                Percentage Shares: <b>${((str/total)*100).toFixed(1)}% Str</b> | <b>${((def/total)*100).toFixed(1)}% Def</b> | <b>${((spd/total)*100).toFixed(1)}% Spd</b> | <b>${((dex/total)*100).toFixed(1)}% Dex</b>
            </span>
        `;

        // Career Defend Stats
        const defWon = pstats.defendswon || 0;
        const defLost = pstats.defendslost || 0;
        const totalDef = defWon + defLost;
        const defRate = totalDef > 0 ? ((defWon / totalDef) * 100).toFixed(1) : 0;
        document.getElementById('defendRateDisplay').innerText = `${defRate}%`;
        
        const defStatusEl = document.getElementById('defendStatus');
        const explainerEl = document.getElementById('defendExplainerText');

        let explainerHtml = `<strong>Total Career Defends:</strong> ${formatNumber(totalDef)} (${formatNumber(defWon)} Won / ${formatNumber(defLost)} Lost)<br><br>`;

        if (defRate < 10) {
            defStatusEl.innerText = '⚠️ Severe Defensive Liability (Pinata)';
            defStatusEl.style.color = 'var(--accent-red)';
            explainerHtml += `
                <strong>Why is your defend rate so low (${defRate}%)?</strong><br>
                In Torn, attackers enjoy massive advantages: they shoot first, throw temps (Pepper Spray, Flash, Smoke), and pick targets they know they can beat. 
                A rate below 10% indicates you are a <em>ranked war target</em>: opponents exploit low defense or counterable stats and chain you for easy respect.
            `;
        } else if (defRate < 30) {
            defStatusEl.innerText = 'Moderate Defensive Hold';
            defStatusEl.style.color = 'var(--accent-orange)';
            explainerHtml += `<strong>Normal War Range:</strong> Winning 10%–30% is standard. You beat equal opponents, but higher stats and group attacks break through.`;
        } else {
            defStatusEl.innerText = '🛡️ High Defensive Fortification';
            defStatusEl.style.color = 'var(--accent-green)';
            explainerHtml += `<strong>Elite Defense:</strong> Over 30% defend wins is exceptional. You frequently waste enemy war energy and break chains.`;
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
        document.getElementById('archetypeBadge').innerHTML = `<span class="badge ${badgeClass}">${archetype}</span>`;

        // SE Threshold
        const highestStat = Math.max(str, def, spd, dex);
        const seTarget = 1.5e9;
        const seEl = document.getElementById('seThreshold');
        if (highestStat >= seTarget) {
            const gainPerSE = formatShortNumber(highestStat * 0.01);
            seEl.innerHTML = `<b style="color:var(--accent-green);">Ready for Stat Enhancers!</b> (+${gainPerSE} per SE)`;
        } else {
            seEl.innerText = `${formatShortNumber(seTarget - highestStat)} more stats in highest stat for SEs.`;
        }

        // Render Quick Next Buy Card
        updateQuickNextBuy(d, equipment);

        // Render Equipment & Ammo Audit
        renderEquipmentAndAmmo(equipment);

        // Armor & Weapons Advice
        renderGearAdvice(equipment, d);

        // Merits & Perks Audit (Pass equipment for weapon mastery match)
        auditMeritsAndPerks(d, equipment);

        // Veteran War Prep & Discipline
        auditVeteranPrep(d, attacks, pastMonthXan);

        // Education Checklist
        auditEducation(d);

        // Booster & SE ROI Engine
        auditBoosterAndSeRoi(d);

        // Networth, Stocks & Inventory
        auditNetworth(d);

        // Activity & Lifestyle (bars, cooldowns, refills, travel, work stats)
        renderActivityAndLifestyle(d);

        // Property & Income
        renderPropertyAndIncome(d);

        // Faction Operations (non-war)
        renderFactionOps();

        // Missions
        renderMissions();
    }

    function updateQuickNextBuy(d, equipment) {
        const titleEl = document.getElementById('nextBuyTitle');
        const tagEl = document.getElementById('nextBuyTag');
        const iconEl = document.getElementById('nextBuyIcon');
        if (!titleEl || !tagEl || !iconEl) return;

        const goal = document.getElementById('goalSelector')?.value || 'hank_dex';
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

        // 3. Priority #3: Key Stock Block (SYM / TCI / FHG)
        if (stocks < 1000000000) {
            iconEl.innerText = '📈';
            titleEl.innerHTML = `SYM Stock Block (Symbiotic Drug Pack)`;
            tagEl.innerText = `~$130M • +18% Passive ROI`;
            tagEl.style.background = 'var(--accent-green)';
            tagEl.style.color = '#000';
            return;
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
            tagEl.innerText = `~$460M • +${formatShortNumber(highestStat * 0.01)} Stats`;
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
        const container = document.getElementById('networthBreakdown');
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

        if (stocks < total * 0.4 && bank >= 2000000000) {
            nwAdvice += `<div class="advice-item"><strong>Top Stock Blocks by ROI Order:</strong> Invest excess cash into Torn's highest-ROI dividend blocks in this order:<br>
            1. <strong>SYM</strong> (Symbiotic) — 1x Drug Pack every 7 days (~highest ROI)<br>
            2. <strong>TCI</strong> (Torn City Investments) — +10% Bank Interest (essential with $2B bank)<br>
            3. <strong>FHG</strong> (Feathery Hotels) — 1x Feathery Hotel Coupon every 7 days<br>
            4. <strong>MCS</strong> (Mc Smoogle) — +100 Energy every 7 days<br>
            5. <strong>HRG / PRN</strong> — Property upgrades & Job points</div>`;
        } else if (stocks >= total * 0.5) {
            nwAdvice += `<div class="advice-item success"><strong>✅ Strong Stock Portfolio:</strong> Over 50% of your networth is working in the Stock Market. Make sure you already hold the top-ROI core: <strong>SYM → TCI → FHG → MCS</strong> before stacking lower-ROI blocks.</div>`;
        }

        if (items > 200000000) {
            nwAdvice += `<div class="advice-item warning"><strong>🧹 Inventory Cleanup Recommended ($${Math.round(items).toLocaleString('en-US')} in items):</strong> You have significant networth sitting idle in your inventory! Sell off unused <strong>plushies/flowers, extra clothing, low-tier weapons/armor, and unneeded consumables</strong> in your Bazaar/Item Market, then move that cash into high-ROI Stock Blocks. <em>(Keep only: Xanax, Meds, Temps, Points, and Energy/Happy boosters).</em></div>`;
        } else {
            nwAdvice += `<div class="advice-item success"><strong>✅ Lean Inventory:</strong> Your inventory value ($${Math.round(items).toLocaleString('en-US')}) is lean and not tying up excessive capital.</div>`;
        }

        container.innerHTML = `
            <div class="grid" style="margin-bottom:10px;">
                <div style="background:#15151a; padding:12px; border-radius:6px; border:1px solid #2c2c36;">
                    <div style="font-size:11px; color:#aaa;">Total Networth</div>
                    <div style="font-size:18px; font-weight:bold; color:var(--accent-orange);">$${Math.round(total).toLocaleString('en-US')}</div>
                </div>
                <div style="background:#15151a; padding:12px; border-radius:6px; border:1px solid #2c2c36;">
                    <div style="font-size:11px; color:#aaa;">Stock Market Value</div>
                    <div style="font-size:18px; font-weight:bold; color:var(--accent-green);">$${Math.round(stocks).toLocaleString('en-US')}</div>
                </div>
                <div style="background:#15151a; padding:12px; border-radius:6px; border:1px solid #2c2c36;">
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


    // ================= ACTIVITY & LIFESTYLE =================
    function renderActivityAndLifestyle(d) {
        const bars = globalBarsData || {};
        const cooldowns = globalCooldownsData || {};
        const refills = globalRefillsData || {};
        const travel = globalTravelData;
        const work = globalWorkStatsData || {};
        const pstats = d.personalstats || {};

        // Bars
        const barsEl = document.getElementById('activityBars');
        if (barsEl) {
            const barDefs = [
                { key: 'energy', label: 'Energy', cls: 'energy' },
                { key: 'nerve', label: 'Nerve', cls: 'nerve' },
                { key: 'happy', label: 'Happy', cls: 'happy' },
                { key: 'life', label: 'Life', cls: 'life' }
            ];
            let barsHtml = '<div class="data-grid">';
            barDefs.forEach(b => {
                const bar = bars[b.key];
                if (!bar) {
                    barsHtml += '<div class="data-cell"><div class="label">' + b.label + '</div><div class="value">—</div></div>';
                    return;
                }
                const cur = bar.current || 0;
                const max = bar.maximum || 1;
                const pct = Math.min(100, Math.round((cur / max) * 100));
                barsHtml += '<div class="data-cell">' +
                    '<div class="label">' + b.label + '</div>' +
                    '<div class="value">' + formatNumber(cur) + ' / ' + formatNumber(max) + '</div>' +
                    '<div class="bar-track"><div class="bar-fill ' + b.cls + '" style="width:' + pct + '%"></div></div>' +
                    '</div>';
            });
            // Chain bar
            if (bars.chain) {
                const cb = bars.chain;
                const cur = cb.current || 0;
                const max = cb.maximum || 1;
                const pct = Math.min(100, Math.round((cur / max) * 100));
                barsHtml += '<div class="data-cell">' +
                    '<div class="label">Chain</div>' +
                    '<div class="value">' + formatNumber(cur) + ' / ' + formatNumber(max) + '</div>' +
                    '<div class="bar-track"><div class="bar-fill chain" style="width:' + pct + '%"></div></div>' +
                    '<div style="font-size:10px;color:#9595a5;margin-top:4px;">⏳ ' + formatSeconds(cb.timeout || 0) + ' till drop</div>' +
                    '</div>';
            }
            barsHtml += '</div>';
            barsEl.innerHTML = barsHtml;
        }

        // Cooldowns & Refills
        const cdEl = document.getElementById('activityCooldowns');
        if (cdEl) {
            let cdHtml = '<div class="kv-list">';
            const cdDefs = [
                { key: 'drug', label: 'Drug Cooldown' },
                { key: 'medical', label: 'Medical Cooldown' },
                { key: 'booster', label: 'Booster Cooldown' }
            ];
            cdDefs.forEach(c => {
                const val = cooldowns[c.key];
                const secs = Number(val) || 0;
                const txt = secs > 0 ? formatSeconds(secs) : 'Ready';
                cdHtml += '<div class="kv"><span>' + c.label + '</span><span>' + txt + '</span></div>';
            });
            cdHtml += '</div>';
            // Refills
            cdHtml += '<div style="margin-top:12px;">';
            cdHtml += '<div class="kv-list">';
            cdHtml += '<div class="kv"><span>Energy Refill</span><span>' + (refills.energy_refill_used ? 'Used' : 'Available') + '</span></div>';
            cdHtml += '<div class="kv"><span>Nerve Refill</span><span>' + (refills.nerve_refill_used ? 'Used' : 'Available') + '</span></div>';
            cdHtml += '<div class="kv"><span>Token Refill</span><span>' + (refills.token_refill_used ? 'Used' : 'Available') + '</span></div>';
            cdHtml += '<div class="kv"><span>Special Refills</span><span>' + (refills.special_refills_available || 0) + ' left</span></div>';
            cdHtml += '</div>';
            cdHtml += '</div>';
            cdEl.innerHTML = cdHtml;
        }

        // Travel
        const trEl = document.getElementById('activityTravel');
        if (trEl) {
            if (travel && travel.destination) {
                const left = travel.time_left || 0;
                const arrived = left <= 0;
                trEl.innerHTML =
                    '<div class="advice-item ' + (arrived ? 'success' : 'warning') + '">' +
                    '<strong>🧳 Currently Traveling:</strong> ' + escapeHtml(travel.destination) +
                    '<br><span style="font-size:12px;color:#aaa;">' +
                    (arrived ? '✅ Arrived at destination.' : '⏳ ' + formatSeconds(left) + ' until landing.') +
                    '</span></div>';
            } else {
                trEl.innerHTML = '<div class="advice-item success"><strong>✈️ Not Traveling:</strong> You are currently in Torn City and free to act.</div>';
            }
        }

        // Work stats & activity
        const wsEl = document.getElementById('activityWorkStats');
        if (wsEl) {
            let wsHtml = '<div class="data-grid">';
            const wsDefs = [
                { key: 'manual_labor', label: 'Manual Labor' },
                { key: 'intelligence', label: 'Intelligence' },
                { key: 'endurance', label: 'Endurance' }
            ];
            wsDefs.forEach(w => {
                wsHtml += '<div class="data-cell"><div class="label">' + w.label + '</div><div class="value">' + formatNumber(work[w.key] || 0) + '</div></div>';
            });
            wsHtml += '</div>';
            // Activity summary
            const streak = pstats.activestreak || 0;
            const bestStreak = pstats.bestactivestreak || 0;
            const killstreak = pstats.killstreak || 0;
            const contracts = pstats.contractscompleted || 0;
            const missions = pstats.missionscompleted || 0;
            const books = pstats.booksread || 0;
            wsHtml += '<div class="kv-list" style="margin-top:10px;">';
            wsHtml += '<div class="kv"><span>Activity Streak</span><span>' + streak + ' days (Best: ' + bestStreak + ')</span></div>';
            wsHtml += '<div class="kv"><span>Kill Streak</span><span>' + formatNumber(killstreak) + '</span></div>';
            wsHtml += '<div class="kv"><span>Contracts Done</span><span>' + formatNumber(contracts) + '</span></div>';
            wsHtml += '<div class="kv"><span>Missions Done</span><span>' + formatNumber(missions) + '</span></div>';
            wsHtml += '<div class="kv"><span>Books Read</span><span>' + formatNumber(books) + '</span></div>';
            wsHtml += '</div>';
            wsEl.innerHTML = wsHtml;
        }
    }

    // ================= PROPERTY & INCOME =================
    function renderPropertyAndIncome(d) {
        const container = document.getElementById('propertyBreakdown');
        if (!container) return;
        const props = globalPropertiesData || {};
        const ids = Object.keys(props);

        if (ids.length === 0) {
            container.innerHTML = '<div class="advice-item">You do not own any properties.</div>';
            return;
        }

        const TYPE_NAMES = {
            1: 'House', 2: 'Apartment', 3: 'Office', 4: 'Warehouse',
            5: 'Gym', 6: 'Nightclub', 7: 'Bar', 8: 'Restaurant',
            9: 'Shop', 10: 'Garage', 11: 'Strip Club', 12: 'Hotel',
            13: 'Bunker', 14: 'Yacht', 15: 'Island', 16: 'Farm'
        };

        let html = '<div class="data-grid">';
        let totalUpkeep = 0;
        ids.forEach(id => {
            const p = props[id];
            const ptype = TYPE_NAMES[p.property_type] || ('Type ' + p.property_type);
            const upkeep = p.upkeep || 0;
            totalUpkeep += upkeep;
            const status = p.status || 'None';
            const rented = p.rented;
            html += '<div class="data-cell">' +
                '<div class="label">' + escapeHtml(p.property || ptype) + '</div>' +
                '<div class="value" style="font-size:13px;">' + ptype + '</div>' +
                '<div style="font-size:11px;color:#9595a5;margin-top:4px;">' +
                'Status: ' + escapeHtml(status) + ' • Upkeep: $' + formatShortNumber(upkeep) +
                '</div></div>';
        });
        html += '</div>';

        html += '<div class="advice-item ' + (totalUpkeep > 0 ? 'warning' : 'success') + '">';
        html += '<strong>🏠 Property Summary:</strong> You own ' + ids.length + ' property(s) with a combined upkeep of <b>$' + formatShortNumber(totalUpkeep) + '</b> per cycle.';
        if (totalUpkeep > 0) {
            html += '<br><span style="font-size:12px;color:#aaa;">Make sure your income (rent, company, investments) covers this upkeep to avoid losing properties.</span>';
        }
        html += '</div>';

        // Per-property detail
        ids.forEach(id => {
            const p = props[id];
            const ptype = TYPE_NAMES[p.property_type] || ('Type ' + p.property_type);
            let detail = '<div class="advice-item" style="margin-top:8px;">';
            detail += '<strong>' + escapeHtml(p.property || ptype) + '</strong> <span style="font-size:11px;color:#9595a5;">(' + ptype + ')</span><br>';
            detail += '<div class="kv-list" style="margin-top:6px;">';
            detail += '<div class="kv"><span>Market Value</span><span>$' + formatShortNumber(p.marketprice || p.cost || 0) + '</span></div>';
            detail += '<div class="kv"><span>Upkeep</span><span>$' + formatShortNumber(p.upkeep || 0) + '</span></div>';
            detail += '<div class="kv"><span>Staff Cost</span><span>$' + formatShortNumber(p.staff_cost || 0) + '</span></div>';
            detail += '<div class="kv"><span>Happy</span><span>' + formatNumber(p.happy || 0) + '</span></div>';
            if (p.rented) {
                detail += '<div class="kv"><span>Rented To</span><span>' + escapeHtml(p.rented.user_id || 'Unknown') + ' (ID)</span></div>';
                detail += '<div class="kv"><span>Days Left</span><span>' + (p.rented.days_left || 0) + '</span></div>';
            }
            const mods = p.modifications || {};
            const modKeys = Object.keys(mods).filter(k => mods[k]);
            if (modKeys.length) {
                const modNames = { interior: 'Interior', hot_tub: 'Hot Tub', sauna: 'Sauna', pool: 'Pool', open_bar: 'Open Bar', shooting_range: 'Shooting Range', vault: 'Vault', medical_facility: 'Medical Facility', airstrip: 'Airstrip', yacht: 'Yacht' };
                detail += '<div class="kv"><span>Mods</span><span>' + modKeys.map(k => escapeHtml(modNames[k] || k)).join(', ') + '</span></div>';
            }
            detail += '</div></div>';
            html += detail;
        });

        container.innerHTML = html;
    }

    // ================= FACTION OPERATIONS =================
    function renderFactionOps() {
        const dashEl = document.getElementById('factionDashboard');
        const memEl = document.getElementById('factionMembers');
        if (!dashEl) return;

        const f = globalFactionData;
        if (!f || !f.ID) {
            dashEl.innerHTML = '<div class="advice-item">No faction data available (requires faction API access on your key).</div>';
            if (memEl) memEl.innerHTML = '';
            return;
        }

        let html = '<div class="data-grid">';
        html += '<div class="data-cell"><div class="label">Faction</div><div class="value" style="font-size:15px;">' + escapeHtml(f.name || 'Unknown') + '</div></div>';
        html += '<div class="data-cell"><div class="label">Members</div><div class="value">' + Object.keys(f.members || {}).length + ' / ' + formatNumber(f.capacity || 0) + '</div></div>';
        html += '<div class="data-cell"><div class="label">Respect</div><div class="value">' + formatNumber(f.respect || 0) + '</div></div>';
        html += '<div class="data-cell"><div class="label">Age</div><div class="value">' + formatNumber(f.age || 0) + ' days</div></div>';
        html += '<div class="data-cell"><div class="label">Best Chain</div><div class="value">' + formatNumber(f.best_chain || 0) + '</div></div>';
        if (f.rank) {
            html += '<div class="data-cell"><div class="label">Rank</div><div class="value" style="font-size:15px;">' + escapeHtml(f.rank.name || 'Unranked') + '</div></div>';
        }
        html += '</div>';

        // Active wars / raids / territory
        // ranked_wars is an object keyed by war ID, each value has { factions, war: { start, end, target, winner } }
        // A war is active when war.end is 0 (has not finished yet).
        const wars = Object.values(f.ranked_wars || {});
        const activeWars = wars.filter(w => w && w.war && w.war.end === 0);
        if (activeWars.length > 0) {
            html += '<div class="advice-item warning"><strong>⚔️ Active Ranked Wars:</strong> ' + activeWars.length + ' war(s) in progress. Check the War tab for target analysis.</div>';
        } else {
            html += '<div class="advice-item success"><strong>✅ No Active Ranked Wars:</strong> Your faction is not currently in a ranked war.</div>';
        }

        const tw = f.territory_wars || [];
        if (tw.length > 0) {
            html += '<div class="advice-item warning"><strong>🏰 Territory Wars:</strong> ' + tw.length + ' active territory war(s).';
            tw.forEach(t => {
                html += '<br><span style="font-size:12px;color:#aaa;">• ' + escapeHtml(t.territory || 'Territory') + ' — Score: ' + (t.score || 0) + ' / ' + (t.required_score || 0) + '</span>';
            });
            html += '</div>';
        }

        const raids = f.raid_wars || [];
        if (raids.length > 0) {
            html += '<div class="advice-item warning"><strong>💢 Raids:</strong> ' + raids.length + ' active raid(s).';
            raids.forEach(r => {
                html += '<br><span style="font-size:12px;color:#aaa;">• Raiding vs Faction ' + (r.defending_faction || '?') + ' — Score: ' + escapeHtml(r.raider_score || '0') + '</span>';
            });
            html += '</div>';
        }

        const peace = f.peace || {};
        const peaceCount = Object.keys(peace).length;
        if (peaceCount > 0) {
            html += '<div class="advice-item"><strong>🤝 Peace Treaties:</strong> ' + peaceCount + ' active peace treaty(ies).</div>';
        }

        dashEl.innerHTML = html;

        // Members list
        if (memEl) {
            const members = f.members || {};
            const memberIds = Object.keys(members);
            if (memberIds.length === 0) {
                memEl.innerHTML = '<div class="advice-item">No member data available.</div>';
                return;
            }
            let mHtml = '<div style="max-height:300px;overflow-y:auto;">';
            // Sort by last action recency (desc)
            const sorted = memberIds.map(id => ({ id, m: members[id] })).sort((a, b) => {
                const at = a.m.last_action?.timestamp || 0;
                const bt = b.m.last_action?.timestamp || 0;
                return bt - at;
            });
            sorted.forEach(({ id, m }) => {
                const state = m.status?.state || 'Unknown';
                const stateColor = m.status?.color || '#9595a5';
                const lastAction = m.last_action?.description || 'Unknown';
                mHtml += '<div class="member-row">' +
                    '<div><div class="m-name">' + escapeHtml(m.name || ('User ' + id)) + '</div>' +
                    '<div class="m-meta">Lvl ' + (m.level || 0) + ' • ' + escapeHtml(m.position || 'Member') + ' • ' + escapeHtml(lastAction) + '</div></div>' +
                    '<div class="m-meta" style="color:' + stateColor + ';">' + escapeHtml(state) + '</div>' +
                    '</div>';
            });
            mHtml += '</div>';
            mHtml += '<div style="font-size:11px;color:#9595a5;margin-top:6px;">Showing ' + memberIds.length + ' faction members, sorted by last action.</div>';
            memEl.innerHTML = mHtml;
        }
    }

    // ================= MISSIONS =================
    function renderMissions() {
        const container = document.getElementById('missionsTracker');
        if (!container) return;
        const missions = globalMissionsData || [];

        if (!missions.length) {
            container.innerHTML = '<div class="advice-item success"><strong>✅ No Active Missions:</strong> You have no missions to track right now.</div>';
            return;
        }

        const STATUS_STYLE = {
            notAccepted: { color: '#9595a5', label: 'Available' },
            accepted: { color: '#ff9900', label: 'In Progress' },
            failed: { color: '#f44336', label: 'Failed' },
            completed: { color: '#4caf50', label: 'Completed' }
        };

        let html = '<div class="data-grid">';
        let activeCount = 0;
        let completedCount = 0;
        missions.forEach(m => {
            const st = STATUS_STYLE[m.status] || { color: '#9595a5', label: m.status || 'Unknown' };
            if (m.status === 'accepted') activeCount++;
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
            html += '<br><span style="font-size:12px;color:#aaa;">Complete your active missions to earn mission credits and rewards.</span>';
        }
        html += '</div>';

        // Detailed list
        html += '<div style="margin-top:10px;">';
        missions.forEach(m => {
            const st = STATUS_STYLE[m.status] || { color: '#9595a5', label: m.status || 'Unknown' };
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
        const completed = d.education_completed || [];
        const perks = (d.education_perks || []).join(' ').toLowerCase();
        const container = document.getElementById('educationAdvice');
        if (!container) return;

        // Accurate course IDs in Torn (education_completed is an array of course IDs):
        // 51:  Bachelor of Sports Science (+1% gym gains in all stats)
        // 87:  Bachelor of Military Arts and Science (+100% weapon exp gain rate)
        // 127: Intravenous Therapy (withdraw & deliver blood bags) — NOT 42 (Biology = steroids/pharmacy)
        // 77:  Bachelor of Self Defense (passive stats / combat defense)
        const hasCourse = (id) => Array.isArray(completed) && completed.includes(id);
        const checks = [
            { name: 'Sports Science (Bachelor — +1% Gym Gains)', pass: hasCourse(51) },
            { name: 'Combat Training (Bachelor of Military Arts — 2x Weapon Exp)', pass: hasCourse(87) },
            { name: 'Biology (Intravenous Therapy — Blood Bag Extraction)', pass: hasCourse(127) },
            { name: 'Self Defense (Bachelor of Self Defense — Passive Combat)', pass: hasCourse(77) }
        ];

        container.innerHTML = checks.map(c => `
            <div class="advice-item ${c.pass ? 'success' : 'warning'}">
                <strong>${c.pass ? '✅' : '⚠️'} ${c.name}:</strong> ${c.pass ? 'Completed!' : 'Missing key war/gym perks — prioritize these courses.'}
            </div>
        `).join('');
    }

    function auditBoosterAndSeRoi(d) {
        const container = document.getElementById('boosterRoiContainer');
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

        // Compute runtime price, boosted energy (+50% faction perk), and cost per energy point
        const calculatedCans = canConfigs.map(c => {
            const price = getItemPrice(c.id, c.defaultPrice);
            const boostedE = c.baseE * 1.5; // +50% Voracity perk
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
                <tr style="border-bottom:1px solid #282834; font-size:12px; background:${index === 0 ? 'rgba(76, 175, 80, 0.08)' : 'transparent'};">
                    <td style="padding:8px 6px; font-weight:bold; color:#fff;">
                        ${c.name} ${rankBadge}
                    </td>
                    <td style="padding:8px 6px; text-align:center; color:#bbb;">${c.baseE}e <span style="color:var(--accent-green); font-weight:bold;">(${c.boostedE}e)</span></td>
                    <td style="padding:8px 6px; text-align:right; color:#ccc;">$${(c.price / 1e6).toFixed(2)}M</td>
                    <td style="padding:8px 6px; text-align:right; font-weight:bold; color:${c.costPerE <= 60000 ? 'var(--accent-green)' : (c.costPerE <= 75000 ? 'var(--accent-blue)' : 'var(--accent-orange)')};">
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
                <div class="advice-item success" style="border-left-color:var(--accent-green); background:rgba(76, 175, 80, 0.08); padding:12px; border-radius:6px; margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <strong style="color:var(--accent-green); font-size:14px;">🚀 PRIME HAPPY JUMP TERRITORY (Under 800k Soft Cap)</strong>
                        <span class="badge" style="background:var(--accent-green); color:#000; font-size:10px;">Highest Stat: ${formatShortNumber(highestStat)} / 800K</span>
                    </div>
                    <div style="font-size:12px; margin-top:6px; line-height:1.6; color:#ddd;">
                        Your highest stat is <strong>${formatShortNumber(highestStat)}</strong>. In Torn, gym gains scale exponentially with <strong>Happy</strong> below 400k–800k stats.<br>
                        • <strong>Cost per Happy Jump:</strong> ~$27.0M (4x Xanax + 5x EDVDs + 1x Ecstasy + 150e Refill).<br>
                        • <strong>Expected Yield per Jump:</strong> <strong>+${formatNumber(avgGainPerEdvdJump)} stats</strong>.<br>
                        • <strong>Cost per Stat Point:</strong> <strong>~$${costPerStatGainedHJ} / stat</strong> (⚡ Over 10x cheaper than buying Stat Enhancers!).<br>
                        • <strong>Recommended Path to 400K Milestone:</strong> ~<strong>${jumpsTo400k} Happy Jumps</strong> (~$${(costTo400k / 1e6).toFixed(1)}M total investment).<br>
                        • <strong>Budget Alternative (Choco Jump):</strong> If you cannot afford EDVDs, use <strong>48x Big Box of Chocolate</strong> with 1x Ecstasy (~$6.5M/jump, yields ~15k–25k stats).
                    </div>
                </div>
            `;
        } else {
            happyJumpStatusHtml = `
                <div class="advice-item" style="border-left-color:var(--accent-blue); background:rgba(33, 150, 243, 0.08); padding:12px; border-radius:6px; margin-bottom:14px;">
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
        const seGain = Math.max(1, highestStat * 0.01);
        const seCostPoint = (seCost / seGain).toFixed(2);
        if (highestStat >= 1.5e9) {
            seDiagnosis = `
                <div class="advice-item success">
                    <strong>🎉 1.5B Threshold Achieved for ${dominantName}!</strong><br>
                    Your ${dominantName} is <strong>${formatShortNumber(highestStat)}</strong>. Using a <strong>${seName} (+1%)</strong> now yields <strong>+${formatShortNumber(currentSeGain)} stats</strong> for ~$460M (<strong>~$${currentSeCostPerStat} / stat</strong>).<br>
                    👉 <strong>SEs are officially more cost-efficient than Cans and FHCs for your account.</strong> Start buying ${seName}s for your booster cooldown!
                </div>
            `;
        } else {
            const gap = 1.5e9 - highestStat;
            seDiagnosis = `
                <div class="advice-item warning">
                    <strong>⏳ Hold on Stat Enhancers (SEs) until 1.5B ${dominantName} (Gap: ${formatShortNumber(gap)}):</strong><br>
                    • <strong>Current SE Efficiency:</strong> 1 ${seName} gives <strong>+${formatShortNumber(currentSeGain)} stats</strong> @ ~$460M (<strong>$${currentSeCostPerStat} / stat point</strong>).<br>
                    • <strong>At 1.5B Milestone:</strong> 1 ${seName} will yield <strong>+15,000,000 stats</strong> (<strong>$${targetSeCostPerStat} / stat point</strong>).<br>
                    • <strong>Why Cans/FHCs Win Right Now:</strong> In a Specialist/George's gym with max perks, spending $460M on <strong>20e/25e Cans</strong> gives ~5,000–6,000 Energy, generating <strong>~12M–15M stats</strong>. Buying SEs right now wastes money compared to training energy boosters.
                </div>
            `;
        }

        container.innerHTML = `
            ${happyJumpStatusHtml}

            ${seDiagnosis}

            <!-- Lifetime Training Economy Comparison Matrix -->
            <div style="margin-top:14px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px; overflow-x:auto;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:8px;">
                    💰 Lifetime Torn Training Economy Matrix: Cost Per Stat Point ($/Gain)
                </div>
                <table style="width:100%; border-collapse:collapse; text-align:left; font-size:12px;">
                    <thead>
                        <tr style="border-bottom:2px solid #3e3e4e; color:#9595a5; font-size:11px; text-transform:uppercase;">
                            <th style="padding:6px;">Training Method</th>
                            <th style="padding:6px;">Target Stat Range</th>
                            <th style="padding:6px; text-align:right;">Avg Cost / Method</th>
                            <th style="padding:6px; text-align:right;">Gain per Method</th>
                            <th style="padding:6px; text-align:right;">Cost / Stat Point</th>
                            <th style="padding:6px;">Verdict for Your Account</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr style="border-bottom:1px solid #282834; background:${highestStat < 800000 ? 'rgba(76, 175, 80, 0.1)' : 'transparent'};">
                            <td style="padding:8px 6px; font-weight:bold; color:var(--accent-green);">Erotic DVD Happy Jump</td>
                            <td style="padding:8px 6px;">0 to 400k (Max 800k)</td>
                            <td style="padding:8px 6px; text-align:right;">~$27.0M</td>
                            <td style="padding:8px 6px; text-align:right;">+40,000 to +80,000</td>
                            <td style="padding:8px 6px; text-align:right; font-weight:bold; color:var(--accent-green);">$350 – $650 / stat</td>
                            <td style="padding:8px 6px; font-size:11px;">${highestStat < 800000 ? '<span class="badge" style="background:var(--accent-green); color:#000;">RECOMMENDED NOW</span>' : '<span style="color:#888;">Outgrown (&gt;800k)</span>'}</td>
                        </tr>
                        <tr style="border-bottom:1px solid #282834; background:${highestStat >= 800000 && highestStat < 1.5e9 ? 'rgba(33, 150, 243, 0.1)' : 'transparent'};">
                            <td style="padding:8px 6px; font-weight:bold; color:var(--accent-blue);">3x Xanax + 20e/25e Cans</td>
                            <td style="padding:8px 6px;">800k to 1.50 Billion</td>
                            <td style="padding:8px 6px; text-align:right;">~$2.7M – $3.5M / can</td>
                            <td style="padding:8px 6px; text-align:right;">+600 to +2,500 / can</td>
                            <td style="padding:8px 6px; text-align:right; font-weight:bold; color:var(--accent-blue);">$1,400 – $2,500 / stat</td>
                            <td style="padding:8px 6px; font-size:11px;">${highestStat >= 800000 && highestStat < 1.5e9 ? '<span class="badge" style="background:var(--accent-blue); color:#fff;">RECOMMENDED NOW</span>' : (highestStat < 800000 ? '<span style="color:#888;">Save for post-800k</span>' : '<span style="color:#888;">Surpassed by SEs</span>')}</td>
                        </tr>
                        <tr style="border-bottom:1px solid #282834; background:${highestStat >= 1.5e9 ? 'rgba(255, 153, 0, 0.1)' : 'transparent'};">
                            <td style="padding:8px 6px; font-weight:bold; color:var(--accent-orange);">${seName} (+1% SE)</td>
                            <td style="padding:8px 6px;">1.50 Billion to Infinity</td>
                            <td style="padding:8px 6px; text-align:right;">~$460.0M</td>
                            <td style="padding:8px 6px; text-align:right;">+15M+ stats / use</td>
                            <td style="padding:8px 6px; text-align:right; font-weight:bold; color:var(--accent-orange);">$30.67 / stat</td>
                            <td style="padding:8px 6px; font-size:11px;">${highestStat >= 1.5e9 ? '<span class="badge" style="background:var(--accent-orange); color:#000;">RECOMMENDED NOW</span>' : `<span style="color:var(--accent-red);">Wait (Current: $${currentSeCostPerStat}/stat)</span>`}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div style="margin-top:14px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px; overflow-x:auto;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:6px; display:flex; justify-content:space-between;">
                    <span>📊 Energy Cans & FHC Price-to-Energy (ROI) Index</span>
                    <span style="font-size:11px; color:#888;">*Assumes +50% Faction Energy Drink Perk (Voracity / Excursion)</span>
                </div>
                <table style="width:100%; border-collapse:collapse; text-align:left;">
                    <thead>
                        <tr style="border-bottom:2px solid #3e3e4e; color:#9595a5; font-size:11px; text-transform:uppercase;">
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
                        <tr style="border-top:2px solid #3e3e4e; background:rgba(33, 150, 243, 0.08); font-size:12px;">
                            <td style="padding:8px 6px; font-weight:bold; color:var(--accent-blue);">Feathery Hotel Coupon (FHC)</td>
                            <td style="padding:8px 6px; text-align:center; color:#fff;">150e <span style="font-size:10px; color:#aaa;">(Fixed)</span></td>
                            <td style="padding:8px 6px; text-align:right; color:#ccc;">$${(fhcPrice / 1e6).toFixed(2)}M</td>
                            <td style="padding:8px 6px; text-align:right; font-weight:bold; color:var(--accent-orange);">$${fhcCostPerE.toLocaleString('en-US')}/e</td>
                            <td style="padding:8px 6px; text-align:center; color:#ddd;">600e / day <span style="font-size:10px; color:#aaa;">(4 FHCs @ 6h CD)</span></td>
                            <td style="padding:8px 6px; color:#90caf9; font-size:11px;">Fast burst energy, but worse $/e than 5e–25e cans.</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div class="grid" style="margin-top:12px; gap:10px;">
                <div style="background:#181820; border:1px solid #2a2a34; padding:12px; border-radius:6px; font-size:12px;">
                    <strong style="color:var(--accent-green);">💡 #1 Best Value Can (${calculatedCans[0].name}):</strong><br>
                    Currently lowest price per energy point at <strong>$${calculatedCans[0].costPerE.toLocaleString('en-US')}/e</strong> ($${(calculatedCans[0].price / 1e6).toFixed(2)}M / can). Top pick for budget training!
                </div>
                <div style="background:#181820; border:1px solid #2a2a34; padding:12px; border-radius:6px; font-size:12px;">
                    <strong style="color:var(--accent-blue);">⚖️ High-Density Sweet Spot (20e–25e):</strong><br>
                    Use <strong>Munster (20e)</strong> or <strong>Red Cow (25e)</strong> for higher daily energy volume without paying the extreme 30e premium.
                </div>
                <div style="background:#181820; border:1px solid #2a2a34; padding:12px; border-radius:6px; font-size:12px;">
                    <strong style="color:var(--accent-orange);">🔥 30e Can Premium (Taurine Elite / X-MASS):</strong><br>
                    Yields up to 540e daily on 24h CD, but costs <strong>$${calculatedCans.find(c => c.baseE === 30)?.costPerE.toLocaleString('en-US') || '80,000'}+ / e</strong>. Best reserved for <strong>Gym Books (+20%)</strong> or SE rush sprints.
                </div>
            </div>
        `;
    }

    // Active War Scanner & Optimal FF / Respect Target Finder (100% Official TDup BSP Server)
    async function scanActiveWarRoster() {
        const key = document.getElementById('apiKeyInput').value.trim();
        const statusEl = document.getElementById('warScanStatus');
        const container = document.getElementById('warRosterContainer');

        if (!key) {
            statusEl.innerHTML = '<span style="color:var(--accent-red);">Please enter your Torn API key above first.</span>';
            return;
        }

        statusEl.innerHTML = '🔍 Detecting active Ranked War from your faction logs...';
        container.innerHTML = '';

        try {
            // 1. Fetch user faction and active ranked wars
            const fUrl = `https://api.torn.com/faction/?selections=basic,rankedwars&key=${key}`;
            const fData = await fetchWithFallback(fUrl);

            if (fData.error) {
                statusEl.innerHTML = `<span style="color:var(--accent-red);">Faction Error: ${fData.error.error}</span>`;
                return;
            }

            const myFactionId = fData.ID;
            const myFactionName = fData.name || 'Your Faction';
            const rankedWars = fData.rankedwars || {};
            const warEntries = Object.entries(rankedWars);

            // Find ongoing or most recent war
            let activeWar = null;
            let activeWarId = null;

            for (const [wId, warObj] of warEntries) {
                const war = warObj.war || {};
                if (war.end === 0 || war.winner === 0) {
                    activeWar = warObj;
                    activeWarId = wId;
                    break;
                }
            }

            if (!activeWar && warEntries.length > 0) {
                const [lastId, lastObj] = warEntries[warEntries.length - 1];
                activeWar = lastObj;
                activeWarId = lastId;
            }

            if (!activeWar) {
                statusEl.innerHTML = `<div class="alert-banner alert-info">ℹ️ <div><strong>No Ranked War Found:</strong> Your faction (<strong>${myFactionName}</strong>) does not have an active or recent Ranked War logged in the API.</div></div>`;
                return;
            }

            const factionsObj = activeWar.factions || {};
            const factionIds = Object.keys(factionsObj);
            const enemyFactionId = factionIds.find(id => id != myFactionId) || factionIds[0];
            const enemyFactionName = factionsObj[enemyFactionId]?.name || `Enemy Faction [${enemyFactionId}]`;

            statusEl.innerHTML = `⚔️ Identified War against <strong>${escapeHtml(enemyFactionName)}</strong> (ID: ${enemyFactionId}). Fetching enemy roster...`;

            // 2. Fetch Enemy Faction Roster
            const enemyFactionUrl = `https://api.torn.com/faction/${enemyFactionId}?selections=basic&key=${key}`;
            const enemyFactionData = await fetchWithFallback(enemyFactionUrl);

            if (enemyFactionData.error) {
                statusEl.innerHTML = `<span style="color:var(--accent-red);">Could not load enemy roster: ${enemyFactionData.error.error}</span>`;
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
            if (globalPlayerData) {
                const myBs = globalPlayerData.strength !== undefined ? globalPlayerData : (globalPlayerData.battlestats || {});
                const calcTotal = (myBs.strength || 0) + (myBs.defense || 0) + (myBs.speed || 0) + (myBs.dexterity || 0);
                if (calcTotal > 0) myTotal = calcTotal;
            }

            if (!myTotal || myTotal === 0) {
                statusEl.innerHTML = `<span style="color:var(--accent-red);">Please click <strong>"Analyze Combat Profile"</strong> first so your battle stats can be loaded for Fair Fight calculations.</span>`;
                return;
            }

            const allMembers = [...memberList].sort((a, b) => b.level - a.level);
            statusEl.innerHTML = `Fetching live official BSP predictions directly from TDup's server for <strong>all ${allMembers.length} targets</strong> in <strong>${escapeHtml(enemyFactionName)}</strong>...`;

            let analyzedTargets = [];
            const batchSize = 3;

            for (let i = 0; i < allMembers.length; i += batchSize) {
                const batch = allMembers.slice(i, i + batchSize);
                statusEl.innerHTML = `Querying TDup BSP Server: <strong>${Math.min(i + batchSize, allMembers.length)} / ${allMembers.length}</strong> targets in <strong>${escapeHtml(enemyFactionName)}</strong>...`;

                const batchPromises = batch.map(async (m) => {
                    try {
                        let estStats = 0;

                        // Query TDup lol-manager API directly
                        const bspData = await requestBspFromExtension(key, m.id);
                        let parsedBsp = bspData;
                        if (typeof bspData === 'string') {
                            try { parsedBsp = JSON.parse(bspData); } catch (e) {}
                        }

                        if (parsedBsp && (parsedBsp.TBS || parsedBsp.TBS_Raw || parsedBsp.EstimatedStats)) {
                            estStats = Math.round(parsedBsp.TBS || parsedBsp.TBS_Raw || parsedBsp.EstimatedStats);
                        }

                        if (estStats > 0) {
                            const statRatio = estStats / Math.max(1, myTotal);

                            // Official Fair Fight formula
                            let ff = 1.0;
                            if (statRatio > 0) {
                                ff = 1 + (8 / 3) * Math.sqrt(Math.max(0.01, statRatio));
                                ff = Math.min(3.0, Math.max(1.0, ff));
                            }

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
                    } catch (e) {}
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

            statusEl.innerHTML = `
                <div style="color:var(--accent-green); margin-bottom:8px;">
                    ✅ <strong>Live Official BSP Scan:</strong> Showing <strong>${bestTargets.length} Optimal Fair Fight (FF) Respect Targets</strong> in <strong>${escapeHtml(enemyFactionName)}</strong> directly from TDup's official server:
                </div>
            `;

            let tableRows = bestTargets.map(t => {
                const statusDot = t.state === 'Hospital' 
                    ? '<span style="color:var(--accent-orange);">🏥 Hospital</span>' 
                    : (t.state === 'Okay' ? '<span style="color:var(--accent-green);">🟢 Okay</span>' : `<span style="color:var(--accent-blue);">${t.state}</span>`);

                return `
                    <tr style="border-bottom: 1px solid #282834; font-size:12px;">
                        <td style="padding:10px 8px;">
                            <strong>${escapeHtml(t.name)}</strong> <span style="font-size:11px; color:#888;">[${t.id}]</span>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">Lvl ${t.level}</td>
                        <td style="padding:10px 8px; text-align:center;">${statusDot}</td>
                        <td style="padding:10px 8px; text-align:right;">
                            <div style="font-weight:bold; color:var(--accent-orange); font-size:13px;">~${formatShortNumber(t.estStats)}</div>
                            <div style="font-size:10px; color:#777;">Range: ${formatShortNumber(t.bspMin)}–${formatShortNumber(t.bspMax)}</div>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">
                            <span class="badge" style="background:#222; border:1px solid #ff9900; color:#ff9900; font-size:10px;">⚡ Live BSP API</span>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">
                            <b style="color:var(--accent-orange); font-size:15px;">${t.ff}x</b>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">
                            <span class="badge" style="${t.badgeColor}; font-size:10px; padding:3px 8px;">${t.tier}</span>
                        </td>
                        <td style="padding:10px 8px; text-align:center;">
                            <button class="twa-strategy-btn" data-enemy-id="${t.id}" style="background:#222; border:1px solid #555; color:#fff; padding:4px 10px; border-radius:4px; font-size:11px; cursor:pointer;">
                                Strategy
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');

            container.innerHTML = `
                <table style="width:100%; border-collapse:collapse; margin-top:8px;">
                    <thead>
                        <tr style="border-bottom:2px solid #3e3e4e; color:#9595a5; font-size:11px; text-transform:uppercase;">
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

        } catch (e) {
            statusEl.innerHTML = `<span style="color:var(--accent-red);">Failed to scan active war roster: ${e.message || e}</span>`;
        }
    }

    async function scoutEnemy() {
        const key = document.getElementById('apiKeyInput').value.trim();
        const enemyId = document.getElementById('enemyIdInput').value.trim();
        const out = document.getElementById('enemyScoutResult');
        if (!key || !enemyId) {
            out.innerHTML = '<span style="color:var(--accent-red);">Enter both your Torn API key and an Enemy Torn ID.</span>';
            return;
        }

        out.innerHTML = 'Scouting target profile & computing BSP prediction model...';
        try {
            // Trigger direct query to TDup's lol-manager server via Tampermonkey GM_xmlhttpRequest if bridge is present
            if (isBspBridgeActive) {
                window.postMessage({
                    type: 'FETCH_BSP_FOR_TARGET',
                    apiKey: key,
                    targetId: enemyId
                }, '*');
                // Give bridge 400ms to fetch
                await new Promise(r => setTimeout(r, 400));
            }

            const tornUrl = `https://api.torn.com/user/${enemyId}?selections=profile,personalstats&key=${key}`;
            const data = await fetchWithFallback(tornUrl);

            if (data.error) {
                out.innerHTML = `<span style="color:var(--accent-red);">Error: ${data.error.error}</span>`;
                return;
            }

            const pstats = data.personalstats || {};
            const rev = data.revivable === 1 
                ? '<b style="color:var(--accent-green);">YES (Can Revive to attack)</b>' 
                : '<b style="color:var(--accent-red);">NO (Revives Off)</b>';
            const statusColor = data.status?.color === 'green' ? 'var(--accent-green)' : (data.status?.color === 'red' ? 'var(--accent-red)' : 'var(--accent-orange)');
            
            // Intelligence extraction
            const enemyLvl = data.level || 1;
            const enemyHp = data.life?.maximum || (enemyLvl * 50 + 100);
            const xanTaken = pstats.xantaken || 0;
            const refTaken = pstats.refills || 0;
            const eDrinks = pstats.energydrinkused || 0;
            const seUsed = pstats.statenhancersused || 0;
            const defendsWon = pstats.defendswon || 0;
            const defendsLost = pstats.defendslost || 0;
            const defRate = (defendsWon + defendsLost) > 0 ? ((defendsWon / (defendsWon + defendsLost)) * 100).toFixed(1) : 0;
            const attacksStealthed = pstats.attacksstealthed || 0;
            const totalAttacksWon = pstats.attackswon || 1;
            const stealthRatio = (attacksStealthed / totalAttacksWon);
            const ageDays = Math.max(1, data.age || 1);
            const networth = pstats.networth || 0;
            const userActivity = pstats.useractivity || 0;
            const rankTitle = (data.rank || '').toLowerCase();

            // Fetch exact Battle Stats live from TDup's lol-manager server via Tampermonkey extension bridge:
            let bspEstimatedStats = 0;
            let bspSourceTag = 'TDup BSP Extension';
            let bspSubEnd = '';

            try {
                const extData = await requestBspFromExtension(key, enemyId);
                let parsed = extData;
                if (typeof extData === 'string') {
                    try { parsed = JSON.parse(extData); } catch (e) {}
                }

                if (parsed && (parsed.TBS || parsed.TBS_Raw || parsed.EstimatedStats || parsed.Result)) {
                    const rawTbs = parsed.TBS || parsed.TBS_Raw || parsed.EstimatedStats;
                    if (rawTbs && rawTbs > 0) {
                        bspEstimatedStats = Math.round(rawTbs);
                        bspSourceTag = '⚡ Live TDup BSP Extension (Exact)';
                        if (parsed.SubscriptionEnd) {
                            bspSubEnd = `<div style="font-size:10px; color:var(--accent-green); margin-top:2px;">★ Verified BSP Subscription (Active until ${parsed.SubscriptionEnd.split('T')[0]})</div>`;
                        }
                    }
                }
            } catch (bridgeErr) {
                console.error('BSP fetch failed:', bridgeErr);
            }

            if (!bspEstimatedStats || bspEstimatedStats === 0) {
                out.innerHTML = `
                    <div style="background:#15151a; padding:14px; border-radius:6px; border:1px solid #333; margin-top:10px;">
                        <div style="font-size:16px; font-weight:bold; color:#fff; display:flex; justify-content:space-between; align-items:center;">
                            <span>${escapeHtml(data.name)} [${data.player_id}] — Lvl ${data.level}</span>
                            <span style="font-size:12px; color:#aaa;">Rank: ${data.rank || 'Unknown'}</span>
                        </div>
                        <div style="margin-top:6px; font-size:12px; color:#ccc;">
                            Faction: <b style="color:var(--accent-orange);">${data.faction?.faction_name || 'None'}</b> [${data.faction?.position || 'Member'}] | 
                            Company: <b>${data.job?.company_name || 'None'}</b> [${data.job?.position || 'None'}] | 
                            Last Action: <b>${data.last_action?.relative || 'Unknown'}</b>
                        </div>
                        <div style="margin-top:12px; padding:12px; border-radius:6px; background:rgba(255, 75, 75, 0.1); border:1px solid var(--accent-red); color:var(--accent-red); font-size:13px;">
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
                <div style="margin-top:12px; background:#1b1d24; border:1px solid #3c3c4c; border-radius:6px; padding:12px;">
                    <div style="font-weight:bold; color:var(--accent-orange); font-size:13px; display:flex; justify-content:space-between; align-items:center;">
                        <span>🤖 BSP (Battle Stats Predictor) Model</span>
                        <span class="badge" style="background:#ff9900; color:#000; font-size:10px;">${bspSourceTag}</span>
                    </div>
                    <div style="font-size:12px; color:#bbb; margin-top:6px;">
                        Analyzed <strong>${formatNumber(xanTaken)} Xanax</strong>, <strong>${formatNumber(refTaken)} Refills</strong>, <strong>Level ${enemyLvl}</strong>, and <strong>${formatNumber(ageDays)} days</strong> of account progression:
                    </div>
                    <div style="margin:10px 0; background:#141419; padding:10px 14px; border-radius:6px; display:flex; justify-content:space-between; align-items:center;">
                        <div>
                            <div style="font-size:11px; color:#888;">PREDICTED TOTAL BATTLE STATS (TBS)</div>
                            <div style="font-size:20px; font-weight:bold; color:var(--accent-orange);">~${formatShortNumber(bspEstimatedStats)}</div>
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

                if (pstats.piercingammoused > 1000 || pstats.incendiaryammoused > 1000) {
                    strategyItems.push(`<strong>Special Ammo User:</strong> Enemy has fired ${formatNumber(pstats.specialammoused)} special rounds. Wear full 5/5 Armor and throw a <strong>Smoke Grenade (-67% Enemy Speed)</strong>.`);
                }

                strategyItems.push(`<strong>Target Max Life:</strong> ~${formatNumber(enemyHp)} HP.`);
            }

            // Status check
            let stateAdvice = '';
            if (data.status?.state === 'Hospital') {
                stateAdvice = `<div style="margin-top:6px; color:var(--accent-orange);">🏥 <strong>Target is in Hospital:</strong> ${data.status.details} ${data.revivable === 1 ? '— You can have a faction reviver revive them for an immediate chain hit!' : '— Revives are OFF. Wait for them to exit.'}</div>`;
            } else if (data.status?.state === 'Okay') {
                stateAdvice = `<div style="margin-top:6px; color:var(--accent-green);">🟢 <strong>Target is ACTIVE & OKAY:</strong> Vulnerable to attack right now.</div>`;
            } else {
                stateAdvice = `<div style="margin-top:6px; color:var(--accent-blue);">✈️ <strong>Target Status:</strong> ${data.status?.description}</div>`;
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
                    const pageUrl = `https://api.torn.com/user/?selections=attacksfull&to=${toTimestamp}&key=${key}`;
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
                    if (isMeAttacker) {
                        if (atk.result === 'Attacked' || atk.result === 'Mugged' || atk.result === 'Hospitalized') winsAgainstThem++;
                        else if (atk.result === 'Lost') lossesAgainstThem++;
                    } else {
                        if (atk.result === 'Lost') defendedAgainstThem++; // They attacked you and lost!
                        else defendsLostToThem++; // They attacked you and won
                    }
                });

                // Derived battle log intelligence
                let historyVerdict = '';
                if (winsAgainstThem > 0 && lossesAgainstThem === 0) {
                    historyVerdict = `🟢 <strong>Proven Matchup Record:</strong> You have beaten ${escapeHtml(data.name)} in <strong>${winsAgainstThem}/${winsAgainstThem}</strong> past attacks! Highly safe repeat target.`;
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
                        ? '<span class="badge" style="background:#ff9900; color:#000; font-size:9px;">OFFENSE</span>' 
                        : '<span class="badge" style="background:#2196f3; color:#fff; font-size:9px;">DEFEND</span>';
                    
                    let resultBadge = '';
                    if (atk.result === 'Attacked' || atk.result === 'Hospitalized' || atk.result === 'Mugged') {
                        resultBadge = isMeAttacker ? '<b style="color:var(--accent-green);">WON</b>' : '<b style="color:var(--accent-red);">LOST</b>';
                    } else if (atk.result === 'Lost') {
                        resultBadge = isMeAttacker ? '<b style="color:var(--accent-red);">LOST</b>' : '<b style="color:var(--accent-green);">DEFENDED</b>';
                    } else {
                        resultBadge = `<b style="color:#aaa;">${atk.result || 'Stalemate'}</b>`;
                    }

                    const ffVal = atk.modifiers?.fair_fight ? `${atk.modifiers.fair_fight}x FF` : (atk.respect ? `${atk.respect} Resp` : '');

                    return `
                        <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 0; border-bottom:1px solid #222; font-size:11px;">
                            <div>
                                ${roleBadge} <span style="color:#ccc; margin-left:4px;">${dateStr}</span> — ${resultBadge} (${atk.result || 'Fight'})
                            </div>
                            <div style="color:var(--accent-orange); font-weight:bold;">
                                ${ffVal}
                            </div>
                        </div>
                    `;
                }).join('');

                logHistoryHtml = `
                    <div style="margin-top:12px; background:#121216; border:1px solid #383848; border-left:4px solid var(--accent-orange); border-radius:6px; padding:12px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                            <span style="font-weight:bold; color:var(--accent-orange); font-size:13px;">📜 Past Combat Log History (${targetFights.length} Fights Found)</span>
                            <span class="badge" style="background:#ff9900; color:#000; font-size:10px;">Exact Combat Proof</span>
                        </div>
                        <div style="font-size:12px; color:#ddd; line-height:1.5;">
                            ${historyVerdict}
                        </div>
                        <div style="font-size:11px; color:#9595a5; margin:6px 0 8px 0;">
                            Offensive Record: <strong>${winsAgainstThem}W - ${lossesAgainstThem}L</strong> | Defensive Record: <strong>${defendedAgainstThem} Defended - ${defendsLostToThem} Lost</strong>
                        </div>
                        <div style="margin-top:6px; background:#18181f; padding:8px; border-radius:4px; max-height:180px; overflow-y:auto;">
                            <div style="font-size:10px; text-transform:uppercase; color:#888; margin-bottom:4px; font-weight:bold;">Recent Direct Engagements (Up to 10):</div>
                            ${fightRows}
                        </div>
                    </div>
                `;
            } else {
                logHistoryHtml = `
                    <div style="margin-top:12px; background:#141419; border:1px solid #282834; border-radius:6px; padding:10px; font-size:11px; color:#888;">
                        ℹ️ No direct fights against <strong>${escapeHtml(data.name)}</strong> found in your attack archives. Tactical suggestions are calculated using their live profile and official BSP predictor.
                    </div>
                `;
            }

            // Combine historical intelligence into strategyItems
            if (logStrategyBonus.length > 0) {
                strategyItems = [...logStrategyBonus, ...strategyItems];
            }

            out.innerHTML = `
                <div style="background:#15151a; padding:14px; border-radius:6px; border:1px solid #333; margin-top:10px;">
                    <div style="font-size:16px; font-weight:bold; color:#fff; display:flex; justify-content:space-between; align-items:center;">
                        <span>${escapeHtml(data.name)} [${data.player_id}] — Lvl ${data.level}</span>
                        <span style="font-size:12px; color:#aaa;">Rank: ${data.rank || 'Unknown'}</span>
                    </div>
                    <div style="margin-top:6px; font-size:12px; color:#ccc;">
                        Faction: <b style="color:var(--accent-orange);">${data.faction?.faction_name || 'None'}</b> [${data.faction?.position || 'Member'}] | 
                        Company: <b>${data.job?.company_name || 'None'}</b> [${data.job?.position || 'None'}] | 
                        Last Action: <b>${data.last_action?.relative || 'Unknown'}</b>
                    </div>
                    <div style="margin-top:6px; font-size:12px;">
                        Status: <b style="color:${statusColor};">${data.status?.description || 'Unknown'}</b> | Revivable: ${rev}
                    </div>
                    ${stateAdvice}

                    ${spyHtml}

                    ${logHistoryHtml}

                    <div style="margin-top:12px; border-top:1px solid #2a2a35; padding-top:10px;">
                        <div style="font-weight:bold; color:var(--accent-orange); font-size:13px; margin-bottom:8px;">⚔️ Tactical Combat Strategy to Defeat ${escapeHtml(data.name)}:</div>
                        ${strategyItems.map(item => `<div class="advice-item" style="margin-bottom:8px;">${item}</div>`).join('')}
                    </div>
                </div>
            `;
        } catch (e) {
            out.innerHTML = `<span style="color:var(--accent-red);">Failed to scout enemy target: ${e.message || e}</span>`;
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
        navigator.clipboard.writeText(text).then(() => {
            alert('War Card copied! Paste it straight into Discord.');
        });
    }

    function auditVeteranPrep(d, attacksObj, pastMonthXan, selectedGoal) {
        const container = document.getElementById('veteranPrepAdvice');
        const pstats = d.personalstats || {};
        const revivable = d.revivable;
        const currentXan = pstats.xantaken || 0;
        const age = Math.max(1, d.age || 1);
        const lifetimePace = (currentXan / age).toFixed(2);
        const company = d.job || {};
        const compType = company.company_type;
        const compName = company.company_name || 'Unemployed';
        const goal = selectedGoal || (document.getElementById('goalSelector')?.value || 'baldr_dex');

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
            <div style="margin-top:14px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:8px;">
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
            compSTier = `<strong>10* Gents Strip Club:</strong> Dancer's Flair +25% passive Dexterity, Pilates +10% Dex gym gains, No Touching 25% melee dodge • <strong>10* Ladies Strip Club:</strong> Hench +25% passive Defense, Boxercise +10% Def gym gains.`;
            compATier = `<strong>10* Fitness Center:</strong> Training Regime +3% gym gains, Healthy Mind -30 min education time • <strong>10* Music Store:</strong> The Score +15% passive battle stats, Well Tuned +30% gym experience.`;
            compBTier = `<strong>10* Sweet Shop / Candle Shop:</strong> Daily energy/cans and nerve for training volume.`;
        } else if (goal.includes('def')) {
            compFocusLabel = 'Defense Tank Focus';
            compSTier = `<strong>10* Ladies Strip Club:</strong> Hench +25% passive Defense, Boxercise +10% Def gym gains, Hardbody 30% incoming melee damage reduction. (The undisputed meta company for Defense tanks).`;
            compATier = `<strong>10* Fitness Center:</strong> Training Regime +3% gym gains, Healthy Mind -30 min education time • <strong>10* Mining Corporation:</strong> Essential Salts +10% max life, Preserved Meat 25e life-boost to 150%.`;
            compBTier = `<strong>10* Sweet Shop / Candle Shop:</strong> High energy conversion for rapid training volume.`;
        } else if (goal.includes('str')) {
            compFocusLabel = 'Strength Brawler Focus';
            compSTier = `<strong>10* Furniture Store:</strong> Beefcake +25% passive Strength, Brute Force 100% fist & kick damage. (Peak damage multiplier for Strength one-punch builds).`;
            compATier = `<strong>10* Fitness Center:</strong> Training Regime +3% gym gains, Healthy Mind -30 min education time • <strong>10* Private Security Firm:</strong> Regulation +25% full-set armor mitigation to survive counter-strikes.`;
            compBTier = `<strong>10* Sweet Shop / Candle Shop:</strong> Continuous energy flow for daily heavy gym sets.`;
        } else if (goal.includes('spd')) {
            compFocusLabel = 'Speed Assassin Focus';
            compSTier = `<strong>10* Gas Station:</strong> Fueled +25% passive Speed, Fireproof 50% fire damage mitigation • <strong>10* Fitness Center:</strong> Training Regime +3% gym gains, Healthy Mind -30 min education time.`;
            compATier = `<strong>10* Gents Strip Club / Ladies Strip Club:</strong> Daily energy/happiness specials to accelerate Speed training in Total Rebound.`;
            compBTier = `<strong>10* Candle Shop / Sweet Shop:</strong> Steady energy/can supply for rapid gym unlocks.`;
        } else {
            // Pure balanced or auto-balanced
            compFocusLabel = 'Balanced Titan Focus (All-Around Multipliers)';
            compSTier = `<strong>10* Fitness Center:</strong> Training Regime +3% gym gains, Healthy Mind -30 min education time (perfect for 1:1:1:1 training across all 4 stats), or <strong>10* Sweet Shop / Candle Shop</strong> for maximum daily energy volume.`;
            compATier = `<strong>10* Music Store (The Score +15% passive battle stats)</strong> or <strong>10* Gents Strip Club (Dancer's Flair +25% passive Dex):</strong> Massive passive stat multipliers to boost overall combat power in wars.`;
            compBTier = `<strong>10* Furniture Store:</strong> Beefcake +25% passive Strength for extra punch.`;
        }

        html += `
            <div style="margin-top:12px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:8px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                    <span>🏢 Company Perk Hierarchy for Your Build (Current: ${compName})</span>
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
        const gearGrid = document.getElementById('equippedGearGrid');
        const ammoAlert = document.getElementById('ammoAlertContainer');

        if (equipment.length === 0) {
            gearGrid.innerHTML = '<div style="color:#888; font-size:12px;">Could not load equipment (API v2 requires Minimal+ key).</div>';
            ammoAlert.innerHTML = '';
            return;
        }

        let ammoWarnings = [];
        let firearmCount = 0;
        let specialAmmoCount = 0;

        equipment.forEach(item => {
            // Only firearms carry special ammunition — melee weapons (Slashing/Piercing/Clubbing) never do.
            const FIREARM_SUBTYPES = ['rifle', 'smg', 'shotgun', 'pistol', 'machine gun', 'heavy artillery'];
            const itemSub = (item.sub_type || '').toLowerCase();
            if (item.type === 'Weapon' && FIREARM_SUBTYPES.includes(itemSub)) {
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
                <div class="alert-banner alert-info" style="color:var(--accent-green); border-color:var(--accent-green); background:rgba(76,175,80,0.1);">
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
            const rarityClass = item.rarity ? `rarity-${item.rarity.toLowerCase()}` : '';
            let statsText = '';
            if (item.stats) {
                if (item.stats.damage) statsText += `DMG: ${item.stats.damage} | ACC: ${item.stats.accuracy} `;
                if (item.stats.armor) statsText += `Armor: ${item.stats.armor} `;
                if (item.stats.quality) statsText += `| Q: ${item.stats.quality}%`;
            }
            const bonuses = (item.bonuses || []).map(b => `${b.title} (${b.value}%)`).join(', ');
            const ammo = item.ammo ? `Ammo: <b>${item.ammo.type}</b> (${item.ammo.name})` : '';
            const mods = (item.mods && item.mods.length) ? `Mods: ${item.mods.map(m => m.name).join(', ')}` : '';

            return `
                <div class="gear-item ${rarityClass}">
                    <div class="gear-name">${escapeHtml(item.name)} <span style="font-size:10px; color:#888; font-weight:normal;">(${item.sub_type || item.type})</span></div>
                    <div class="gear-meta">${statsText}</div>
                    ${ammo || mods ? `<div class="gear-meta">${[ammo, mods].filter(Boolean).join(' • ')}</div>` : ''}
                    ${bonuses ? `<div class="gear-bonus">★ ${bonuses}</div>` : ''}
                </div>
            `;
        }).join('');

        // Special Ammo Tactical Matchup Matrix
        gearGrid.innerHTML += `
            <div style="grid-column: 1 / -1; margin-top:14px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:8px;">
                    🎯 Veteran Special Ammo Matchup Strategy (When to Load What)
                </div>
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:10px; font-size:12px;">
                    <div style="background:#191922; padding:10px; border-radius:6px; border-left:3px solid var(--accent-orange);">
                        <strong style="color:var(--accent-orange);">Piercing Ammo</strong><br>
                        <span style="color:#aaa;">Target:</span> High-Defense Tanks & full Assault/Dune sets.<br>
                        <span style="color:#eee;">Effect:</span> Bypasses heavy armor mitigation. Prevents dealing single-digit damage.
                    </div>
                    <div style="background:#191922; padding:10px; border-radius:6px; border-left:3px solid var(--accent-red);">
                        <strong style="color:var(--accent-red);">Hollow Point Ammo</strong><br>
                        <span style="color:#aaa;">Target:</span> Low-defense targets / Fast burst farm.<br>
                        <span style="color:#eee;">Effect:</span> Massive +Damage bonus to quickly 1-shot enemies.
                    </div>
                    <div style="background:#191922; padding:10px; border-radius:6px; border-left:3px solid var(--accent-blue);">
                        <strong style="color:var(--accent-blue);">Tracer Ammo</strong><br>
                        <span style="color:#aaa;">Target:</span> High Dexterity / Evasion Rogues.<br>
                        <span style="color:#eee;">Effect:</span> Grants high hit accuracy to pierce through dodges.
                    </div>
                    <div style="background:#191922; padding:10px; border-radius:6px; border-left:3px solid #777;">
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
        const recentWarStatusEl = document.getElementById('recentWarStatus');
        const recentWarRateEl = document.getElementById('recentWarRateDisplay');
        const adviceContainer = document.getElementById('recentAttacksAdvice');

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
                if (atk.result === 'Attacked' || atk.result === 'Mugged' || atk.result === 'Hospitalized') {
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
                // Result is from the attacker's perspective. The defender wins only when the attacker 'Lost'.
                // Draws/interrupts (Escape, Stalemate, Timeout, Assist, Interrupted) are NOT defender losses.
                if (atk.result === 'Lost') {
                    incomingDefendsWon++;
                } else if (['Attacked', 'Mugged', 'Hospitalized', 'Arrested', 'Looted', 'Special'].includes(atk.result)) {
                    incomingDefendsLost++;
                    attackerCounts[atk.attacker_name] = (attackerCounts[atk.attacker_name] || 0) + 1;
                }
            }
        });

        const totalOffensive = myAttacksWon + myAttacksLost;
        const offensiveWinRate = totalOffensive > 0 ? Math.round((myAttacksWon / totalOffensive) * 100) : 100;
        const avgOffensiveFf = offensiveFfCount > 0 ? (offensiveFfSum / offensiveFfCount).toFixed(2) : '1.00';
        const avgDefensiveFf = defensiveFfCount > 0 ? (defensiveFfSum / defensiveFfCount).toFixed(2) : '1.00';

        recentWarRateEl.innerText = `${offensiveWinRate}% Win`;
        recentWarStatusEl.innerText = `${myAttacksWon}W - ${myAttacksLost}L (Avg FF: ${avgOffensiveFf}x)`;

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
                    <strong>🔥 Elite Fair Fight Average (${avgOffensiveFf}x):</strong> You are picking high-yield targets! In Torn, <strong>FF ranges from 1.0x to 3.0x</strong>. An average above <strong>2.5x</strong> means you fight targets with ~70%+ of your stats, extracting near-maximum respect for your faction without bullying low-stat players.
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
                <strong>Offensive Performance (Recent 100):</strong> Won <strong>${myAttacksWon}</strong> out of ${totalOffensive} attacks (${offensiveWinRate}%). Average Fair Fight Multiplier: <b style="color:var(--accent-orange); font-size:14px;">${avgOffensiveFf}x</b>.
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
        const container = document.getElementById('meritsAdvice');
        if (!container) return;

        const goal = selectedGoal || (document.getElementById('goalSelector')?.value || 'baldr_dex');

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

        const merits = d.merits || {};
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
        const mugRank = getMerit('Masterful Looting');
        const crimeRank = getMerit('Crime XP');
        const stealthRank = getMerit('Stealth');
        // 'Master Thief' was removed from Torn's merits API — always 0.
        const masterThiefRank = 0;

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
        if (masterThiefRank > 0) {
            const m = meritsForRank(masterThiefRank);
            wastedMeritsTotal += m;
            wastedItemsList.push(`Master Thief (${masterThiefRank}/10 = ${m} merits)`);
        }
        if (stealthRank > 0) {
            const m = meritsForRank(stealthRank);
            wastedMeritsTotal += m;
            wastedItemsList.push(`Stealth (${stealthRank}/10 = ${m} merits)`);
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
                        weaponMatches.push(`<strong>${escapeHtml(wName)} (${masteryName}):</strong> Fully backed by <strong>10/10 (+10% DMG, +2.0 ACC)</strong>!`);
                    } else if (activeRank > 0) {
                        weaponWarnings.push(`<strong>${escapeHtml(wName)} (${masteryName}):</strong> Currently only at <strong>${activeRank}/10</strong> (+${activeRank}% DMG, +${(activeRank * 0.2).toFixed(1)} ACC). Push to 10/10 for max Ranked War lethality.`);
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
            <div style="margin-top:14px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:8px;">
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
                        <span style="color:#aaa;">Awareness, Mugging Amount, Stealth (Pull these for combat resets!)</span>
                    </div>
                </div>
            </div>
        `;
    }

    // 4. Armor & Weapon Advice (Dynamically reactive to Selected Goal / Archetype!)
    function renderGearAdvice(equipment, d, selectedGoal) {
        if (!d) return;
        equipment = equipment || [];
        const goal = selectedGoal || (document.getElementById('goalSelector')?.value || 'hank_dex');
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
                <strong style="color:var(--accent-orange);">Piercing Ammo:</strong> Tanks must run Piercing rounds on primary weapons to compensate for dumped Strength.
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
                    <strong>Tactical Riot Helmet (MANDATORY for Dex):</strong> Reduces <em>Pepper Spray (-80% Dex)</em> and Tear Gas effects by ~50% and adds melee damage reduction — but does <em>not</em> block Flash Grenades. For full gas immunity, pair with a Delta Gas Mask or Welding Helmet.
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
                        <strong>Immediate Upgrade Target:</strong> Replace <strong>${weakest.name} (${wArmor} armor)</strong> with an <strong>Assault piece (45+ armor)</strong> with <em>Impenetrable</em> or <em>Impregnable</em>.
                    </div>
                `;
            }
        }

        // Add dynamically tailored archetype card
        armorAdviceHtml += `
            ${helmetAdvice}
            <div style="margin-top:14px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:8px; display:flex; justify-content:space-between;">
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
        document.getElementById('defenseAdvice').innerHTML = armorAdviceHtml;

        // Weapons Audit & RW Bonus Hierarchy
        const wepExp = d.weaponexp || [];
        const mastered = wepExp.filter(w => w.exp >= 90).map(w => w.name);
        const equippedWeapons = equipment.filter(e => e.type === 'Weapon' && e.sub_type !== 'Temporary');

        let wepHtml = `
            <div class="advice-item">
                <strong>Mastered Weapons (90%+ Exp):</strong> ${mastered.length > 0 ? mastered.join(', ') : 'None yet.'}
            </div>
        `;

        if (equippedWeapons.length > 0) {
            const wNames = equippedWeapons.map(w => {
                const bonuses = (w.bonuses || []).map(b => `${b.title} ${b.value}%`).join(', ');
                return `<strong>${w.name}</strong> (${w.sub_type || 'Weapon'}${bonuses ? ` — ★ ${bonuses}` : ''})`;
            }).join('<br>');
            wepHtml += `
                <div class="advice-item">
                    <strong>Equipped Arsenal:</strong><br>${wNames}
                </div>
            `;
        }

        // Tailored Weapon, Temp, and Ammo card
        wepHtml += `
            <div style="margin-top:14px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:8px;">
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
            <div style="margin-top:12px; background:#15151a; border:1px solid #2e2e38; border-radius:8px; padding:12px;">
                <div style="font-weight:bold; font-size:13px; color:var(--accent-orange); margin-bottom:8px;">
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
        document.getElementById('weaponAdvice').innerHTML = wepHtml;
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
        const total = str + def + spd + dex || 1; // guard against 0 -> NaN percentages

        const goal = document.getElementById('goalSelector').value;
        const titleEl = document.getElementById('goalTitle');
        const adviceEl = document.getElementById('goalAdvice');
        const unlockBanner = document.getElementById('gymUnlockBanner');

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
        let targetPercents = { str: 0.25, def: 0.25, spd: 0.25, dex: 0.25 };
        let ratioLabel = '';
        let gymPathText = '';
        let specialNotes = '';

        if (goal === 'baldr_dex') {
            titleEl.innerHTML = '💨 Baldr\'s Dex Whore (100 Dex : 80 Def : 72 Str : 72 Spd — ~30.9% / ~24.7% / ~22.2% / ~22.2%)';
            targetPercents = { dex: 100/324, def: 80/324, str: 72/324, spd: 72/324 };
            ratioLabel = '100 (Dex) : 80 (Def) : 72 (Str) : 72 (Spd)';
            gymPathText = '• Dex Primary in The Elites (8.0 dots) • Def + Dex Combo in Balboa\'s Gym (7.5 dots) • Str & Spd in George\'s Gym (7.3 dots).';
            specialNotes = 'Dex Whore with Baldr safety: Unlocks The Elites (Dex >= 1.25x Def) AND Balboa\'s Gym ((Def+Dex) >= 1.25x (Str+Spd)). High evasion with high defense baseline.';

        } else if (goal === 'baldr_def') {
            titleEl.innerHTML = '🛡️ Baldr\'s Defense Tank (100 Def : 80 Dex : 72 Str : 72 Spd — ~30.9% / ~24.7% / ~22.2% / ~22.2%)';
            targetPercents = { def: 100/324, dex: 80/324, str: 72/324, spd: 72/324 };
            ratioLabel = '100 (Def) : 80 (Dex) : 72 (Str) : 72 (Spd)';
            gymPathText = '• Def Primary in Mr. Isoyama\'s (8.0 dots) • Def + Dex Combo in Balboa\'s Gym (7.5 dots) • Str & Spd in George\'s Gym (7.3 dots).';
            specialNotes = 'Def Tank with Baldr safety: Unlocks Mr. Isoyama\'s (Def >= 1.25x Dex) AND Balboa\'s Gym ((Def+Dex) >= 1.25x (Str+Spd)). Heavy damage mitigation.';

        } else if (goal === 'baldr_str') {
            titleEl.innerHTML = '🏋️ Baldr\'s Strength Whore (100 Str : 80 Spd : 72 Def : 72 Dex — ~30.9% / ~24.7% / ~22.2% / ~22.2%)';
            targetPercents = { str: 100/324, spd: 80/324, def: 72/324, dex: 72/324 };
            ratioLabel = '100 (Str) : 80 (Spd) : 72 (Def) : 72 (Dex)';
            gymPathText = '• Str Primary in Gym 3000 (8.0 dots) • Str + Spd Combo in Frontline Fitness (7.5 dots) • Def & Dex in George\'s Gym (7.3 dots).';
            specialNotes = 'Knockout damage with Baldr safety: Unlocks Gym 3000 (Str >= 1.25x Spd) AND Frontline Fitness ((Str+Spd) >= 1.25x (Def+Dex)). Huge punch with high speed.';

        } else if (goal === 'baldr_spd') {
            titleEl.innerHTML = '⚡ Baldr\'s Speed Whore (100 Spd : 80 Str : 72 Def : 72 Dex — ~30.9% / ~24.7% / ~22.2% / ~22.2%)';
            targetPercents = { spd: 100/324, str: 80/324, def: 72/324, dex: 72/324 };
            ratioLabel = '100 (Spd) : 80 (Str) : 72 (Def) : 72 (Dex)';
            gymPathText = '• Spd Primary in Total Rebound (8.0 dots) • Str + Spd Combo in Frontline Fitness (7.5 dots) • Def & Dex in George\'s Gym (7.3 dots).';
            specialNotes = 'Anti-Dex assassin with Baldr safety: Unlocks Total Rebound (Spd >= 1.25x Str) AND Frontline Fitness ((Str+Spd) >= 1.25x (Def+Dex)). Guaranteed 100% Turn 1 hit rate.';

        } else if (goal === 'baldr_ratio') {
            titleEl.innerHTML = '⚖️ Baldr\'s Auto-Ratio (100 : 80 : 72 : 72 — 30.9% Primary / 24.7% Secondary / 22.2% & 22.2% Bottom)';
            // Pick the best valid Baldr combo pair so the 7.5-dot combo gym stays unlocked:
            // Balboa's Gym requires (Def + Dex); Frontline Fitness requires (Str + Spd).
            const comboPairs = [
                { keys: ['def', 'dex'], gym: "Balboa's Gym", sum: def + dex },
                { keys: ['str', 'spd'], gym: 'Frontline Fitness', sum: str + spd }
            ];
            comboPairs.sort((a, b) => b.sum - a.sum);
            const chosenCombo = comboPairs[0];

            const statPairs = [
                { name: 'Strength', key: 'str', val: str },
                { name: 'Defense', key: 'def', val: def },
                { name: 'Speed', key: 'spd', val: spd },
                { name: 'Dexterity', key: 'dex', val: dex }
            ];
            const comboStats = statPairs.filter(sp => chosenCombo.keys.includes(sp.key)).sort((a, b) => b.val - a.val);
            const primary = comboStats[0];
            const secondary = comboStats[1];
            const bottomPair = statPairs.filter(sp => !chosenCombo.keys.includes(sp.key));

            targetPercents[primary.key] = 100/324;
            targetPercents[secondary.key] = 80/324;
            targetPercents[bottomPair[0].key] = 72/324;
            targetPercents[bottomPair[1].key] = 72/324;

            ratioLabel = `100 (${primary.name}) : 80 (${secondary.name}) : 72 (${bottomPair[0].name}) : 72 (${bottomPair[1].name})`;
            gymPathText = `1. Primary (${primary.name}) in 8.0-dot specialist gym • 2. Secondary (${secondary.name}) in ${chosenCombo.gym} (7.5-dot combo gym) • 3. Lower stats in George's Gym (7.3 dots).`;
            specialNotes = `Baldr's build unlocks 8.0-dot and 7.5-dot gyms without dumping stats, keeping bottom two stats at ~22.2% each so opponents cannot easily exploit a weakness.`;

        } else if (goal === 'pure_balanced') {
            titleEl.innerHTML = '🛡️ Pure Balanced Titan (1 : 1 : 1 : 1 — Equal 25% All Stats)';
            targetPercents = { str: 0.25, def: 0.25, spd: 0.25, dex: 0.25 };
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

            targetPercents[statPairs[0].key] = 0.322;
            targetPercents[statPairs[1].key] = 0.226;
            targetPercents[statPairs[2].key] = 0.226;
            targetPercents[statPairs[3].key] = 0.226;

            ratioLabel = `100 (${statPairs[0].name}) : 70 : 70 : 70`;
            gymPathText = `Primary (${statPairs[0].name}) in 8.0-dot specialist gym (requires 1.25x ratio over second-highest). Others in George's Gym.`;
            specialNotes = `Safe specialist setup: unlocks an 8.0 dot gym while keeping all three support stats completely equal at 70% of primary.`;

        } else if (goal === 'hank_dex') {
            titleEl.innerHTML = '💨 Hank\'s Dex Whore (100 : 80 : 80 : 28 Max — ~35% Dex / 28% Spd / 28% Str / ~9% Def)';
            targetPercents = { dex: 0.35, spd: 0.28, str: 0.28, def: 0.09 };
            ratioLabel = '100 (Dex) : 80 (Spd) : 80 (Str) : 28 max (Def dump)';
            gymPathText = '• Dex in The Elites (8.0 dots) • Str & Spd in Frontline Fitness (7.5 dots) • Def dumped at George\'s.';
            specialNotes = 'Unlocks THREE high-dot specialist gyms! Defense is dumped, so you rely on evasion and high-armor sets.';

        } else if (goal === 'hank_def') {
            titleEl.innerHTML = '🛡️ Hank\'s Defense Tank (100 : 80 : 80 : 28 Max — ~35% Def / 28% Str / 28% Spd / ~9% Dex)';
            targetPercents = { def: 0.35, str: 0.28, spd: 0.28, dex: 0.09 };
            ratioLabel = '100 (Def) : 80 (Str) : 80 (Spd) : 28 max (Dex dump)';
            gymPathText = '• Def in Mr. Isoyama\'s (8.0 dots) • Str & Spd in Frontline Fitness (7.5 dots) • Dex dumped at George\'s.';
            specialNotes = 'Unlocks Isoyama + Frontline. Extreme damage mitigation: enemy hits deal chip damage, breaking chains in Ranked Wars.';

        } else if (goal === 'hank_str') {
            titleEl.innerHTML = '🏋️ Hank\'s Strength Whore (100 : 80 : 80 : 28 Max — ~35% Str / 28% Def / 28% Dex / ~9% Spd)';
            targetPercents = { str: 0.35, def: 0.28, dex: 0.28, spd: 0.09 };
            ratioLabel = '100 (Str) : 80 (Def) : 80 (Dex) : 28 max (Spd dump)';
            gymPathText = '• Str in Gym 3000 (8.0 dots) • Def & Dex in Balboa\'s Gym (7.5 dots) • Spd dumped at George\'s.';
            specialNotes = 'Unlocks Gym 3000 + Balboa\'s. One-punch armor shredder. Pair with Tracer Ammo or Flash/Tear Gas to offset low Speed.';

        } else if (goal === 'hank_spd') {
            titleEl.innerHTML = '⚡ Hank\'s Speed Demon (100 : 80 : 80 : 28 Max — ~35% Spd / 28% Def / 28% Dex / ~9% Str)';
            targetPercents = { spd: 0.35, def: 0.28, dex: 0.28, str: 0.09 };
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
                s.currentPct = ((s.current / total) * 100).toFixed(1);
            });

            // Find largest deficit -> GymIQ "Train Next" recommendation
            const trainNextStat = [...stats].sort((a, b) => b.deficit - a.deficit)[0];

            html = `
                <!-- GymIQ "Train Next" Highlight Card -->
                <div style="background: linear-gradient(135deg, rgba(255, 153, 0, 0.15), rgba(0, 0, 0, 0.5)); border: 2px solid var(--accent-orange); border-radius: 8px; padding: 14px; margin-bottom: 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div>
                        <div style="font-size:11px; text-transform:uppercase; letter-spacing:1px; color:#ff9900; font-weight:bold;">⚡ GymIQ Recommendation — Train Next:</div>
                        <div style="font-size:20px; font-weight:bold; color:#fff; margin-top:2px;">
                            Train <span style="color:var(--accent-orange);">${trainNextStat.name}</span>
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
                    <table style="width:100%; border-collapse:collapse; font-size:12px; background:#16161c; border-radius:6px; overflow:hidden;">
                        <thead>
                            <tr style="background:#22222b; color:#aaa; text-align:left;">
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
                                    <tr style="border-top:1px solid #282834;">
                                        <td style="padding:8px 12px; font-weight:bold; color:#fff;">${s.name}</td>
                                        <td style="padding:8px 12px;">${formatShortNumber(s.current)} <span style="color:#888;">(${s.currentPct}%)</span></td>
                                        <td style="padding:8px 12px; color:var(--accent-orange); font-weight:bold;">${formatShortNumber(s.target)} <span style="color:#aaa;">(${s.pct}%)</span></td>
                                        <td style="padding:8px 12px; font-weight:bold; color:${isDeficit ? 'var(--accent-orange)' : 'var(--accent-green)'};">
                                            ${isDeficit ? `-${formatShortNumber(s.deficit)}` : `+${formatShortNumber(Math.abs(s.deficit))} (Surplus)`}
                                        </td>
                                        <td style="padding:8px 12px;">
                                            <span class="badge" style="background:${isDeficit ? '#332200' : '#003311'}; color:${isDeficit ? '#ffaa00' : '#44ff77'}; border:1px solid ${isDeficit ? '#774400' : '#006622'}; font-size:10px;">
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
        renderGearAdvice(globalEquipment, globalPlayerData, goal);
        auditMeritsAndPerks(globalPlayerData, globalEquipment, goal);
        auditVeteranPrep(globalPlayerData, globalAttacks, globalRecentXan, goal);
        updateQuickNextBuy(globalPlayerData, globalEquipment);
    }

        // Export key methods to window
        window.startAnalysis = startAnalysis;
        window.copyDiscordSummary = copyDiscordSummary;
        window.scanActiveWarRoster = scanActiveWarRoster;
        window.scoutEnemy = scoutEnemy;
        window.updateGoalRoadmap = updateGoalRoadmap;
        window.switchTwaTab = switchTwaTab;

        // Explicitly attach event listeners to tab buttons
        ['war', 'gym', 'gear', 'merits', 'economy', 'activity', 'property', 'faction', 'missions'].forEach(tabKey => {
            const btn = document.getElementById('tabBtn-' + tabKey);
            if (btn) {
                btn.onclick = null;
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    switchTwaTab(tabKey);
                });
            }
        });

        // Explicitly attach addEventListener to all actionable buttons so they NEVER fail regardless of sandbox isolation
        const analyzeBtn = document.getElementById('analyzeBtn');
        if (analyzeBtn) {
            analyzeBtn.onclick = null;
            analyzeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                console.log('[TornWarAdvisor] Analyze button clicked, starting analysis...');
                startAnalysis();
            });
        }

        const enemyScoutBtn = document.querySelector('button[onclick*=\"scoutEnemy\"]');
        if (enemyScoutBtn) {
            enemyScoutBtn.onclick = null;
            enemyScoutBtn.addEventListener('click', (e) => {
                e.preventDefault();
                scoutEnemy();
            });
        }

        const warScanBtn = document.querySelector('button[onclick*=\"scanActiveWarRoster\"]');
        if (warScanBtn) {
            warScanBtn.onclick = null;
            warScanBtn.addEventListener('click', (e) => {
                e.preventDefault();
                scanActiveWarRoster();
            });
        }

        // Discord war-card copy button (inline onclick removed for sandbox safety)
        const copyDiscordBtn = document.getElementById('copyDiscordBtn');
        if (copyDiscordBtn) {
            copyDiscordBtn.onclick = null;
            copyDiscordBtn.addEventListener('click', (e) => {
                e.preventDefault();
                copyDiscordSummary();
            });
        }

        // Delegated listener for dynamic "Strategy" buttons in the War Target Scanner
        const warRosterContainer = document.getElementById('warRosterContainer');
        if (warRosterContainer) {
            warRosterContainer.addEventListener('click', (e) => {
                const btn = e.target.closest('.twa-strategy-btn');
                if (!btn) return;
                const enemyId = btn.getAttribute('data-enemy-id');
                if (!enemyId) return;
                const idInput = document.getElementById('enemyIdInput');
                if (idInput) idInput.value = enemyId;
                scoutEnemy();
                const resultEl = document.getElementById('enemyScoutResult');
                if (resultEl) resultEl.scrollIntoView({ behavior: 'smooth' });
            });
        }

        const goalSelect = document.getElementById('goalSelector');
        if (goalSelect) {
            goalSelect.onchange = null;
            goalSelect.addEventListener('change', () => {
                updateGoalRoadmap();
            });
        }

    }

    // Launch button setup with retry loop for single-page navigations & dynamic DOM
    function ensureLauncher() {
        initLauncher();
        setInterval(initLauncher, 2000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', ensureLauncher);
    } else {
        ensureLauncher();
    }
})();