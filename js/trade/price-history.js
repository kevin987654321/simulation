// AcornTrade｜即時報價、RSI、走勢資料抓取
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 🩹 修復：過去無論是「首次連線查詢中」還是「已重試多次仍查不到報價」（例如代碼打錯、
    // 該代碼已下市、或離線），畫面都只會顯示同一句「報價連線中...」的轉圈動畫，
    // 使用者完全無法分辨系統是還在查，還是其實已經查詢失敗、永遠不會有結果——
    // 導致「確認買進/賣出」按鈕被無限期鎖住卻沒有任何說明。
    // 改為：每次選定代碼時重置失敗計數；只要曾經失敗過一次，就明確顯示「查詢失敗」並提供重試按鈕，
    // 不再讓使用者卡在無限期的假性「連線中」狀態。
    let priceFetchFailCount = 0;
    let lastFlashedPrice = null; // 💹 用於比對「這次抓到的報價」與「上一次已顯示的報價」，藉此判斷漲跌並觸發現價區塊閃爍
    function flashPriceBlock(newPrice, oldPrice) {
        if (oldPrice === null || newPrice === oldPrice) return; // 首次取價或價格未變動，不觸發閃爍
        const el = document.getElementById("trade-price-display").closest(".price-rsi-container");
        if (!el) return;
        el.classList.remove("price-flash-up", "price-flash-down");
        void el.offsetWidth; // 強制重排以重新啟動 CSS animation，讓連續同方向的跳動也能重新觸發閃爍
        el.classList.add(newPrice > oldPrice ? "price-flash-up" : "price-flash-down");
    }
    async function fetchRealPrice(ticker) {
        // 🎮 演練期間：不打真實報價 API，改讀「選定歷史日期＋目前模擬時間」的模擬報價
        if (drillActive) { await drillSimulateRealPrice(ticker); return; }
        let fetchSucceeded = false;
        try {
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}`)}`;
            const res = await fetch(proxyUrl, { cache: "no-store" });
            // 🩹 修復：若使用者在這次 fetch 等待期間已經切換到其他代號，此回應已經過期，
            // 不應再寫入 currentRealPrice / globalPriceCache 蓋掉新代號的畫面（競速/race condition）。
            if (ticker !== currentTicker) return;
            if(res.ok) { 
                const json = await res.json(), price = json.chart.result[0].meta.regularMarketPrice; 
                if (ticker !== currentTicker) return;
                if(price) {
                    flashPriceBlock(price, lastFlashedPrice); // 💹 與上一次成功取得的報價比較，有變動才閃爍現價區塊背景
                    lastFlashedPrice = price;
                    currentRealPrice = price; globalPriceCache[ticker] = price; isPriceLoading = false; fetchSucceeded = true; currentMarketState = json.chart.result[0].meta.marketState || currentMarketState;
                }
            }
        } catch(e) {}
        finally {
            if (currentRealPrice !== null && !isPriceLoading) {
                priceFetchFailCount = 0;
                // 💱 在價格文字右側以灰色字體顯示原幣幣別（例如 313.33 USD），方便使用者辨識非台幣計價的報價
                document.getElementById("trade-price-display").innerHTML = `${currentRealPrice.toFixed(2)} <span style="font-size:12px; font-weight:400; color:#888;">${getCurrencyForTicker(ticker)}</span>`;
                if (typeof syncOrderPriceDisplay === 'function') syncOrderPriceDisplay();
                const aiTickerEl1 = document.getElementById("ai-current-ticker"); if (aiTickerEl1) aiTickerEl1.innerText = currentTicker; validateSharesInput();
            } else if (!fetchSucceeded && ticker === currentTicker) {
                priceFetchFailCount++;
                if (priceFetchFailCount >= 1) {
                    document.getElementById("trade-price-display").innerHTML = `<span style="font-size:13px; color:var(--color-sell);"><i class="fa-solid fa-triangle-exclamation"></i> 查詢失敗</span> <button type="button" onclick="event.stopPropagation(); fetchRealPrice('${ticker}');" style="margin-left:6px; font-size:11px; padding:2px 8px; border-radius:4px; border:1px solid var(--color-acc); background:transparent; color:var(--color-acc); cursor:pointer;">重試</button>`;
                } else {
                    document.getElementById("trade-price-display").innerHTML = `<span style="font-size:14px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 報價連線中...</span>`;
                }
                if (typeof syncOrderPriceDisplay === 'function') syncOrderPriceDisplay();
            }
            updateAllViews(false); 
            checkLimitOrders();
            checkDcaPlans();
        }
    }

    // 🎮 演練專用：讀取「選定歷史日期，推進到目前模擬時間為止」的模擬報價，
    // 寫回跟真實報價完全一樣的全域變數（currentRealPrice / globalPriceCache / lastFlashedPrice…），
    // 並沿用同一個 flashPriceBlock 漲跌閃爍動畫，所以下單區其餘程式碼完全不用區分「真實」還是「模擬」。
    async function drillSimulateRealPrice(ticker) {
        const dateObj = getDrillCurrentDate();
        const data = await fetchDrillDayCandles(ticker, dateObj);
        if (ticker !== currentTicker || !drillActive) return; // 競速保護：等待期間可能已切換代號或已離開演練
        drillMeta.todayCandles = data.candles;
        drillMeta.todayInterval = data.interval;
        // 🩹 不在這裡「順手」把 simTime 初始化成當天第一筆——那個時機只交給 loadDrillDay() 統一負責，
        // 避免這裡跟 fetchStockHistoryData 的圖表渲染路徑互搶著初始化，造成競速下偶爾整天資料被提早看光。
        // 在 loadDrillDay() 設好 simTime 之前，這裡先不顯示任何報價。
        if (!drillMeta.simTime) { document.getElementById("trade-price-display").innerHTML = `<span style="font-size:14px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 報價連線中...</span>`; if (typeof syncOrderPriceDisplay === 'function') syncOrderPriceDisplay(); return; }
        setupDrillTimeSlider();
        const visible = data.candles.filter(c => c.t.getTime() <= drillMeta.simTime.getTime());
        const price = visible.length ? visible[visible.length - 1].c : null;
        if (price !== null) {
            flashPriceBlock(price, lastFlashedPrice);
            lastFlashedPrice = price;
            currentRealPrice = price; globalPriceCache[ticker] = price; isPriceLoading = false; currentMarketState = 'REGULAR';
            priceFetchFailCount = 0;
            document.getElementById("trade-price-display").innerHTML = `${price.toFixed(2)} <span style="font-size:12px; font-weight:400; color:#888;">${getCurrencyForTicker(ticker)}</span>`;
            if (typeof syncOrderPriceDisplay === 'function') syncOrderPriceDisplay();
            const aiTickerEl2 = document.getElementById("ai-current-ticker"); if (aiTickerEl2) aiTickerEl2.innerText = currentTicker; validateSharesInput();
        } else {
            document.getElementById("trade-price-display").innerHTML = `<span style="font-size:13px; color:var(--color-warn);"><i class="fa-solid fa-moon"></i> 當天無報價（休市）</span>`;
            if (typeof syncOrderPriceDisplay === 'function') syncOrderPriceDisplay();
        }
        updateAllViews(false);
    }

    function calculateRSI(prices, period = 14) {
        if (!prices || prices.length <= period) return null; let gains = 0, losses = 0;
        for (let i = 1; i <= period; i++) { const diff = prices[i] - prices[i - 1]; if (diff >= 0) gains += diff; else losses -= diff; }
        let avgGain = gains / period, avgLoss = losses / period;
        for (let i = period + 1; i < prices.length; i++) {
            const diff = prices[i] - prices[i - 1];
            if (diff >= 0) { avgGain = (avgGain * (period - 1) + diff) / period; avgLoss = (avgLoss * (period - 1)) / period; } else { avgGain = (avgGain * (period - 1)) / period; avgLoss = (avgLoss * (period - 1) - diff) / period; }
        }
        if (avgLoss === 0) return 100; return 100 - (100 / (1 + (avgGain / avgLoss)));
    }

    let currentTickerRSI = null;
    function updateRSIDisplay(prices) {
        const rsi = calculateRSI(prices, 14);
        currentTickerRSI = rsi;
        const valEl = document.getElementById('rsi-val-display'), badge = document.getElementById('rsi-status-badge');
        if (!valEl || !badge) return;
        if (rsi === null) { valEl.innerText = '--'; badge.innerText = '資料不足'; badge.style.background = 'rgba(255,255,255,0.1)'; badge.style.color = '#ccc'; return; }
        valEl.innerText = rsi.toFixed(1);
        if (rsi >= 70) { badge.innerText = '超買區 (偏熱)'; badge.style.background = 'rgba(255,69,96,0.2)'; badge.style.color = 'var(--color-sell)'; }
        else if (rsi <= 30) { badge.innerText = '超賣區 (偏跌)'; badge.style.background = 'rgba(0,255,170,0.2)'; badge.style.color = 'var(--color-buy)'; }
        else { badge.innerText = '中性區位'; badge.style.background = 'rgba(0,212,255,0.2)'; badge.style.color = 'var(--color-acc)'; }
    }

    // 📐 折線圖固定節點數：不論是哪個時間區間（1D/1W/1M/1Y/All…），折線圖一律固定重新取樣成剛好 100 個節點。
    // 🩹 這裡刻意不做「內插」：每個節點都是直接從原始資料裡挑出一筆真實資料整筆帶過來
    // （價格、開高低收、時間戳記都原封不動，不是算出來的中間值），確保每個節點都是絕對真實存在過的價格。
    // 只把「K線／個股走勢圖」的折線模式（LINE）套用這個規則；K線（KLINE）蠟燭圖完全不受影響，
    // 保留原始抓到的每一根真實K棒，不強制湊成 100 根——見 fetchStockHistoryData／drillRenderChartFromCandles
    // 呼叫這個函式前的 type==='LINE' 判斷。
    // 🩹 做法一路調整下來的教訓：
    //  v1「依時間平分」：盤後／隔夜／週末這種完全沒有交易的空窗期會被當成跟盤中一樣長的時間平分進去，
    //     一天只有約 6.5 小時在交易，等於快七成節點被塞進空窗期，只能重複湊數，變成一大段一大段的平坦色塊。
    //  v2「依索引位置平分」（不分天）：解決了空窗期問題，但换成另一個問題——如果 Yahoo 對「不同天」
    //     實際回傳的真實資料筆數本來就不平均（例如某幾天有缺值被濾掉、當天交易時段還沒走完等等），
    //     依全體索引平分下去，筆數多的那幾天就會分到多很多節點，筆數少的那幾天分到的節點少很多，
    //     每天的節點數量就會「亂七八糟」（例如某天 8 個、某天 20 個），寬度看起來完全不對稱。
    //  v3（這裡）：先按「日期」把資料分組，100 個節點先盡量平均分配給每一個交易日（每天節點數最多只差 1），
    //     組內再依索引平分——這樣才能同時避免「空窗期洗掉節點」跟「哪天資料多寡不均」這兩個問題，
    //     讓每個交易日在圖上占的節點數量（寬度）都差不多一致。
    //     交易日天數本身就超過 100 天時（例如 1Y/5Y 用日K，一天正好一筆），分組就沒有意義，
    //     直接退回 v2 的整體索引平分即可（等同於「每天固定恰好 1 個節點」的極限情況）。
    // 最後一個節點強制對齊到原始資料裡真正最新的那一筆——以 1D 來說就是「當天到目前為止最新的價格，直到收盤」。
    function resampleTo100Nodes(timestampsMs, prices, ohlcArr) {
        const n = timestampsMs.length;
        if (n === 0) return { prices: [], ohlc: [], timestamps: [] };
        if (n === 1) return { prices: prices.slice(), ohlc: ohlcArr.slice(), timestamps: timestampsMs.slice() };
        const TARGET = 100;

        // 依日期（年-月-日）把連續的資料切成一組一組
        const dayKeyOf = (t) => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
        const groups = [];
        let groupStart = 0, curKey = dayKeyOf(timestampsMs[0]);
        for (let i = 1; i <= n; i++) {
            const key = i < n ? dayKeyOf(timestampsMs[i]) : null;
            if (key !== curKey) { groups.push([groupStart, i - 1]); groupStart = i; curKey = key; }
        }

        const outPrices = [], outOhlc = [], outTimestamps = [];
        const pickFromRange = (startIdx, endIdx, count) => {
            const len = endIdx - startIdx + 1;
            for (let j = 0; j < count; j++) {
                const offset = count === 1 ? 0 : Math.round(j * (len - 1) / (count - 1));
                const idx = startIdx + Math.min(len - 1, offset);
                outPrices.push(prices[idx]);
                outOhlc.push(ohlcArr[idx]);
                outTimestamps.push(timestampsMs[idx]);
            }
        };

        if (groups.length > 1 && groups.length <= TARGET) {
            // 交易日數不超過 100 天：每天先分到 base 份，剩下的名額依序多分給前面幾天，讓天與天之間最多只差 1 個節點
            const base = Math.floor(TARGET / groups.length);
            let remainder = TARGET - base * groups.length;
            groups.forEach(([s, e]) => {
                const quota = base + (remainder > 0 ? 1 : 0);
                if (remainder > 0) remainder--;
                pickFromRange(s, e, quota);
            });
        } else {
            // 只有一天，或交易日數已經超過 100 天（例如 1Y/5Y 用日K，分組已經沒有意義）：直接整體依索引平分
            pickFromRange(0, n - 1, TARGET);
        }

        // 保證最後一個節點必定精準對齊原始資料裡真正最新的那一筆，不受平分取樣時挑選誤差影響
        outPrices[TARGET - 1] = prices[n - 1];
        outOhlc[TARGET - 1] = ohlcArr[n - 1];
        outTimestamps[TARGET - 1] = timestampsMs[n - 1];
        return { prices: outPrices, ohlc: outOhlc, timestamps: outTimestamps };
    }
    // 依時間區間決定圖表下方的標籤格式：1D 只顯示時間，其餘顯示日期（跟原本的格式規則一致）
    function formatChartLabelForRange(tsMs, range) {
        const d = new Date(tsMs);
        return range === '1d'
            ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
            : `${String(d.getFullYear()).slice(-2)}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
    }

    // 📐 折線圖固定要湊滿 100 個「真實」節點，跟 K 線圖完全分開處理：
    // K 線圖沿用最上面 range/intervalStr 算出來、跟原本一模一樣的組合去抓資料，不做任何額外處理。
    // 折線圖則不共用這次 fetch——另外用自己的頻率設定獨立打 Yahoo API，而且不只試一種頻率：
    // 🩹 同一檔股票在同一個頻率下，Yahoo 實際回傳的「有效」資料點常常比理論值少很多（開高低收有缺值、
    // 盤前盤後被濾掉、該頻率的資料保留天數不夠長等等原因都可能發生，光憑經驗猜一個頻率不夠可靠）。
    // 所以改成「依序多試幾種頻率，哪個抓到的真實資料點最多就用哪個」，一旦某個頻率就已經湊到 100 筆以上
    // 真實資料就提早停止，避免每次都要試完整條頻率鏈；抓到的真實資料越多，之後「最近鄰」取樣（見
    // resampleTo100Nodes）挑出來的 100 個節點就越不容易重複，平坦的階梯感也會跟著大幅減少。
    const LINE_CHART_INTERVAL_CHAIN = {
        '1d':  ['1m', '2m', '5m'],
        '5d':  ['1m', '2m', '5m', '15m'],
        '1mo': ['5m', '15m', '30m', '60m'],
        '3mo': ['30m', '60m', '1d'],
        '1y':  ['60m', '1d'],
        '5y':  ['1d', '1wk'],
        'max': ['1wk', '1mo'],
    };
    async function fetchLineChartRaw(ticker, range, intervalStr) {
        const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=${range}&interval=${intervalStr}`)}`;
        const res = await fetch(proxyUrl, { cache: "no-store" });
        const json = await res.json();
        const result = json && json.chart && json.chart.result && json.chart.result[0];
        if (!result || !result.timestamp) return { prices: [], ohlc: [], timestamps: [], rawBars: [], meta: null, interval: intervalStr };
        const timestamps = result.timestamp, quote = result.indicators.quote[0];
        const closes = quote.close || [], opens = quote.open || [], highs = quote.high || [], lows = quote.low || [];
        let prices = [], ohlc = [], ts = [], rawBars = [];
        for (let i = 0; i < timestamps.length; i++) {
            if (closes[i] === null || closes[i] === undefined) continue;
            const o = opens[i] ?? closes[i], h = highs[i] ?? closes[i], l = lows[i] ?? closes[i], c = closes[i];
            prices.push(c);
            ohlc.push({ o, h, l, c });
            ts.push(timestamps[i] * 1000);
            rawBars.push({ tSec: timestamps[i], o, h, l, c });
        }
        return { prices, ohlc, timestamps: ts, rawBars, meta: result.meta || null, interval: intervalStr };
    }
    // 🩹 記住每個「代號＋時間區間」組合最後一次找到、資料最密的那個頻率：
    // fetchStockHistoryData 每 8 秒的報價輪詢都會重新呼叫這裡，如果每次都重新把整條頻率鏈試一遍，
    // 等於把原本 1 次的 API 請求變成最多 4 次，且每 8 秒重複發生——不但沒必要，也容易踩到 Yahoo／代理的
    // 流量限制而讓某些頻率請求失敗。改成只有第一次遇到「新的代號＋時間區間組合」才試整條鏈找出最佳頻率，
    // 之後同一組合的後續刷新只用已經驗證過的那個頻率打一次 API。
    const lineChartBestIntervalCache = {};
    async function fetchLineChartData(ticker, range, seriesKey, animate) {
        const cacheKey = `${ticker}|${range}`;
        const chain = LINE_CHART_INTERVAL_CHAIN[range] || ['1d'];
        let best = { prices: [], ohlc: [], timestamps: [], rawBars: [], meta: null, interval: chain[0] };
        const knownGoodInterval = lineChartBestIntervalCache[cacheKey];

        if (knownGoodInterval) {
            try { best = await fetchLineChartRaw(ticker, range, knownGoodInterval); } catch (e) {}
            if (ticker !== currentTicker) return;
        }
        const sufficient = (range === '1d') ? (best.prices.length > 0) : (best.prices.length >= 100);
        if (!sufficient) {
            for (const interval of chain) {
                if (interval === knownGoodInterval) continue; // 剛剛已經試過這個頻率了
                try {
                    const data = await fetchLineChartRaw(ticker, range, interval);
                    if (ticker !== currentTicker) return; // 競速保護：等待期間已切換代號，這批（含之後還沒抓完的）都作廢
                    if (data.prices.length > best.prices.length) { best = data; lineChartBestIntervalCache[cacheKey] = interval; }
                    if (range === '1d' && data.prices.length > 0) break; // 1D 優先使用 1 分 K，一旦取得即停止，不降級為粗頻率
                    if (best.prices.length >= 100) break; // 其餘天期已湊到至少 100 筆真實資料即停止
                } catch (e) { /* 這個頻率抓不到或抓失敗，換下一個試試看 */ }
            }
        }
        if (best.prices.length === 0) return;

        let finalPrices, finalLabels, finalOhlc, finalTimestamps;
        if (range === '1d' && window.IntradaySessionUtils) {
            const stepSec = window.IntradaySessionUtils.intervalToSec(best.interval || '1m');
            const aligned = window.IntradaySessionUtils.alignBarsToIntradayGrid(best.rawBars, stepSec, ticker, best.meta);
            finalPrices = aligned.prices;
            finalLabels = aligned.labels;
            finalOhlc = aligned.ohlc;
            finalTimestamps = aligned.timestamps;
        } else {
            const resampled = resampleTo100Nodes(best.timestamps, best.prices, best.ohlc);
            finalPrices = resampled.prices;
            finalLabels = resampled.timestamps.map(t => formatChartLabelForRange(t, range));
            finalOhlc = resampled.ohlc;
            finalTimestamps = resampled.timestamps;
        }

        const isNewSeries = stockHistData._seriesKey !== seriesKey;
        stockHistData._seriesKey = seriesKey;
        stockHistData.prices = finalPrices;
        stockHistData.labels = finalLabels;
        stockHistData.ohlc = finalOhlc;
        stockHistData.timestamps = finalTimestamps;
        updateRSIDisplay(best.prices);
        if (isNewSeries) { resetChartZoom(navChart); resetChartZoom(mobileChart); }
        renderAllCharts(animate);
    }

    async function fetchStockHistoryData(ticker, animate = true) {
        const type = document.getElementById("cfg-chart-type").value;
        const klineInterval = document.getElementById("cfg-kline-interval").value;
        const isNav = desktopChartMode === 'NAV';
        
        let range, intervalStr;

        // 獨立判斷當前活躍的視圖並獲取正確的圖表配置
        const isMobileTradeView = window.innerWidth <= 768 && document.getElementById('view-mobile-trade').classList.contains('active');
        let targetRangeLabel = isMobileTradeView ? mCurrentRange : currentRange;
        
        let activeBtns = isMobileTradeView ? 
            ((type === 'LINE') ? RANGE_MAP['LINE'] : RANGE_MAP['KLINE'][klineInterval]) : 
            ((isNav || type === 'LINE') ? RANGE_MAP['LINE'] : RANGE_MAP['KLINE'][klineInterval]);
            
        const config = activeBtns.find(b => b.label === targetRangeLabel) || activeBtns[0];
        range = config.range;
        intervalStr = (activeBtns === RANGE_MAP['LINE']) ? config.interval : klineInterval;

        // 🩹 用來判斷「這次抓到的是不是跟上次同一批資料」的識別鍵：代號＋時間區間＋K線週期＋NAV/個股模式。
        // 每 8 秒的報價輪詢會重新呼叫這個函式刷新最新價格，但範圍設定通常沒變——這種情況不該重置使用者正在操作的縮放範圍，
        // 只有代號、時間區間、K線週期、NAV/個股模式真的改變（使用者主動切換）時才需要重置縮放。
        const seriesKey = `${ticker}|${range}|${intervalStr}|${isNav ? 'NAV' : 'STOCK'}`;

        // 🎮 演練期間：不打真實 Yahoo API，改用「選定歷史日期為界」重新組出這個 range/interval 的資料，
        // 1D 用當天已模擬揭露到目前時間點的分鐘K；其餘天期（1W/1M/1Y…）一律只抓「模擬今天」以前的歷史資料，
        // 並在最後補上一根用「今天已揭露的分鐘資料」聚合出的即時未完成K，避免任何長天期圖表提早洩漏未來走勢。
        if (drillActive) { await drillRenderChartFromCandles(ticker, range, intervalStr, seriesKey, animate, type); return; }

        // 📐 折線圖跟 K 線圖邏輯完全分離：折線圖不用這裡抓到的資料，改成呼叫 fetchLineChartData()
        if (type === 'LINE') { await fetchLineChartData(ticker, range, seriesKey, animate); return; }

        // 以下是 K 線圖的抓取邏輯
        try {
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=${range}&interval=${intervalStr}`)}`;
            const res = await fetch(proxyUrl, { cache: "no-store" }); 
            const json = await res.json(), result = json.chart.result[0];
            // 🩹 修復：若使用者在這次歷史資料 fetch 等待期間已切換到其他代號，此回應已經過期，
            // 不應再覆寫 stockHistData 蓋掉新代號的圖表（競速/race condition）。
            if (ticker !== currentTicker) return;
            const timestamps = result.timestamp || [], quote = result.indicators.quote[0];
            const closes = quote.close || [], opens = quote.open || [], highs = quote.high || [], lows = quote.low || [];
            
            let arrPrices = [], arrLabels = [], arrOHLC = [], arrTimestamps = [], rawBars = [];
            for(let i = 0; i < timestamps.length; i++) {
                if (closes[i] !== null && closes[i] !== undefined) {
                    let o = opens[i] !== null ? opens[i] : closes[i];
                    let h = highs[i] !== null ? highs[i] : closes[i];
                    let l = lows[i] !== null ? lows[i] : closes[i];
                    arrPrices.push(closes[i]); 
                    arrOHLC.push({ o, h, l, c: closes[i] });
                    arrTimestamps.push(timestamps[i] * 1000);
                    rawBars.push({ tSec: timestamps[i], o, h, l, c: closes[i] });

                    const d = new Date(timestamps[i] * 1000);
                    if (range === '1d') {
                        arrLabels.push(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
                    } else {
                        arrLabels.push(`${String(d.getFullYear()).slice(-2)}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}`);
                    }
                }
            }
            if (arrPrices.length > 0) { 
                const validForRsi = arrPrices.slice();
                if (range === '1d' && window.IntradaySessionUtils) {
                    const stepSec = window.IntradaySessionUtils.intervalToSec(intervalStr);
                    const aligned = window.IntradaySessionUtils.alignBarsToIntradayGrid(rawBars, stepSec, ticker, result.meta || null);
                    arrPrices = aligned.prices;
                    arrLabels = aligned.labels;
                    arrOHLC = aligned.ohlc;
                    arrTimestamps = aligned.timestamps;
                }
                const isNewSeries = stockHistData._seriesKey !== seriesKey;
                stockHistData._seriesKey = seriesKey;
                stockHistData.prices = arrPrices; 
                stockHistData.labels = arrLabels; 
                stockHistData.ohlc = arrOHLC; 
                stockHistData.timestamps = arrTimestamps;
                updateRSIDisplay(validForRsi); 
                if (isNewSeries) {
                    resetChartZoom(navChart);
                    resetChartZoom(mobileChart);
                }
                renderAllCharts(animate); 
            }
        } catch(err) {}
    }

    // 演練「1W/1M/3M/6M/1Y/2Y/5Y/All」等長天期圖表：把 Yahoo 的 range= 相對「現在」語意，
    // 改成明確的 period1/period2，邊界訂在「模擬今天」的 00:00（不含今天，今天的走勢改用當天已揭露的
    // 模擬分鐘資料另外聚合接上去，見 drillFetchHistoryForChart），避免不小心把模擬未來的走勢提早畫出來。
    const DRILL_RANGE_LOOKBACK_DAYS = { '5d': 12, '1mo': 35, '3mo': 100, '6mo': 200, '1y': 400, '2y': 760, '5y': 1900, 'max': 8000 };
    function drillPeriodBoundsForRange(range, simDate) {
        const end = new Date(simDate); end.setHours(0, 0, 0, 0);
        const start = new Date(end);
        start.setDate(start.getDate() - (DRILL_RANGE_LOOKBACK_DAYS[range] || 400));
        return { p1: Math.floor(start.getTime() / 1000), p2: Math.floor(end.getTime() / 1000) };
    }

    async function drillFetchHistoryForChart(ticker, range, intervalStr) {
        const simDate = getDrillCurrentDate();

        if (range === '1d') {
            // 當天走勢：直接用「目前模擬時間」已揭露的分鐘K（不論實際抓到的是哪個頻率）
            // 🩹 simTime 尚未被 loadDrillDay() 設定前（開始演練/換日的極短暫瞬間），一律視為「還沒揭露任何資料」，
            // 絕對不能因為 simTime 是 null 就退回顯示「整天」——那等於提前洩漏當天全部走勢。
            const data = await fetchDrillDayCandles(ticker, simDate);
            const visible = drillMeta.simTime ? data.candles.filter(c => c.t.getTime() <= drillMeta.simTime.getTime()) : [];
            return {
                prices: visible.map(c => c.c),
                ohlc: visible.map(c => ({ o: c.o, h: c.h, l: c.l, c: c.c })),
                timestamps: visible.map(c => c.t.getTime()),
                drillInterval: data.interval || '1m'
            };
        }

        // 其餘天期：抓「模擬今天」以前的歷史日/週/月K
        const { p1, p2 } = drillPeriodBoundsForRange(range, simDate);
        let prices = [], ohlc = [], timestamps = [];
        try {
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?period1=${p1}&period2=${p2}&interval=${intervalStr}`)}`;
            const res = await fetch(proxyUrl, { cache: 'no-store' });
            const json = await res.json();
            const result = json && json.chart && json.chart.result && json.chart.result[0];
            if (result && result.timestamp) {
                const q = result.indicators.quote[0];
                result.timestamp.forEach((ts, i) => {
                    const c = q.close[i];
                    if (c === null || c === undefined) return;
                    const o = q.open[i] ?? c, h = q.high[i] ?? c, l = q.low[i] ?? c;
                    prices.push(c); ohlc.push({ o, h, l, c }); timestamps.push(ts * 1000);
                });
            }
        } catch (e) { /* 抓不到歷史資料就只顯示「今天」這一根 */ }

        // 補上「模擬今天」這一根：用當天已揭露的模擬分鐘資料聚合成一根尚未走完的K棒
        // 🩹 同上，simTime 未設定前一律視為「今天還沒開始」，不補這一根，避免洩漏未來
        const todayData = await fetchDrillDayCandles(ticker, simDate);
        const visibleToday = drillMeta.simTime ? todayData.candles.filter(c => c.t.getTime() <= drillMeta.simTime.getTime()) : [];
        if (visibleToday.length) {
            const closesToday = visibleToday.map(c => c.c);
            const o = visibleToday[0].o, c = closesToday[closesToday.length - 1];
            const h = Math.max(...visibleToday.map(x => x.h)), l = Math.min(...visibleToday.map(x => x.l));
            prices.push(c); ohlc.push({ o, h, l, c }); timestamps.push(visibleToday[visibleToday.length - 1].t.getTime());
        }
        return { prices, ohlc, timestamps };
    }

    async function drillRenderChartFromCandles(ticker, range, intervalStr, seriesKey, animate, type) {
        let { prices, ohlc, timestamps, drillInterval } = await drillFetchHistoryForChart(ticker, range, intervalStr);
        if (ticker !== currentTicker || !drillActive) return; // 競速保護
        if (prices.length > 0) {
            const validForRsi = prices.slice();
            let labels;
            if (range === '1d' && window.IntradaySessionUtils) {
                const rawBars = timestamps.map((tMs, idx) => ({
                    tSec: Math.floor(tMs / 1000),
                    o: ohlc[idx].o,
                    h: ohlc[idx].h,
                    l: ohlc[idx].l,
                    c: ohlc[idx].c
                }));
                const stepSec = window.IntradaySessionUtils.intervalToSec(type === 'LINE' ? (drillInterval || '1m') : intervalStr);
                const aligned = window.IntradaySessionUtils.alignBarsToIntradayGrid(rawBars, stepSec, ticker, null);
                prices = aligned.prices;
                ohlc = aligned.ohlc;
                timestamps = aligned.timestamps;
                labels = aligned.labels;
            } else {
                if (type === 'LINE') {
                    const resampled = resampleTo100Nodes(timestamps, prices, ohlc);
                    prices = resampled.prices; ohlc = resampled.ohlc; timestamps = resampled.timestamps;
                }
                labels = timestamps.map(t => formatChartLabelForRange(t, range));
            }
            const isNewSeries = stockHistData._seriesKey !== seriesKey;
            stockHistData._seriesKey = seriesKey;
            stockHistData.prices = prices;
            stockHistData.labels = labels;
            stockHistData.ohlc = ohlc;
            stockHistData.timestamps = timestamps;
            updateRSIDisplay(validForRsi);
            if (isNewSeries) { resetChartZoom(navChart); resetChartZoom(mobileChart); }
            renderAllCharts(animate);
        }
    }

    function setTradeMode(mode) {
        tradeMode = mode; document.getElementById('mode-btn-buy').classList.toggle('active', mode === 'BUY'); document.getElementById('mode-btn-sell').classList.toggle('active', mode === 'SELL');
        const execBtn = document.getElementById('exec-trade-btn');
        execBtn.className = mode === 'BUY' ? 'exec-btn buy' : 'exec-btn sell';
        updateExecBtnLabel();
        validateSharesInput();
    }
