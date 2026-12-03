// AcornTrade｜個股詳情頁：走勢、資訊、五檔
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 📈 個股詳情頁使用的時間範圍選項（沿用主圖表 LINE 模式的區間設定，維持與其他圖表一致的抓取邏輯）
    const DETAIL_RANGES = [
        { label: '1D', range: '1d', interval: '5m' }, { label: '1W', range: '5d', interval: '15m' },
        { label: '1M', range: '1mo', interval: '1d' }, { label: '3M', range: '3mo', interval: '1d' },
        { label: '1Y', range: '1y', interval: '1d' }, { label: 'All', range: '5y', interval: '1wk' }
    ];
    let detailFlowToken = 0, detailFlowLastFetch = 0, detailFlowDonut = null, detailFlowLine = null;
    let detailTicker = null, detailRangeLabel = '1M', detailReqToken = 0, detailNewsToken = 0, detailQuoteToken = 0;

    function openTickerDetail(ticker) {
        detailTicker = ticker; detailRangeLabel = '1M';
        switchView('view-ticker-detail', null);
        document.getElementById('detail-ticker-symbol').innerText = ticker;
        document.getElementById('detail-name').innerText = '';
        document.getElementById('detail-price-value').innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
        document.getElementById('detail-price-change').innerText = '';
        document.getElementById('detail-info-grid').innerHTML = '';
        document.getElementById('detail-bidask-panel').innerHTML = `<div style="color:#666; font-size:12px; text-align:center; padding:10px;"><i class="fa-solid fa-spinner fa-spin"></i> 讀取中...</div>`;
        document.getElementById('detail-news-list').innerHTML = `<div style="color:#666; font-size:12px; padding:20px; text-align:center;"><i class="fa-solid fa-spinner fa-spin"></i> 新聞讀取中...</div>`;
        renderDetailRangeButtons();
        loadTickerDetailChart();
        loadTickerDetailNews();
        detailFlowLastFetch = 0;
        document.getElementById('detail-strength-panel').innerHTML = '';
        document.getElementById('detail-flow-legend').innerHTML = '';
        loadTickerDetailQuoteExtra(ticker);
        loadTickerDetailFlow(ticker, true);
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
            const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=${config.range}&interval=${config.interval}`)}`;
            const res = await fetch(proxyUrl, { cache: "no-store" });
            const json = await res.json(), result = json.chart && json.chart.result ? json.chart.result[0] : null;
            // 🩹 若使用者在等待期間已切換到其他代號或按了其他區間，這次回應已過期，不應覆寫畫面
            if (myToken !== detailReqToken || ticker !== detailTicker) return;
            if (!result) throw new Error('no data');
            const meta = result.meta || {};
            const timestamps = result.timestamp || [], closes = (result.indicators.quote[0] || {}).close || [];
            let labels = [], prices = [];
            for (let i = 0; i < timestamps.length; i++) {
                if (closes[i] === null || closes[i] === undefined) continue;
                prices.push(closes[i]);
                const d = new Date(timestamps[i] * 1000);
                labels.push(config.range === '1d' ? `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}` : `${String(d.getFullYear()).slice(-2)}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}`);
            }
            renderDetailInfo(ticker, meta, prices);
            const prevClose = meta.chartPreviousClose ?? meta.previousClose ?? (prices.length ? prices[0] : null);
            const lastPrice = prices.length ? prices[prices.length - 1] : null;
            const up = (lastPrice !== null && prevClose) ? lastPrice >= prevClose : true;
            const rootStyle = getComputedStyle(document.documentElement);
            const lineColor = up ? (rootStyle.getPropertyValue('--color-up').trim() || '#00ffaa') : (rootStyle.getPropertyValue('--color-down').trim() || '#ff4560');
            detailChart.data.labels = labels;
            detailChart.data.datasets = [{ data: prices, borderColor: lineColor, backgroundColor: lineColor + '22', borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.15, fill: true }];
            detailChart.update();
        } catch (err) {
            if (ticker === detailTicker) { detailChart.data.labels = []; detailChart.data.datasets = []; detailChart.update(); }
        }
    }

    function renderDetailInfo(ticker, meta, prices) {
        document.getElementById('detail-name').innerText = meta.longName || meta.shortName || '';
        const last = prices.length ? prices[prices.length - 1] : (meta.regularMarketPrice ?? null);
        const prevClose = meta.chartPreviousClose ?? meta.previousClose ?? null;
        const priceEl = document.getElementById('detail-price-value'), changeEl = document.getElementById('detail-price-change');
        if (last !== null && last !== undefined) {
            priceEl.innerText = '$' + last.toFixed(2);
            if (prevClose) {
                const diff = last - prevClose, pct = (diff / prevClose) * 100, isUp = diff >= 0;
                changeEl.style.color = isUp ? 'var(--color-up)' : 'var(--color-down)';
                changeEl.innerText = `${isUp ? '+' : ''}${diff.toFixed(2)} (${isUp ? '+' : ''}${pct.toFixed(2)}%)`;
            } else changeEl.innerText = '';
        } else { priceEl.innerText = '--'; changeEl.innerText = ''; }

        const rsi = prices.length >= 15 ? calculateRSI(prices, 14) : (cardsDataCache[ticker] ? cardsDataCache[ticker].rsi : null);
        const h = state.holdings[ticker] || { shares: 0, avgPrice: 0 };
        const fmtPrice = (v) => (v === null || v === undefined || isNaN(v)) ? '--' : '$' + v.toFixed(2);
        const rows = [
            ['昨收', fmtPrice(prevClose)],
            ['成交量', (meta.regularMarketVolume !== undefined && meta.regularMarketVolume !== null) ? meta.regularMarketVolume.toLocaleString() : '--'],
            ['今日最高', fmtPrice(meta.regularMarketDayHigh)],
            ['今日最低', fmtPrice(meta.regularMarketDayLow)],
            ['52週最高', fmtPrice(meta.fiftyTwoWeekHigh)],
            ['52週最低', fmtPrice(meta.fiftyTwoWeekLow)],
            ['14日 RSI', (rsi !== null && rsi !== undefined) ? rsi.toFixed(1) : '--'],
            ['持有數量', h.shares + ' 股'],
            ['買入均價', fmtPrice(h.avgPrice)]
        ];
        document.getElementById('detail-info-grid').innerHTML = rows.map(([label, val]) =>
            `<div class="detail-info-cell"><span class="detail-info-label">${escapeHtml(label)}</span><span class="detail-info-value">${escapeHtml(String(val))}</span></div>`
        ).join('');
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
