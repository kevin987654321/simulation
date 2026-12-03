// AcornTrade｜資金分佈（大戶／散戶）分析、富果逐筆成交
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ============================================================
    // 💹 資金分佈／大戶散戶買賣力／資金流向（估算）
    // Yahoo 沒有真實的大戶／散戶資料：以今日 1 分鐘 K 線推估。
    // 量能前 20% 的 K 棒 = 大戶；方向依該棒收盤 vs 開盤（平盤沿用前一棒方向）。
    // ============================================================
    // 單別門檻（成交金額，元）。可在「資金分佈」面板調整，存於 localStorage
    const FLOW_DEFAULTS = { xl: 3000000, l: 1500000, m: 500000 };
    let flowThresholds = (() => { try { const j = JSON.parse(localStorage.getItem('flowThresholds') || 'null'); if (j && j.xl > j.l && j.l > j.m && j.m > 0) return j; } catch (e) {} return { ...FLOW_DEFAULTS }; })();
    let detailFlowCache = null;

    // 匯率（USD→TWD，用來把台幣門檻換算成美元門檻），可在設定面板調整
    let flowUsdRate = (() => { try { const n = Number(localStorage.getItem('flowUsdRate')); return n > 0 ? n : 32; } catch (e) { return 32; } })();
    // 富果 Fugle 逐筆資料：由 Cloudflare Worker（/api/fugle/ticks）代為呼叫，Key 只存在 Worker 的環境變數，前端不含任何金鑰
    let detailFlowForceYahoo = false;
    // 依標的幣別換算門檻：USD 標的 = 台幣門檻 ÷ 匯率；其他幣別沿用原數字
    function effectiveFlowThresholds(ticker) {
        const cur = (typeof getCurrencyForTicker === 'function') ? getCurrencyForTicker(ticker) : 'TWD';
        const d = cur === 'USD' ? flowUsdRate : 1;
        return { xl: flowThresholds.xl / d, l: flowThresholds.l / d, m: flowThresholds.m / d };
    }

    // 核心分類：trades = [{label, amt, v(股), tick}]；tick 1=外盤(流入) 2=內盤(流出，金額記負) 0=忽略
    function classifyFlow(trades, th, lotSize, scale = 1) {
        const mk = () => ({ inA: 0, outA: 0, inV: 0, outV: 0 });
        const G = { xl: mk(), l: mk(), m: mk(), s: mk() };
        let cumAll = 0, cumBig = 0, cumSmall = 0, n = 0;
        const lineMap = new Map(); // 以分鐘合併，避免逐筆資料畫出數萬個點
        for (const b of trades) {
            const k = b.amt >= th.xl ? 'xl' : b.amt >= th.l ? 'l' : b.amt >= th.m ? 'm' : 's';
            const isBig = k === 'xl' || k === 'l';
            const A = b.amt * scale, V = b.v * scale; // 門檻用原始單筆金額判定，累計值才乘上還原倍率
            if (b.tick === 1) { G[k].inA += A; G[k].inV += V; cumAll += A; if (isBig) cumBig += A; else cumSmall += A; n++; }
            else if (b.tick === 2) { G[k].outA -= A; G[k].outV += V; cumAll -= A; if (isBig) cumBig -= A; else cumSmall -= A; n++; }
            lineMap.set(b.label, [cumAll, cumBig, cumSmall]);
        }
        if (!trades.length) return null;
        const labels = [...lineMap.keys()], vals = [...lineMap.values()];
        const sum = (x, y, f) => x[f] + y[f];
        const bigG = { inA: sum(G.xl, G.l, 'inA'), outA: sum(G.xl, G.l, 'outA'), inV: sum(G.xl, G.l, 'inV'), outV: sum(G.xl, G.l, 'outV') };
        const smallG = { inA: sum(G.m, G.s, 'inA'), outA: sum(G.m, G.s, 'outA'), inV: sum(G.m, G.s, 'inV'), outV: sum(G.m, G.s, 'outV') };
        return { G, big: bigG, small: smallG, labels, all: vals.map(x => x[0]), big_line: vals.map(x => x[1]), small_line: vals.map(x => x[2]), lotSize, nBars: n };
    }

    // 非台股：以 Yahoo 1 分鐘 K 棒視為一筆成交（金額 = 均價 × 成交量；收盤>開盤=外盤，<開盤=內盤，平盤忽略）
    function computeFlowFromBars(ts, o, h, l, c, v, lotSize, th) {
        const trades = [];
        for (let i = 0; i < ts.length; i++) {
            if (c[i] == null || o[i] == null || v[i] == null || v[i] <= 0) continue;
            const d = new Date(ts[i] * 1000);
            trades.push({ label: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, tick: c[i] > o[i] ? 1 : (c[i] < o[i] ? 2 : 0),
                amt: ((h[i] ?? c[i]) + (l[i] ?? c[i]) + c[i]) / 3 * v[i], v: v[i] });
        }
        return classifyFlow(trades, th, lotSize);
    }

    // 台股：富果 Fugle 逐筆成交（經 Worker 轉發 /intraday/trades，支援 limit/offset）
    // 金額 = price × size × (unit || 1000)；unit===1（零股）不乘 1000
    // 外盤（流入）：ask>0 且 price>=ask；內盤（流出）：bid>0 且 price<=bid；缺 bid/ask 時以 tick rule（與前一筆不同價者比較漲跌，同價沿用前一方向）
    const FLOW_PAGE = 500, FLOW_MAX_PAGES = 6;
    const fugleChunkCache = new Map(); // `${symbol}|${date}|${a}` → 已完整抓回的歷史分頁（a = 以「最舊一筆為 0」的起始序號，對齊 500 的倍數，內容不會隨新成交改變）

    async function fugleFetchPage(symbol, offset, limit) {
        const base = String(myProxy).split('?')[0].replace(/\/+$/, '');
        let res;
        try { res = await fetch(`${base}/api/fugle/ticks?symbol=${encodeURIComponent(symbol)}&limit=${limit}&offset=${offset}`, { cache: 'no-store' }); }
        catch (err) { const e = new Error('無法連線到 Worker（請確認已部署 /api/fugle/ticks 路由）'); e.fugle = true; throw e; }
        if (!res.ok) {
            let msg = ''; try { msg = (await res.json()).error || ''; } catch (_) {}
            const e = new Error('Worker/Fugle HTTP ' + res.status + (msg ? '：' + msg : '')); e.fugle = true; throw e;
        }
        return res.json();
    }

    // 全天等距分層抽樣：total<=3000 抓完整天；否則最多 6 次請求，均勻散佈在全天，並回傳 meta 供放大還原
    async function fetchFugleTicks(ticker) {
        const symbol = ticker.replace(/\.(TW|TWO)$/i, '');
        const first = await fugleFetchPage(symbol, 0, FLOW_PAGE);
        const date = first.date || null;
        const r0 = (Array.isArray(first.data) ? first.data : []).map(r => ({ ...r, _c: -1 }));
        const tvRaw = Number(first.totalTradeValue ?? (first.total && first.total.tradeValue));
        const meta = { total: null, sampled: false, partial: false, totalTradeValue: tvRaw > 0 ? tvRaw : null };
        let T = Number(first.total); if (!Number.isFinite(T) || T < r0.length) T = null;
        if (T === null && r0.length < FLOW_PAGE) T = r0.length;

        if (T === null) { // API 未回傳 total 且第一頁已滿：依序往後抓到短頁或達上限
            let rows = r0, complete = false;
            for (let p = 1; p < FLOW_MAX_PAGES; p++) {
                const j = await fugleFetchPage(symbol, p * FLOW_PAGE, FLOW_PAGE), d = (Array.isArray(j.data) ? j.data : []).map(r => ({ ...r, _c: p }));
                rows = rows.concat(d); if (d.length < FLOW_PAGE) { complete = true; break; }
            }
            meta.partial = !complete; meta.total = complete ? rows.length : null;
            return { rows, date, meta };
        }
        meta.total = T;
        if (r0.length >= T) return { rows: r0, date, meta };

        // 第一頁排序判斷：desc（最新在前，Fugle 預設）或 asc
        const desc = r0.length < 2 || Number(r0[0].time) >= Number(r0[r0.length - 1].time);
        const starts = new Set();
        if (T <= FLOW_PAGE * FLOW_MAX_PAGES) { for (let a = 0; a < T; a += FLOW_PAGE) starts.add(a); }
        else {
            meta.sampled = true;
            const step = Math.floor((T - FLOW_PAGE) / 5);
            for (let k = 0; k <= 4; k++) starts.add(Math.floor(k * step / FLOW_PAGE) * FLOW_PAGE); // 等距散佈（對齊 500 倍數 → 固定歷史區段，可快取）
            starts.add(T - FLOW_PAGE); // 最新一段
        }
        const jobs = [];
        for (const a of starts) {
            if (desc ? a >= T - FLOW_PAGE : a === 0) continue; // 已被第一頁涵蓋
            const len = Math.min(FLOW_PAGE, T - a), offset = desc ? T - a - len : a;
            const cacheable = len === FLOW_PAGE && a % FLOW_PAGE === 0 && a + FLOW_PAGE <= T && a < T - FLOW_PAGE;
            const key = `${symbol}|${date}|${a}`;
            if (cacheable && fugleChunkCache.has(key)) { jobs.push(Promise.resolve(fugleChunkCache.get(key))); continue; }
            jobs.push(fugleFetchPage(symbol, offset, len).then(j => {
                const d = (Array.isArray(j.data) ? j.data : []).map(r => ({ ...r, _c: a }));
                if (cacheable && d.length === len) { if (fugleChunkCache.size > 200) fugleChunkCache.delete(fugleChunkCache.keys().next().value); fugleChunkCache.set(key, d); }
                return d;
            }));
        }
        const parts = await Promise.all(jobs);
        return { rows: r0.concat(...parts), date, meta };
    }

    function computeFlowFromTicks(rows, th, meta) {
        const seen = new Set(), list = [];
        for (const r of rows) {
            if (!r || !(Number(r.price) > 0) || !(Number(r.size) > 0) || r.isTrial) continue;
            if (r.serial !== undefined && r.serial !== null) { const k = String(r.serial); if (seen.has(k)) continue; seen.add(k); }
            list.push(r);
        }
        list.sort((x, y) => (Number(x.time) - Number(y.time)) || (Number(x.serial) - Number(y.serial)) || 0);
        let prevPrice = null, lastTick = 0, prevC = null, sampledAmt = 0;
        const trades = list.map(r => {
            const price = Number(r.price), size = Number(r.size), bid = Number(r.bid) || 0, ask = Number(r.ask) || 0;
            const unit = Number(r.unit) || 1000; // unit===1 為零股：金額 = price × size × 1
            if (r._c !== prevC) { prevC = r._c; prevPrice = null; lastTick = 0; } // 抽樣分段不相連，tick rule 在段首重置
            let tick = 0;
            if (ask > 0 && price >= ask) tick = 1; else if (bid > 0 && price <= bid) tick = 2;
            if (!tick && !(bid > 0 && ask > 0) && prevPrice !== null) tick = price > prevPrice ? 1 : (price < prevPrice ? 2 : lastTick);
            if (tick) lastTick = tick;
            prevPrice = price;
            const amt = price * size * unit; sampledAmt += amt;
            return { label: new Date(Number(r.time) / 1000 + 8 * 3600e3).toISOString().slice(11, 16), tick, amt, v: size * unit };
        });
        let scale = 1, label = 'Fugle 逐筆';
        if (meta && meta.total && meta.total > trades.length && trades.length) {
            scale = (meta.totalTradeValue && sampledAmt > 0) ? meta.totalTradeValue / sampledAmt : meta.total / trades.length;
            if (!Number.isFinite(scale) || scale < 1) scale = 1;
            label = `Fugle 逐筆（抽樣 ${trades.length.toLocaleString()}／${meta.total.toLocaleString()} 筆，金額放大 ×${scale.toFixed(2)} 還原）`;
        } else if (meta && meta.partial) label = `Fugle 逐筆（API 未回傳總筆數，僅取得 ${trades.length.toLocaleString()} 筆，未還原）`;
        else label = `Fugle 逐筆（全量 ${trades.length.toLocaleString()} 筆）`;
        const f = classifyFlow(trades, th, 1000, scale);
        if (f) f.sourceLabel = label;
        return f;
    }

    async function loadTickerDetailFlow(ticker, force) {
        const now = Date.now();
        if (!force && now - detailFlowLastFetch < 30000) return; // 資料量大，30 秒才更新一次
        detailFlowLastFetch = now;
        const myToken = ++detailFlowToken;
        const statusEl = document.getElementById('detail-flow-status');
        const showErr = (msg, extra) => {
            if (myToken !== detailFlowToken || ticker !== detailTicker) return;
            statusEl.style.display = 'block';
            statusEl.innerHTML = `<div style="color:#888; font-size:12px; text-align:center; padding:10px; display:flex; flex-direction:column; gap:8px; align-items:center;">
                <span><i class="fa-solid fa-triangle-exclamation" style="color:var(--color-sell)"></i> ${escapeHtml(msg)}</span>
                <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center;">
                <button type="button" onclick="detailFlowForceYahoo=false; loadTickerDetailFlow('${ticker}', true)" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.25); color:#ccc; padding:6px 14px; border-radius:6px; font-size:11px; cursor:pointer; font-weight:bold;"><i class="fa-solid fa-rotate-right"></i> 重試</button>${extra || ''}</div></div>`;
        };
        try {
            const tw = isTaiwanTicker(ticker) && !detailFlowForceYahoo;
            if (tw) {
                const { rows, date, meta } = await fetchFugleTicks(ticker);
                if (myToken !== detailFlowToken || ticker !== detailTicker) return;
                if (!rows.length) throw new Error('Fugle 查無逐筆資料');
                const todayStr = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
                const day = date || todayStr;
                detailFlowCache = { ticker, day, isToday: day === todayStr, rows, meta, source: 'Fugle 逐筆' };
            } else {
                const url = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=5d&interval=1m`)}`;
                const res = await fetch(url, { cache: 'no-store' });
                if (!res.ok) throw new Error('http ' + res.status);
                const json = await res.json(), r = json.chart && json.chart.result ? json.chart.result[0] : null;
                if (myToken !== detailFlowToken || ticker !== detailTicker) return;
                if (!r || !(r.timestamp || []).length) throw new Error('no data');
                const qd = (r.indicators.quote[0]) || {}, tsAll = r.timestamp, off = (r.meta && r.meta.gmtoffset) || 0;
                const dayKey = (t) => new Date((t + off) * 1000).toISOString().slice(0, 10);
                let day = null;
                for (let i = tsAll.length - 1; i >= 0; i--) if (qd.close && qd.close[i] != null && qd.volume && qd.volume[i] > 0) { day = dayKey(tsAll[i]); break; }
                if (!day) throw new Error('no volume');
                const idx = []; for (let i = 0; i < tsAll.length; i++) if (dayKey(tsAll[i]) === day) idx.push(i);
                const pick = (arr) => idx.map(i => (arr || [])[i]);
                detailFlowCache = { ticker, day, isToday: day === dayKey(Math.floor(Date.now() / 1000)), source: 'Yahoo 1 分 K 估算',
                    ts: pick(tsAll), o: pick(qd.open), h: pick(qd.high), l: pick(qd.low), c: pick(qd.close), v: pick(qd.volume), lot: isTaiwanTicker(ticker) ? 1000 : 1 };
            }
            statusEl.style.display = 'none';
            recomputeDetailFlow();
        } catch (e) {
            console.error('[資金流向讀取失敗]', e);
            if (e && e.fugle) {
                showErr('Fugle 讀取失敗：' + e.message,
                    `<button type="button" onclick="detailFlowForceYahoo=true; loadTickerDetailFlow('${ticker}', true)" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.25); color:#ccc; padding:6px 14px; border-radius:6px; font-size:11px; cursor:pointer;">暫時改用 Yahoo 估算</button>`);
            } else showErr('資料讀取失敗（或尚無成交）：' + (e && e.message ? e.message : ''));
        }
    }
    window.loadTickerDetailFlow = loadTickerDetailFlow;

    function recomputeDetailFlow() {
        const C = detailFlowCache; if (!C || C.ticker !== detailTicker) return;
        const th = effectiveFlowThresholds(C.ticker);
        const f = C.rows ? computeFlowFromTicks(C.rows, th, C.meta) : computeFlowFromBars(C.ts, C.o, C.h, C.l, C.c, C.v, C.lot, th);
        if (f) { if (f.sourceLabel) C.source = f.sourceLabel; renderDetailFlow(C.ticker, f); }
    }
    function setFlowThreshold(key, val) {
        const n = Number(val) * 10000; // 輸入單位：萬元
        if (!(n > 0)) return;
        const t = { ...flowThresholds, [key]: n };
        if (!(t.xl > t.l && t.l > t.m)) { alert('門檻需符合：超大單 > 大單 > 中單 > 0'); renderFlowSettings(); return; }
        flowThresholds = t; try { localStorage.setItem('flowThresholds', JSON.stringify(t)); } catch (e) {}
        recomputeDetailFlow();
    }
    function resetFlowThresholds() { flowThresholds = { ...FLOW_DEFAULTS }; try { localStorage.removeItem('flowThresholds'); } catch (e) {} renderFlowSettings(); recomputeDetailFlow(); }
    function setFlowUsdRate(v) { const n = Number(v); if (!(n > 0)) return; flowUsdRate = n; try { localStorage.setItem('flowUsdRate', String(n)); } catch (e) {} recomputeDetailFlow(); }
    window.setFlowUsdRate = setFlowUsdRate;
    window.setFlowThreshold = setFlowThreshold; window.resetFlowThresholds = resetFlowThresholds;
    function renderFlowSettings() {
        const el = document.getElementById('detail-flow-settings'); if (!el) return;
        const inp = (k, label) => `<label style="display:flex; flex-direction:column; gap:2px; font-size:10px; color:#888;">${label}≥（萬元）<input type="number" min="1" value="${flowThresholds[k] / 10000}" onchange="setFlowThreshold('${k}', this.value)" style="width:90px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.2); color:#fff; border-radius:4px; padding:4px 6px; font-size:12px;"></label>`;
        el.innerHTML = `<details><summary style="cursor:pointer; font-size:11px; color:#888;"><i class="fa-solid fa-sliders"></i> 單別門檻設定（大戶＝超大單＋大單；散戶＝中單＋小單）</summary>
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:flex-end; margin-top:8px;">${inp('xl', '超大單')}${inp('l', '大單')}${inp('m', '中單')}
            <label style="display:flex; flex-direction:column; gap:2px; font-size:10px; color:#888;">USD 匯率（門檻÷匯率）<input type="number" min="1" step="0.1" value="${flowUsdRate}" onchange="setFlowUsdRate(this.value)" style="width:90px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.2); color:#fff; border-radius:4px; padding:4px 6px; font-size:12px;"></label>
            <button type="button" onclick="resetFlowThresholds()" style="background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.25); color:#ccc; padding:5px 10px; border-radius:6px; font-size:11px; cursor:pointer;">還原預設</button></div>
            <div style="font-size:10px; color:#666; margin-top:4px;">小單＝低於中單門檻。預設 300 萬／150 萬／50 萬（新台幣）；美股（USD）標的自動除以匯率換算。</div></details>`;
    }

    function renderDetailFlow(ticker, f) {
        const rs = getComputedStyle(document.documentElement);
        const up = rs.getPropertyValue('--color-up').trim() || '#00ffaa', down = rs.getPropertyValue('--color-down').trim() || '#ff4560';
        const unit = isTaiwanTicker(ticker) ? '張' : '股';
        const fmtAmt = (a) => { const x = Math.abs(a); return (a < 0 ? '-' : '') + (x >= 1e8 ? (x / 1e8).toFixed(2) + ' 億' : x >= 1e4 ? (x / 1e4).toFixed(1) + ' 萬' : Math.round(x).toLocaleString()); };
        const lots = (v) => Math.round(v / f.lotSize);
        const { big, small } = f;
        const dayLbl = detailFlowCache ? `${detailFlowCache.day}${detailFlowCache.isToday ? '（今日）' : '（前一交易日，今日尚無資料）'}` : '';
        const dEl = document.getElementById('detail-flow-date'); if (dEl) dEl.innerHTML = `資料日期：<b style="color:#ccc;">${dayLbl}</b>・來源：${detailFlowCache ? detailFlowCache.source : ''}`;
        const _se = document.getElementById('detail-flow-settings'); if (_se && !_se.innerHTML) renderFlowSettings();
        const pct = (x, y) => (x + y) ? (x / (x + y) * 100) : 0;
        const bigInPct = pct(big.inA, small.inA), smallInPct = 100 - ((big.inA + small.inA) ? bigInPct : 100);
        const bigOutAbs = Math.abs(big.outA), smallOutAbs = Math.abs(small.outA);
        const bigOutPct = pct(bigOutAbs, smallOutAbs), smallOutPct = (bigOutAbs + smallOutAbs) ? 100 - bigOutPct : 0;
        const totalNet = (big.inA + small.inA) - (bigOutAbs + smallOutAbs);
        const segs = [
            { name: '大戶流入', val: big.inA, pct: bigInPct, color: up }, { name: '散戶流入', val: small.inA, pct: (big.inA + small.inA) ? smallInPct : 0, color: up + '88' },
            { name: '大戶流出', val: -bigOutAbs, pct: bigOutPct, color: down }, { name: '散戶流出', val: -smallOutAbs, pct: smallOutPct, color: down + '88' }
        ];
        document.getElementById('detail-flow-legend').innerHTML = segs.map(sg =>
            `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;"><span><span style="display:inline-block; width:10px; height:10px; border-radius:2px; background:${sg.color}; margin-right:6px;"></span>${sg.name}</span><span style="font-family:monospace; color:#ccc;">${fmtAmt(sg.val)} <span style="color:#777;">(${sg.pct.toFixed(1)}%)</span></span></div>`).join('')
            + `<div style="border-top:1px solid rgba(255,255,255,0.1); padding-top:6px; display:flex; justify-content:space-between;"><span>今日資金流向（總淨額）</span><b style="font-family:monospace; color:${totalNet >= 0 ? 'var(--color-up)' : 'var(--color-down)'};">${fmtAmt(totalNet)}</b></div>`;
        const donutData = { labels: segs.map(x => x.name), datasets: [{ data: segs.map(x => Math.abs(x.val)), backgroundColor: segs.map(x => x.color), borderColor: 'rgba(0,0,0,0.4)', borderWidth: 1 }] };
        if (!detailFlowDonut) {
            detailFlowDonut = new Chart(document.getElementById('detailFlowDonut').getContext('2d'), { type: 'doughnut', data: donutData,
                options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${fmtAmt(c.parsed)}` } } } } });
        } else { detailFlowDonut.data = donutData; detailFlowDonut.update(); }

        const card = (title, g, sub) => {
            const net = g.inV - g.outV, isUp = net >= 0, col = isUp ? 'var(--color-up)' : 'var(--color-down)';
            const totV = g.inV + g.outV, avg = totV ? (g.inA + Math.abs(g.outA)) / totV : null;
            const bAvg = g.inV ? g.inA / g.inV : null, sAvg = g.outV ? Math.abs(g.outA) / g.outV : null;
            const fp = (v) => v === null ? '--' : '$' + v.toFixed(2);
            return `<div style="flex:1; min-width:150px; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:10px 12px;">
                <div style="font-size:11px; color:#888; margin-bottom:4px;">${title} <span style="color:#666;">${sub}</span></div>
                <div style="font-family:monospace; font-weight:bold; font-size:16px; color:${col};">${isUp ? '買超' : '賣超'} ${Math.abs(lots(net)).toLocaleString()} ${unit}</div>
                <div style="font-size:11px; color:#aaa; margin-top:6px; line-height:1.7;">成交均價 <b style="font-family:monospace;">${fp(avg)}</b><br>買進均價 <span style="font-family:monospace;">${fp(bAvg)}</span>・賣出均價 <span style="font-family:monospace;">${fp(sAvg)}</span><br>外盤 ${lots(g.inV).toLocaleString()}・內盤 ${lots(g.outV).toLocaleString()} ${unit}<br>淨額 <span style="font-family:monospace; color:${col};">${fmtAmt(g.inA + g.outA)}</span></div></div>`;
        };
        document.getElementById('detail-strength-panel').innerHTML = card('大戶', big, '超大單＋大單') + card('散戶', small, '中單＋小單');

        const lineData = { labels: f.labels, datasets: [
            { label: '整體', data: f.all, borderColor: '#00d4ff', borderWidth: 2, pointRadius: 0, tension: 0.15 },
            { label: '大戶', data: f.big_line, borderColor: '#ffb020', borderWidth: 2, pointRadius: 0, tension: 0.15 },
            { label: '散戶', data: f.small_line, borderColor: '#b57bff', borderWidth: 2, pointRadius: 0, tension: 0.15 } ] };
        if (!detailFlowLine) {
            detailFlowLine = new Chart(document.getElementById('detailFlowLine').getContext('2d'), { type: 'line', data: lineData,
                options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
                    plugins: { legend: { labels: { color: '#aaa', boxWidth: 12 } }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${fmtAmt(c.parsed.y)}` } } },
                    scales: { x: { ticks: { color: '#777', maxTicksLimit: 8 }, grid: { display: false } }, y: { ticks: { color: '#777', callback: (v) => fmtAmt(v) }, grid: { color: 'rgba(255,255,255,0.06)' } } } } });
        } else { detailFlowLine.data = lineData; detailFlowLine.update(); }
    }
