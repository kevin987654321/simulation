// AcornTrade｜模擬器時間窗、Alpaca 金鑰設定、K 線模式、盤中資料抓取
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ════════════════════════════════════════════════════════════════
    // ④ 單一股票「漲跌解耦・單日多波段當沖」智慧尋優引擎
    //    (Partition-Decoupled Multi-Wave DP Optimizer)
    // ════════════════════════════════════════════════════════════════
    let simOptCacheResults = [];

    if (window.setupMobileNumInput) {
        document.querySelectorAll('#sim-opt-panel .mobile-num').forEach(window.setupMobileNumInput);
    }

    function simUpdateTimeWindowHints() {
        const rawTicker = document.getElementById('sim-ticker').value;
        const isTw = !rawTicker.trim() || simIsTW(rawTicker);

        const startLbl = document.getElementById('sim-opt-min-start-lbl');
        const startInp = document.getElementById('sim-opt-min-start');
        if (startLbl && startInp) {
            const vStart = parseInt(startInp.value, 10);
            if (isNaN(vStart) || vStart < 0 || startInp.value.trim() === '') {
                startLbl.innerText = '開盤後最早開始（分鐘）≥';
            } else if (isTw) {
                const cMin = 540 + vStart;
                startLbl.innerText = `最早開始 ≥ ${vStart}分 (${String(Math.floor(cMin / 60)).padStart(2, '0')}:${String(cMin % 60).padStart(2, '0')} 起)`;
            } else {
                startLbl.innerText = `最早開始 ≥ 開盤後 ${Math.floor(vStart / 60)}時${vStart % 60}分`;
            }
        }

        const finLbl = document.getElementById('sim-opt-max-finish-lbl');
        const finInp = document.getElementById('sim-opt-max-finish');
        if (finLbl && finInp) {
            const vFin = parseInt(finInp.value, 10);
            if (!vFin || vFin <= 0) {
                finLbl.innerText = '開盤後最晚完畢（分鐘）≤';
            } else if (isTw) {
                const cMin = 540 + vFin;
                finLbl.innerText = `最晚完畢 ≤ ${vFin}分 (${String(Math.floor(cMin / 60)).padStart(2, '0')}:${String(cMin % 60).padStart(2, '0')} 前)`;
            } else {
                finLbl.innerText = `最晚完畢 ≤ 開盤後 ${Math.floor(vFin / 60)}時${vFin % 60}分`;
            }
        }
    }
    (function simBindTimeWindowEvents() {
        ['sim-opt-min-start', 'sim-opt-max-finish', 'sim-ticker'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', simUpdateTimeWindowHints);
        });
    })();

    function simFormatGridMin(minVal, offMode, isLateExit) {
        if (isLateExit) return offMode ? `${Math.floor(minVal / 60)}時${minVal % 60}分(收盤*)` : `${String(Math.floor(minVal / 60)).padStart(2, '0')}:${String(minVal % 60).padStart(2, '0')}(收盤*)`;
        if (offMode) return `${Math.floor(minVal / 60)}時${minVal % 60}分`;
        return `${String(Math.floor(minVal / 60)).padStart(2, '0')}:${String(minVal % 60).padStart(2, '0')}`;
    }

    // ════════════════════════════════════════════════════════════════
    // ⑤ 1分K / 5分K / 60分K 三模式核心 ＆ Alpaca / Yahoo 自動切換引擎
    // ════════════════════════════════════════════════════════════════
    const SIM_ALPACA_STORAGE_KEY = 'SIM_ALPACA_API_CONFIG_V1';
    const simAlpacaMemCache = new Map(); // 記憶體快取，避免同區間重複請求

    function simGetAlpacaConfig() {
        try {
            const raw = JSON.parse(localStorage.getItem(SIM_ALPACA_STORAGE_KEY) || '{}') || {};
            return {
                keyId: String(raw.keyId || '').trim(),
                secretKey: String(raw.secretKey || '').trim(),
                adjustment: raw.adjustment || 'split',
                rthOnly: raw.rthOnly !== false
            };
        } catch (e) {
            return { keyId: '', secretKey: '', adjustment: 'split', rthOnly: true };
        }
    }

    function simHasAlpacaKey() {
        const cfg = simGetAlpacaConfig();
        return !!(cfg.keyId && cfg.secretKey);
    }

    // 判斷該代號是否應使用 Alpaca（已填寫 Key 且非台股代號）
    function simShouldUseAlpaca(ticker) {
        if (!simHasAlpacaKey()) return false;
        if (ticker && simIsTW(ticker)) return false; // 台股自動退回 Yahoo Finance
        return true;
    }
    window.simGetAlpacaConfig = simGetAlpacaConfig;
    window.simHasAlpacaKey = simHasAlpacaKey;
    window.simShouldUseAlpaca = simShouldUseAlpaca;

    function simGetKlineMeta(scope, tickerOverride) {
        const elId = scope === 'msr' ? 'msr-kline-mode' : (scope === 'swg' ? 'swg-kline-mode' : 'sim-kline-mode');
        const el = document.getElementById(elId);
        const val = (el && el.value) ? el.value : '5m';
        const is1m = val === '1m';
        const is60m = val === '60m';

        let refTicker = tickerOverride;
        if (!refTicker) {
            if (scope === 'msr') {
                const chips = document.querySelectorAll('#msr-ticker-chips .msr-chip');
                refTicker = chips.length ? chips[0].textContent.replace(/#\d+\s*/, '').trim() : '';
            } else if (scope === 'swg') {
                refTicker = (document.getElementById('swg-ticker')?.value || '').trim();
            } else {
                refTicker = (document.getElementById('sim-ticker')?.value || '').trim();
            }
        }
        const useAlpaca = simShouldUseAlpaca(refTicker);
        const srcTag = useAlpaca ? 'Alpaca' : 'Yahoo';
        const maxDays = useAlpaca ? 3800 : (is60m ? 730 : (is1m ? 29 : 58));

        return {
            interval: is1m ? '1m' : (is60m ? '60m' : '5m'),
            is1m,
            is60m,
            useAlpaca,
            stepMin: is1m ? 1 : (is60m ? 60 : 5),
            maxDays,
            label: is1m ? `1分K(${srcTag})` : (is60m ? `60分K(${srcTag})` : `5分K(${srcTag})`)
        };
    }
    window.simGetKlineMeta = simGetKlineMeta;

    // 快速設定近 N 天日期區間（若未填 Alpaca Key 且超過 Yahoo 上限，才自動切換粒度）
    function simSetQuickDays(scope, days) {
        const isMsr = scope === 'msr';
        const stEl = document.getElementById(isMsr ? 'msr-start' : 'sim-start');
        const edEl = document.getElementById(isMsr ? 'msr-end' : 'sim-end');
        const modeEl = document.getElementById(isMsr ? 'msr-kline-mode' : 'sim-kline-mode');
        if (!stEl || !edEl) return;
        const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        const now = new Date();
        edEl.value = iso(now);
        stEl.value = iso(new Date(now.getTime() - days * 86400e3));
        if (modeEl) {
            const meta = simGetKlineMeta(scope);
            if (!meta.useAlpaca) {
                if (days > 58) modeEl.value = '60m';
                else if (days > 29 && modeEl.value === '1m') modeEl.value = '5m';
            }
            simOnKlineModeChange(scope);
        }
    }
    window.simSetQuickDays = simSetQuickDays;

    // 當切換 1分K / 5分K / 60分K 時，同步更新欄位文字與預設時間
    function simOnKlineModeChange(scope) {
        const isMsr = scope === 'msr';
        const meta = simGetKlineMeta(scope);
        const unitLabel = meta.is1m ? '1 分 K' : (meta.is60m ? '60 分 K' : '5 分 K');
        if (!isMsr) {
            const nbarsLbl = document.querySelector('#sim-nbars')?.previousElementSibling;
            if (nbarsLbl) nbarsLbl.innerText = `漲跌判定：用前幾根 ${unitLabel}（0＝只看開盤價）`;
            const hintEl = document.getElementById('sim-kline-hint');
            if (hintEl) {
                hintEl.innerHTML = meta.useAlpaca
                    ? `<span style="color:var(--color-up);">✓ 已啟用 Alpaca API：</span>支援美股 <b>1分K / 5分K / 60分K</b> 最遠回溯至 <b>2016 年（約 10 年）</b>。`
                    : `目前使用 Yahoo 資料源：1分K 最高約 30 天、5分K 最高 58 天、60分K 最高 730 天（於最下方填寫 Alpaca Key 即可解鎖美股 10 年 1分K）。`;
            }
            ['up', 'down'].forEach(side => {
                const cm = document.getElementById(`sim-${side}-buy-cm`);
                const ch = document.getElementById(`sim-${side}-buy-ch`);
                const om = document.getElementById(`sim-${side}-buy-m`);
                const oh = document.getElementById(`sim-${side}-buy-h`);
                if (meta.is60m) {
                    if (ch && cm && ch.value === '09' && (cm.value === '05' || cm.value === '01')) cm.value = '00';
                    if (oh && om && oh.value === '0' && (om.value === '5' || om.value === '1')) om.value = '0';
                } else if (meta.is1m) {
                    if (ch && cm && ch.value === '09' && cm.value === '00') cm.value = '01';
                    if (oh && om && oh.value === '0' && om.value === '0') om.value = '1';
                } else {
                    if (ch && cm && ch.value === '09' && cm.value === '00') cm.value = '05';
                    if (oh && om && oh.value === '0' && om.value === '0') om.value = '5';
                }
            });
        } else {
            const nbarsLbl = document.querySelector('#msr-nbars')?.previousElementSibling;
            if (nbarsLbl) nbarsLbl.innerText = `漲跌判定：前幾根 ${unitLabel}（0＝只看開盤價）`;
            const hintEl = document.getElementById('msr-kline-hint');
            if (hintEl) {
                hintEl.innerHTML = meta.useAlpaca
                    ? `<span style="color:var(--color-up);">✓ 已啟用 Alpaca API：</span>目前為「${meta.label}」，支援美股最長 10 年歷史回溯。`
                    : `目前為「${meta.label}」，Yahoo 上限：1分K 29天 / 5分K 58天 / 60分K 730天。`;
            }
            const ch = document.getElementById('msr-tmin-ch'), cm = document.getElementById('msr-tmin-cm');
            const oh = document.getElementById('msr-tmin-h'), om = document.getElementById('msr-tmin-m');
            if (meta.is60m) {
                if (ch && cm && ch.value === '09' && cm.value === '05') cm.value = '00';
                if (oh && om && oh.value === '0' && om.value === '5') om.value = '0';
            } else {
                if (ch && cm && ch.value === '09' && cm.value === '00') cm.value = '05';
                if (oh && om && oh.value === '0' && om.value === '0') om.value = '5';
            }
        }
    }
    window.simOnKlineModeChange = simOnKlineModeChange;

    // 動態在「主模擬器」與「多檔接力尋優器」插入 1分K / 5分K / 60分K 選擇器與快速天數按鈕
    (function simInjectKlineModeUI() {
        const buildControlHTML = (scope) => `
            <div style="margin-top:12px;">
                <div class="sim-lbl">K 線粒度與最大回測跨度（填寫最下方 Alpaca Key 可解鎖 10 年 1分K）</div>
                <select id="${scope}-kline-mode" class="sim-in" onchange="simOnKlineModeChange('${scope}')" style="text-align:left; padding:0 10px;">
                    <option value="1m">極精細：1 分鐘 K（Alpaca 10 年 ／ Yahoo 30 天）</option>
                    <option value="5m" selected>精細：5 分鐘 K（Alpaca 10 年 ／ Yahoo 60 天）</option>
                    <option value="60m">粗略：60 分鐘 K（Alpaca 10 年 ／ Yahoo 730 天）</option>
                </select>
                <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:8px;">
                    <span style="font-size:10.5px; color:#888;">快速區間：</span>
                    <button type="button" class="msr-quick-btn" onclick="simSetQuickDays('${scope}', 7)">近 7 天</button>
                    <button type="button" class="msr-quick-btn" onclick="simSetQuickDays('${scope}', 28)">近 28 天</button>
                    <button type="button" class="msr-quick-btn" onclick="simSetQuickDays('${scope}', 57)">近 57 天</button>
                    <button type="button" class="msr-quick-btn" onclick="simSetQuickDays('${scope}', 180)">近半年</button>
                    <button type="button" class="msr-quick-btn" onclick="simSetQuickDays('${scope}', 365)">近 1 年</button>
                    <button type="button" class="msr-quick-btn" onclick="simSetQuickDays('${scope}', 725)">近 2 年</button>
                    <button type="button" class="msr-quick-btn" style="color:var(--color-acc);" onclick="simSetQuickDays('${scope}', 1825)">近 5 年(Alpaca)</button>
                    <button type="button" class="msr-quick-btn" style="color:var(--color-up);" onclick="simSetQuickDays('${scope}', 3650)">近 10 年(Alpaca)</button>
                </div>
                <div id="${scope}-kline-hint" style="font-size:10.5px; color:#666; margin-top:6px; line-height:1.5;"></div>
            </div>
        `;

        const simStartBox = document.getElementById('sim-start')?.closest('.sim-grid2');
        if (simStartBox && !document.getElementById('sim-kline-mode')) {
            simStartBox.insertAdjacentHTML('afterend', buildControlHTML('sim'));
        }

        const msrStartBox = document.getElementById('msr-start')?.closest('.sim-grid2');
        if (msrStartBox && !document.getElementById('msr-kline-mode')) {
            const oldHint = msrStartBox.nextElementSibling;
            if (oldHint && oldHint.innerText.includes('58 天內')) oldHint.style.display = 'none';
            msrStartBox.insertAdjacentHTML('afterend', buildControlHTML('msr'));
        }

        // 讓多檔接力的「單棒最短持倉」與「交割緩衝」支援 1 分鐘選項
        const msrHoldSel = document.getElementById('msr-minhold-min');
        if (msrHoldSel && !msrHoldSel.querySelector('option[value="1"]')) {
            msrHoldSel.insertAdjacentHTML('afterbegin', '<option value="1">1 分鐘（1 根 1分K）</option><option value="3">3 分鐘（3 根 1分K）</option>');
        }
        const msrBufSel = document.getElementById('msr-buffer-min');
        if (msrBufSel && !msrBufSel.querySelector('option[value="1"]')) {
            msrBufSel.querySelector('option[value="0"]')?.insertAdjacentHTML('afterend', '<option value="1">1 分鐘（1 根 1分K 緩衝）</option><option value="2">2 分鐘（2 根 1分K 緩衝）</option>');
        }

        const origGetCfg = window.simGetConfig || simGetConfig;
        if (typeof origGetCfg === 'function') {
            simGetConfig = function() {
                const c = origGetCfg();
                c.klineMode = document.getElementById('sim-kline-mode')?.value || '5m';
                return c;
            };
        }
        const origApplyCfg = window.simApplyConfig || simApplyConfig;
        if (typeof origApplyCfg === 'function') {
            simApplyConfig = function(c) {
                origApplyCfg(c);
                const el = document.getElementById('sim-kline-mode');
                if (el && c && c.klineMode) {
                    el.value = c.klineMode;
                    simOnKlineModeChange('sim');
                }
            };
        }
        simOnKlineModeChange('sim');
        simOnKlineModeChange('msr');
    })();

    // 快速計算指定 UTC 秒數在 America/New_York 的時區偏移秒數（以單日快取加速百萬筆 K 棒轉換）
    const simNyOffsetDayCache = new Map();
    const simNyFormatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
    function simGetNyOffsetSec(utcSec) {
        const dayBucket = Math.floor(utcSec / 86400);
        if (simNyOffsetDayCache.has(dayBucket)) return simNyOffsetDayCache.get(dayBucket);
        const refSec = dayBucket * 86400 + 57600; // 取當日 16:00 UTC (美東交易時段中間)
        const parts = simNyFormatter.formatToParts(new Date(refSec * 1000));
        const mp = {};
        for (const p of parts) mp[p.type] = p.value;
        const hr = parseInt(mp.hour, 10) === 24 ? 0 : parseInt(mp.hour, 10);
        const nyAsUtcSec = Date.UTC(+mp.year, +mp.month - 1, +mp.day, hr, +mp.minute, +mp.second) / 1000;
        const offsetSec = Math.round((nyAsUtcSec - refSec) / 900) * 900;
        simNyOffsetDayCache.set(dayBucket, offsetSec);
        return offsetSec;
    }

    // 使用 Alpaca Market Data API v2 抓取 1Min / 5Min / 1Hour K線（自動處理 next_page_token 分頁與美東時區對齊）
    async function simFetchAlpacaIntraday(symbol, p1, p2, interval) {
        const cfg = simGetAlpacaConfig();
        const tfMap = { '1m': '1Min', '5m': '5Min', '15m': '15Min', '30m': '30Min', '60m': '1Hour', '1h': '1Hour' };
        const tf = tfMap[interval] || '5Min';
        const cleanSym = String(symbol || '').trim().toUpperCase();

        // Alpaca 歷史數據自 2016-01-01 起；免費版查詢 SIP 全美數據時 end 須早於當下至少 15 分鐘
        const minAlpacaSec = 1451606400; // 2016-01-01T00:00:00Z
        const maxDelayedSec = Math.floor((Date.now() - 16 * 60 * 1000) / 1000);
        const safeP2 = Math.min(p2, maxDelayedSec);
        const safeP1 = Math.max(minAlpacaSec, Math.min(p1, safeP2 - 3600));

        const cacheKey = `${cleanSym}|${tf}|${safeP1}|${Math.floor(safeP2 / 300)}|${cfg.adjustment}|${cfg.rthOnly ? 1 : 0}`;
        if (simAlpacaMemCache.has(cacheKey)) return simAlpacaMemCache.get(cacheKey);

        const startIso = new Date(safeP1 * 1000).toISOString();
        const endIso = new Date(safeP2 * 1000).toISOString();

        let feed = 'sip';
        let pageToken = null;
        let pageCount = 0;
        const maxPages = 150; // 最高 150 萬根 K 棒
        const rawBars = [];

        while (pageCount < maxPages) {
            pageCount++;
            const url = `https://data.alpaca.markets/v2/stocks/${encodeURIComponent(cleanSym)}/bars?timeframe=${tf}&start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}&limit=10000&adjustment=${encodeURIComponent(cfg.adjustment)}&feed=${feed}${pageToken ? '&page_token=' + encodeURIComponent(pageToken) : ''}`;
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
                if (res.status === 401 || res.status === 403) {
                    throw new Error(`Alpaca API Key 驗證失敗 (HTTP ${res.status})，請檢查頁面最下方的 Key ID 與 Secret Key 是否正確`);
                }
                throw new Error(`Alpaca API 請求失敗 (HTTP ${res.status})`);
            }

            const j = await res.json();
            const bars = j.bars || [];
            for (let i = 0; i < bars.length; i++) rawBars.push(bars[i]);

            pageToken = j.next_page_token || null;
            if (!pageToken || !bars.length) break;
        }

        if (!rawBars.length) return null;

        const timestamps = [];
        const opens = [], highs = [], lows = [], closes = [], volumes = [];
        const is60m = (interval === '60m' || interval === '1h');

        for (let i = 0; i < rawBars.length; i++) {
            const b = rawBars[i];
            const utcSec = Math.floor(Date.parse(b.t) / 1000);
            const nyLocalSec = utcSec + simGetNyOffsetSec(utcSec);

            if (cfg.rthOnly) {
                const modSec = ((nyLocalSec % 86400) + 86400) % 86400;
                const nyMin = Math.floor(modSec / 60);
                // 1m/5m 美股正規交易時段為 09:30~15:59 (570~959分)；60m 整點時間戳記則涵蓋 09:00~15:00 (540~900分)
                if (is60m) {
                    if (nyMin < 540 || nyMin > 900) continue;
                } else {
                    if (nyMin < 570 || nyMin >= 960) continue;
                }
            }

            timestamps.push(nyLocalSec);
            opens.push(b.o);
            highs.push(b.h);
            lows.push(b.l);
            closes.push(b.c);
            volumes.push(b.v || 0);
        }

        if (!timestamps.length) return null;

        const resultObj = {
            meta: { gmtoffset: 0, symbol: cleanSym, dataGranularity: interval, source: 'Alpaca' },
            timestamp: timestamps,
            indicators: { quote: [{ open: opens, high: highs, low: lows, close: closes, volume: volumes }] }
        };

        if (simAlpacaMemCache.size >= 15) {
            const firstKey = simAlpacaMemCache.keys().next().value;
            simAlpacaMemCache.delete(firstKey);
        }
        simAlpacaMemCache.set(cacheKey, resultObj);
        return resultObj;
    }

    // Yahoo Finance 抓取函式（支援 1m 自動以 7 天分段合併，最高回溯 30 天）
    async function simFetchYahooIntraday(symbol, p1, p2, intv) {
        const nowSec = Math.floor(Date.now() / 1000);
        const maxBackSec = (intv === '60m' ? 729 : (intv === '1m' ? 29 : 59)) * 86400 + 43200;
        const safeP1 = Math.max(p1, nowSec - maxBackSec);
        const safeP2 = Math.min(p2, nowSec + 86400);

        if (intv === '1m' && (safeP2 - safeP1) > 6.8 * 86400) {
            const stepSec = Math.floor(6.8 * 86400);
            const tsMap = new Map();
            let gmtoffset = 0;
            for (let cur = safeP1; cur < safeP2; cur += stepSec) {
                const segEnd = Math.min(safeP2, cur + stepSec);
                const url = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${cur}&period2=${segEnd}&interval=1m`)}`;
                try {
                    const res = await fetch(url, { cache: 'no-store' });
                    if (!res.ok) continue;
                    const j = await res.json();
                    const r = j.chart && j.chart.result ? j.chart.result[0] : null;
                    if (!r || !(r.timestamp || []).length) continue;
                    gmtoffset = (r.meta && r.meta.gmtoffset) || gmtoffset;
                    const q = r.indicators.quote[0] || {};
                    r.timestamp.forEach((t, idx) => {
                        if (q.open[idx] != null && q.close[idx] != null) {
                            tsMap.set(t, {
                                o: q.open[idx],
                                h: q.high ? q.high[idx] : Math.max(q.open[idx], q.close[idx]),
                                l: q.low ? q.low[idx] : Math.min(q.open[idx], q.close[idx]),
                                c: q.close[idx],
                                v: q.volume ? q.volume[idx] : 0
                            });
                        }
                    });
                } catch (e) {}
            }
            const sortedTs = [...tsMap.keys()].sort((a, b) => a - b);
            if (!sortedTs.length) return null;
            return {
                meta: { gmtoffset, symbol, dataGranularity: '1m', source: 'Yahoo' },
                timestamp: sortedTs,
                indicators: {
                    quote: [{
                        open: sortedTs.map(t => tsMap.get(t).o),
                        high: sortedTs.map(t => tsMap.get(t).h),
                        low: sortedTs.map(t => tsMap.get(t).l),
                        close: sortedTs.map(t => tsMap.get(t).c),
                        volume: sortedTs.map(t => tsMap.get(t).v)
                    }]
                }
            };
        }

        const url = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${safeP1}&period2=${safeP2}&interval=${intv}`)}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('http ' + res.status);
        const j = await res.json(), r = j.chart && j.chart.result ? j.chart.result[0] : null;
        if (!r || !(r.timestamp || []).length) return null;
        return r;
    }

    // 統一入口：若已填寫 Alpaca Key 且為美股，自動改用 Alpaca API；否則使用 Yahoo Finance
    async function simFetchIntraday(symbol, p1, p2, interval) {
        const intv = interval || simGetKlineMeta('sim', symbol).interval || '5m';
        if (simShouldUseAlpaca(symbol)) {
            return await simFetchAlpacaIntraday(symbol, p1, p2, intv);
        }
        return await simFetchYahooIntraday(symbol, p1, p2, intv);
    }
    window.simFetchIntraday = simFetchIntraday;
    window.simFetchYahooIntraday = simFetchYahooIntraday;
