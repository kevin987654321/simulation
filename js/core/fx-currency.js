// AcornTrade｜匯率快取、幣別判斷、報價批次抓取、時間格式化、貨幣庫存與換匯
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。
    // 🩹 匯率快取：頁面載入當下，優先讀取「上一次成功查詢」時存下的匯率快取，
    // 而非直接套用寫死的常數。若使用者是第一次開啟（尚無快取），才退回寫死的預設值，
    // 這僅是「連快取都沒有時」的最後防線，實際計算永遠以快取或即時查詢結果為優先。
    const FX_CACHE_KEY = 'CACHED_FX_RATES_TO_TWD';
    function loadCachedFxRates() {
        try {
            const raw = localStorage.getItem(FX_CACHE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return (parsed && typeof parsed === 'object') ? parsed : null;
        } catch (e) { return null; }
    }
    // 將目前完整的匯率快取表寫回 localStorage；每次任何幣別查詢成功更新後都會呼叫，
    // 確保下次開機時讀到的一定是「最後一次成功」的數值，而不是頁面剛開啟時的暫時預設值。
    function persistFxRatesCache() {
        try { localStorage.setItem(FX_CACHE_KEY, JSON.stringify(currencyRatesToTWD)); } catch (e) {}
    }
    const cachedFxRates = loadCachedFxRates();

    let currentUSDTWD = (cachedFxRates && typeof cachedFxRates.USD === 'number') ? cachedFxRates.USD : 32.5;
    const DEFAULT_PROXY_URL = "https://square-moon-a3d9.kevinchang090818.workers.dev/?url=";
    let myProxy = localStorage.getItem('CUSTOM_PROXY_URL') || DEFAULT_PROXY_URL;
    let AUTO_SYNC_ENABLED = localStorage.getItem('SETTING_AUTO_SYNC_ENABLED') !== 'false'; // 預設開啟，維持原本行為

    let globalPriceCache = {};

    // ============================================================
    // 🌍 全球多幣別 Market → Currency 對照表
    // 依 Ticker 後綴判定所屬市場的正確幣別，取代舊版「不是台股就當美股」的二分法。
    // 日後擴充新市場（日股 .T、港股 .HK...等）只需在此新增一筆對照，
    // 無需改動任何計算 NAV / 手續費的邏輯。
    // ============================================================
    const MARKET_CURRENCY_MAP = [
        { suffixes: ['.TW', '.TWO'], currency: 'TWD' }, // 台股 / 台股興櫃
        { suffixes: ['.T'],         currency: 'JPY' },  // 日股（東京證交所）
        { suffixes: ['.HK'],        currency: 'HKD' },  // 港股
        { suffixes: ['.SS', '.SZ'], currency: 'CNY' },  // 中國滬深
        { suffixes: ['.KS', '.KQ'], currency: 'KRW' },  // 韓股
        { suffixes: ['.L'],         currency: 'GBP' },  // 英股
    ];

    // 各幣別兌台幣內部基準匯率快取（以 TWD 為內部計算樞紐，透過比例即可換算任意兩幣別）。
    // 所有非台幣幣別皆由 fetchExchangeRate() 即時向 Yahoo Finance 查詢更新，這裡的初始值僅為首次載入前的暫時預設值。
    let currencyRatesToTWD = Object.assign({
        TWD: 1,
        USD: currentUSDTWD,
        JPY: 0.21,
        HKD: 4.15,
        CNY: 4.5,
        KRW: 0.024,
        GBP: 40.5,
        EUR: 34.5,
        AUD: 21.0,
        CAD: 23.2,
        SGD: 24.0,
        CHF: 36.5,
        NZD: 19.0,
        THB: 0.94,
        MYR: 7.3,
    }, cachedFxRates || {}, { TWD: 1 }); // TWD 恆為 1，即使快取內容異常也不受影響

    const DEFAULT_INITIAL_CAPITAL = 1000000;

    function getBaseCurrency(stateObj) {
        const s = stateObj || (typeof state !== 'undefined' ? state : null);
        if (s && typeof s.baseCurrency === 'string' && s.baseCurrency.trim()) {
            return s.baseCurrency.trim().toUpperCase();
        }
        return 'TWD';
    }

    function getCurrencyInfo(code) {
        const c = String(code || '').trim().toUpperCase();
        if (!c || typeof ALL_CURRENCIES === 'undefined') return null;
        return ALL_CURRENCIES.find(item => item.code === c) || null;
    }

    function getCurrencyShortName(code) {
        const info = getCurrencyInfo(code);
        return info ? info.name.split(' ')[0] : '';
    }

    function getRateToTWD(code) {
        const c = String(code || '').trim().toUpperCase();
        if (!c || c === 'TWD') return 1;
        const r = currencyRatesToTWD[c];
        if (typeof r === 'number' && isFinite(r) && r > 0) return r;
        return currentUSDTWD;
    }

    function getFxRate(fromCur, toCur) {
        const from = String(fromCur || '').trim().toUpperCase() || 'TWD';
        const to = String(toCur || '').trim().toUpperCase() || getBaseCurrency();
        if (from === to) return 1;
        const rFrom = getRateToTWD(from);
        const rTo = getRateToTWD(to);
        if (!(rTo > 0)) return 1;
        return rFrom / rTo;
    }

    function convertAmount(amount, fromCur, toCur) {
        const n = Number(amount);
        if (!isFinite(n)) return 0;
        return n * getFxRate(fromCur, toCur);
    }

    function getInitialCapitalRaw(stateObj) {
        const s = stateObj || (typeof state !== 'undefined' ? state : null);
        if (s && typeof s.initialCapital === 'number' && isFinite(s.initialCapital) && s.initialCapital > 0) {
            return s.initialCapital;
        }
        return DEFAULT_INITIAL_CAPITAL;
    }

    function getInitialCapitalCurrency(stateObj) {
        const s = stateObj || (typeof state !== 'undefined' ? state : null);
        if (s && typeof s.initialCapitalCurrency === 'string' && s.initialCapitalCurrency.trim()) {
            return s.initialCapitalCurrency.trim().toUpperCase();
        }
        return getBaseCurrency(s);
    }

    // 取得目前帳號初始本金換算為「目前主要貨幣」後的基準值，供成就系統、好友倍率與淨值曲線使用
    function getInitialCapitalInBase(stateObj) {
        const s = stateObj || (typeof state !== 'undefined' ? state : null);
        const raw = getInitialCapitalRaw(s);
        const initCur = getInitialCapitalCurrency(s);
        const baseCur = getBaseCurrency(s);
        const val = convertAmount(raw, initCur, baseCur);
        return (isFinite(val) && val > 0) ? val : DEFAULT_INITIAL_CAPITAL;
    }

    // 依 Ticker 後綴查表判定所屬幣別；找不到對應後綴時，防呆回退為 USD（維持舊版預設行為，不會讓系統崩潰）
    function getCurrencyForTicker(ticker) {
        if (!ticker) return 'USD';
        const t = ticker.toUpperCase();
        for (const entry of MARKET_CURRENCY_MAP) {
            if (entry.suffixes.some(sfx => t.endsWith(sfx))) return entry.currency;
        }
        return 'USD'; // 防呆 Fallback：未知後綴一律視為美股/美金計價
    }

    // 🛡️ 幣別判定風險偵測：Yahoo Finance 代碼常見格式為「代碼.交易所後綴」（如 .TW、.T、.L），
    // 若代碼含有這種「點號 + 1~4 碼英文字母」的後綴樣式，但該後綴不在 MARKET_CURRENCY_MAP 已知清單中
    // （例如加拿大 .TO、澳洲 .AX、德國 .DE、印度 .NS 等系統尚未支援的市場），
    // 代表這很可能是「非美股、但幣別未知」的代碼——若此時仍靜默 fallback 為 USD 去換算 NAV，
    // 會用美金匯率去放大實際上可能是其他幣別（如 CAD/AUD/EUR/INR 等）的價格，
    // 造成資產淨值瞬間暴增或暴跌。純代碼（無後綴，如 AAPL、BTC-USD）視為真的美股/美元計價，不算風險。
    function isCurrencySuffixUnrecognized(ticker) {
        if (!ticker) return false;
        const t = ticker.toUpperCase();
        const suffixMatch = t.match(/\.[A-Z]{1,4}$/); // 是否符合「.XX」交易所後綴樣式
        if (!suffixMatch) return false; // 沒有後綴 → 視為一般美股代碼，非風險情況
        const knownSuffixes = MARKET_CURRENCY_MAP.flatMap(entry => entry.suffixes);
        return !knownSuffixes.includes(suffixMatch[0]);
    }

    function isTaiwanTicker(ticker) { return getCurrencyForTicker(ticker) === 'TWD'; }

    // 🌍 全幣別即時匯率查詢（不再限於預先寫死的幾種幣別）
    // Yahoo Finance 的台幣交叉匯率代碼規則固定為「{幣別代碼}TWD=X」，唯獨美元例外簡寫為「TWD=X」，
    // 若冷門幣別查無對台幣直盤，再自動回退以美元交叉匯率（USD{code}=X / {code}USD=X）換算。
    function getCurrencyFxSymbol(code) { return code === 'USD' ? 'TWD=X' : `${code}TWD=X`; }

    async function fetchYahooSinglePrice(symbol) {
        try {
            const res = await fetch(`${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`)}`, { cache: "no-store" });
            if (!res.ok) return null;
            const json = await res.json();
            const price = json && json.chart && json.chart.result && json.chart.result[0] && json.chart.result[0].meta.regularMarketPrice;
            return (typeof price === 'number' && isFinite(price) && price > 0) ? price : null;
        } catch (e) { return null; }
    }

    // 查詢單一幣別的即時匯率（兌內部基準 TWD）並寫入快取；查詢失敗時保留當下快取值，不會讓匯率被清空或歸零。
    async function fetchSingleExchangeRate(code) {
        const c = String(code || '').trim().toUpperCase();
        if (!c || c === 'TWD') return 1;
        const directPrice = await fetchYahooSinglePrice(getCurrencyFxSymbol(c));
        if (directPrice) {
            currencyRatesToTWD[c] = directPrice;
            if (c === 'USD') currentUSDTWD = directPrice;
            persistFxRatesCache();
            return directPrice;
        }
        if (c !== 'USD') {
            const usdToCode = await fetchYahooSinglePrice(`${c}=X`);
            if (usdToCode && usdToCode > 0) {
                const derived = currentUSDTWD / usdToCode;
                currencyRatesToTWD[c] = derived;
                persistFxRatesCache();
                return derived;
            }
            const codeToUsd = await fetchYahooSinglePrice(`${c}USD=X`);
            if (codeToUsd && codeToUsd > 0) {
                const derived = codeToUsd * currentUSDTWD;
                currencyRatesToTWD[c] = derived;
                persistFxRatesCache();
                return derived;
            }
        }
        return currencyRatesToTWD[c] !== undefined ? currencyRatesToTWD[c] : null;
    }

    // 目前系統中「需要保持匯率新鮮」的幣別集合：既有快取幣別 ∪ 主要貨幣 ∪ 初始本金幣別 ∪ 貨幣庫存持有幣別 ∪ 目前持股計價幣別 ∪ 美元
    function getActiveCurrencySet() {
        const set = new Set(['USD']);
        const baseCur = getBaseCurrency();
        const initCur = getInitialCapitalCurrency();
        if (baseCur) set.add(baseCur);
        if (initCur) set.add(initCur);
        Object.keys(currencyRatesToTWD).forEach(c => set.add(c));
        if (typeof state !== 'undefined' && state) {
            Object.keys(state.wallet || {}).forEach(c => set.add(c));
            Object.keys(state.holdings || {}).forEach(t => set.add(getCurrencyForTicker(t)));
        }
        set.delete('TWD');
        return Array.from(set);
    }

    // 每 8 秒隨報價一起刷新目前系統實際會用到的每一種幣別匯率
    async function fetchExchangeRate() {
        const currencies = getActiveCurrencySet();
        await Promise.all(currencies.map(c => fetchSingleExchangeRate(c)));
    }

    // 使用者在貨幣庫存頁或設定頁選擇尚未快取匯率的幣別時，立即查詢一次，不必等下一輪 8 秒刷新
    async function ensureCurrencyRate(code) {
        const c = String(code || '').trim().toUpperCase();
        if (!c || c === 'TWD') return 1;
        if (currencyRatesToTWD[c] !== undefined) return currencyRatesToTWD[c];
        return await fetchSingleExchangeRate(c);
    }

    async function fetchHoldingsPrices() {
        // ⏰ 除了現有持股，尚未持有但已掛有模擬限價單／定期定額計畫／自動條件單的代號也要一併抓報價，才能偵測是否已觸價／到期可執行
        const orderTickers = (state.limitOrders || []).map(o => o.ticker);
        const condTickers = (state.conditionalOrders || []).map(o => o.ticker);
        const dcaTickers = (state.dcaPlans || []).map(p => p.ticker);
        const tickers = Array.from(new Set([...Object.keys(state.holdings), ...orderTickers, ...condTickers, ...dcaTickers]));
        if (tickers.length === 0) return;
        
        const promises = tickers.map(async (t) => {
            try {
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${t}?range=1d&interval=1d`)}`;
                const res = await fetch(proxyUrl, { cache: "no-store" });
                if (res.ok) {
                    const json = await res.json();
                    const price = json.chart.result[0].meta.regularMarketPrice;
                    if (price) globalPriceCache[t] = price;
                }
            } catch (e) {}
        });

        await Promise.all(promises);
    }

    // ============================================================
    // 🚀 批次報價合併查詢（即時股價／外匯匯率／市場狀態 三合一）
    // Yahoo Finance 的 v7/finance/quote 這個 Endpoint 原生支援以逗號分隔的多代號查詢 (Batch Quotes)，
    // 回應中每一筆 quote 物件都同時帶有 regularMarketPrice 與 marketState，
    // 因此可以把「所有持股／委託中代號／目前選定代號」的股票代號，
    // 和「所有使用中幣別」換算出的匯率代號（如 TWD=X、JPYTWD=X…）全部塞進同一個請求，
    // 取代過去 fetchHoldingsPrices()（每檔股票各發一次）+ fetchExchangeRate()（每種幣別各發一次）
    // + fetchRealPrice()（目前選定代號再發一次）合計 N+1 次請求的做法。
    // 例：15 檔持股 + 5 種關注外幣，原本每輪需要 20 次請求，合併後只需要 1 次。
    // 每 8 秒隨主輪詢一起呼叫，取代原本個別呼叫 fetchExchangeRate() / fetchHoldingsPrices() / fetchRealPrice(currentTicker) 的組合。
    // ============================================================
    async function fetchAllQuotesBatched() {
        const orderTickers = (state.limitOrders || []).map(o => o.ticker);
        const condTickers = (state.conditionalOrders || []).map(o => o.ticker);
        const dcaTickers = (state.dcaPlans || []).map(p => p.ticker);
        const stockTickers = Array.from(new Set([...Object.keys(state.holdings), ...orderTickers, ...condTickers, ...dcaTickers, currentTicker].filter(Boolean)));

        const currencies = getActiveCurrencySet();
        // 匯率 symbol（如 JPYTWD=X）→ 幣別代碼（如 JPY）反向對照，供批次回應寫回 currencyRatesToTWD 時查找
        const fxSymbolToCurrency = {};
        currencies.forEach(c => { fxSymbolToCurrency[getCurrencyFxSymbol(c)] = c; });
        const fxSymbols = Object.keys(fxSymbolToCurrency);

        const allSymbols = Array.from(new Set([...stockTickers, ...fxSymbols]));
        if (allSymbols.length === 0) return;

        let currentTickerFound = false;
        try {
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v7/finance/quote?symbols=${allSymbols.join(',')}`)}`;
            const res = await fetch(proxyUrl, { cache: "no-store" });
            if (res.ok) {
                const json = await res.json();
                const results = (json && json.quoteResponse && json.quoteResponse.result) || [];
                results.forEach(q => {
                    if (!q || !q.symbol || typeof q.regularMarketPrice !== 'number') return;
                    const sym = q.symbol;
                    if (fxSymbolToCurrency[sym]) {
                        // 匯率查詢結果
                        const code = fxSymbolToCurrency[sym];
                        currencyRatesToTWD[code] = q.regularMarketPrice;
                        if (code === 'USD') currentUSDTWD = q.regularMarketPrice;
                    } else {
                        // 個股／ETF 報價結果
                        globalPriceCache[sym] = q.regularMarketPrice;
                        if (sym === currentTicker) {
                            currentTickerFound = true;
                            flashPriceBlock(q.regularMarketPrice, lastFlashedPrice); // 💹 與上一次成功取得的報價比較，有變動才閃爍現價區塊背景
                            lastFlashedPrice = q.regularMarketPrice;
                            currentRealPrice = q.regularMarketPrice;
                            isPriceLoading = false;
                            priceFetchFailCount = 0;
                            currentMarketState = q.marketState || currentMarketState;
                            const priceDisplay = document.getElementById("trade-price-display");
                            if (priceDisplay) priceDisplay.innerHTML = `${q.regularMarketPrice.toFixed(2)} <span style="font-size:12px; font-weight:400; color:#888;">${getCurrencyForTicker(sym)}</span>`;
                            if (typeof syncOrderPriceDisplay === 'function') syncOrderPriceDisplay();
                            const aiTickerEl = document.getElementById("ai-current-ticker");
                            if (aiTickerEl) aiTickerEl.innerText = currentTicker;
                            validateSharesInput();
                        }
                    }
                });
                persistFxRatesCache(); // 🩹 每輪成功查詢都立即寫回匯率快取，確保下次開機能讀到最新值
            }
        } catch (e) {}

        // 🩹 目前選定代號若這輪批次查詢中沒查到（代碼錯誤／下市／離線等），沿用 fetchRealPrice 原本的失敗提示邏輯，
        // 避免使用者卡在無限期的假性「連線中」狀態卻毫無說明
        if (!currentTickerFound && currentTicker) {
            if (currentRealPrice !== null && !isPriceLoading) {
                // 之前已經成功取過價，這次只是暫時查無資料，保留舊價格顯示，不清空畫面
            } else {
                priceFetchFailCount++;
                const priceDisplay = document.getElementById("trade-price-display");
                if (priceDisplay && priceFetchFailCount >= 1) {
                    priceDisplay.innerHTML = `<span style="font-size:13px; color:var(--color-sell);"><i class="fa-solid fa-triangle-exclamation"></i> 查詢失敗</span> <button type="button" onclick="event.stopPropagation(); fetchRealPrice('${currentTicker}');" style="margin-left:6px; font-size:11px; padding:2px 8px; border-radius:4px; border:1px solid var(--color-acc); background:transparent; color:var(--color-acc); cursor:pointer;">重試</button>`;
                    if (typeof syncOrderPriceDisplay === 'function') syncOrderPriceDisplay();
                }
            }
        }
    }

    // 依 Ticker 判定的幣別，回傳「換算為目前主要貨幣」所需的乘數
    function getCurrencyMultiplier(ticker) {
        return getFxRate(getCurrencyForTicker(ticker), getBaseCurrency());
    }

    // 🔢 股數顯示格式化：股票分割／合股比例非整數時（如 3:2、1:10）會產生小數點股數，
    // 直接顯示原始浮點數常會出現過長尾數（如 33.33333333336），這裡統一格式化：
    // 整數股數照常顯示；小數股數最多保留 4 位小數並去除多餘的尾端 0。
    function formatShares(n) {
        if (n === null || n === undefined || isNaN(n)) return '0';
        if (Math.abs(n - Math.round(n)) < 1e-6) return Math.round(n).toLocaleString();
        return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    }

    function getFullFormattedTimeFromDate(timestamp) {
        let d = new Date(timestamp);
        return `${d.getFullYear()}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    
    function getShortFormattedTimeFromDate(timestamp) {
        let d = new Date(timestamp);
        return `${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }

    // 🩹 修復：手機端使用自訂玻璃數字小鍵盤輸入時，小鍵盤按鍵是在 touchstart/mousedown
    // 觸發（且已 preventDefault），此時同步呼叫 .focus() 切換到下一個欄位，
    // 常與小鍵盤自身正在重繪（renderNumpad 會整個重建 DOM）的時序互相干擾，
    // 導致焦點沒有真正轉移到下一欄。改用 setTimeout 延到下一個事件循環再切換焦點，
    // 讓目前這次按鍵事件（含小鍵盤重繪）完全結束後才轉移，避免時序衝突。
    function focusMobileField(id) {
        setTimeout(() => {
            const target = document.getElementById(id);
            if (target) { target.focus(); target.select(); }
        }, 0);
    }

    function handleHourInput(el) {
        let val = el.value.replace(/\D/g, '');
        if (val.length === 1) { if (parseInt(val) > 2) { el.value = '0' + val; focusMobileField('tm-minute'); } else { el.value = val; }
        } else if (val.length >= 2) { val = val.substring(0, 2); if (parseInt(val) > 23) val = '23'; el.value = val; focusMobileField('tm-minute');
        } else { el.value = ''; }
        if (el.value.length === 2) autoFetchHistoricalPrice();
    }

    function padHour(el) { if (el.value.length === 1) el.value = '0' + el.value; autoFetchHistoricalPrice(); }

    function handleMinuteInput(el) {
        let val = el.value.replace(/\D/g, '');
        if (val.length >= 2) { val = val.substring(0, 2); if (parseInt(val) > 59) val = '59'; el.value = val; focusMobileField('tm-ticker'); 
        } else { el.value = val; }
        if (el.value.length === 2) autoFetchHistoricalPrice();
    }

    function padMinute(el) { if (el.value.length === 1) el.value = '0' + el.value; autoFetchHistoricalPrice(); }

    // 各幣別對應 Yahoo Finance 歷史匯率查詢代碼（用於「結匯匯率」自動查詢，凍結交易當下的實際匯率）
    // ============================================================
    // 💱 貨幣庫存系統 (Multi-Currency Wallet)
    // state.wallet = { [ISO 4217 幣別代碼]: 持有金額 }，不含 TWD（TWD 沿用既有的 state.cash）。
    // 支援「全世界所有主要 ISO 4217 幣別」的搜尋、即時匯率換算與購買股票時優先扣款。
    // ============================================================
    const ALL_CURRENCIES = [
        {code:'TWD',name:'新台幣 Taiwan Dollar'},{code:'USD',name:'美元 US Dollar'},{code:'JPY',name:'日圓 Japanese Yen'},
        {code:'HKD',name:'港幣 Hong Kong Dollar'},{code:'CNY',name:'人民幣 Chinese Yuan'},{code:'KRW',name:'韓元 South Korean Won'},
        {code:'GBP',name:'英鎊 British Pound'},{code:'EUR',name:'歐元 Euro'},{code:'AUD',name:'澳幣 Australian Dollar'},
        {code:'CAD',name:'加拿大幣 Canadian Dollar'},{code:'SGD',name:'新加坡幣 Singapore Dollar'},{code:'CHF',name:'瑞士法郎 Swiss Franc'},
        {code:'NZD',name:'紐西蘭幣 New Zealand Dollar'},{code:'THB',name:'泰銖 Thai Baht'},{code:'MYR',name:'馬來西亞令吉 Malaysian Ringgit'},
        {code:'PHP',name:'菲律賓披索 Philippine Peso'},{code:'IDR',name:'印尼盾 Indonesian Rupiah'},{code:'VND',name:'越南盾 Vietnamese Dong'},
        {code:'INR',name:'印度盧比 Indian Rupee'},{code:'MOP',name:'澳門幣 Macanese Pataca'},{code:'ZAR',name:'南非蘭特 South African Rand'},
        {code:'SEK',name:'瑞典克朗 Swedish Krona'},{code:'NOK',name:'挪威克朗 Norwegian Krone'},{code:'DKK',name:'丹麥克朗 Danish Krone'},
        {code:'PLN',name:'波蘭茲羅提 Polish Zloty'},{code:'CZK',name:'捷克克朗 Czech Koruna'},{code:'HUF',name:'匈牙利福林 Hungarian Forint'},
        {code:'RON',name:'羅馬尼亞列伊 Romanian Leu'},{code:'RUB',name:'俄羅斯盧布 Russian Ruble'},{code:'TRY',name:'土耳其里拉 Turkish Lira'},
        {code:'ILS',name:'以色列新謝克爾 Israeli Shekel'},{code:'AED',name:'阿聯酋迪拉姆 UAE Dirham'},{code:'SAR',name:'沙烏地里亞爾 Saudi Riyal'},
        {code:'QAR',name:'卡達里亞爾 Qatari Riyal'},{code:'KWD',name:'科威特第納爾 Kuwaiti Dinar'},{code:'BHD',name:'巴林第納爾 Bahraini Dinar'},
        {code:'OMR',name:'阿曼里亞爾 Omani Rial'},{code:'EGP',name:'埃及鎊 Egyptian Pound'},{code:'MXN',name:'墨西哥披索 Mexican Peso'},
        {code:'BRL',name:'巴西雷亞爾 Brazilian Real'},{code:'ARS',name:'阿根廷披索 Argentine Peso'},{code:'CLP',name:'智利披索 Chilean Peso'},
        {code:'COP',name:'哥倫比亞披索 Colombian Peso'},{code:'PEN',name:'秘魯索爾 Peruvian Sol'},{code:'PKR',name:'巴基斯坦盧比 Pakistani Rupee'},
        {code:'BDT',name:'孟加拉塔卡 Bangladeshi Taka'},{code:'LKR',name:'斯里蘭卡盧比 Sri Lankan Rupee'},{code:'NPR',name:'尼泊爾盧比 Nepalese Rupee'},
        {code:'KHR',name:'柬埔寨瑞爾 Cambodian Riel'},{code:'LAK',name:'寮國基普 Lao Kip'},{code:'MMK',name:'緬甸元 Myanmar Kyat'},
        {code:'MNT',name:'蒙古圖格里克 Mongolian Tugrik'},{code:'KZT',name:'哈薩克堅戈 Kazakhstani Tenge'},{code:'UAH',name:'烏克蘭赫里夫尼亞 Ukrainian Hryvnia'},
        {code:'ISK',name:'冰島克朗 Icelandic Krona'},{code:'BGN',name:'保加利亞列弗 Bulgarian Lev'},{code:'HRK',name:'克羅埃西亞庫納 Croatian Kuna'},
        {code:'RSD',name:'塞爾維亞第納爾 Serbian Dinar'},{code:'JOD',name:'約旦第納爾 Jordanian Dinar'},{code:'LBP',name:'黎巴嫩鎊 Lebanese Pound'},
        {code:'MAD',name:'摩洛哥迪爾漢 Moroccan Dirham'},{code:'DZD',name:'阿爾及利亞第納爾 Algerian Dinar'},{code:'TND',name:'突尼西亞第納爾 Tunisian Dinar'},
        {code:'NGN',name:'奈及利亞奈拉 Nigerian Naira'},{code:'KES',name:'肯亞先令 Kenyan Shilling'},{code:'GHS',name:'迦納塞地 Ghanaian Cedi'},
        {code:'ETB',name:'衣索比亞比爾 Ethiopian Birr'},{code:'TZS',name:'坦尚尼亞先令 Tanzanian Shilling'},{code:'UGX',name:'烏干達先令 Ugandan Shilling'},
        {code:'XAF',name:'中非法郎 Central African CFA Franc'},{code:'XOF',name:'西非法郎 West African CFA Franc'},{code:'FJD',name:'斐濟幣 Fijian Dollar'},
        {code:'PGK',name:'巴布亞紐幾內亞基那 Papua New Guinean Kina'},{code:'BND',name:'汶萊元 Brunei Dollar'},{code:'MVR',name:'馬爾地夫拉菲亞 Maldivian Rufiyaa'},
        {code:'AFN',name:'阿富汗尼 Afghan Afghani'},{code:'IQD',name:'伊拉克第納爾 Iraqi Dinar'},{code:'IRR',name:'伊朗里亞爾 Iranian Rial'},
        {code:'AZN',name:'亞塞拜然馬納特 Azerbaijani Manat'},{code:'GEL',name:'喬治亞拉里 Georgian Lari'},{code:'AMD',name:'亞美尼亞德拉姆 Armenian Dram'},
        {code:'BYN',name:'白俄羅斯盧布 Belarusian Ruble'},{code:'MDL',name:'摩爾多瓦列伊 Moldovan Leu'},{code:'ALL',name:'阿爾巴尼亞列克 Albanian Lek'},
        {code:'MKD',name:'北馬其頓代納爾 Macedonian Denar'},{code:'BAM',name:'波士尼亞馬克 Bosnia-Herzegovina Mark'},{code:'UYU',name:'烏拉圭披索 Uruguayan Peso'},
        {code:'BOB',name:'玻利維亞諾 Bolivian Boliviano'},{code:'PYG',name:'巴拉圭瓜拉尼 Paraguayan Guarani'},{code:'CRC',name:'哥斯大黎加科朗 Costa Rican Colon'},
        {code:'GTQ',name:'瓜地馬拉格查爾 Guatemalan Quetzal'},{code:'HNL',name:'宏都拉斯倫皮拉 Honduran Lempira'},{code:'DOP',name:'多明尼加披索 Dominican Peso'},
        {code:'JMD',name:'牙買加元 Jamaican Dollar'},{code:'TTD',name:'千里達及托巴哥元 Trinidad & Tobago Dollar'},{code:'BSD',name:'巴哈馬元 Bahamian Dollar'},
        {code:'BBD',name:'巴貝多元 Barbadian Dollar'},{code:'XCD',name:'東加勒比元 East Caribbean Dollar'},{code:'BZD',name:'貝里斯元 Belize Dollar'},
        {code:'BWP',name:'波札那普拉 Botswana Pula'},{code:'MUR',name:'模里西斯盧比 Mauritian Rupee'},{code:'ZMW',name:'尚比亞克瓦查 Zambian Kwacha'},
        {code:'XPF',name:'太平洋法郎 CFP Franc'},{code:'WST',name:'薩摩亞塔拉 Samoan Tala'},{code:'TOP',name:'東加潘加 Tongan Paʻanga'},
    ];

    function searchCurrencies(query) {
        const q = (query || '').trim().toUpperCase();
        if (!q) return ALL_CURRENCIES.slice(0, 8);
        return ALL_CURRENCIES.filter(c => c.code.includes(q) || c.name.toUpperCase().includes(q)).slice(0, 8);
    }

    // 貨幣庫存（主要貨幣以外）換算為目前主要貨幣的總價值。主要貨幣現金本身已計入 state.cash，不重複計算。
    function getWalletValueBase(walletObj, baseCurArg) {
        walletObj = walletObj || (typeof state !== 'undefined' && state ? state.wallet : null) || {};
        const baseCur = baseCurArg || getBaseCurrency();
        let total = 0;
        for (const cur in walletObj) {
            if (cur === baseCur) continue;
            const amt = walletObj[cur];
            if (!amt) continue;
            total += amt * getFxRate(cur, baseCur);
        }
        return total;
    }
    // 保留舊名稱別名向下相容
    function getWalletValueTWD(walletObj) { return getWalletValueBase(walletObj); }

    // 同步更新全站標示主要貨幣的文字標籤（設定頁、貨幣庫存表頭、定期定額、帳本／股息表頭、主頁 NAV 幣別標籤）
    function updateBaseCurrencyUI() {
        const baseCur = getBaseCurrency();
        const shortName = getCurrencyShortName(baseCur);
        const initCap = getInitialCapitalRaw();
        const initCur = getInitialCapitalCurrency();

        const navBadge = document.getElementById('nav-base-currency-badge');
        if (navBadge) navBadge.textContent = baseCur;

        const settingsBtn = document.getElementById('settings-base-currency-btn');
        if (settingsBtn) {
            settingsBtn.innerHTML = `${baseCur}${shortName ? ' ' + shortName : ''} <i class="fa-solid fa-chevron-right" style="font-size:10px; margin-left:4px;"></i>`;
        }
        const settingsInitEl = document.getElementById('settings-initial-capital-label');
        if (settingsInitEl) {
            settingsInitEl.textContent = `${initCur} ${Math.round(initCap).toLocaleString()}`;
        }

        const curThRate = document.getElementById('currency-th-rate');
        if (curThRate) curThRate.textContent = `兌 ${baseCur} 匯率`;
        const curThVal = document.getElementById('currency-th-value');
        if (curThVal) curThVal.textContent = `${baseCur} 價值`;

        const dcaAmtLabel = document.getElementById('dca-amount-label');
        if (dcaAmtLabel) dcaAmtLabel.textContent = `每期投入金額（${baseCur}）`;

        const ledgerThTotal = document.getElementById('ledger-th-total');
        if (ledgerThTotal) ledgerThTotal.textContent = `交割金額(${baseCur})`;
        const ledgerThPnl = document.getElementById('ledger-th-pnl');
        if (ledgerThPnl) ledgerThPnl.textContent = `已實現損益(${baseCur})`;
        const divThAmt = document.getElementById('dividends-th-amount');
        if (divThAmt) divThAmt.textContent = `入帳金額(${baseCur})`;

        const tmFxLabel = document.getElementById('tm-fxrate-label');
        if (tmFxLabel) tmFxLabel.title = `換算 ${baseCur} 所使用的匯率，預設自動查詢當日歷史匯率，可手動調整以凍結交易當下實際結匯成本`;

        const fxFrom = document.getElementById('fx-from-input');
        const fxTo = document.getElementById('fx-to-input');
        if (fxFrom && !fxFrom.dataset.userEdited) fxFrom.value = baseCur;
        if (fxTo && !fxTo.dataset.userEdited) fxTo.value = baseCur === 'USD' ? 'TWD' : 'USD';
    }

    // 🔀 分頁切換鈕（股票庫存／貨幣庫存／定期定額）現在固定顯示在「第一個區塊」右上角：
    // 三個分頁各自的第一個區塊都保留一個標題列容器（holdings-panel-header-<mode>），
    // 這裡只搬移同一份 .ledger-tab-toggle 節點到目前分頁對應的容器內，而非各分頁各自複製一份按鈕，
    // 避免重複 id 並確保切換狀態永遠一致。
    function relocateHoldingsSubtabToggle(mode) {
        const toggle = document.getElementById('holdings-subtab-toggle');
        const target = document.getElementById('holdings-panel-header-' + mode);
        if (toggle && target && toggle.parentElement !== target) target.appendChild(toggle);
    }
    function switchHoldingsSubview(mode) {
        relocateHoldingsSubtabToggle(mode);
        document.getElementById('holdings-subview-stock').style.display = mode === 'stock' ? 'block' : 'none';
        document.getElementById('holdings-subview-currency').style.display = mode === 'currency' ? 'block' : 'none';
        document.getElementById('holdings-subview-dca').style.display = mode === 'dca' ? 'block' : 'none';
        document.getElementById('holdings-subtab-btn-stock').classList.toggle('active', mode === 'stock');
        document.getElementById('holdings-subtab-btn-currency').classList.toggle('active', mode === 'currency');
        document.getElementById('holdings-subtab-btn-dca').classList.toggle('active', mode === 'dca');
        if (mode === 'currency') renderCurrencyInventory();
        if (mode === 'dca') renderDcaPlansList();
    }

    async function renderCurrencyInventory() {
        const tbody = document.getElementById('currency-wallet-table-body');
        if (!tbody) return;
        const baseCur = getBaseCurrency();
        const wallet = state.wallet || {};
        const codes = Object.keys(wallet).filter(c => c !== baseCur && wallet[c] && Math.abs(wallet[c]) > 0.0001);
        // 補查目前尚未有快取匯率的持有幣別與主要貨幣
        const needFetch = [...codes, baseCur].filter(c => c !== 'TWD' && currencyRatesToTWD[c] === undefined);
        if (needFetch.length) await Promise.all(needFetch.map(c => ensureCurrencyRate(c)));

        updateBaseCurrencyUI();
        const baseName = getCurrencyShortName(baseCur);
        const baseBal = getSettledBalance(baseCur);
        const baseDecimals = (baseCur === 'TWD' || baseCur === 'JPY' || baseCur === 'KRW') ? 0 : 2;
        const fmtBase = (v) => v.toLocaleString(undefined, { minimumFractionDigits: baseDecimals, maximumFractionDigits: baseDecimals });

        let rows = `<tr><td><strong style="color:#fff;">${baseCur}</strong> <span style="color:#888; font-size:11px;">${baseName}</span> <span style="font-size:9.5px; color:var(--color-acc); background:rgba(0,212,255,0.12); border:1px solid rgba(0,212,255,0.28); border-radius:4px; padding:1px 5px; margin-left:4px;">主要貨幣</span></td><td style="font-family:monospace;">${fmtBase(baseBal)}</td><td style="font-family:monospace; color:#888;">1.0000</td><td style="font-family:monospace;">${fmtBase(baseBal)} ${baseCur}</td></tr>`;
        codes.sort().forEach(cur => {
            const amt = getSettledBalance(cur);
            const rate = getFxRate(cur, baseCur);
            const baseVal = amt * rate;
            const infoName = getCurrencyShortName(cur);
            rows += `<tr><td><strong style="color:#fff;">${cur}</strong> <span style="color:#888; font-size:11px;">${infoName}</span></td><td style="font-family:monospace;">${amt.toLocaleString(undefined, {maximumFractionDigits:2})}</td><td style="font-family:monospace; color:#888;">${rate.toFixed(4)}</td><td style="font-family:monospace;">${fmtBase(baseVal)} ${baseCur}</td></tr>`;
        });
        tbody.innerHTML = rows;
        updateCurrencyConversionPreview();
    }

    let fxDropdownTarget = null;
    function toggleCurrencyDropdown(target) {
        fxDropdownTarget = target;
        const dropdown = document.getElementById(`fx-${target}-dropdown`);
        dropdown.classList.toggle('show');
        renderCurrencySearchList(target, document.getElementById(`fx-${target}-input`).value);
    }

    function renderCurrencySearchList(target, query) {
        const list = document.getElementById(`fx-${target}-search-list`);
        const results = searchCurrencies(query);
        list.innerHTML = results.length ? results.map(c => `<div class="dropdown-item" onclick="selectCurrency('${target}','${c.code}')"><strong style="color:#fff">${c.code}</strong> <span style="color:#888; font-size:11px;">${c.name}</span></div>`).join('') : `<div style="padding:10px 12px; font-size:11px; color:#ff4560;">查無符合幣別</div>`;
    }

    function selectCurrency(target, code) {
        const inp = document.getElementById(`fx-${target}-input`);
        if (inp) { inp.value = code; inp.dataset.userEdited = '1'; }
        document.getElementById(`fx-${target}-dropdown`).classList.remove('show');
        updateCurrencyConversionPreview();
    }

    function initCurrencySearchInputs() {
        ['from', 'to'].forEach(target => {
            const input = document.getElementById(`fx-${target}-input`);
            if (!input) return;
            input.addEventListener('input', (e) => {
                input.dataset.userEdited = '1';
                document.getElementById(`fx-${target}-dropdown`).classList.add('show');
                renderCurrencySearchList(target, e.target.value);
            });
            input.addEventListener('focus', (e) => {
                document.getElementById(`fx-${target}-dropdown`).classList.add('show');
                renderCurrencySearchList(target, e.target.value);
            });
        });
        const amountInput = document.getElementById('fx-amount-input');
        if (amountInput) amountInput.addEventListener('input', updateCurrencyConversionPreview);
    }

    async function updateCurrencyConversionPreview() {
        const previewEl = document.getElementById('fx-preview-line');
        if (!previewEl) return;
        const from = (document.getElementById('fx-from-input').value || '').trim().toUpperCase();
        const to = (document.getElementById('fx-to-input').value || '').trim().toUpperCase();
        const amt = parseFloat(document.getElementById('fx-amount-input').value);
        if (!from || !to || !amt || amt <= 0) { previewEl.innerText = ''; return; }
        previewEl.innerText = '查詢即時匯率中...';
        const [rateFrom, rateTo] = await Promise.all([ensureCurrencyRate(from), ensureCurrencyRate(to)]);
        if (!rateFrom || !rateTo) { previewEl.innerText = '查無此幣別的即時匯率，請確認代碼是否正確'; return; }
        const converted = amt * rateFrom / rateTo;
        previewEl.innerHTML = `${amt.toLocaleString()} ${from} ≈ <span style="color:var(--color-acc); font-weight:bold;">${converted.toLocaleString(undefined,{maximumFractionDigits:4})} ${to}</span> <span style="color:#555;">(匯率 1 ${from} ≈ ${(rateFrom/rateTo).toFixed(4)} ${to})</span>`;
    }

    function getCurrencyBalance(code) {
        const c = String(code || '').trim().toUpperCase();
        if (c === getBaseCurrency()) return state.cash;
        return (state.wallet && state.wallet[c]) || 0;
    }

    function adjustCurrencyBalance(code, delta) {
        const c = String(code || '').trim().toUpperCase();
        if (c === getBaseCurrency()) { state.cash += delta; return; }
        if (!state.wallet) state.wallet = {};
        state.wallet[c] = (state.wallet[c] || 0) + delta;
        if (Math.abs(state.wallet[c]) < 0.0001) delete state.wallet[c];
    }

    async function executeCurrencyConversion() {
        const from = (document.getElementById('fx-from-input').value || '').trim().toUpperCase();
        const to = (document.getElementById('fx-to-input').value || '').trim().toUpperCase();
        const amt = parseFloat(document.getElementById('fx-amount-input').value);
        if (!from || !to) { alert('請選擇來源與目標幣別'); return; }
        if (from === to) { alert('來源與目標幣別不可相同'); return; }
        if (!amt || amt <= 0) { alert('請輸入有效的轉換金額'); return; }
        if (getCurrencyBalance(from) < amt) { alert(`「${from}」餘額不足！`); return; }

        const [rateFrom, rateTo] = await Promise.all([ensureCurrencyRate(from), ensureCurrencyRate(to)]);
        if (!rateFrom || !rateTo) { alert('查無此幣別的即時匯率，請確認幣別代碼是否正確'); return; }
        const converted = amt * rateFrom / rateTo;

        adjustCurrencyBalance(from, -amt);
        adjustCurrencyBalance(to, converted);

        document.getElementById('fx-amount-input').value = '';
        state.lastModified = Date.now();
        saveData();
        renderCurrencyInventory();
        triggerDynamicFeedback(`已將 ${amt.toLocaleString()} ${from} 轉換為 ${converted.toLocaleString(undefined,{maximumFractionDigits:2})} ${to}`, 'buy', null, null);
    }

    document.addEventListener('click', (e) => {
        ['from', 'to'].forEach(target => {
            const wrapper = document.getElementById(`fx-${target}-wrapper`);
            const dropdown = document.getElementById(`fx-${target}-dropdown`);
            if (wrapper && dropdown && !wrapper.contains(e.target)) dropdown.classList.remove('show');
        });
    });

    function initTimeMachineDefault() {
        const d = new Date(); const year = d.getFullYear(); const month = String(d.getMonth() + 1).padStart(2, '0'); const day = String(d.getDate()).padStart(2, '0'); const hours = String(d.getHours()).padStart(2, '0'); const minutes = String(d.getMinutes()).padStart(2, '0');
        document.getElementById('tm-date').value = `${year}-${month}-${day}`; document.getElementById('tm-hour').value = hours; document.getElementById('tm-minute').value = minutes;
        const jumpDateEl = document.getElementById('ledger-jump-date');
        if (jumpDateEl) jumpDateEl.value = `${year}-${month}-${day}`;
        syncDatePickerDisplay(document.getElementById('tm-date'));
        syncDatePickerDisplay(jumpDateEl);
    }

    // 🩹 統一手機／桌機的 input[type="date"] 顯示格式：原生日期輸入框在「未選擇」或「已選擇」狀態下的文字，
    // 會依裝置系統地區設定顯示（手機與桌機可能不同），這裡改用固定格式的自訂覆蓋層文字取代原生顯示，
    // 讓兩邊看起來完全一致（未選擇顯示「年/月/日」，已選擇顯示「YYYY/MM/DD」）。
    function formatDatePickerDisplay(value) {
        if (!value) return '年/月/日';
        const parts = value.split('-');
        if (parts.length !== 3) return '年/月/日';
        return `${parts[0]}/${parts[1]}/${parts[2]}`;
    }
    function syncDatePickerDisplay(input) {
        if (!input) return;
        const fake = document.getElementById(input.id + '-fake');
        if (fake) fake.textContent = formatDatePickerDisplay(input.value);
    }
    function initDatePickerDisplays() {
        document.querySelectorAll('.dp-wrap input[type="date"]').forEach(input => {
            syncDatePickerDisplay(input);
            input.addEventListener('input', () => syncDatePickerDisplay(input));
            input.addEventListener('change', () => syncDatePickerDisplay(input));
        });
    }

    // ============================================================
    // ⏱️ 當日盤中固定時間軸工具（預先預留全天每一根 1 分 K／分時槽位，未走完的未來區段留空不硬拉伸）
    // 例：美股正規盤 09:30~16:00 共 390 根 1 分 K，開盤 1 小時只畫出左側 60/390，右側 330/390 保持空白。
    // ============================================================
    window.IntradaySessionUtils = (function createIntradaySessionUtils() {
        const dtfMap = new Map();
        const offsetCache = new Map();

        function getFormatter(tz) {
            let fmt = dtfMap.get(tz);
            if (!fmt) {
                try {
                    fmt = new Intl.DateTimeFormat('en-US', {
                        timeZone: tz,
                        hourCycle: 'h23',
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                    });
                } catch (e) {
                    fmt = new Intl.DateTimeFormat('en-US', {
                        timeZone: 'America/New_York',
                        hourCycle: 'h23',
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                    });
                }
                dtfMap.set(tz, fmt);
            }
            return fmt;
        }

        function getTzOffsetSec(tz, utcSec) {
            const hourBucket = Math.floor(utcSec / 3600);
            const key = `${tz}|${hourBucket}`;
            const hit = offsetCache.get(key);
            if (hit !== undefined) return hit;

            const fmt = getFormatter(tz);
            const probeSec = hourBucket * 3600;
            const parts = fmt.formatToParts(new Date(probeSec * 1000));
            let y = 1970, m = 1, d = 1, hh = 0, mm = 0, ss = 0;
            for (let i = 0; i < parts.length; i++) {
                const p = parts[i];
                if (p.type === 'year') y = +p.value;
                else if (p.type === 'month') m = +p.value;
                else if (p.type === 'day') d = +p.value;
                else if (p.type === 'hour') hh = +p.value % 24;
                else if (p.type === 'minute') mm = +p.value;
                else if (p.type === 'second') ss = +p.value;
            }
            const asUtcSec = Math.floor(Date.UTC(y, m - 1, d, hh, mm, ss) / 1000);
            const off = asUtcSec - probeSec;
            if (offsetCache.size > 12000) offsetCache.clear();
            offsetCache.set(key, off);
            return off;
        }

        function guessExchangeTz(symbol, meta) {
            if (meta && typeof meta.exchangeTimezoneName === 'string' && meta.exchangeTimezoneName) {
                return meta.exchangeTimezoneName;
            }
            const s = String(symbol || '').trim().toUpperCase();
            if (/\.(TW|TWO)$/.test(s) || s === '^TWII') return 'Asia/Taipei';
            if (/\.T$/.test(s)) return 'Asia/Tokyo';
            if (/\.HK$/.test(s)) return 'Asia/Hong_Kong';
            if (/\.(SS|SZ)$/.test(s)) return 'Asia/Shanghai';
            if (/\.(KS|KQ)$/.test(s)) return 'Asia/Seoul';
            if (/\.L$/.test(s)) return 'Europe/London';
            if (/-USD$/.test(s)) return 'UTC';
            return 'America/New_York';
        }

        function localPartsInTz(utcSec, tz) {
            const off = getTzOffsetSec(tz, utcSec);
            const localSec = utcSec + off;
            const d = new Date(localSec * 1000);
            const yyyy = String(d.getUTCFullYear());
            const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(d.getUTCDate()).padStart(2, '0');
            const hh = d.getUTCHours();
            const mi = d.getUTCMinutes();
            return {
                dateStr: `${yyyy}-${mm}-${dd}`,
                hhmm: `${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}`,
                minuteOfDay: hh * 60 + mi
            };
        }

        function getDayMidnightUtcSec(dateStr, tz) {
            const [y, m, d] = String(dateStr).split('-').map(Number);
            const approxNoonUtc = Math.floor(Date.UTC(y, m - 1, d, 12, 0, 0) / 1000);
            const off = getTzOffsetSec(tz, approxNoonUtc);
            const guessMidnight = Math.floor(Date.UTC(y, m - 1, d, 0, 0, 0) / 1000) - off;
            const exactOff = getTzOffsetSec(tz, guessMidnight + 3600);
            return Math.floor(Date.UTC(y, m - 1, d, 0, 0, 0) / 1000) - exactOff;
        }

        function intervalToSec(intervalStr) {
            const s = String(intervalStr || '1m').trim().toLowerCase();
            if (s === '1m' || s === '1min') return 60;
            if (s === '2m' || s === '2min') return 120;
            if (s === '5m' || s === '5min') return 300;
            if (s === '15m' || s === '15min') return 900;
            if (s === '30m' || s === '30min') return 1800;
            if (s === '60m' || s === '1h' || s === '1hour') return 3600;
            return 60;
        }

        function getSessionSegmentsUtcSec(symbol, tz, dateStr, meta) {
            const sym = String(symbol || '').trim().toUpperCase();
            const isLunchBreakMarket = (tz === 'Asia/Tokyo' || tz === 'Asia/Hong_Kong' || tz === 'Asia/Shanghai');

            // 若 Yahoo meta.currentTradingPeriod.regular 正好對應同一天（可自動涵蓋美股提前收盤半日市等特殊日）
            const reg = meta && meta.currentTradingPeriod && meta.currentTradingPeriod.regular;
            if (!isLunchBreakMarket && reg && typeof reg.start === 'number' && typeof reg.end === 'number' && reg.end > reg.start) {
                const regDate = localPartsInTz(reg.start + 60, tz).dateStr;
                const dur = reg.end - reg.start;
                if (regDate === dateStr && dur >= 120 * 60 && dur <= 1440 * 60) {
                    const s0 = Math.floor(reg.start / 60) * 60;
                    const e0 = Math.ceil(reg.end / 60) * 60;
                    return [[s0, e0]];
                }
            }

            const day0 = getDayMidnightUtcSec(dateStr, tz);
            if (/-USD$/.test(sym) || tz === 'UTC') {
                return [[day0, day0 + 1440 * 60]];
            }
            if (tz === 'Asia/Taipei') {
                return [[day0 + 540 * 60, day0 + 810 * 60]]; // 09:00 ~ 13:30（270 根 1分K）
            }
            if (tz === 'Asia/Tokyo') {
                return [[day0 + 540 * 60, day0 + 690 * 60], [day0 + 750 * 60, day0 + 930 * 60]]; // 09:00~11:30 + 12:30~15:30
            }
            if (tz === 'Asia/Hong_Kong') {
                return [[day0 + 570 * 60, day0 + 720 * 60], [day0 + 780 * 60, day0 + 960 * 60]]; // 09:30~12:00 + 13:00~16:00
            }
            if (tz === 'Asia/Shanghai') {
                return [[day0 + 570 * 60, day0 + 690 * 60], [day0 + 780 * 60, day0 + 900 * 60]]; // 09:30~11:30 + 13:00~15:00
            }
            if (tz === 'Asia/Seoul') {
                return [[day0 + 540 * 60, day0 + 930 * 60]]; // 09:00 ~ 15:30
            }
            if (tz === 'Europe/London') {
                return [[day0 + 480 * 60, day0 + 990 * 60]]; // 08:00 ~ 16:30
            }
            // 美股預設：09:30 ~ 16:00（390 根 1分K）
            return [[day0 + 570 * 60, day0 + 960 * 60]];
        }

        function alignBarsToIntradayGrid(rawBars, stepSec, symbol, meta) {
            if (!Array.isArray(rawBars) || rawBars.length === 0) {
                return { labels: [], prices: [], ohlc: [], timestamps: [], totalSlots: 0, populatedSlots: 0, lastValidIdx: -1 };
            }
            const step = Math.max(60, Number(stepSec) || 60);
            const tz = guessExchangeTz(symbol, meta);
            const sorted = rawBars.slice().sort((a, b) => a.tSec - b.tSec);
            const targetDateStr = localPartsInTz(sorted[sorted.length - 1].tSec, tz).dateStr;
            const dayBars = sorted.filter(b => localPartsInTz(b.tSec, tz).dateStr === targetDateStr);
            const useBars = dayBars.length > 0 ? dayBars : sorted;

            const segments = getSessionSegmentsUtcSec(symbol, tz, targetDateStr, meta);
            const slotRanges = [];
            for (let s = 0; s < segments.length; s++) {
                const [segStart, segEnd] = segments[s];
                for (let t = segStart; t < segEnd; t += step) {
                    slotRanges.push({ start: t, end: Math.min(segEnd, t + step), segIdx: s });
                }
            }

            if (slotRanges.length === 0) {
                return {
                    labels: useBars.map(b => localPartsInTz(b.tSec, tz).hhmm),
                    prices: useBars.map(b => b.c),
                    ohlc: useBars.map(b => ({ o: b.o, h: b.h, l: b.l, c: b.c })),
                    timestamps: useBars.map(b => b.tSec * 1000),
                    totalSlots: useBars.length,
                    populatedSlots: useBars.length,
                    lastValidIdx: useBars.length - 1,
                    dateStr: targetDateStr,
                    tz
                };
            }

            const slotData = new Array(slotRanges.length).fill(null);
            let matchedCount = 0;

            for (let i = 0; i < useBars.length; i++) {
                const b = useBars[i];
                const t = b.tSec;
                let slotIdx = -1;

                for (let k = 0; k < slotRanges.length; k++) {
                    const sr = slotRanges[k];
                    if (t >= sr.start && t < sr.end) {
                        slotIdx = k;
                        break;
                    }
                }
                // 收盤集合競價或收盤定價（例如台股 13:30:00~13:35 或美股 16:00:00）併入該段最後一格，不丟失收盤價
                if (slotIdx === -1) {
                    for (let s = 0; s < segments.length; s++) {
                        const segEnd = segments[s][1];
                        if (t >= segEnd && t <= segEnd + 360) {
                            for (let k = slotRanges.length - 1; k >= 0; k--) {
                                if (slotRanges[k].segIdx === s) { slotIdx = k; break; }
                            }
                            break;
                        }
                    }
                }
                if (slotIdx === -1) continue;

                const prev = slotData[slotIdx];
                if (!prev) {
                    slotData[slotIdx] = { o: b.o, h: b.h, l: b.l, c: b.c };
                    matchedCount++;
                } else {
                    slotData[slotIdx] = {
                        o: prev.o,
                        h: Math.max(prev.h, b.h),
                        l: Math.min(prev.l, b.l),
                        c: b.c
                    };
                }
            }

            // 若該標的交易時段特殊（全部 K 棒皆落在推估時段外），退回原始序列避免空白
            if (matchedCount === 0) {
                return {
                    labels: useBars.map(b => localPartsInTz(b.tSec, tz).hhmm),
                    prices: useBars.map(b => b.c),
                    ohlc: useBars.map(b => ({ o: b.o, h: b.h, l: b.l, c: b.c })),
                    timestamps: useBars.map(b => b.tSec * 1000),
                    totalSlots: useBars.length,
                    populatedSlots: useBars.length,
                    lastValidIdx: useBars.length - 1,
                    dateStr: targetDateStr,
                    tz
                };
            }

            const total = slotRanges.length;
            const labels = new Array(total);
            const prices = new Array(total);
            const ohlc = new Array(total);
            const timestamps = new Array(total);
            let lastValidIdx = -1;

            for (let k = 0; k < total; k++) {
                const startSec = slotRanges[k].start;
                labels[k] = localPartsInTz(startSec, tz).hhmm;
                timestamps[k] = startSec * 1000;
                const d = slotData[k];
                if (d) {
                    prices[k] = d.c;
                    ohlc[k] = d;
                    lastValidIdx = k;
                } else {
                    prices[k] = null;
                    ohlc[k] = null;
                }
            }

            return {
                labels,
                prices,
                ohlc,
                timestamps,
                totalSlots: total,
                populatedSlots: matchedCount,
                lastValidIdx,
                dateStr: targetDateStr,
                tz
            };
        }

        // 供 4:3 小圖表（自選卡片＋歷史清單當日列）計算每個取樣點在全天交易時段內的真實 X 比例 [0, 1]
        function computeMiniChartXFractions(bars, symbol, tzHint, dateStrHint, meta) {
            const n = Array.isArray(bars) ? bars.length : 0;
            if (n <= 1) return [0, 1];

            // 若無真實時間戳（例如歷史遠期日K退化的 2 點連線），平均鋪滿整寬
            const hasRealTs = typeof bars[0].tSec === 'number' && typeof bars[n - 1].tSec === 'number' && (bars[n - 1].tSec > bars[0].tSec);
            if (!hasRealTs) {
                return bars.map((_, i) => i / (n - 1));
            }

            const tz = tzHint || guessExchangeTz(symbol, meta);
            const barDateStr = dateStrHint || localPartsInTz(bars[n - 1].tSec, tz).dateStr;
            const todayInTz = localPartsInTz(Math.floor(Date.now() / 1000), tz).dateStr;

            // 已經過完的歷史交易日（非今日）：維持鋪滿 0..1
            if (barDateStr < todayInTz) {
                return bars.map((_, i) => i / (n - 1));
            }

            const segments = getSessionSegmentsUtcSec(symbol, tz, barDateStr, meta);
            let totalSessionSec = 0;
            for (let s = 0; s < segments.length; s++) {
                totalSessionSec += Math.max(0, segments[s][1] - segments[s][0]);
            }
            if (totalSessionSec <= 60) {
                return bars.map((_, i) => i / (n - 1));
            }

            // 檢查是否有至少一筆落在正規交易時段內
            const firstStart = segments[0][0];
            const lastEnd = segments[segments.length - 1][1];
            const anyInSession = bars.some(b => b.tSec >= firstStart - 120 && b.tSec <= lastEnd + 360);
            if (!anyInSession) {
                return bars.map((_, i) => i / (n - 1));
            }

            // 以「每段累計已開盤秒數 / 全天總交易秒數」精確對應 0..1（例如開盤 60 分鐘 → 最右點落在 60/390）
            const denom = Math.max(60, totalSessionSec - 60);
            return bars.map((b) => {
                const t = b.tSec;
                let elapsed = 0;
                for (let s = 0; s < segments.length; s++) {
                    const [sStart, sEnd] = segments[s];
                    if (t >= sEnd) {
                        elapsed += (sEnd - sStart);
                    } else if (t > sStart) {
                        elapsed += (t - sStart);
                        break;
                    } else {
                        break;
                    }
                }
                return Math.max(0, Math.min(1, elapsed / denom));
            });
        }

        return {
            guessExchangeTz,
            localPartsInTz,
            intervalToSec,
            getSessionSegmentsUtcSec,
            alignBarsToIntradayGrid,
            computeMiniChartXFractions
        };
    })();
