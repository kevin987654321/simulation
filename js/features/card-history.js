// AcornTrade｜自選資產卡片「歷史」分頁：Alpaca/Yahoo 優先級單次載入、迷你折線圖＋日K棒條狀堆疊、當日大頁面圖表
// 與其他檔案共用全域作用域；載入順序見 index.html（位於 charts-render.js 之後）。

(function initCardHistoryFeature() {
    let cardsCurrentSubTab = 'cards'; // 'cards' | 'history'
    let chCurrentTicker = '';
    let chLoadToken = 0;
    let chSearchDebounceTimer = null;

    // 記憶體快取：ticker -> { loadedAt, symbol, exchangeTz, days: [...], earliestSec }
    // days 由新到舊排序（days[0] 為最新一個交易日）
    const chDataCache = new Map();
    const CH_CACHE_TTL_MS = 120 * 1000; // 2 分鐘內同代號切換免重抓

    // 當日大頁面狀態
    let chDayState = {
        ticker: '',
        dateStr: '',
        dayIndex: -1,
        granularity: '1m',
        benchPrices: [],
        benchTimestamps: [],
        benchToken: 0
    };
    window.chDayChartData = { labels: [], prices: [], ohlc: [], timestamps: [], _seriesKey: '' };
    let chDayTradeMarkerInfo = {};

    // 注入共用 SVG 漸層定義（供所有列的 4:3 迷你折線圖填色共用，自動連動 --color-up / --color-down 與紅綠反轉）
    (function injectSharedSvgDefs() {
        if (document.getElementById('ch-shared-svg-defs')) return;
        const wrap = document.createElement('div');
        wrap.innerHTML = `<svg id="ch-shared-svg-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;" aria-hidden="true">
            <defs>
                <linearGradient id="ch-mini-grad-up" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" style="stop-color:var(--color-up);stop-opacity:0.24" />
                    <stop offset="100%" style="stop-color:var(--color-up);stop-opacity:0" />
                </linearGradient>
                <linearGradient id="ch-mini-grad-down" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" style="stop-color:var(--color-down);stop-opacity:0.24" />
                    <stop offset="100%" style="stop-color:var(--color-down);stop-opacity:0" />
                </linearGradient>
            </defs>
        </svg>`;
        document.body.appendChild(wrap.firstElementChild);
    })();

    // ============================================================
    // 1. 頂端「卡片｜歷史」分頁切換 ＆ 一屏約 10 列動態高度計算
    // ============================================================
    function updateChRowHeight() {
        const listEl = document.getElementById('ch-list-wrap');
        if (!listEl) return;
        const h = listEl.clientHeight;
        if (h > 180) {
            const rowH = Math.max(58, Math.min(76, h / 10));
            listEl.style.setProperty('--ch-row-h', rowH.toFixed(2) + 'px');
        }
    }

    const listWrapEl = document.getElementById('ch-list-wrap');
    if (listWrapEl && typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => updateChRowHeight());
        ro.observe(listWrapEl);
    }
    window.addEventListener('resize', updateChRowHeight);

    function switchCardsSubTab(tab) {
        if (tab !== 'history') tab = 'cards';
        cardsCurrentSubTab = tab;

        // 切到「歷史」時：若原本處於卡片編輯模式，先自動結束編輯，並隱藏右側「編輯」鈕
        if (tab === 'history' && typeof isCardEditMode !== 'undefined' && isCardEditMode) {
            toggleCardEditMode();
        }

        const viewEl = document.getElementById('view-cards');
        const btnCards = document.getElementById('cards-sub-tab-cards');
        const btnHist = document.getElementById('cards-sub-tab-history');
        const ind = document.getElementById('cards-sub-ind');
        const editBtn = document.getElementById('edit-cards-btn');
        const paneList = document.getElementById('cards-pane-list');
        const paneHist = document.getElementById('cards-pane-history');

        if (btnCards) btnCards.classList.toggle('on', tab === 'cards');
        if (btnHist) btnHist.classList.toggle('on', tab === 'history');
        if (ind) ind.style.transform = tab === 'history' ? 'translateX(100%)' : 'translateX(0%)';
        if (editBtn) editBtn.style.display = tab === 'history' ? 'none' : '';

        if (viewEl) viewEl.classList.toggle('history-mode', tab === 'history');
        if (paneList) paneList.style.display = tab === 'history' ? 'none' : 'flex';
        if (paneHist) paneHist.classList.toggle('on', tab === 'history');

        if (tab === 'history') {
            requestAnimationFrame(() => updateChRowHeight());
            ensureChInitializedAndLoaded();
        } else {
            renderCards();
        }
    }
    window.switchCardsSubTab = switchCardsSubTab;

    window.onEnterCardsView = function () {
        if (cardsCurrentSubTab === 'history') {
            const editBtn = document.getElementById('edit-cards-btn');
            if (editBtn) editBtn.style.display = 'none';
            requestAnimationFrame(() => updateChRowHeight());
            ensureChInitializedAndLoaded();
        }
    };

    function ensureChInitializedAndLoaded() {
        if (!chCurrentTicker) {
            chCurrentTicker = (typeof currentTicker === 'string' && currentTicker) ||
                (state && state.cardTickers && state.cardTickers[0]) ||
                'NVDA';
        }
        const inp = document.getElementById('ch-ticker-input');
        if (inp && !inp.matches(':focus')) inp.value = chCurrentTicker;
        const cached = chDataCache.get(chCurrentTicker);
        if (cached && (Date.now() - cached.loadedAt < CH_CACHE_TTL_MS)) {
            const listEl = document.getElementById('ch-list-wrap');
            if (listEl && !listEl.querySelector('.ch-row')) {
                renderCardHistoryRows(cached);
            }
            return;
        }
        loadCardHistoryData(chCurrentTicker, false);
    }

    // ============================================================
    // 2. 與下單區同款的標的選取器（最近選過／已釘選／Yahoo 即時搜尋）
    // ============================================================
    function renderChTickerDefaultLists() {
        const recent = (state && state.recentTickers) || [];
        const pinned = (state && state.cardTickers) || [];
        const recTitle = document.getElementById('ch-recent-group-title');
        const recList = document.getElementById('ch-recent-tickers-list');
        const pinTitle = document.getElementById('ch-pinned-group-title');
        const pinList = document.getElementById('ch-pinned-tickers-list');
        if (recTitle && recList) {
            recTitle.style.display = recent.length ? 'block' : 'none';
            recList.style.display = recent.length ? 'block' : 'none';
            recList.innerHTML = recent.map(t =>
                `<div class="dropdown-item" onclick="selectChTicker('${escapeHtml(t)}')"><span style="font-weight:bold; color:var(--color-buy)">${escapeHtml(t)}</span><span style="color:#888; font-size:11px;">最近選取</span></div>`
            ).join('');
        }
        if (pinTitle && pinList) {
            pinTitle.style.display = pinned.length ? 'block' : 'none';
            pinList.style.display = pinned.length ? 'block' : 'none';
            pinList.innerHTML = pinned.map(t =>
                `<div class="dropdown-item" onclick="selectChTicker('${escapeHtml(t)}')"><span style="font-weight:bold; color:var(--color-acc)">${escapeHtml(t)}</span><span style="color:#888; font-size:11px;">已釘選</span></div>`
            ).join('');
        }
    }

    function toggleChTickerDropdown() {
        const dd = document.getElementById('ch-ticker-dropdown');
        if (!dd) return;
        if (!dd.classList.contains('show')) {
            renderChTickerDefaultLists();
            dd.classList.add('show');
        } else {
            dd.classList.remove('show');
        }
    }
    window.toggleChTickerDropdown = toggleChTickerDropdown;

    function selectChTicker(rawTicker) {
        const t = String(rawTicker || '').trim().toUpperCase();
        if (!t) return;
        chCurrentTicker = t;
        const inp = document.getElementById('ch-ticker-input');
        if (inp) inp.value = t;
        const dd = document.getElementById('ch-ticker-dropdown');
        if (dd) dd.classList.remove('show');

        renderChTickerDefaultLists();
        if (typeof addToRecentlySelected === 'function') addToRecentlySelected(t);

        const jumpInput = document.getElementById('ch-jump-date');
        if (jumpInput) {
            jumpInput.value = '';
            if (typeof syncDatePickerDisplay === 'function') syncDatePickerDisplay(jumpInput);
        }

        const listEl = document.getElementById('ch-list-wrap');
        if (listEl) listEl.scrollTop = 0;

        loadCardHistoryData(t, true);
    }
    window.selectChTicker = selectChTicker;

    (function bindChTickerInputEvents() {
        const inp = document.getElementById('ch-ticker-input');
        if (!inp) return;

        inp.addEventListener('focus', () => {
            renderChTickerDefaultLists();
        });

        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const val = inp.value.trim().toUpperCase();
                if (val) {
                    inp.blur();
                    selectChTicker(val);
                }
            }
        });

        inp.addEventListener('input', (e) => {
            const query = e.target.value.trim().toUpperCase();
            const dd = document.getElementById('ch-ticker-dropdown');
            const liveList = document.getElementById('ch-live-search-list');
            if (dd) dd.classList.add('show');

            ['ch-recent-group-title', 'ch-recent-tickers-list', 'ch-pinned-group-title', 'ch-pinned-tickers-list'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });

            clearTimeout(chSearchDebounceTimer);
            if (!query) {
                renderChTickerDefaultLists();
                if (liveList) liveList.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#666;">輸入代號以搜尋全球市場...</div>`;
                return;
            }
            if (liveList) liveList.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 搜尋 ${escapeHtml(query)}...</div>`;
            chSearchDebounceTimer = setTimeout(async () => {
                try {
                    const proxyUrl = `${myProxy}${encodeURIComponent(`https://query2.finance.yahoo.com/v1/finance/search?q=${query}&quotesCount=6`)}`;
                    const res = await fetch(proxyUrl, { cache: 'no-store' });
                    const json = await res.json();
                    if (inp.value.trim().toUpperCase() !== query) return;
                    if (json.quotes && json.quotes.length > 0) {
                        liveList.innerHTML = json.quotes.map(q =>
                            `<div class="dropdown-item" onclick="selectChTicker('${escapeHtml(q.symbol)}')"><div><strong style="color:#fff">${escapeHtml(q.symbol)}</strong> <span style="color:#888; font-size:11px">${escapeHtml(q.shortname || '')}</span></div><span style="color:var(--color-acc); font-size:11px">${escapeHtml(q.exchDisp || '')}</span></div>`
                        ).join('');
                    } else {
                        liveList.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">查無符合標的</div>`;
                    }
                } catch (err) {
                    if (liveList) liveList.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">連線異常</div>`;
                }
            }, 300);
        });

        document.addEventListener('click', (e) => {
            const wrapper = document.getElementById('ch-ticker-wrapper');
            const dd = document.getElementById('ch-ticker-dropdown');
            if (wrapper && dd && !wrapper.contains(e.target)) dd.classList.remove('show');

            const benchBtn = document.getElementById('ch-day-benchmark-btn');
            const benchDd = document.getElementById('ch-day-benchmark-dropdown');
            if (benchBtn && benchDd && !benchBtn.contains(e.target) && !benchDd.contains(e.target)) {
                benchDd.classList.remove('show');
            }
        });
    })();

    // ============================================================
    // 3. 時區轉換快取（以每小時桶快取交易所時區偏移，避免對十萬筆 K 棒重複呼叫 Intl）
    // ============================================================
    const tzFormatterMap = new Map();
    const tzHourOffsetCache = new Map();

    function getTzFormatter(tz) {
        if (!tzFormatterMap.has(tz)) {
            try {
                tzFormatterMap.set(tz, new Intl.DateTimeFormat('en-US', {
                    timeZone: tz,
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
                }));
            } catch (e) {
                tzFormatterMap.set(tz, new Intl.DateTimeFormat('en-US', {
                    timeZone: 'America/New_York',
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
                }));
            }
        }
        return tzFormatterMap.get(tz);
    }

    function getTzOffsetSec(tz, utcSec) {
        const hourBucket = Math.floor(utcSec / 3600);
        const key = `${tz}|${hourBucket}`;
        if (tzHourOffsetCache.has(key)) return tzHourOffsetCache.get(key);
        const refSec = hourBucket * 3600 + 1800;
        const parts = getTzFormatter(tz).formatToParts(new Date(refSec * 1000));
        const mp = {};
        for (let i = 0; i < parts.length; i++) mp[parts[i].type] = parts[i].value;
        const hr = parseInt(mp.hour, 10) === 24 ? 0 : parseInt(mp.hour, 10);
        const localAsUtcSec = Date.UTC(+mp.year, +mp.month - 1, +mp.day, hr, +mp.minute, +mp.second) / 1000;
        const offsetSec = Math.round((localAsUtcSec - refSec) / 60) * 60;
        if (tzHourOffsetCache.size > 15000) tzHourOffsetCache.clear();
        tzHourOffsetCache.set(key, offsetSec);
        return offsetSec;
    }

    function utcSecToMarketDateParts(utcSec, tz) {
        const localSec = utcSec + getTzOffsetSec(tz, utcSec);
        const d = new Date(localSec * 1000);
        const yyyy = String(d.getUTCFullYear());
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const hh = d.getUTCHours();
        const mi = d.getUTCMinutes();
        return {
            dateStr: `${yyyy}-${mm}-${dd}`,
            year: yyyy,
            mmdd: `${mm}/${dd}`,
            minuteOfDay: hh * 60 + mi
        };
    }

    function guessDefaultTimezone(symbol) {
        const s = String(symbol || '').toUpperCase();
        if (/\.(TW|TWO)$/.test(s) || s === '^TWII') return 'Asia/Taipei';
        if (/\.T$/.test(s)) return 'Asia/Tokyo';
        if (/\.HK$/.test(s)) return 'Asia/Hong_Kong';
        return 'America/New_York';
    }

    // ============================================================
    // 4. 資料抓取引擎：優先 Alpaca API → 無法使用部分改 Yahoo Finance；優先 1分K 以此類推
    // ============================================================
    function canAttemptAlpacaForSymbol(symbol) {
        if (typeof simShouldUseAlpaca !== 'function' || !simShouldUseAlpaca(symbol)) return false;
        const s = String(symbol || '').trim().toUpperCase();
        if (!s || s.startsWith('^') || s.includes('=') || /\.(TW|TWO|T|HK|L|SS|SZ|KS|AX|TO)$/i.test(s) || /-USD$/i.test(s)) return false;
        return true;
    }

    // 單一區段 Alpaca 抓取（保留真實 UTC 秒數 tSec，不位移時區，方便與帳本時間戳及 Yahoo 無縫合併）
    async function chFetchAlpacaSegment(symbol, p1Sec, p2Sec, timeframe, rthOnly) {
        const cfg = simGetAlpacaConfig();
        const minAlpacaSec = 1451606400; // 2016-01-01T00:00:00Z
        const maxDelayedSec = Math.floor((Date.now() - 16 * 60 * 1000) / 1000);
        const safeP2 = timeframe === '1Day' ? Math.floor(Date.now() / 1000) : Math.min(p2Sec, maxDelayedSec);
        const safeP1 = Math.max(minAlpacaSec, p1Sec);
        if (safeP2 <= safeP1) return [];

        const startIso = new Date(safeP1 * 1000).toISOString();
        const endIso = new Date(safeP2 * 1000).toISOString();
        const cleanSym = String(symbol || '').trim().toUpperCase();

        let feed = 'sip';
        let pageToken = null;
        let pageCount = 0;
        const maxPages = 40;
        const out = [];

        while (pageCount < maxPages) {
            pageCount++;
            const url = `https://data.alpaca.markets/v2/stocks/${encodeURIComponent(cleanSym)}/bars?timeframe=${timeframe}&start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}&limit=10000&adjustment=${encodeURIComponent(cfg.adjustment || 'split')}&feed=${feed}${pageToken ? '&page_token=' + encodeURIComponent(pageToken) : ''}`;
            const res = await fetch(url, {
                cache: 'no-store',
                headers: {
                    'APCA-API-KEY-ID': cfg.keyId,
                    'APCA-API-SECRET-KEY': cfg.secretKey,
                    'Accept': 'application/json'
                }
            });
            if (!res.ok) {
                if ((res.status === 403 || res.status === 422) && feed === 'sip') {
                    feed = 'iex';
                    pageCount--;
                    continue;
                }
                throw new Error(`Alpaca HTTP ${res.status}`);
            }
            const j = await res.json();
            const bars = j.bars || [];
            for (let i = 0; i < bars.length; i++) {
                const b = bars[i];
                if (b.c == null) continue;
                const utcSec = Math.floor(Date.parse(b.t) / 1000);
                if (timeframe !== '1Day' && rthOnly) {
                    const parts = utcSecToMarketDateParts(utcSec, 'America/New_York');
                    if (timeframe === '1Hour') {
                        if (parts.minuteOfDay < 540 || parts.minuteOfDay > 900) continue;
                    } else {
                        if (parts.minuteOfDay < 570 || parts.minuteOfDay >= 960) continue;
                    }
                }
                out.push({
                    tSec: utcSec,
                    o: b.o ?? b.c,
                    h: b.h ?? Math.max(b.o ?? b.c, b.c),
                    l: b.l ?? Math.min(b.o ?? b.c, b.c),
                    c: b.c
                });
            }
            pageToken = j.next_page_token || null;
            if (!pageToken || !bars.length) break;
        }
        return out;
    }

    // 平行分塊抓取 Alpaca 盤中 K 線（優先 1Min → 5Min → 1Hour）
    async function chFetchAlpacaIntradayRange(symbol, startSec, endSec) {
        const cfg = simGetAlpacaConfig();
        const rthOnly = cfg.rthOnly !== false;
        const tfChain = [
            { tf: '1Min', gran: '1m' },
            { tf: '5Min', gran: '5m' },
            { tf: '1Hour', gran: '60m' }
        ];
        for (const item of tfChain) {
            try {
                // 將區間拆成最多 4 個並行區塊，1 年約 10 萬根 1分K 可在約 0.6 秒內載入完畢
                const span = endSec - startSec;
                const numChunks = (item.gran === '1m' && span > 45 * 86400) ? Math.min(6, Math.ceil(span / (90 * 86400))) : 1;
                const chunkSize = Math.ceil(span / numChunks);
                const promises = [];
                for (let k = 0; k < numChunks; k++) {
                    const c1 = startSec + k * chunkSize;
                    const c2 = Math.min(endSec, c1 + chunkSize);
                    if (c2 > c1) promises.push(chFetchAlpacaSegment(symbol, c1, c2, item.tf, rthOnly));
                }
                const chunks = await Promise.all(promises);
                const merged = [];
                for (let k = 0; k < chunks.length; k++) {
                    const arr = chunks[k];
                    for (let j = 0; j < arr.length; j++) merged.push(arr[j]);
                }
                if (merged.length > 0) {
                    merged.sort((a, b) => a.tSec - b.tSec);
                    return { bars: merged, gran: item.gran, source: 'Alpaca' };
                }
            } catch (e) {
                // 若為 401/403 金鑰錯誤或查無標的，直接跳出改由 Yahoo Finance 接手
                if (/HTTP (401|403|404|422)/.test(String(e && e.message))) break;
            }
        }
        return null;
    }

    // Yahoo Finance 單次 chart 請求解析
    async function chFetchYahooChart(symbol, queryParams) {
        const url = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?${queryParams}`)}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('Yahoo HTTP ' + res.status);
        const j = await res.json();
        const r = j && j.chart && j.chart.result ? j.chart.result[0] : null;
        if (!r) return null;
        const ts = r.timestamp || [];
        const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
        const opens = q.open || [], highs = q.high || [], lows = q.low || [], closes = q.close || [];
        const bars = [];
        for (let i = 0; i < ts.length; i++) {
            const c = closes[i];
            if (c == null || !isFinite(c)) continue;
            const o = (opens[i] != null && isFinite(opens[i])) ? opens[i] : c;
            const h = (highs[i] != null && isFinite(highs[i])) ? highs[i] : Math.max(o, c);
            const l = (lows[i] != null && isFinite(lows[i])) ? lows[i] : Math.min(o, c);
            bars.push({ tSec: ts[i], o, h, l, c });
        }
        return { meta: r.meta || {}, bars };
    }

    // Yahoo Finance 1分K 平行分段抓取（Yahoo 單次請求上限約 7 天，最高回溯約 29 天）
    async function chFetchYahoo1mRange(symbol, startSec, endSec) {
        const nowSec = Math.floor(Date.now() / 1000);
        const s1 = Math.max(startSec, nowSec - 29 * 86400);
        const s2 = Math.min(endSec, nowSec + 3600);
        if (s2 <= s1) return [];
        const step = Math.floor(6.5 * 86400);
        const promises = [];
        for (let cur = s1; cur < s2; cur += step) {
            const segEnd = Math.min(s2, cur + step);
            promises.push(chFetchYahooChart(symbol, `period1=${cur}&period2=${segEnd}&interval=1m`).catch(() => null));
        }
        const results = await Promise.all(promises);
        const map = new Map();
        results.forEach(r => {
            if (!r || !r.bars) return;
            for (let i = 0; i < r.bars.length; i++) map.set(r.bars[i].tSec, r.bars[i]);
        });
        return [...map.values()].sort((a, b) => a.tSec - b.tSec);
    }

    // Yahoo Finance 多層粒度級聯抓取：1m (近29天) → 5m/15m/30m (近59天) → 60m (近729天)
    async function chFetchYahooIntradayCascade(symbol, startSec, endSec) {
        const nowSec = Math.floor(Date.now() / 1000);
        const p5mStart = Math.max(startSec, nowSec - 59 * 86400);
        const p60mStart = Math.max(startSec, nowSec - 729 * 86400);

        const [bars1m, res5mOrFallback, res60m] = await Promise.all([
            (endSec > nowSec - 29 * 86400) ? chFetchYahoo1mRange(symbol, startSec, endSec).catch(() => []) : Promise.resolve([]),
            (endSec > nowSec - 59 * 86400 && p5mStart < endSec) ? (async () => {
                for (const intv of ['5m', '15m', '30m']) {
                    try {
                        const r = await chFetchYahooChart(symbol, `period1=${p5mStart}&period2=${Math.min(endSec, nowSec + 3600)}&interval=${intv}`);
                        if (r && r.bars && r.bars.length > 0) return { gran: intv, bars: r.bars };
                    } catch (e) {}
                }
                return { gran: '5m', bars: [] };
            })() : Promise.resolve({ gran: '5m', bars: [] }),
            (endSec > nowSec - 729 * 86400 && p60mStart < endSec)
                ? chFetchYahooChart(symbol, `period1=${p60mStart}&period2=${Math.min(endSec, nowSec + 3600)}&interval=60m`).catch(() => null)
                : Promise.resolve(null)
        ]);

        return {
            bars1m: bars1m || [],
            midGran: res5mOrFallback ? res5mOrFallback.gran : '5m',
            barsMid: (res5mOrFallback && res5mOrFallback.bars) || [],
            bars60m: (res60m && res60m.bars) || []
        };
    }

    // 若使用者直接輸入純數字台股代號（如 2330），自動嘗試 2330.TW / 2330.TWO
    function buildTickerCandidates(rawSymbol) {
        const s = String(rawSymbol || '').trim().toUpperCase();
        if (/^\d{4,6}[A-Z]?$/.test(s)) return [`${s}.TW`, `${s}.TWO`, s];
        return [s];
    }

    function groupBarsByMarketDay(bars, tz) {
        const dayMap = new Map();
        for (let i = 0; i < bars.length; i++) {
            const b = bars[i];
            const { dateStr } = utcSecToMarketDateParts(b.tSec, tz);
            let arr = dayMap.get(dateStr);
            if (!arr) { arr = []; dayMap.set(dateStr, arr); }
            arr.push(b);
        }
        return dayMap;
    }

    // 核心組裝函式：抓取 [startSec, endSec] 區間所有交易日資料並回傳排序後的 days 陣列（新 → 舊）
    async function fetchCardHistoryWindow(rawSymbol, startSec, endSec) {
        const candidates = buildTickerCandidates(rawSymbol);
        let resolvedSymbol = candidates[0];
        let yahooDailyRes = null;

        // 先透過輕量的 1d 日K請求確認有效代號、交易所時區與官方日K基準（往前多抓 20 天供最舊一日計算昨收）
        const dailyLookbackSec = startSec - 20 * 86400;
        for (const cand of candidates) {
            try {
                const r = await chFetchYahooChart(cand, `period1=${dailyLookbackSec}&period2=${endSec + 86400}&interval=1d`);
                if (r && r.bars && r.bars.length > 0) {
                    resolvedSymbol = cand;
                    yahooDailyRes = r;
                    break;
                }
            } catch (e) {}
        }

        const exchangeTz = (yahooDailyRes && yahooDailyRes.meta && yahooDailyRes.meta.exchangeTimezoneName) || guessDefaultTimezone(resolvedSymbol);
        const tryAlpaca = canAttemptAlpacaForSymbol(resolvedSymbol);

        let alpacaDailyBars = [];
        let alpacaIntraday = null;
        let yahooRecent1m = [];
        let yahooCascade = null;

        if (tryAlpaca) {
            const cfg = simGetAlpacaConfig();
            const [alpDaily, alpIntra, yhRecent] = await Promise.all([
                chFetchAlpacaSegment(resolvedSymbol, dailyLookbackSec, endSec, '1Day', cfg.rthOnly !== false).catch(() => []),
                chFetchAlpacaIntradayRange(resolvedSymbol, startSec, endSec).catch(() => null),
                chFetchYahooChart(resolvedSymbol, `range=5d&interval=1m`).catch(() => null)
            ]);
            alpacaDailyBars = alpDaily || [];
            alpacaIntraday = alpIntra;
            yahooRecent1m = (yhRecent && yhRecent.bars) || [];
        }

        // 若未使用 Alpaca、Alpaca 失敗，或 Alpaca（如 IEX 源）有缺漏天數，再啟動 Yahoo 多粒度級聯補齊
        if (!alpacaIntraday || !alpacaIntraday.bars || alpacaIntraday.bars.length === 0) {
            yahooCascade = await chFetchYahooIntradayCascade(resolvedSymbol, startSec, endSec);
        }

        // 建立日K基準表（優先 Alpaca 1Day，缺漏或最新盤中由 Yahoo 1d 補齊）
        const dailyMap = new Map(); // dateStr -> { o, h, l, c, source }
        if (yahooDailyRes && yahooDailyRes.bars) {
            for (let i = 0; i < yahooDailyRes.bars.length; i++) {
                const b = yahooDailyRes.bars[i];
                const { dateStr } = utcSecToMarketDateParts(b.tSec, exchangeTz);
                dailyMap.set(dateStr, { o: b.o, h: b.h, l: b.l, c: b.c, source: 'Yahoo' });
            }
        }
        if (alpacaDailyBars.length > 0) {
            for (let i = 0; i < alpacaDailyBars.length; i++) {
                const b = alpacaDailyBars[i];
                // Alpaca 1Day 時間戳為當日 04:00/05:00 UTC（即美東 00:00），直接轉美東日期即可
                const { dateStr } = utcSecToMarketDateParts(b.tSec + 43200, 'America/New_York');
                const existingYh = dailyMap.get(dateStr);
                // 若為今天且離現在不到 20 分鐘（Alpaca SIP 15 分鐘延遲保護窗），保留最新收盤價由盤中補齊
                dailyMap.set(dateStr, { o: b.o, h: b.h, l: b.l, c: b.c, source: 'Alpaca', yhFallback: existingYh || null });
            }
        }

        // 依交易所日期分組各來源盤中 K 棒
        const alpDayBars = alpacaIntraday ? groupBarsByMarketDay(alpacaIntraday.bars, exchangeTz) : new Map();
        const yhRecent1mDay = yahooRecent1m.length ? groupBarsByMarketDay(yahooRecent1m, exchangeTz) : new Map();

        // 檢查若使用 Alpaca 時是否有部分交易日缺少盤中資料（例如 IEX 冷門日或 2016 以前），若有則補抓 Yahoo 級聯作為後援
        const cutoffDateStr = utcSecToMarketDateParts(startSec, exchangeTz).dateStr;
        if (alpacaIntraday && !yahooCascade) {
            let missingCount = 0;
            for (const dStr of dailyMap.keys()) {
                if (dStr >= cutoffDateStr && !alpDayBars.has(dStr) && !yhRecent1mDay.has(dStr)) {
                    missingCount++;
                }
            }
            if (missingCount > 0) {
                yahooCascade = await chFetchYahooIntradayCascade(resolvedSymbol, startSec, endSec).catch(() => null);
            }
        }

        const yh1mDay = yahooCascade ? groupBarsByMarketDay(yahooCascade.bars1m, exchangeTz) : new Map();
        const yhMidDay = yahooCascade ? groupBarsByMarketDay(yahooCascade.barsMid, exchangeTz) : new Map();
        const yh60mDay = yahooCascade ? groupBarsByMarketDay(yahooCascade.bars60m, exchangeTz) : new Map();

        // 若今天剛開盤，盤中已有 K 棒但 1d 日K尚未出現該日期，也把盤中出現的日期納入集合
        for (const m of [alpDayBars, yhRecent1mDay, yh1mDay, yhMidDay, yh60mDay]) {
            for (const [dStr, arr] of m.entries()) {
                if (!dailyMap.has(dStr) && arr.length > 0) {
                    let hi = -Infinity, lo = Infinity;
                    for (let i = 0; i < arr.length; i++) {
                        if (arr[i].h > hi) hi = arr[i].h;
                        if (arr[i].l < lo) lo = arr[i].l;
                    }
                    dailyMap.set(dStr, { o: arr[0].o, h: hi, l: lo, c: arr[arr.length - 1].c, source: 'Intraday' });
                }
            }
        }

        const allSortedDates = [...dailyMap.keys()].sort(); // 舊 → 新，方便精準帶入前一交易日收盤價 prevClose
        if (allSortedDates.length === 0) {
            return { symbol: resolvedSymbol, exchangeTz, days: [], earliestSec: startSec };
        }

        const latestDateStr = allSortedDates[allSortedDates.length - 1];
        const daysAsc = [];

        for (let idx = 0; idx < allSortedDates.length; idx++) {
            const dStr = allSortedDates[idx];
            const dRec = dailyMap.get(dStr);

            // 挑選該日最佳盤中序列：Alpaca 優先（並在最新一日自動補上 Alpaca 15 分鐘延遲窗後的 Yahoo 1m）→ Yahoo 1m → 5m/15m/30m → 60m → 1d
            let intradayBars = null;
            let gran = '1d';
            let dataSource = dRec.source || 'Yahoo';

            if (alpDayBars.has(dStr) && alpDayBars.get(dStr).length > 0) {
                intradayBars = alpDayBars.get(dStr).slice();
                gran = alpacaIntraday.gran || '1m';
                dataSource = 'Alpaca';
                // 若 Yahoo 近 5 日 1m 有比 Alpaca 最後一根更新的盤中即時棒（補足免費 SIP 最後 15 分鐘空白），無縫接在尾端
                if (gran === '1m' && yhRecent1mDay.has(dStr)) {
                    const lastAlpSec = intradayBars[intradayBars.length - 1].tSec;
                    const extra = yhRecent1mDay.get(dStr).filter(b => b.tSec > lastAlpSec);
                    if (extra.length > 0) {
                        intradayBars = intradayBars.concat(extra);
                        dataSource = 'Alpaca+Yahoo';
                    }
                }
            } else if (yhRecent1mDay.has(dStr) && yhRecent1mDay.get(dStr).length > 0) {
                intradayBars = yhRecent1mDay.get(dStr);
                gran = '1m';
                dataSource = 'Yahoo';
            } else if (yh1mDay.has(dStr) && yh1mDay.get(dStr).length > 0) {
                intradayBars = yh1mDay.get(dStr);
                gran = '1m';
                dataSource = 'Yahoo';
            } else if (yhMidDay.has(dStr) && yhMidDay.get(dStr).length > 0) {
                intradayBars = yhMidDay.get(dStr);
                gran = (yahooCascade && yahooCascade.midGran) || '5m';
                dataSource = 'Yahoo';
            } else if (yh60mDay.has(dStr) && yh60mDay.get(dStr).length > 0) {
                intradayBars = yh60mDay.get(dStr);
                gran = '60m';
                dataSource = 'Yahoo';
            }

            let open = dRec.o, high = dRec.h, low = dRec.l, close = dRec.c;
            // 最新一個交易日若盤中有更新價格（或 Alpaca 延遲時由 Yahoo 即時補齊），確保最高/最低/最新價同步反映
            if (dStr === latestDateStr && intradayBars && intradayBars.length > 0) {
                const lastIntra = intradayBars[intradayBars.length - 1];
                let iHigh = -Infinity, iLow = Infinity;
                for (let k = 0; k < intradayBars.length; k++) {
                    if (intradayBars[k].h > iHigh) iHigh = intradayBars[k].h;
                    if (intradayBars[k].l < iLow) iLow = intradayBars[k].l;
                }
                if (iHigh > high) high = iHigh;
                if (iLow < low) low = iLow;
                if (dRec.yhFallback && dataSource === 'Alpaca+Yahoo') {
                    close = lastIntra.c;
                }
            }

            if (!intradayBars || intradayBars.length === 0) {
                const baseTs = Math.floor(Date.parse(dStr + 'T12:00:00Z') / 1000);
                intradayBars = [
                    { tSec: baseTs - 3600, o: open, h: high, l: low, c: open },
                    { tSec: baseTs + 3600, o: open, h: high, l: low, c: close }
                ];
                gran = '1d';
            }

            const prevClose = idx > 0 ? daysAsc[idx - 1].close : open;
            const changePct = (prevClose && prevClose > 0) ? ((close - prevClose) / prevClose) * 100 : 0;
            const isUp = (prevClose && prevClose > 0) ? (close >= prevClose) : (close >= open);

            daysAsc.push({
                dateStr: dStr,
                year: dStr.slice(0, 4),
                mmdd: `${dStr.slice(5, 7)}/${dStr.slice(8, 10)}`,
                open,
                high,
                low,
                close,
                prevClose,
                changePct,
                isUp,
                isCandleUp: Math.abs(close - open) > 1e-9 ? (close > open) : isUp,
                granularity: gran,
                source: dataSource,
                bars: intradayBars
            });
        }

        // 僅保留選定區間起點（cutoffDateStr）以後的交易日，並反轉為「由新到舊」排列
        const visibleDays = daysAsc.filter(d => d.dateStr >= cutoffDateStr).reverse();
        return {
            symbol: resolvedSymbol,
            exchangeTz,
            days: visibleDays,
            earliestSec: startSec
        };
    }

    async function loadCardHistoryData(rawTicker, forceRefresh) {
        const listEl = document.getElementById('ch-list-wrap');
        if (!listEl) return;

        const cleanTicker = String(rawTicker || '').trim().toUpperCase();
        if (!cleanTicker) return;

        if (!forceRefresh && chDataCache.has(cleanTicker)) {
            const cached = chDataCache.get(cleanTicker);
            if (Date.now() - cached.loadedAt < CH_CACHE_TTL_MS) {
                renderCardHistoryRows(cached);
                return;
            }
        }

        const myToken = ++chLoadToken;
        listEl.innerHTML = `<div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; padding:60px 20px; color:#888; font-size:12.5px;">
            <i class="fa-solid fa-spinner fa-spin" style="font-size:20px; color:var(--color-acc);"></i>
            <span>正在一次性載入 <b style="color:#fff;">${escapeHtml(cleanTicker)}</b> 近一年歷史行情...</span>
        </div>`;

        try {
            const nowSec = Math.floor(Date.now() / 1000);
            const oneYearAgoSec = nowSec - 366 * 86400;
            const payload = await fetchCardHistoryWindow(cleanTicker, oneYearAgoSec, nowSec);
            if (myToken !== chLoadToken) return;

            if (!payload.days || payload.days.length === 0) {
                listEl.innerHTML = `<div style="text-align:center; color:#777; font-size:13px; padding:60px 20px;">
                    查無 <b style="color:#ccc;">${escapeHtml(cleanTicker)}</b> 的歷史資料，請確認代號是否正確
                </div>`;
                return;
            }

            // 若輸入純數字自動補上 .TW/.TWO，同步回輸入框與快取鍵
            if (payload.symbol !== cleanTicker) {
                chCurrentTicker = payload.symbol;
                const inp = document.getElementById('ch-ticker-input');
                if (inp) inp.value = payload.symbol;
            }

            payload.loadedAt = Date.now();
            if (chDataCache.size >= 12) {
                const oldestKey = chDataCache.keys().next().value;
                chDataCache.delete(oldestKey);
            }
            chDataCache.set(payload.symbol, payload);
            if (payload.symbol !== cleanTicker) chDataCache.set(cleanTicker, payload);

            renderCardHistoryRows(payload);
        } catch (err) {
            if (myToken !== chLoadToken) return;
            listEl.innerHTML = `<div style="display:flex; flex-direction:column; align-items:center; gap:10px; padding:60px 20px; color:var(--color-sell); font-size:12.5px; text-align:center;">
                <span><i class="fa-solid fa-triangle-exclamation"></i> 歷史資料載入失敗</span>
                <button type="button" onclick="loadCardHistoryData('${escapeHtml(cleanTicker)}', true)" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.2); color:#fff; padding:6px 14px; border-radius:6px; font-size:12px; cursor:pointer; font-weight:bold;"><i class="fa-solid fa-rotate-right"></i> 重試</button>
            </div>`;
        }
    }
    window.loadCardHistoryData = loadCardHistoryData;

    // ============================================================
    // 5. 繪製 4:3 迷你折線圖 SVG ＆ 固定尺寸日K棒 SVG ＆ 條狀清單
    // ============================================================
    function downsampleDayPrices(bars, finalClose) {
        if (!bars || bars.length === 0) return [finalClose, finalClose];
        if (bars.length === 1) return [bars[0].o, finalClose];
        const MAX_PTS = 52;
        if (bars.length <= MAX_PTS) {
            const arr = bars.map(b => b.c);
            arr[arr.length - 1] = finalClose;
            return arr;
        }
        // 等距分桶並保留各桶極值與首尾，確保在 64x48 小圖中不遺失當日最高／最低尖峰
        const out = [bars[0].c];
        const buckets = Math.floor((MAX_PTS - 2) / 2);
        const step = (bars.length - 2) / buckets;
        for (let i = 0; i < buckets; i++) {
            const s = 1 + Math.floor(i * step);
            const e = Math.min(bars.length - 2, 1 + Math.floor((i + 1) * step));
            let minIdx = s, maxIdx = s;
            for (let j = s; j <= e; j++) {
                if (bars[j].c < bars[minIdx].c) minIdx = j;
                if (bars[j].c > bars[maxIdx].c) maxIdx = j;
            }
            if (minIdx === maxIdx) {
                out.push(bars[minIdx].c);
            } else if (minIdx < maxIdx) {
                out.push(bars[minIdx].c, bars[maxIdx].c);
            } else {
                out.push(bars[maxIdx].c, bars[minIdx].c);
            }
        }
        out.push(finalClose);
        return out;
    }

    function buildMiniLineSvg(day) {
        const pts = downsampleDayPrices(day.bars, day.close);
        const W = 64, H = 48, PAD_Y = 4, DRAW_H = H - PAD_Y * 2;
        let minP = Infinity, maxP = -Infinity;
        for (let i = 0; i < pts.length; i++) {
            if (pts[i] < minP) minP = pts[i];
            if (pts[i] > maxP) maxP = pts[i];
        }
        const span = maxP - minP;
        const n = pts.length;
        const coords = new Array(n);
        for (let i = 0; i < n; i++) {
            const x = 1 + (n > 1 ? (i / (n - 1)) * (W - 2) : (W - 2) / 2);
            const y = span > 1e-9 ? (PAD_Y + ((maxP - pts[i]) / span) * DRAW_H) : (H / 2);
            coords[i] = `${x.toFixed(1)},${y.toFixed(1)}`;
        }
        const linePath = 'M' + coords.join('L');
        const areaPath = `${linePath}L${(W - 1).toFixed(1)},${H}L1.0,${H}Z`;
        const strokeVar = day.isUp ? 'var(--color-up)' : 'var(--color-down)';
        const gradId = day.isUp ? 'ch-mini-grad-up' : 'ch-mini-grad-down';

        return `<svg viewBox="0 0 64 48" preserveAspectRatio="none" aria-hidden="true">
            <path d="${areaPath}" fill="url(#${gradId})"></path>
            <path d="${linePath}" fill="none" style="stroke:${strokeVar};" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path>
        </svg>`;
    }

    function buildDailyKBarSvg(day) {
        const H = 48, PAD_Y = 4, DRAW_H = H - PAD_Y * 2;
        const colorVar = day.isCandleUp ? 'var(--color-up)' : 'var(--color-down)';
        const span = day.high - day.low;

        if (!(span > 1e-9)) {
            return `<svg viewBox="0 0 16 48" aria-hidden="true">
                <rect x="3" y="23" width="10" height="2" rx="1" style="fill:${colorVar};"></rect>
            </svg>`;
        }

        const topVal = Math.max(day.open, day.close);
        const botVal = Math.min(day.open, day.close);
        let yTop = PAD_Y + ((day.high - topVal) / span) * DRAW_H;
        const yBot = PAD_Y + ((day.high - botVal) / span) * DRAW_H;
        const bodyH = Math.max(2.2, yBot - yTop);
        if (yTop + bodyH > PAD_Y + DRAW_H) yTop = PAD_Y + DRAW_H - bodyH;

        return `<svg viewBox="0 0 16 48" aria-hidden="true">
            <line x1="8" y1="${PAD_Y}" x2="8" y2="${PAD_Y + DRAW_H}" stroke-width="1.6" stroke-linecap="round" style="stroke:${colorVar};"></line>
            <rect x="3" y="${yTop.toFixed(1)}" width="10" height="${bodyH.toFixed(1)}" rx="1.2" style="fill:${colorVar};"></rect>
        </svg>`;
    }

    function renderCardHistoryRows(payload) {
        const listEl = document.getElementById('ch-list-wrap');
        if (!listEl) return;
        updateChRowHeight();

        const sym = escapeHtml(payload.symbol);
        const html = payload.days.map((day, idx) => {
            const sign = day.changePct >= 0 ? '+' : '';
            const pctStr = `${sign}${day.changePct.toFixed(2)}%`;
            const pillClass = day.isUp ? 'up' : 'down';

            return `<div class="ch-row" id="ch-row-${day.dateStr}" data-date="${day.dateStr}" onclick="openCardHistoryDayDetail('${sym}', ${idx})">
                <div class="ch-row-left">
                    <div class="ch-date-col">
                        <span class="ch-date-year">${day.year}</span>
                        <span class="ch-date-md">${day.mmdd}</span>
                    </div>
                    <div class="ch-ohlc-col">
                        <div class="ch-ohlc-line"><span class="ch-ohlc-lbl">開</span><span class="ch-ohlc-val">${day.open.toFixed(2)}</span></div>
                        <div class="ch-ohlc-line"><span class="ch-ohlc-lbl">收</span><span class="ch-ohlc-val">${day.close.toFixed(2)}</span></div>
                        <div class="ch-ohlc-line"><span class="ch-ohlc-lbl">高</span><span class="ch-ohlc-val">${day.high.toFixed(2)}</span></div>
                        <div class="ch-ohlc-line"><span class="ch-ohlc-lbl">低</span><span class="ch-ohlc-val">${day.low.toFixed(2)}</span></div>
                    </div>
                </div>
                <div class="ch-row-right">
                    <div class="ch-mini-chart-box">${buildMiniLineSvg(day)}</div>
                    <div class="ch-kbar-box">${buildDailyKBarSvg(day)}</div>
                    <div class="ch-price-col">
                        <div class="ch-close-price">${day.close.toFixed(2)}</div>
                        <div class="ch-pct-pill ${pillClass}">${pctStr}</div>
                    </div>
                </div>
            </div>`;
        }).join('');

        listEl.innerHTML = html;
    }

    // ============================================================
    // 6. 日期跳轉器（如同「歷史帳本與撤銷管理」：跳轉並捲動高亮指定日期列）
    // ============================================================
    async function jumpCardHistoryToDate(dateStr) {
        if (!dateStr) return;
        const parts = dateStr.split('-').map(Number);
        const [y, m, d] = parts;
        if (parts.length !== 3 || parts.some(n => !Number.isFinite(n)) || y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return;

        let cached = chDataCache.get(chCurrentTicker);
        if (!cached || !cached.days || cached.days.length === 0) return;

        const targetDateSec = Math.floor(Date.parse(dateStr + 'T00:00:00Z') / 1000);
        const oldestLoadedStr = cached.days[cached.days.length - 1].dateStr;

        // 若使用者選擇的跳轉日期早於目前已載入的 1 年區間，自動往前擴充載入該歷史區段並無縫接上
        if (dateStr < oldestLoadedStr) {
            if (typeof triggerDynamicFeedback === 'function') {
                triggerDynamicFeedback(`正在載入 ${dateStr} 時期的歷史資料...`, 'gray', null, null);
            }
            try {
                const extendStartSec = Math.max(631152000, targetDateSec - 30 * 86400);
                const extraPayload = await fetchCardHistoryWindow(cached.symbol, extendStartSec, cached.earliestSec + 5 * 86400);
                if (extraPayload && extraPayload.days && extraPayload.days.length > 0) {
                    const existingSet = new Set(cached.days.map(x => x.dateStr));
                    const olderDays = extraPayload.days.filter(x => !existingSet.has(x.dateStr));
                    if (olderDays.length > 0) {
                        cached.days = cached.days.concat(olderDays).sort((a, b) => b.dateStr.localeCompare(a.dateStr));
                        cached.earliestSec = Math.min(cached.earliestSec, extendStartSec);
                        renderCardHistoryRows(cached);
                    }
                }
            } catch (e) {}
        }

        // days 由新到舊排序：找完全相符的日期；若當天休市則跳轉至最近的較早交易日（與歷史帳本一致）
        let matchDay = cached.days.find(item => item.dateStr === dateStr);
        let usedFallback = false;
        if (!matchDay) {
            matchDay = cached.days.find(item => item.dateStr < dateStr);
            usedFallback = !!matchDay;
        }
        if (!matchDay) {
            if (typeof triggerDynamicFeedback === 'function') {
                triggerDynamicFeedback('查無此日期（含之前）的歷史交易日資料', 'gray', null, null);
            }
            return;
        }
        if (usedFallback && typeof triggerDynamicFeedback === 'function') {
            triggerDynamicFeedback(`該日休市，已跳轉至最近的交易日 ${matchDay.dateStr.replace(/-/g, '/')}`, 'gray', null, null);
        }

        setTimeout(() => {
            const row = document.getElementById(`ch-row-${matchDay.dateStr}`);
            if (!row) return;
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            row.classList.remove('ch-row-flash');
            void row.offsetWidth;
            row.classList.add('ch-row-flash');
            setTimeout(() => row.classList.remove('ch-row-flash'), 1800);
        }, 40);
    }
    window.jumpCardHistoryToDate = jumpCardHistoryToDate;

    // ============================================================
    // 7. 點擊進入當日大頁面（圖表與下單區完全一致：K線/折線切換、縮放平移、十字線、按住預覽、空白鍵/雙指區間比較、買賣點標記、對標指數）
    // ============================================================
    const chDayTooltipConfig = {
        enabled: true,
        mode: 'index',
        intersect: false,
        callbacks: {
            title: function (context) { return context[0] ? context[0].label : ''; },
            label: function (context) {
                if (context.dataset.label === 'NAV_PCT') {
                    const v = context.parsed.y;
                    return `${chDayState.ticker}: ${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
                }
                if (context.dataset.label === 'BENCH_PCT') {
                    const v = context.parsed.y;
                    const meta = (typeof BENCHMARK_LIST !== 'undefined') ? BENCHMARK_LIST.find(b => b.symbol === selectedBenchmark) : null;
                    return `${meta ? meta.name : '大盤'}: ${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
                }
                if (context.dataset.label === 'Wick') return null;

                if (context.dataset.label === 'BuyMarker' || context.dataset.label === 'SellMarker') {
                    if (context.parsed.y === null || context.parsed.y === undefined) return null;
                    const info = chDayTradeMarkerInfo[context.dataIndex];
                    const recs = info ? (context.dataset.label === 'BuyMarker' ? info.buys : info.sells) : null;
                    if (!recs || recs.length === 0) return null;
                    const tag = context.dataset.label === 'BuyMarker' ? '🟢 買進' : '🔴 賣出';
                    return recs.map(r => `${tag}: $${r.price.toFixed(2)} x ${r.shares}股`);
                }

                const type = document.getElementById('cfg-chart-type') ? document.getElementById('cfg-chart-type').value : 'KLINE';
                if (type === 'KLINE' && context.dataset.label === 'Body') {
                    const ohlc = window.chDayChartData.ohlc[context.dataIndex];
                    if (ohlc) return [`開: $${ohlc.o.toFixed(2)}`, `高: $${ohlc.h.toFixed(2)}`, `低: $${ohlc.l.toFixed(2)}`, `收: $${ohlc.c.toFixed(2)}`];
                }

                const val = context.parsed.y !== undefined ? context.parsed.y : context.raw;
                return typeof val === 'number' ? `價: $${val.toFixed(2)}` : '';
            }
        }
    };

    const chDayCanvas = document.getElementById('cardHistoryDayChart');
    if (chDayCanvas && typeof Chart !== 'undefined') {
        window.cardHistoryDayChart = new Chart(chDayCanvas.getContext('2d'), {
            type: 'line',
            data: { labels: [], datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                events: ['mousedown', 'mouseup', 'mousemove', 'mouseout', 'touchstart', 'touchmove', 'touchend', 'touchcancel'],
                interaction: { mode: 'index', intersect: false },
                layout: { padding: { top: 15, bottom: 15, left: 10, right: 10 } },
                plugins: { legend: { display: false }, tooltip: chDayTooltipConfig },
                scales: {
                    x: { grid: { display: false }, offset: true },
                    y: { beginAtZero: false, grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { count: 5 }, grace: '10%' }
                }
            }
        });
        if (typeof attachChartZoomGestures === 'function') {
            attachChartZoomGestures(chDayCanvas, window.cardHistoryDayChart);
        }
    }

    function granToMinutes(g) {
        if (g === '1m') return 1;
        if (g === '5m') return 5;
        if (g === '15m') return 15;
        if (g === '30m') return 30;
        if (g === '60m') return 60;
        return 1440;
    }

    function getAvailableDayGranularities(baseGran) {
        const baseMin = granToMinutes(baseGran);
        if (baseMin >= 1440) return [{ id: '1d', label: '日K' }];
        const all = [
            { id: '1m', label: '1分', min: 1 },
            { id: '5m', label: '5分', min: 5 },
            { id: '15m', label: '15分', min: 15 },
            { id: '60m', label: '60分', min: 60 }
        ];
        const filtered = all.filter(x => x.min >= baseMin);
        if (!filtered.some(x => x.id === baseGran)) {
            filtered.unshift({ id: baseGran, label: baseGran.replace('m', '分'), min: baseMin });
        }
        return filtered;
    }

    function aggregateDayBars(bars, targetGran, baseGran) {
        if (!bars || !bars.length) return [];
        const baseMin = granToMinutes(baseGran);
        const targetMin = granToMinutes(targetGran);
        if (targetMin <= baseMin || targetMin >= 1440) return bars.slice();

        const bucketSec = targetMin * 60;
        const out = [];
        let curBucket = null;
        let curBar = null;

        for (let i = 0; i < bars.length; i++) {
            const b = bars[i];
            const bKey = Math.floor(b.tSec / bucketSec) * bucketSec;
            if (bKey !== curBucket) {
                if (curBar) out.push(curBar);
                curBucket = bKey;
                curBar = { tSec: b.tSec, o: b.o, h: b.h, l: b.l, c: b.c };
            } else {
                if (b.h > curBar.h) curBar.h = b.h;
                if (b.l < curBar.l) curBar.l = b.l;
                curBar.c = b.c;
            }
        }
        if (curBar) out.push(curBar);
        return out;
    }

    function formatMarketHHMM(tSec, tz, gran) {
        if (gran === '1d') {
            const p = utcSecToMarketDateParts(tSec, tz);
            return p.mmdd;
        }
        const localSec = tSec + getTzOffsetSec(tz, tSec);
        const d = new Date(localSec * 1000);
        return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    }

    function buildChDayTradeMarkers(data, ticker) {
        chDayTradeMarkerInfo = {};
        if (typeof showTradeMarkersOnChart === 'undefined' || !showTradeMarkersOnChart) return [];
        if (!data.timestamps || data.timestamps.length === 0 || !state || !state.ledger) return [];

        const tMin = data.timestamps[0] - 3600000;
        const tMax = data.timestamps[data.timestamps.length - 1] + 3600000;
        const records = state.ledger.filter(r => r.ticker === ticker && r.timestamp >= tMin && r.timestamp <= tMax);
        if (records.length === 0) return [];

        const ts = data.timestamps;
        const avgGap = ts.length > 1 ? (ts[ts.length - 1] - ts[0]) / (ts.length - 1) : 3600000;
        const tolerance = Math.max(avgGap * 1.5, 3600000);

        const buyData = new Array(ts.length).fill(null);
        const sellData = new Array(ts.length).fill(null);
        let hasBuy = false, hasSell = false;

        records.forEach(r => {
            let bestIdx = -1, bestDiff = Infinity;
            for (let i = 0; i < ts.length; i++) {
                const diff = Math.abs(ts[i] - r.timestamp);
                if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
            }
            if (bestIdx === -1 || bestDiff > tolerance) return;
            const info = chDayTradeMarkerInfo[bestIdx] || (chDayTradeMarkerInfo[bestIdx] = { buys: [], sells: [] });
            if (r.action === 'BUY') { info.buys.push(r); buyData[bestIdx] = data.prices[bestIdx]; hasBuy = true; }
            else { info.sells.push(r); sellData[bestIdx] = data.prices[bestIdx]; hasSell = true; }
        });

        const rootStyle = getComputedStyle(document.documentElement);
        const buyColor = rootStyle.getPropertyValue('--color-buy').trim() || '#00ffaa';
        const sellColor = rootStyle.getPropertyValue('--color-sell').trim() || '#ff4560';

        const out = [];
        if (hasBuy) {
            out.push({
                label: 'BuyMarker', type: 'line', data: buyData, showLine: false, spanGaps: false,
                pointStyle: 'triangle', rotation: 0, pointRadius: 7, pointHoverRadius: 9,
                pointBackgroundColor: buyColor, pointBorderColor: '#fff', pointBorderWidth: 1.5, order: -1
            });
        }
        if (hasSell) {
            out.push({
                label: 'SellMarker', type: 'line', data: sellData, showLine: false, spanGaps: false,
                pointStyle: 'triangle', rotation: 180, pointRadius: 7, pointHoverRadius: 9,
                pointBackgroundColor: sellColor, pointBorderColor: '#fff', pointBorderWidth: 1.5, order: -1
            });
        }
        return out;
    }

    async function fetchChDayBenchmarkIfNeeded() {
        chDayState.benchPrices = [];
        chDayState.benchTimestamps = [];
        if (typeof selectedBenchmark === 'undefined' || !selectedBenchmark) return;

        const cached = chDataCache.get(chDayState.ticker);
        const day = cached && cached.days ? cached.days[chDayState.dayIndex] : null;
        if (!day || !day.bars || !day.bars.length) return;

        const myToken = ++chDayState.benchToken;
        const p1 = day.bars[0].tSec - 7200;
        const p2 = day.bars[day.bars.length - 1].tSec + 7200;
        for (const intv of ['1m', '5m', '15m', '60m', '1d']) {
            try {
                const r = await chFetchYahooChart(selectedBenchmark, `period1=${p1}&period2=${p2}&interval=${intv}`);
                if (myToken !== chDayState.benchToken) return;
                if (r && r.bars && r.bars.length > 1) {
                    chDayState.benchPrices = r.bars.map(b => b.c);
                    chDayState.benchTimestamps = r.bars.map(b => b.tSec * 1000);
                    renderCardHistoryDayChart(false);
                    return;
                }
            } catch (e) {}
        }
    }

    function syncChDayToolbarButtons(day) {
        const tfGroup = document.getElementById('ch-day-tf-group');
        if (!tfGroup) return;

        const opts = getAvailableDayGranularities(day.granularity);
        if (!opts.some(o => o.id === chDayState.granularity)) {
            chDayState.granularity = opts[0].id;
        }

        tfGroup.innerHTML = `<div class="tf-active-bg" id="ch-day-tf-active-bg"></div>` +
            opts.map(o => `<button type="button" class="tf-btn ${o.id === chDayState.granularity ? 'active' : ''}" data-gran="${o.id}">${o.label}</button>`).join('');

        const btns = Array.from(tfGroup.querySelectorAll('.tf-btn'));
        const activeBg = document.getElementById('ch-day-tf-active-bg');
        btns.forEach((btn, idx) => {
            btn.addEventListener('click', () => {
                if (activeBg) {
                    activeBg.style.transition = 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), width 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
                    activeBg.style.width = `${btn.offsetWidth}px`;
                    activeBg.style.transform = `translateX(${btn.offsetLeft}px)`;
                }
                btns.forEach((b, i) => b.classList.toggle('active', i === idx));
                chDayState.granularity = btn.dataset.gran;
                prepareChDaySeriesAndRender(true);
            });
        });

        setTimeout(() => {
            if (!activeBg) return;
            const activeIdx = btns.findIndex(b => b.classList.contains('active'));
            if (activeIdx >= 0 && btns[activeIdx].offsetWidth > 0) {
                activeBg.style.transition = 'none';
                activeBg.style.width = `${btns[activeIdx].offsetWidth}px`;
                activeBg.style.transform = `translateX(${btns[activeIdx].offsetLeft}px)`;
            }
        }, 40);

        const eyeBtn = document.getElementById('ch-day-trade-marker-btn');
        const eyeIcon = document.getElementById('ch-day-trade-marker-icon');
        if (eyeBtn) eyeBtn.classList.toggle('active', !!showTradeMarkersOnChart);
        if (eyeIcon) eyeIcon.className = showTradeMarkersOnChart ? 'fa-solid fa-eye' : 'fa-regular fa-eye';

        const benchBtn = document.getElementById('ch-day-benchmark-btn');
        if (benchBtn) benchBtn.classList.toggle('active', !!selectedBenchmark);
    }

    function buildChDaySeriesData(cached, day, chartType, gran) {
        const useFinestForLine = (chartType === 'LINE' && gran === day.granularity);
        const rawBars = useFinestForLine
            ? day.bars.slice()
            : aggregateDayBars(day.bars, gran, day.granularity);

        let prices = rawBars.map(b => b.c);
        let ohlc = rawBars.map(b => ({ o: b.o, h: b.h, l: b.l, c: b.c }));
        let timestamps = rawBars.map(b => b.tSec * 1000);

        if (useFinestForLine && prices.length > 100 && typeof resampleTo100Nodes === 'function') {
            const resampled = resampleTo100Nodes(timestamps, prices, ohlc);
            prices = resampled.prices;
            ohlc = resampled.ohlc;
            timestamps = resampled.timestamps;
        }

        const labels = timestamps.map(tMs => formatMarketHHMM(Math.floor(tMs / 1000), cached.exchangeTz, day.granularity));
        const seriesKey = `${chDayState.ticker}|${day.dateStr}|${chartType}|${gran}`;
        const isNewSeries = window.chDayChartData._seriesKey !== seriesKey;

        window.chDayChartData = {
            _seriesKey: seriesKey,
            labels,
            prices,
            ohlc,
            timestamps,
            dayInfo: day
        };

        if (isNewSeries && window.cardHistoryDayChart && typeof resetChartZoom === 'function') {
            resetChartZoom(window.cardHistoryDayChart);
        }
    }

    function prepareChDaySeriesAndRender(animate) {
        const cached = chDataCache.get(chDayState.ticker);
        if (!cached || !cached.days || chDayState.dayIndex < 0 || chDayState.dayIndex >= cached.days.length) return;
        const day = cached.days[chDayState.dayIndex];
        const chartType = document.getElementById('cfg-chart-type') ? document.getElementById('cfg-chart-type').value : 'KLINE';
        buildChDaySeriesData(cached, day, chartType, chDayState.granularity);
        renderCardHistoryDayChart(animate);
    }

    function renderCardHistoryDayChart(animate = true) {
        const chart = window.cardHistoryDayChart;
        if (!chart) return;

        const cached = chDataCache.get(chDayState.ticker);
        const day = cached && cached.days ? cached.days[chDayState.dayIndex] : null;
        if (!day) return;

        const showNodesEl = document.getElementById('cfg-node-show');
        const showNodes = showNodesEl ? showNodesEl.checked : false;
        const rawVal = document.getElementById('cfg-node-val') ? document.getElementById('cfg-node-val').value : 'All';
        const densityVal = (rawVal === 'All') ? 'All' : (parseInt(rawVal, 10) || 20);
        const chartType = document.getElementById('cfg-chart-type') ? document.getElementById('cfg-chart-type').value : 'KLINE';
        const isMobile = window.innerWidth <= 768;

        const expectedKey = `${chDayState.ticker}|${day.dateStr}|${chartType}|${chDayState.granularity}`;
        if (window.chDayChartData._seriesKey !== expectedKey) {
            buildChDaySeriesData(cached, day, chartType, chDayState.granularity);
        }

        // 同步下單區主圖表的所有座標軸外觀設定（時間軸、數值軸、字級）
        const timeAxisShowEl = document.getElementById('cfg-timeaxis-show');
        const timeAxisShow = timeAxisShowEl ? timeAxisShowEl.checked : true;
        chart.options.scales.x.display = !isMobile && timeAxisShow;
        if (!chart.options.scales.x.ticks) chart.options.scales.x.ticks = {};
        const timeAxisRaw = document.getElementById('cfg-timeaxis-val') ? document.getElementById('cfg-timeaxis-val').value : '8';
        if (timeAxisRaw === 'All') delete chart.options.scales.x.ticks.maxTicksLimit;
        else chart.options.scales.x.ticks.maxTicksLimit = parseInt(timeAxisRaw, 10) || 8;

        if (!chart.options.scales.y.ticks) chart.options.scales.y.ticks = {};
        chart.options.scales.y.ticks.font = { size: isMobile ? 9 : 12 };
        const valueAxisShowEl = document.getElementById('cfg-valueaxis-show');
        chart.options.scales.y.ticks.display = valueAxisShowEl ? valueAxisShowEl.checked : true;
        const valueAxisRaw = document.getElementById('cfg-valueaxis-val') ? document.getElementById('cfg-valueaxis-val').value : '7';
        if (valueAxisRaw === 'All') delete chart.options.scales.y.ticks.maxTicksLimit;
        else chart.options.scales.y.ticks.maxTicksLimit = parseInt(valueAxisRaw, 10) || 7;

        const eyeBtn = document.getElementById('ch-day-trade-marker-btn');
        const eyeIcon = document.getElementById('ch-day-trade-marker-icon');
        if (eyeBtn) eyeBtn.classList.toggle('active', !!showTradeMarkersOnChart);
        if (eyeIcon) eyeIcon.className = showTradeMarkersOnChart ? 'fa-solid fa-eye' : 'fa-regular fa-eye';

        const benchBtn = document.getElementById('ch-day-benchmark-btn');
        if (benchBtn) benchBtn.classList.toggle('active', !!selectedBenchmark);

        const benchBar = document.getElementById('ch-day-benchmark-bar');
        if (benchBar) benchBar.style.display = 'none';

        const data = window.chDayChartData;
        chart.data.labels = data.labels;

        const granText = chDayState.granularity === '1d' ? '日K' : `${chDayState.granularity.replace('m', '分K')}`;
        const titlePrefix = chartType === 'KLINE' ? `${granText} 走勢` : '當日折線走勢';
        const srcBadge = `<span style="font-size:10.5px; color:#777; font-weight:normal; margin-left:6px;">(${escapeHtml(day.source)} · 原始${day.granularity})</span>`;

        // 對標比較模式（與下單區相同）
        const canOverlayBench = !!selectedBenchmark && chDayState.benchPrices.length > 1 && data.prices.length > 1;
        let benchOverlay = null;
        if (canOverlayBench) {
            const navBase = data.prices[0];
            const navPctData = data.prices.map(v => navBase ? ((v / navBase - 1) * 100) : 0);
            const bTs = chDayState.benchTimestamps, bPr = chDayState.benchPrices;
            const matchedB = data.timestamps.map(ts => {
                let best = 0, bestDiff = Infinity;
                for (let i = 0; i < bTs.length; i++) {
                    const diff = Math.abs(bTs[i] - ts);
                    if (diff < bestDiff) { bestDiff = diff; best = i; }
                }
                return bPr[best];
            });
            const bBase = matchedB[0];
            const benchPctData = matchedB.map(v => bBase ? ((v / bBase - 1) * 100) : 0);
            benchOverlay = { navBase, navPctData, benchPctData };
        }

        const titleEl = document.getElementById('ch-day-chart-title');
        if (benchOverlay) {
            if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-chart-line" style="color:var(--color-acc);"></i> <span style="margin-left:4px;">${escapeHtml(chDayState.ticker)}</span> 對標比較中 ${srcBadge}`;
            chart.options.scales.y.ticks.callback = function (v) { return (v >= 0 ? '+' : '') + v.toFixed(1) + '%'; };
            const markers = pctifyMarkerDatasets(buildChDayTradeMarkers(data, chDayState.ticker), benchOverlay.navBase);
            applyChartDatasets(chart, [
                { label: 'NAV_PCT', type: 'line', data: benchOverlay.navPctData, borderColor: '#00ffaa', backgroundColor: 'rgba(0, 255, 170, 0.05)', borderWidth: 1.5, tension: 0.2, fill: true, pointRadius: computePointRadiusArray(benchOverlay.navPctData.length, showNodes, densityVal) },
                { label: 'BENCH_PCT', type: 'line', data: benchOverlay.benchPctData, borderColor: '#feb019', backgroundColor: 'transparent', borderWidth: 2, borderDash: [4, 3], tension: 0.2, fill: false, pointRadius: 0 }
            ].concat(markers));

            if (benchBar) {
                const benchmarkMeta = (typeof BENCHMARK_LIST !== 'undefined') ? BENCHMARK_LIST.find(b => b.symbol === selectedBenchmark) : null;
                const navFinal = benchOverlay.navPctData[benchOverlay.navPctData.length - 1];
                const benchFinal = benchOverlay.benchPctData[benchOverlay.benchPctData.length - 1];
                const diffPct = navFinal - benchFinal, isAhead = diffPct >= 0;
                benchBar.style.display = 'flex';
                benchBar.innerHTML = `<span style="color:#888;">${escapeHtml(chDayState.ticker)} <span style="color:${navFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${navFinal >= 0 ? '+' : ''}${navFinal.toFixed(2)}%</span></span>
                    <span style="color:#888;">${benchmarkMeta ? escapeHtml(benchmarkMeta.name) : ''} <span style="color:${benchFinal >= 0 ? 'var(--color-up)' : 'var(--color-down)'}">${benchFinal >= 0 ? '+' : ''}${benchFinal.toFixed(2)}%</span></span>
                    <span style="font-weight:bold; color:${isAhead ? 'var(--color-up)' : 'var(--color-down)'};">${isAhead ? '領先大盤 ' : '落後大盤 '}${isAhead ? '+' : ''}${diffPct.toFixed(2)}%</span>`;
            }
        } else {
            const dotColor = day.isUp ? 'var(--color-up)' : 'var(--color-down)';
            if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-chart-line" style="color:${dotColor};"></i> <span style="margin-left:4px;">${escapeHtml(chDayState.ticker)}</span> <span>${titlePrefix}</span> ${srcBadge}`;
            chart.options.scales.y.ticks.callback = isMobile ? function (value) {
                if (Math.abs(value) >= 1000) return Math.round(value / 1000) + 'k';
                return Number(value).toFixed(value % 1 === 0 ? 0 : 2);
            } : function (value) { return value.toLocaleString(); };

            // 直接複用下單區的 getStockDatasets（支援 K線/折線、區間選取壓暗與區間獨立變色）
            const datasets = getStockDatasets(data, showNodes, densityVal, 'cardHistoryDayChart');
            // 單日折線圖沒有區間選取時，依「對比昨收」決定紅綠（與外層歷史清單完全一致）
            if (chartType === 'LINE' && datasets.length > 0 && !(chartIntervalSel && chartIntervalSel.active && chartIntervalSel.canvasId === 'cardHistoryDayChart')) {
                const rootStyle = getComputedStyle(document.documentElement);
                const upHex = rootStyle.getPropertyValue('--color-up').trim() || '#00ffaa';
                const downHex = rootStyle.getPropertyValue('--color-down').trim() || '#ff4560';
                const mainColor = day.isUp ? upHex : downHex;
                const mainFill = hexToRgba(mainColor, 0.05);
                datasets[0].borderColor = mainColor;
                datasets[0].backgroundColor = mainFill;
                datasets[0].pointBorderColor = mainColor;
                datasets[0].pointBackgroundColor = mainFill;
                datasets[0].pointHoverBorderColor = mainColor;
                datasets[0].pointHoverBackgroundColor = mainFill;
            }
            const markers = buildChDayTradeMarkers(data, chDayState.ticker);
            applyChartDatasets(chart, datasets.concat(markers));
        }

        chart.update(animate ? undefined : 'none');
    }
    window.renderCardHistoryDayChart = renderCardHistoryDayChart;

    function openCardHistoryDayDetail(symbol, dayIndex) {
        const cached = chDataCache.get(symbol) || chDataCache.get(chCurrentTicker);
        if (!cached || !cached.days || !cached.days[dayIndex]) return;

        chDayState.ticker = cached.symbol;
        chDayState.dayIndex = dayIndex;
        const day = cached.days[dayIndex];
        chDayState.dateStr = day.dateStr;
        chDayState.granularity = day.granularity || '1m';

        switchView('view-card-history-day', document.getElementById('menu-item-cards'));
        populateChDayHeaderAndChart(cached, dayIndex);
    }
    window.openCardHistoryDayDetail = openCardHistoryDayDetail;

    function populateChDayHeaderAndChart(cached, dayIndex) {
        const day = cached.days[dayIndex];
        document.getElementById('ch-day-symbol').innerText = cached.symbol;
        document.getElementById('ch-day-date-label').innerText = `${day.year}/${day.mmdd}`;
        document.getElementById('ch-day-ohlc-summary').innerHTML =
            `開 <b style="color:#ddd">${day.open.toFixed(2)}</b> · 收 <b style="color:#ddd">${day.close.toFixed(2)}</b> · 高 <b style="color:#ddd">${day.high.toFixed(2)}</b> · 低 <b style="color:#ddd">${day.low.toFixed(2)}</b> · 昨收 <b style="color:#aaa">${day.prevClose.toFixed(2)}</b>`;

        document.getElementById('ch-day-close-val').innerText = day.close.toFixed(2);
        const pctPill = document.getElementById('ch-day-pct-pill');
        pctPill.className = `ch-pct-pill ${day.isUp ? 'up' : 'down'}`;
        pctPill.innerText = `${day.changePct >= 0 ? '+' : ''}${day.changePct.toFixed(2)}%`;

        const prevBtn = document.getElementById('ch-day-prev-btn');
        const nextBtn = document.getElementById('ch-day-next-btn');
        if (prevBtn) prevBtn.disabled = (dayIndex >= cached.days.length - 1);
        if (nextBtn) nextBtn.disabled = (dayIndex <= 0);

        syncChDayToolbarButtons(day);
        prepareChDaySeriesAndRender(true);
        if (typeof selectedBenchmark !== 'undefined' && selectedBenchmark) {
            fetchChDayBenchmarkIfNeeded();
        }
    }

    function chStepDay(deltaIdx) {
        const cached = chDataCache.get(chDayState.ticker);
        if (!cached || !cached.days) return;
        const nextIdx = chDayState.dayIndex + deltaIdx;
        if (nextIdx < 0 || nextIdx >= cached.days.length) return;
        chDayState.dayIndex = nextIdx;
        const day = cached.days[nextIdx];
        chDayState.dateStr = day.dateStr;
        populateChDayHeaderAndChart(cached, nextIdx);
    }
    window.chStepDay = chStepDay;

    function backToCardHistoryList() {
        if (typeof endChartIntervalSelection === 'function') endChartIntervalSelection();
        cardsCurrentSubTab = 'history';
        switchView('view-cards', document.getElementById('menu-item-cards'));
        switchCardsSubTab('history');
    }
    window.backToCardHistoryList = backToCardHistoryList;

    function chDayQuickToggleChartType() {
        if (typeof quickToggleChartType === 'function') {
            quickToggleChartType(false);
        }
        prepareChDaySeriesAndRender(true);
    }
    window.chDayQuickToggleChartType = chDayQuickToggleChartType;

    function toggleChDayTradeMarkers() {
        if (typeof toggleTradeMarkersOnChart === 'function') {
            toggleTradeMarkersOnChart();
        }
        renderCardHistoryDayChart(false);
    }
    window.toggleChDayTradeMarkers = toggleChDayTradeMarkers;

    function toggleChDayBenchmarkDropdown() {
        const dd = document.getElementById('ch-day-benchmark-dropdown');
        if (!dd || typeof BENCHMARK_LIST === 'undefined') return;
        if (!dd.classList.contains('show')) {
            dd.innerHTML = BENCHMARK_LIST.map(b => {
                const active = b.symbol === selectedBenchmark;
                return `<div class="dropdown-item" onclick="selectChDayBenchmark('${b.symbol}')" style="${active ? 'color:var(--color-acc); font-weight:bold;' : ''}">
                    <span>${b.name}</span>${active ? '<i class="fa-solid fa-check" style="color:var(--color-acc);"></i>' : ''}
                </div>`;
            }).join('');
        }
        dd.classList.toggle('show');
    }
    window.toggleChDayBenchmarkDropdown = toggleChDayBenchmarkDropdown;

    async function selectChDayBenchmark(symbol) {
        const dd = document.getElementById('ch-day-benchmark-dropdown');
        if (dd) dd.classList.remove('show');
        if (typeof selectBenchmark === 'function') {
            await selectBenchmark(symbol);
        }
        if (symbol) {
            await fetchChDayBenchmarkIfNeeded();
        } else {
            chDayState.benchPrices = [];
            chDayState.benchTimestamps = [];
            renderCardHistoryDayChart(true);
        }
    }
    window.selectChDayBenchmark = selectChDayBenchmark;
})();
