// AcornTrade｜個股詳情頁：走勢、資訊、五檔
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 📈 個股詳情頁使用的時間範圍選項（沿用主圖表 LINE 模式的區間設定，維持與其他圖表一致的抓取邏輯）
    const DETAIL_RANGES = [
        { label: '1D', range: '1d', interval: '1m' }, { label: '1W', range: '5d', interval: '15m' },
        { label: '1M', range: '1mo', interval: '1d' }, { label: '3M', range: '3mo', interval: '1d' },
        { label: '1Y', range: '1y', interval: '1d' }, { label: 'All', range: '5y', interval: '1wk' }
    ];
    let detailFlowToken = 0, detailFlowLastFetch = 0, detailFlowDonut = null, detailFlowLine = null;
    let detailTicker = null, detailRangeLabel = '1M', detailReqToken = 0, detailNewsToken = 0, detailQuoteToken = 0;

    function isUsDetailTicker(ticker) {
        return typeof getCurrencyForTicker === 'function' ? getCurrencyForTicker(ticker) === 'USD' : !isTaiwanTicker(ticker);
    }
    window.isUsDetailTicker = isUsDetailTicker;

    function openTickerDetail(ticker) {
        detailTicker = ticker; detailRangeLabel = '1M';
        switchView('view-ticker-detail', null);
        document.getElementById('detail-ticker-symbol').innerText = ticker;
        document.getElementById('detail-name').innerText = '';
        document.getElementById('detail-price-value').innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
        document.getElementById('detail-price-change').innerText = '';
        document.getElementById('detail-info-grid').innerHTML = '';
        const holdBox = document.getElementById('detail-holdings-summary');
        if (holdBox) holdBox.innerHTML = '';
        document.getElementById('detail-news-list').innerHTML = `<div style="color:#666; font-size:12px; padding:20px; text-align:center;"><i class="fa-solid fa-spinner fa-spin"></i> 新聞讀取中...</div>`;

        const isUs = isUsDetailTicker(ticker);
        const usRangesWrap = document.getElementById('detail-us-ranges-wrap');
        const twPanels = ['detail-panel-bidask', 'detail-panel-flow-dist', 'detail-panel-strength', 'detail-panel-flow-line'];
        twPanels.forEach(pid => {
            const el = document.getElementById(pid);
            if (el) el.style.display = isUs ? 'none' : 'flex';
        });
        if (usRangesWrap) {
            usRangesWrap.style.display = isUs ? 'grid' : 'none';
            if (isUs) {
                const dayRangeBody = document.getElementById('detail-day-range-body');
                const wk52RangeBody = document.getElementById('detail-52w-range-body');
                if (dayRangeBody) dayRangeBody.innerHTML = `<div style="color:#666; font-size:12px;">讀取中...</div>`;
                if (wk52RangeBody) wk52RangeBody.innerHTML = `<div style="color:#666; font-size:12px;">讀取中...</div>`;
            }
        }

        renderDetailRangeButtons();
        loadTickerDetailChart();
        loadTickerDetailNews();
        detailFlowLastFetch = 0;

        if (!isUs) {
            document.getElementById('detail-bidask-panel').innerHTML = `<div style="color:#666; font-size:12px; text-align:center; padding:10px;"><i class="fa-solid fa-spinner fa-spin"></i> 讀取中...</div>`;
            document.getElementById('detail-strength-panel').innerHTML = '';
            document.getElementById('detail-flow-legend').innerHTML = '';
            loadTickerDetailQuoteExtra(ticker);
            loadTickerDetailFlow(ticker, true);
        }
    }
    window.openTickerDetail = openTickerDetail;

    function renderDetailRangeButtons() {
        document.getElementById('detail-range-group').innerHTML = DETAIL_RANGES.map(r =>
            `<button type="button" class="lr-preset-btn ${r.label === detailRangeLabel ? 'active' : ''}" onclick="setDetailRange('${r.label}')">${r.label}</button>`
        ).join('');
    }
    function setDetailRange(label) {
        if (label === detailRangeLabel) return;
        detailRangeLabel = label;
        renderDetailRangeButtons();
        loadTickerDetailChart();
    }
    window.setDetailRange = setDetailRange;

    async function loadTickerDetailChart() {
        const ticker = detailTicker, myToken = ++detailReqToken;
        const config = DETAIL_RANGES.find(r => r.label === detailRangeLabel) || DETAIL_RANGES[2];
        try {
            let usedInterval = config.interval;
            let result = null;
            const intervalsToTry = config.range === '1d' ? [config.interval, '5m'] : [config.interval];
            for (const intv of intervalsToTry) {
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=${config.range}&interval=${intv}`)}`;
                const res = await fetch(proxyUrl, { cache: "no-store" });
                const json = await res.json();
                const candidate = json.chart && json.chart.result ? json.chart.result[0] : null;
                if (candidate && Array.isArray(candidate.timestamp) && candidate.timestamp.length > 0) {
                    result = candidate;
                    usedInterval = intv;
                    break;
                }
                if (!result && candidate) result = candidate;
            }
            // 🩹 若使用者在等待期間已切換到其他代號或按了其他區間，這次回應已過期，不應覆寫畫面
            if (myToken !== detailReqToken || ticker !== detailTicker) return;
            if (!result) throw new Error('no data');
            const meta = result.meta || {};
            const q0 = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
            const timestamps = result.timestamp || [], closes = q0.close || [], opens = q0.open || [], highs = q0.high || [], lows = q0.low || [];
            let labels = [], chartPrices = [], validPrices = [], latestBar = null;
            const rawBars = [];
            for (let i = 0; i < timestamps.length; i++) {
                if (closes[i] === null || closes[i] === undefined) continue;
                const barObj = {
                    tSec: timestamps[i],
                    o: (opens[i] != null && isFinite(opens[i])) ? opens[i] : closes[i],
                    h: (highs[i] != null && isFinite(highs[i])) ? highs[i] : closes[i],
                    l: (lows[i] != null && isFinite(lows[i])) ? lows[i] : closes[i],
                    c: closes[i]
                };
                rawBars.push(barObj);
                validPrices.push(closes[i]);
                latestBar = barObj;
                if (config.range !== '1d') {
                    const d = new Date(timestamps[i] * 1000);
                    labels.push(`${String(d.getFullYear()).slice(-2)}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}`);
                }
            }
            if (config.range === '1d' && window.IntradaySessionUtils && rawBars.length > 0) {
                const stepSec = window.IntradaySessionUtils.intervalToSec(usedInterval);
                const aligned = window.IntradaySessionUtils.alignBarsToIntradayGrid(rawBars, stepSec, ticker, meta);
                labels = aligned.labels;
                chartPrices = aligned.prices;
            } else {
                if (config.range === '1d') {
                    labels = rawBars.map(b => {
                        const d = new Date(b.tSec * 1000);
                        return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
                    });
                }
                chartPrices = validPrices;
            }
            const prevDailyClose = (config.interval === '1d' && validPrices.length >= 2) ? validPrices[validPrices.length - 2] : null;
            renderDetailInfo(ticker, meta, validPrices, latestBar, prevDailyClose, config.range === '1d');
            const prevClose = meta.chartPreviousClose ?? meta.previousClose ?? (validPrices.length ? validPrices[0] : null);
            const lastPrice = validPrices.length ? validPrices[validPrices.length - 1] : null;
            const up = (lastPrice !== null && prevClose) ? lastPrice >= prevClose : true;
            const rootStyle = getComputedStyle(document.documentElement);
            const lineColor = up ? (rootStyle.getPropertyValue('--color-up').trim() || '#00ffaa') : (rootStyle.getPropertyValue('--color-down').trim() || '#ff4560');
            detailChart.data.labels = labels;
            detailChart.data.datasets = [{ data: chartPrices, spanGaps: true, borderColor: lineColor, backgroundColor: lineColor + '22', borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.15, fill: true }];
            detailChart.update();
        } catch (err) {
            if (ticker === detailTicker) { detailChart.data.labels = []; detailChart.data.datasets = []; detailChart.update(); }
        }
    }

    function buildRangeBarHtml(lowVal, highVal, curVal, lowLbl, highLbl, fmtPrice) {
        const valid = (typeof lowVal === 'number' && isFinite(lowVal) && lowVal > 0 && typeof highVal === 'number' && isFinite(highVal) && highVal >= lowVal);
        if (!valid) {
            return `<div style="color:#666; font-size:12px; padding:4px 0;">暫無區間資料</div>`;
        }
        const lo = Math.min(lowVal, highVal);
        const hi = Math.max(lowVal, highVal);
        const span = hi - lo;
        const cur = (typeof curVal === 'number' && isFinite(curVal)) ? curVal : lo;
        const posPct = span > 1e-9 ? Math.max(0, Math.min(100, ((cur - lo) / span) * 100)) : 50;

        return `<div class="detail-range-meter">
            <div class="detail-range-track">
                <div class="detail-range-fill" style="width:${posPct.toFixed(1)}%;"></div>
                <div class="detail-range-dot" style="left:${posPct.toFixed(1)}%;"></div>
            </div>
            <div class="detail-range-ends">
                <div class="detail-range-end">
                    <span class="detail-range-end-lbl">${escapeHtml(lowLbl)}</span>
                    <span class="detail-range-end-val">${escapeHtml(fmtPrice(lo))}</span>
                </div>
                <div class="detail-range-end" style="text-align:right; align-items:flex-end;">
                    <span class="detail-range-end-lbl">${escapeHtml(highLbl)}</span>
                    <span class="detail-range-end-val">${escapeHtml(fmtPrice(hi))}</span>
                </div>
            </div>
        </div>`;
    }

    function renderDetailInfo(ticker, meta, prices, latestBar, prevDailyClose, isIntraday1D) {
        document.getElementById('detail-name').innerText = meta.longName || meta.shortName || '';
        const cCache = cardsDataCache[ticker] || null;
        const last = (typeof meta.regularMarketPrice === 'number' && isFinite(meta.regularMarketPrice))
            ? meta.regularMarketPrice
            : (prices.length ? prices[prices.length - 1] : (cCache ? cCache.price : null));
        const truePrevClose = meta.previousClose ?? prevDailyClose ?? (cCache && cCache.prevClose > 0 ? cCache.prevClose : null) ?? (isIntraday1D ? meta.chartPreviousClose : null);

        const priceEl = document.getElementById('detail-price-value'), changeEl = document.getElementById('detail-price-change');
        if (last !== null && last !== undefined) {
            priceEl.innerText = '$' + last.toFixed(2);
            if (truePrevClose) {
                const diff = last - truePrevClose, pct = (diff / truePrevClose) * 100, isUp = diff >= 0;
                changeEl.style.color = isUp ? 'var(--color-up)' : 'var(--color-down)';
                changeEl.innerText = `${isUp ? '+' : ''}${diff.toFixed(2)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`;
            } else changeEl.innerText = '';
        } else { priceEl.innerText = '--'; changeEl.innerText = ''; }

        const rsi = (!isIntraday1D && prices.length >= 15)
            ? calculateRSI(prices, 14)
            : (cCache && cCache.rsi !== null && cCache.rsi !== undefined ? cCache.rsi : (prices.length >= 15 ? calculateRSI(prices, 14) : null));
        const rsiColor = rsi !== null && rsi !== undefined
            ? (rsi >= 70 ? 'var(--color-sell)' : rsi <= 30 ? 'var(--color-buy)' : 'var(--color-acc)')
            : '#fff';

        const h = state.holdings[ticker] || { shares: 0, avgPrice: 0 };
        const rate = getCurrencyMultiplier(ticker);
        const evalPrice = (last !== null && last !== undefined) ? last : ((cCache && cCache.price) || 0);
        const gross = h.shares * evalPrice * rate;
        const { feeRate, taxRate } = getMarketFeeConfig(ticker, h.shares, evalPrice);
        const netValue = gross > 0 ? (gross - (gross * feeRate) - (gross * taxRate)) : 0;
        const totalCost = h.shares * h.avgPrice * rate;
        const pnl = netValue - totalCost;
        const pnlColor = pnl >= 0 ? 'var(--color-up)' : 'var(--color-down)';

        const dayOpen = (cCache && cCache.open > 0) ? cCache.open : (!isIntraday1D && latestBar ? latestBar.o : null);
        let dayHigh = (typeof meta.regularMarketDayHigh === 'number' && meta.regularMarketDayHigh > 0)
            ? meta.regularMarketDayHigh
            : ((cCache && cCache.high > 0) ? cCache.high : (!isIntraday1D && latestBar ? latestBar.h : (isIntraday1D && prices.length ? Math.max(...prices) : null)));
        let dayLow = (typeof meta.regularMarketDayLow === 'number' && meta.regularMarketDayLow > 0)
            ? meta.regularMarketDayLow
            : ((cCache && cCache.low > 0) ? cCache.low : (!isIntraday1D && latestBar ? latestBar.l : (isIntraday1D && prices.length ? Math.min(...prices) : null)));
        if (last && dayHigh !== null && last > dayHigh) dayHigh = last;
        if (last && dayLow !== null && last < dayLow) dayLow = last;

        const wk52High = (typeof meta.fiftyTwoWeekHigh === 'number' && meta.fiftyTwoWeekHigh > 0)
            ? meta.fiftyTwoWeekHigh
            : ((cCache && cCache.fiftyTwoWeekHigh > 0) ? cCache.fiftyTwoWeekHigh : null);
        const wk52Low = (typeof meta.fiftyTwoWeekLow === 'number' && meta.fiftyTwoWeekLow > 0)
            ? meta.fiftyTwoWeekLow
            : ((cCache && cCache.fiftyTwoWeekLow > 0) ? cCache.fiftyTwoWeekLow : null);
        const vol = meta.regularMarketVolume ?? (cCache && cCache.volume) ?? null;

        const fmtPrice = (v) => (v === null || v === undefined || isNaN(v)) ? '--' : '$' + v.toFixed(2);
        const isUs = isUsDetailTicker(ticker);

        const rows = [
            ['開盤', fmtPrice(dayOpen)],
            ['昨收', fmtPrice(truePrevClose)],
            ['成交量', (vol !== undefined && vol !== null) ? vol.toLocaleString() : '--'],
            ...(isUs ? [] : [
                ['今日最高', fmtPrice(dayHigh)],
                ['今日最低', fmtPrice(dayLow)],
                ['52週最高', fmtPrice(wk52High)],
                ['52週最低', fmtPrice(wk52Low)]
            ]),
            ['14日 RSI', (rsi !== null && rsi !== undefined) ? rsi.toFixed(1) : '--', rsiColor],
            ['持有數量', h.shares + ' 股'],
            ['買入均價', fmtPrice(h.avgPrice)],
            [`買入總成本(${getBaseCurrency()})`, '$' + totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })]
        ];
        document.getElementById('detail-info-grid').innerHTML = rows.map(([label, val, color]) =>
            `<div class="detail-info-cell"><span class="detail-info-label">${escapeHtml(label)}</span><span class="detail-info-value"${color ? ` style="color:${color};"` : ''}>${escapeHtml(String(val))}</span></div>`
        ).join('');

        const holdBox = document.getElementById('detail-holdings-summary');
        if (holdBox) {
            holdBox.innerHTML = `
                <div class="detail-hold-row">
                    <span style="color:#888;">實收總價值 <span style="font-size:10px;">(扣稅費)</span></span>
                    <span style="font-family:monospace; font-weight:bold; font-size:14px; color:${netValue > 0 ? '#fff' : '#888'};">$${netValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
                <div class="detail-hold-row" style="border-top:1px solid rgba(255,255,255,0.06); padding-top:8px;">
                    <span style="color:#888;">預估淨損益</span>
                    <span style="font-family:monospace; font-weight:bold; font-size:14px; color:${pnlColor};">${pnl >= 0 ? '+' : ''}$${pnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>`;
        }

        if (isUs) {
            const dayRangeBody = document.getElementById('detail-day-range-body');
            const dayRangeMeta = document.getElementById('detail-day-range-meta');
            if (dayRangeBody) {
                dayRangeBody.innerHTML = buildRangeBarHtml(dayLow, dayHigh, last, '今日最低', '今日最高', fmtPrice);
            }
            if (dayRangeMeta) {
                const ampBase = truePrevClose || dayLow;
                const ampPct = (dayHigh && dayLow && ampBase > 0) ? (((dayHigh - dayLow) / ampBase) * 100) : null;
                dayRangeMeta.textContent = ampPct !== null ? `波幅 ${ampPct.toFixed(2)}%` : '';
            }
            const wk52RangeBody = document.getElementById('detail-52w-range-body');
            const wk52RangeMeta = document.getElementById('detail-52w-range-meta');
            if (wk52RangeBody) {
                wk52RangeBody.innerHTML = buildRangeBarHtml(wk52Low, wk52High, last, '52週最低', '52週最高', fmtPrice);
            }
            if (wk52RangeMeta) {
                const pos52 = (wk52High && wk52Low && wk52High > wk52Low && last !== null)
                    ? Math.max(0, Math.min(100, ((last - wk52Low) / (wk52High - wk52Low)) * 100))
                    : null;
                wk52RangeMeta.textContent = pos52 !== null ? `區間位置 ${pos52.toFixed(1)}%` : '';
            }
        }
    }

    // ============================================================
    // 📊 委買委賣（Bid / Ask）：沿用 fetchAllQuotesBatched 已在用、確認可正常運作的
    // Yahoo v7/finance/quote 端點（走 Yahoo，不經過 Google 新聞那個常被限流的路徑），
    // 抓取該代號目前的委買價／量與委賣價／量。
    // ⚠️ 這只是「最佳一檔」揭示（Level 1），不是台股官方五檔完整委買委賣簿；
    // 且不同交易所、不同標的，Yahoo 是否有回傳這筆資料本身就不保證，抓不到時會誠實顯示「暫無資料」。
    // ============================================================
    // 五檔：台股優先嘗試證交所 MIS（有完整五檔）；失敗或非台股則退回 Yahoo 最佳一檔
    async function fetchTwseFiveLevel(ticker) {
        const m = ticker.match(/^(\w+)\.(TW|TWO)$/i);
        if (!m) return null;
        const ex = m[2].toUpperCase() === 'TW' ? 'tse' : 'otc';
        const url = `https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${ex}_${m[1]}.tw&json=1&delay=0&_=${Date.now()}`;
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 5000);
        try {
            const res = await fetch(`${myProxy}${encodeURIComponent(url)}`, { cache: 'no-store', signal: ctrl.signal });
            if (!res.ok) return null;
            const j = await res.json(), r = j && j.msgArray && j.msgArray[0];
            if (!r) return null;
            const split = (v) => (v || '').split('_').filter(x => x !== '').map(Number);
            const bp = split(r.b), bv = split(r.g), ap = split(r.a), av = split(r.f);
            if (!bp.length && !ap.length) return null;
            return { bids: bp.slice(0, 5).map((p, i) => ({ p, v: bv[i] })), asks: ap.slice(0, 5).map((p, i) => ({ p, v: av[i] })), full: true };
        } catch (e) { return null; } finally { clearTimeout(t); }
    }

    async function loadTickerDetailQuoteExtra(ticker) {
        const myToken = ++detailQuoteToken;
        try {
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(ticker)}`)}`;
            const [five, quoteRes] = await Promise.all([
                isTaiwanTicker(ticker) ? fetchTwseFiveLevel(ticker) : Promise.resolve(null),
                fetch(proxyUrl, { cache: "no-store" }).then(async r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).catch(e => ({ __err: e }))
            ]);
            if (myToken !== detailQuoteToken || ticker !== detailTicker) return;
            const q = quoteRes && quoteRes.quoteResponse && quoteRes.quoteResponse.result ? quoteRes.quoteResponse.result[0] : null;
            if (!five && quoteRes && quoteRes.__err) throw quoteRes.__err;
            renderDetailBidAsk(ticker, q, false, five);
        } catch (e) {
            console.error('[五檔報價讀取失敗]', e);
            if (myToken === detailQuoteToken && ticker === detailTicker) renderDetailBidAsk(ticker, null, true);
        }
    }
    window.loadTickerDetailQuoteExtra = loadTickerDetailQuoteExtra;

    function renderDetailBidAsk(ticker, q, failed, five) {
        const wrap = document.getElementById('detail-bidask-panel');
        if (!wrap) return;
        if (failed) {
            wrap.innerHTML = `<div style="color:#888; font-size:12px; text-align:center; padding:10px; display:flex; flex-direction:column; gap:8px; align-items:center;">
                <span><i class="fa-solid fa-triangle-exclamation" style="color:var(--color-sell)"></i> 五檔報價讀取失敗</span>
                <button type="button" onclick="loadTickerDetailQuoteExtra('${ticker}')" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.25); color:#ccc; padding:6px 14px; border-radius:6px; font-size:11px; cursor:pointer; font-weight:bold;"><i class="fa-solid fa-rotate-right"></i> 重試</button>
            </div>`;
            return;
        }
        let bids, asks, full = false;
        if (five) { bids = five.bids; asks = five.asks; full = true; }
        else {
            const hasBid = q && typeof q.bid === 'number' && q.bid > 0, hasAsk = q && typeof q.ask === 'number' && q.ask > 0;
            if (!hasBid && !hasAsk) { wrap.innerHTML = `<div style="color:#666; font-size:12px; text-align:center; padding:10px;">此標的目前無委買委賣報價資料</div>`; return; }
            bids = hasBid ? [{ p: q.bid, v: q.bidSize }] : []; asks = hasAsk ? [{ p: q.ask, v: q.askSize }] : [];
        }
        const unit = isTaiwanTicker(ticker) ? '張' : '股';
        const rows = 5, maxV = Math.max(1, ...bids.map(x => x.v || 0), ...asks.map(x => x.v || 0));
        const fv = (v) => (v === null || v === undefined || isNaN(v)) ? '--' : Math.round(v).toLocaleString();
        const fp = (v) => (v === null || v === undefined || isNaN(v)) ? '--' : v.toFixed(2);
        let body = '';
        for (let i = 0; i < rows; i++) {
            const b = bids[i], a = asks[i];
            const bw = b && b.v ? Math.max(2, b.v / maxV * 100) : 0, aw = a && a.v ? Math.max(2, a.v / maxV * 100) : 0;
            body += `<div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-family:monospace; font-size:12px;">
                <div style="position:relative; display:flex; justify-content:space-between; padding:5px 8px; border-radius:4px; overflow:hidden;">
                    <div style="position:absolute; right:0; top:0; bottom:0; width:${bw}%; background:rgba(0,255,170,0.14);"></div>
                    <span style="position:relative; color:#aaa;">${b ? fv(b.v) : '--'}</span><span style="position:relative; color:var(--color-buy); font-weight:bold;">${b ? fp(b.p) : '--'}</span>
                </div>
                <div style="position:relative; display:flex; justify-content:space-between; padding:5px 8px; border-radius:4px; overflow:hidden;">
                    <div style="position:absolute; left:0; top:0; bottom:0; width:${aw}%; background:rgba(255,69,96,0.14);"></div>
                    <span style="position:relative; color:var(--color-sell); font-weight:bold;">${a ? fp(a.p) : '--'}</span><span style="position:relative; color:#aaa;">${a ? fv(a.v) : '--'}</span>
                </div>
            </div>`;
        }
        const bt = bids.reduce((n, x) => n + (x.v || 0), 0), at = asks.reduce((n, x) => n + (x.v || 0), 0);
        wrap.innerHTML = `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:11px; color:#888; padding:0 8px;">
                <div style="display:flex; justify-content:space-between;"><span>委買量（${unit}）</span><span>買價</span></div>
                <div style="display:flex; justify-content:space-between;"><span>賣價</span><span>委賣量（${unit}）</span></div>
            </div>
            <div style="display:flex; flex-direction:column; gap:3px;">${body}</div>
            <div style="display:flex; justify-content:space-between; font-size:11px; color:#888; padding:0 8px;">
                <span>買量合計 <b style="color:var(--color-buy)">${fv(bt)}</b></span>
                ${(bids[0] && asks[0]) ? `<span>價差 $${(asks[0].p - bids[0].p).toFixed(2)}</span>` : ''}
                <span>賣量合計 <b style="color:var(--color-sell)">${fv(at)}</b></span>
            </div>
            ${full ? '' : `<div style="font-size:10px; color:#666; text-align:center;">⚠️ 目前僅取得最佳一檔（Yahoo Level 1）；完整五檔來源（證交所 MIS）無法連線或標的非台股。</div>`}`;
    }
