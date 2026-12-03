// AcornTrade｜開盤模擬器（升級版）、多波段 DP 尋優、Walk-Forward 驗證
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 覆寫主模擬器：支援 1分K / 5分K / 60分K 與 Alpaca 10 年歷史區間
    async function runOpenSimulator() {
        const errEl = document.getElementById('sim-error'), out = document.getElementById('sim-result'), btn = document.getElementById('sim-run-btn');
        const fail = (m) => { errEl.style.display = 'block'; errEl.innerText = m; out.style.display = 'none'; };
        errEl.style.display = 'none';
        let ticker = (document.getElementById('sim-ticker').value || '').trim().toUpperCase();
        const sv = document.getElementById('sim-start').value, ev = document.getElementById('sim-end').value;
        if (!ticker) return fail('請輸入股票代號');
        if (!sv || !ev) return fail('請選擇日期區間');
        const startMs = Date.parse(sv + 'T00:00:00Z'), endMs = Date.parse(ev + 'T00:00:00Z');
        if (endMs < startMs) return fail('結束日期不能早於起始日期');

        const kMeta = simGetKlineMeta('sim', ticker);
        if (Date.now() - startMs > kMeta.maxDays * 86400e3) {
            return fail(kMeta.useAlpaca
                ? `Alpaca 歷史資料支援自 2016 年起（約 ${kMeta.maxDays} 天內），請將起始日期設於 2016 年之後`
                : `目前使用 Yahoo 資料源，${kMeta.label} 最多提供最近 ${kMeta.maxDays} 天資料；若需回測美股長天期 1分K/5分K，請於頁面最下方填寫 Alpaca API Key`);
        }

        const offMode = !simIsTW(ticker);
        const readT = (id) => {
            if (!offMode) {
                const h = parseInt(document.getElementById(id + '-ch').value, 10), m = parseInt(document.getElementById(id + '-cm').value, 10);
                return (isNaN(h) || isNaN(m) || h > 23 || m > 59) ? null : h * 60 + m;
            }
            const h = parseInt(document.getElementById(id + '-h').value, 10), m = parseInt(document.getElementById(id + '-m').value, 10);
            return (isNaN(h) && isNaN(m)) ? null : (h || 0) * 60 + (m || 0);
        };
        const nDecide = Math.max(0, Math.min(60, parseInt(document.getElementById('sim-nbars').value, 10) || 0));
        const hold = document.getElementById('sim-mode').value === 'holding', nShares = hold ? (parseFloat(document.getElementById('sim-shares').value) || 0) : 0;
        const cfg = {};
        for (const side of ['up', 'down']) {
            cfg[side] = { on: document.getElementById(`sim-${side}-on`).checked, buy: readT(`sim-${side}-buy`), sell: readT(`sim-${side}-sell`) };
            if (cfg[side].on) {
                if (cfg[side].buy === null || cfg[side].sell === null) return fail('請設定完整的買進與賣出時間');
                if (cfg[side].sell <= cfg[side].buy) return fail(`「${side === 'up' ? '開盤漲' : '開盤跌'}」的${hold ? '買回' : '賣出'}時間必須晚於${hold ? '賣出' : '買進'}時間`);
            }
        }
        const rangeOf = (id) => {
            const th = parseFloat(document.getElementById(`sim-${id}-th`).value), toRaw = (document.getElementById(`sim-${id}-to`).value || '').trim(), to = toRaw === '' ? null : parseFloat(toRaw);
            return { th, to, dir: document.getElementById(`sim-${id}-dir`).value, label: to === null ? `≥${th}%` : `${th}~${to}%` };
        };
        const rangeErr = (r, what) => !(r.th >= 0) ? `${what}的下限（%）請填入有效數字` : (r.to !== null && !(r.to > r.th)) ? `${what}的上限必須大於下限` : null;
        const tiers = [];
        for (const id of simTierIds) {
            const r = rangeOf(id), e = rangeErr(r, '幅度規則'); if (e) return fail(e);
            const t = { ...r, on: document.getElementById(`sim-${id}-on`).checked, buy: readT(`sim-${id}-buy`), sell: readT(`sim-${id}-sell`) };
            if (t.on) {
                if (t.buy === null || t.sell === null) return fail(`幅度規則「${t.label}」請設定完整的買賣時間`);
                if (t.sell <= t.buy) return fail(`幅度規則「${t.label}」的${hold ? '買回' : '賣出'}時間必須晚於${hold ? '賣出' : '買進'}時間`);
            }
            tiers.push(t);
        }
        const blacklist = [];
        for (const id of simBlIds) { const r = rangeOf(id), e = rangeErr(r, '黑名單'); if (e) return fail(e); blacklist.push(r); }
        let blSkipped = 0;
        tiers.sort((a, b) => (b.th - a.th) || ((a.to ?? Infinity) - (b.to ?? Infinity)));
        if (!cfg.up.on && !cfg.down.on && !tiers.some(t => t.on)) return fail('至少要啟用一組規則進行交易');
        const feeOn = document.getElementById('sim-fee-on').checked;
        if (simTpInvalid()) return fail('停利參數請填入大於 0 的「分鐘數」與「百分比」');
        const tp = simGetTpParams();
        btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 讀取 ${kMeta.label} 歷史資料中...`;
        try {
            const p1 = Math.floor(startMs / 1000) - 8 * 86400, p2 = Math.floor(endMs / 1000) + 2 * 86400;
            const cands = /^\d{4,6}[A-Z]?$/.test(ticker) ? [ticker + '.TW', ticker + '.TWO'] : [ticker];
            let r = null;
            for (const c of cands) { try { r = await simFetchIntraday(c, p1, p2, kMeta.interval); } catch (e) { if (kMeta.useAlpaca) throw e; } if (r) { ticker = c; break; } }
            if (!r) throw new Error(`查無此代號的 ${kMeta.label} 資料（可能代號有誤，或該區間沒有交易）`);
            const off = (r.meta && r.meta.gmtoffset) || 0, q = r.indicators.quote[0] || {};
            const days = new Map();
            r.timestamp.forEach((t, i) => {
                if (q.open[i] == null || q.close[i] == null) return;
                const d = new Date((t + off) * 1000), key = d.toISOString().slice(0, 10);
                if (!days.has(key)) days.set(key, []);
                days.get(key).push({ m: d.getUTCHours() * 60 + d.getUTCMinutes(), o: q.open[i], c: q.close[i] });
            });
            const keys = [...days.keys()].sort();
            const trades = []; let baseFirst = null, baseLast = null;
            for (let i = 1; i < keys.length; i++) {
                const key = keys[i];
                if (Date.parse(key + 'T00:00:00Z') < startMs || Date.parse(key + 'T00:00:00Z') > endMs) continue;
                const bars = days.get(key).sort((a, b) => a.m - b.m), prevBars = days.get(keys[i - 1]);
                const prevClose = prevBars[prevBars.length - 1].c, open = nDecide > 0 ? bars[Math.min(nDecide, bars.length) - 1].c : bars[0].o;
                if (baseFirst === null && prevClose > 0) baseFirst = prevClose; baseLast = bars[bars.length - 1].c;
                if (!(prevClose > 0) || open === prevClose) continue;
                const side = open > prevClose ? 'up' : 'down', gapAbs = Math.abs(open / prevClose - 1) * 100;
                const inRange = (r) => gapAbs >= r.th && (r.to === null || gapAbs < r.to) && (r.dir === 'both' || r.dir === side);
                if (blacklist.some(inRange)) { blSkipped++; continue; }
                const hit = tiers.find(inRange);
                const c = hit || cfg[side], ruleLabel = hit ? hit.label : '基本';
                if (!c.on) continue;
                const t0 = offMode ? bars[0].m : 0;
                const buyTarget = (kMeta.is60m && c.buy <= (bars[0].m - t0) + 5) ? (bars[0].m - t0) : c.buy;
                const bi = bars.findIndex((b, k) => k >= nDecide && b.m - t0 >= buyTarget);
                if (bi < 0) continue;
                let si = bars.findIndex((b, k) => k > bi && b.m - t0 >= c.sell);
                const buyP = bars[bi].o; let sellP = si >= 0 ? bars[si].o : bars[bars.length - 1].c;
                if (si < 0 && bars.length - 1 <= bi) continue;
                let tpHit = false;
                if (tp) { const x = simTpExit(bars, bi, buyP, hold ? 'short' : 'long', tp); if (x && x.idx < (si >= 0 ? si : bars.length - 1)) { sellP = x.price; si = x.idx; tpHit = true; } }
                let ret, amt = null;
                if (!hold) {
                    ret = sellP / buyP - 1;
                    if (feeOn) { const N = 1000, bc = computeTradeCosts(ticker, buyP * N, N, 'BUY'), sc = computeTradeCosts(ticker, sellP * N, N, 'SELL'); ret = (sellP * N - sc.fee - sc.tax) / (buyP * N + bc.fee + (bc.tax || 0)) - 1; }
                } else {
                    ret = buyP / sellP - 1;
                    if (feeOn) { const N = 1000, sc = computeTradeCosts(ticker, buyP * N, N, 'SELL'), bc = computeTradeCosts(ticker, sellP * N, N, 'BUY'); ret = (buyP * N - sc.fee - sc.tax) / (sellP * N + bc.fee + (bc.tax || 0)) - 1; }
                    if (nShares > 0) { let g = nShares * (buyP - sellP); if (feeOn) { const sc = computeTradeCosts(ticker, buyP * nShares, nShares, 'SELL'), bc = computeTradeCosts(ticker, sellP * nShares, nShares, 'BUY'); g -= sc.fee + sc.tax + bc.fee + (bc.tax || 0); } amt = g; }
                }
                trades.push({ key, side, gap: open / prevClose - 1, buyP, sellP, ret, amt, exitLate: si < 0, rule: ruleLabel + (tpHit ? '·停利' : '') });
            }
            if (!trades.length) throw new Error('這段期間沒有符合條件的交易日（可能全是平盤開、被設定排除，或買進時間超過收盤）');
            renderOpenSimulator(`${ticker} [${kMeta.label}]`, trades, cfg, feeOn, { hold, nShares, nDecide, blSkipped, holdRet: (baseFirst && baseLast) ? baseLast / baseFirst - 1 : null });
        } catch (e) { fail(e.message || '模擬失敗'); }
        finally { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-play"></i> 開始模擬'; }
    }
    window.runOpenSimulator = runOpenSimulator;

    // 第一階段：同時建立「做多(先買後賣)」與「反手(先賣後買回)」雙向三維報酬張量 (支援 1m / 5m / 60m 與長天期防爆記憶體步進)
    function simTpInvalid() {
        const on = document.getElementById('sim-tp-on');
        if (!on || !on.checked) return false;
        return !(parseFloat(document.getElementById('sim-tp-min').value) > 0 && parseFloat(document.getElementById('sim-tp-pct').value) > 0);
    }
    function simGetTpParams() {
        const on = document.getElementById('sim-tp-on');
        if (!on || !on.checked || simTpInvalid()) return null;
        return { min: parseFloat(document.getElementById('sim-tp-min').value), pct: parseFloat(document.getElementById('sim-tp-pct').value) / 100 };
    }
    // 停利：買進後 tp.min 分鐘內，若某根 K 棒收盤價達標，則於下一根 K 棒開盤價出場（避免偷看同根未來價）。side='long' 看漲幅；'short'（先賣後買回）看跌幅。
    function simTpExit(bars, bi, p1, side, tp) {
        const lim = bars[bi].m + tp.min;
        for (let k = bi + 1; k < bars.length; k++) {
            if (bars[k].m > lim) break;
            const c = bars[k].c;
            if (side === 'long' ? c >= p1 * (1 + tp.pct) : c <= p1 * (1 - tp.pct)) {
                return k + 1 < bars.length ? { idx: k + 1, price: bars[k + 1].o } : { idx: k, price: c };
            }
        }
        return null;
    }

    function simBuildDualReturnTensor(dayRecords, nDecide, offMode, feeOn, ticker, noLateExit, minStartMin, maxFinishMin, is60m, tp) {
        const timeSet = new Set();
        dayRecords.forEach(d => {
            const t0 = offMode ? d.bars[0].m : 0;
            d.bars.forEach(b => timeSet.add(b.m - t0));
        });
        let gridTimes = [...timeSet].sort((a, b) => a - b);
        if (!gridTimes.length) return null;

        const D = dayRecords.length;
        // 若在 1分K 下回測數百至數千天，自動調整尋優候選時間網格步進以確保瀏覽器記憶體安全且毫秒級運算
        if (D * gridTimes.length * gridTimes.length > 14000000 && gridTimes.length > 90) {
            const stride = Math.max(2, Math.ceil(Math.sqrt((D * gridTimes.length * gridTimes.length) / 10000000)));
            gridTimes = gridTimes.filter((_, idx) => idx % stride === 0 || idx === gridTimes.length - 1);
        }

        const disallowLate = noLateExit || (maxFinishMin !== null);
        const lateTime = !offMode
            ? Math.max(810, gridTimes[gridTimes.length - 1] + (is60m ? 30 : 5))
            : (gridTimes[gridTimes.length - 1] + (is60m ? 30 : 5));
        if (!disallowLate) gridTimes.push(lateTime);

        const T = gridTimes.length;
        const baseOpenClock = gridTimes[0];

        const tensorLong = new Float64Array(D * T * T).fill(NaN);
        const tensorShort = new Float64Array(D * T * T).fill(NaN);
        const buyPriceMat = new Float64Array(D * T).fill(NaN);
        const sellPriceMat = new Float64Array(D * T).fill(NaN);

        const N = 1000;
        for (let d = 0; d < D; d++) {
            const bars = dayRecords[d].bars;
            const t0 = offMode ? bars[0].m : 0;
            const dayOpenMin = offMode ? bars[0].m : Math.min(baseOpenClock, bars[0].m);

            const barIdxForGrid = new Int16Array(T);
            for (let g = 0; g < T; g++) {
                const gm = gridTimes[g];
                const idx = bars.findIndex(b => (b.m - t0) >= gm);
                barIdxForGrid[g] = idx;
                if (idx >= 0) {
                    buyPriceMat[d * T + g] = bars[idx].o;
                    sellPriceMat[d * T + g] = bars[idx].o;
                } else {
                    sellPriceMat[d * T + g] = bars[bars.length - 1].c;
                }
            }

            for (let bi = 0; bi < T - 1; bi++) {
                const buyElapsed = offMode ? gridTimes[bi] : (gridTimes[bi] - baseOpenClock);
                if (minStartMin !== null && buyElapsed < minStartMin) continue;
                if (maxFinishMin !== null && buyElapsed >= maxFinishMin) break;

                const realBi = barIdxForGrid[bi];
                if (realBi < nDecide || realBi < 0) continue;
                if (bi > 0 && barIdxForGrid[bi - 1] === realBi) continue;

                const actualBuyElapsed = bars[realBi].m - dayOpenMin;
                if (minStartMin !== null && actualBuyElapsed < minStartMin) continue;
                if (maxFinishMin !== null && actualBuyElapsed > maxFinishMin) continue;

                const p1 = bars[realBi].o;
                const tpL = tp ? simTpExit(bars, realBi, p1, 'long', tp) : null, tpS = tp ? simTpExit(bars, realBi, p1, 'short', tp) : null;
                for (let si = bi + 1; si < T; si++) {
                    const sellElapsed = offMode ? gridTimes[si] : (gridTimes[si] - baseOpenClock);
                    if (maxFinishMin !== null && sellElapsed > maxFinishMin) break;

                    const realSi = barIdxForGrid[si];
                    let p2;
                    if (realSi >= 0) {
                        if (realSi <= realBi) continue;
                        if (si > bi + 1 && barIdxForGrid[si - 1] === realSi) continue;
                        if (maxFinishMin !== null && (bars[realSi].m - dayOpenMin) > maxFinishMin) continue;
                        p2 = bars[realSi].o;
                    } else {
                        if (disallowLate || bars.length - 1 <= realBi) continue;
                        p2 = bars[bars.length - 1].c;
                    }

                    const exitIdx = realSi >= 0 ? realSi : bars.length - 1;
                    const p2L = (tpL && tpL.idx < exitIdx) ? tpL.price : p2, p2S = (tpS && tpS.idx < exitIdx) ? tpS.price : p2;
                    let rLong = p2L / p1 - 1;
                    let rShort = p1 / p2S - 1;
                    if (feeOn) {
                        const bc1 = computeTradeCosts(ticker, p1 * N, N, 'BUY');
                        const sc2 = computeTradeCosts(ticker, p2L * N, N, 'SELL');
                        rLong = (p2L * N - sc2.fee - sc2.tax) / (p1 * N + bc1.fee + (bc1.tax || 0)) - 1;

                        const sc1 = computeTradeCosts(ticker, p1 * N, N, 'SELL');
                        const bc2 = computeTradeCosts(ticker, p2S * N, N, 'BUY');
                        rShort = (p1 * N - sc1.fee - sc1.tax) / (p2S * N + bc2.fee + (bc2.tax || 0)) - 1;
                    }
                    const cellIdx = (d * T + bi) * T + si;
                    tensorLong[cellIdx] = rLong;
                    tensorShort[cellIdx] = rShort;
                }
            }
        }
        return { tensorLong, tensorShort, buyPriceMat, sellPriceMat, gridTimes, T, D, lateTime, baseOpenClock };
    }

    // 第二階段：在單一互斥分區（開盤漲 或 開盤跌）內獨立進行 K = 0..maxWaves 多波段動態規劃尋優
    function simSolvePartitionMultiWave(dayIndices, tensorObj, opts) {
        const { tensorLong, tensorShort, gridTimes, T, D, lateTime, baseOpenClock } = tensorObj;
        const { hold, allowRev, maxWaves, splitHurdleDec, minHoldMin, waveBufMin, maxLossDec, minStartMin, maxFinishMin, offMode, is60m } = opts;
        const nSub = dayIndices.length;

        const emptyChain = {
            on: false, k: 0, waves: [], firstBi: -1, lastSi: -1,
            nDays: 0, nTrades: 0, wins: 0, winRate: 0,
            cum: 0, sumRet: 0, posSum: 0, negSum: 0, worst: 0,
            stability: 1.0, dayFactor: new Float64Array(D).fill(1.0), dayIndices: []
        };
        if (nSub === 0) return [emptyChain];

        const primaryAct = hold ? 'short' : 'long';
        const actionModes = [{ act: primaryAct, tensor: hold ? tensorShort : tensorLong }];
        if (allowRev) {
            const revAct = hold ? 'long' : 'short';
            actionModes.push({ act: revAct, tensor: hold ? tensorLong : tensorShort });
        }

        const effMinHold = is60m ? Math.min(minHoldMin, 25) : minHoldMin;
        const singleWaves = [];
        const primaryCumGrid = new Float64Array(T * T).fill(NaN);

        for (const mObj of actionModes) {
            const { act, tensor } = mObj;
            const cumGrid = new Float64Array(T * T).fill(NaN);
            const rawList = [];

            for (let bi = 0; bi < T - 1; bi++) {
                const buyMin = gridTimes[bi];
                const buyElapsed = offMode ? buyMin : (buyMin - baseOpenClock);
                if (minStartMin !== null && buyElapsed < minStartMin) continue;
                if (maxFinishMin !== null && buyElapsed >= maxFinishMin) break;

                for (let si = bi + 1; si < T; si++) {
                    const sellMin = gridTimes[si];
                    const sellElapsed = offMode ? sellMin : (sellMin - baseOpenClock);
                    if (maxFinishMin !== null && sellElapsed > maxFinishMin) break;
                    if (sellMin - buyMin < effMinHold) continue;

                    let wins = 0, logCum = 0, sumRet = 0, posSum = 0, negSum = 0, worst = Infinity;
                    let validAll = true;
                    const dRet = new Float64Array(D);

                    for (let k = 0; k < nSub; k++) {
                        const d = dayIndices[k];
                        const r = tensor[(d * T + bi) * T + si];
                        if (isNaN(r)) { validAll = false; break; }
                        if (maxLossDec !== null && r < -maxLossDec) { validAll = false; break; }
                        dRet[d] = r;
                        if (r > 0) { wins++; posSum += r; }
                        else if (r < 0) { negSum += (-r); }
                        if (r < worst) worst = r;
                        sumRet += r;
                        logCum += Math.log(Math.max(1e-6, 1 + r));
                    }
                    if (!validAll) continue;

                    const cum = Math.exp(logCum) - 1;
                    cumGrid[bi * T + si] = cum;
                    if (act === primaryAct) primaryCumGrid[bi * T + si] = cum;

                    rawList.push({
                        act, bi, si, buyMin, sellMin, isLate: sellMin === lateTime,
                        n: nSub, wins, winRate: wins / nSub, cum, sumRet,
                        posSum, negSum, worst, stability: 0.5, dRet
                    });
                }
            }

            const nbRadius = is60m ? 1 : 2;
            for (let i = 0; i < rawList.length; i++) {
                const c = rawList[i];
                let nbCount = 0, nbPos = 0, nbSum = 0, nbSqSum = 0;
                for (let dbi = -nbRadius; dbi <= nbRadius; dbi++) {
                    for (let dsi = -nbRadius; dsi <= nbRadius; dsi++) {
                        const nbi = c.bi + dbi, nsi = c.si + dsi;
                        if (nbi >= 0 && nbi < nsi && nsi < T) {
                            const val = cumGrid[nbi * T + nsi];
                            if (!isNaN(val)) {
                                nbCount++;
                                if (val > 0) nbPos++;
                                nbSum += val;
                                nbSqSum += val * val;
                            }
                        }
                    }
                }
                if (nbCount > 0) {
                    const posRate = nbPos / nbCount;
                    const mean = nbSum / nbCount;
                    const std = Math.sqrt(Math.max(0, nbSqSum / nbCount - mean * mean));
                    c.stability = posRate * 0.6 + (1 / (1 + std / (Math.abs(mean) + 0.01))) * 0.4;
                }
                c.score = c.cum * 0.65 + c.winRate * 0.20 + c.stability * 0.15;
                singleWaves.push(c);
            }
        }

        const makeK1Chain = (w) => {
            const df = new Float64Array(D).fill(1.0);
            for (let k = 0; k < nSub; k++) {
                const d = dayIndices[k];
                df[d] = 1.0 + w.dRet[d];
            }
            return {
                on: true, k: 1, waves: [w], firstBi: w.bi, lastSi: w.si,
                nDays: nSub, nTrades: w.n, wins: w.wins, winRate: w.winRate,
                cum: w.cum, sumRet: w.sumRet, posSum: w.posSum, negSum: w.negSum,
                worst: w.worst, stability: w.stability, dayFactor: df, dayIndices,
                score: w.score
            };
        };

        const byWinsK1 = new Map();
        singleWaves.forEach(w => {
            if (!byWinsK1.has(w.wins)) byWinsK1.set(w.wins, []);
            byWinsK1.get(w.wins).push(w);
        });
        const k1Chains = [];
        const addedK1 = new Set();
        byWinsK1.forEach(list => {
            list.sort((a, b) => b.cum - a.cum);
            for (let i = 0; i < Math.min(2, list.length); i++) {
                const key = `${list[i].act}_${list[i].bi}_${list[i].si}`;
                if (!addedK1.has(key)) { addedK1.add(key); k1Chains.push(makeK1Chain(list[i])); }
            }
        });
        singleWaves.sort((a, b) => b.cum - a.cum);
        for (let i = 0; i < Math.min(30, singleWaves.length); i++) {
            const key = `${singleWaves[i].act}_${singleWaves[i].bi}_${singleWaves[i].si}`;
            if (!addedK1.has(key)) { addedK1.add(key); k1Chains.push(makeK1Chain(singleWaves[i])); }
        }

        if (maxWaves <= 1) return [emptyChain, ...k1Chains];

        const bDiv = is60m ? 1 : 3;
        const bucketMap = new Map();
        for (const w of singleWaves) {
            if (w.cum <= 0.003 || w.winRate < 0.50) continue;
            const bKey = `${w.act}_${Math.floor(w.bi / bDiv)}_${Math.floor(w.si / bDiv)}`;
            if (!bucketMap.has(bKey)) bucketMap.set(bKey, []);
            bucketMap.get(bKey).push(w);
        }
        const eliteWaves = [];
        for (const lst of bucketMap.values()) {
            lst.sort((a, b) => b.score - a.score);
            eliteWaves.push(...lst.slice(0, 2));
        }
        eliteWaves.sort((a, b) => (a.bi - b.bi) || (a.si - b.si));

        const chainsByK = { 1: eliteWaves.map(makeK1Chain) };
        const effWaveBuf = is60m && waveBufMin < 60 ? 0 : waveBufMin;

        for (let k = 2; k <= maxWaves; k++) {
            const prevList = chainsByK[k - 1] || [];
            const bySi = new Map();
            for (const ch of prevList) {
                if (!bySi.has(ch.lastSi)) bySi.set(ch.lastSi, []);
                bySi.get(ch.lastSi).push(ch);
            }
            let frontier = [];
            for (const lst of bySi.values()) {
                lst.sort((a, b) => b.score - a.score);
                frontier.push(...lst.slice(0, 5));
            }
            frontier.sort((a, b) => b.score - a.score);
            frontier = frontier.slice(0, 75);

            const nextChains = [];
            for (const ch of frontier) {
                const prevSellMin = gridTimes[ch.lastSi];
                const lastAct = ch.waves[ch.waves.length - 1].act;
                for (const w of eliteWaves) {
                    if (is60m && w.act !== lastAct) {
                        if (w.bi < ch.lastSi) continue;
                    } else {
                        if (w.bi <= ch.lastSi) continue;
                    }
                    if (w.buyMin - prevSellMin < effWaveBuf) continue;

                    const nextDf = new Float64Array(D).fill(1.0);
                    let totalCumProd = 1.0;
                    for (let i = 0; i < nSub; i++) {
                        const d = dayIndices[i];
                        const f = ch.dayFactor[d] * (1.0 + w.dRet[d]);
                        nextDf[d] = f;
                        totalCumProd *= f;
                    }
                    const nextCum = totalCumProd - 1.0;

                    if (nextCum < ch.cum + splitHurdleDec) continue;

                    const allPrimary = ch.waves.every(x => x.act === primaryAct) && w.act === primaryAct;
                    if (allPrimary) {
                        const holdThroughCum = primaryCumGrid[ch.firstBi * T + w.si];
                        if (!isNaN(holdThroughCum) && nextCum < holdThroughCum + splitHurdleDec) continue;
                    }

                    const nextNTrades = ch.nTrades + w.n;
                    const nextWins = ch.wins + w.wins;
                    const nextWr = nextWins / nextNTrades;
                    const nextStab = (ch.stability * ch.nTrades + w.stability * w.n) / nextNTrades;
                    const nextWorst = Math.min(ch.worst, w.worst);
                    const nextScore = nextCum * 0.65 + nextWr * 0.20 + nextStab * 0.15;

                    nextChains.push({
                        on: true, k, waves: [...ch.waves, w], firstBi: ch.firstBi, lastSi: w.si,
                        nDays: nSub, nTrades: nextNTrades, wins: nextWins, winRate: nextWr,
                        cum: nextCum, sumRet: ch.sumRet + w.sumRet,
                        posSum: ch.posSum + w.posSum, negSum: ch.negSum + w.negSum,
                        worst: nextWorst, stability: nextStab, dayFactor: nextDf, dayIndices,
                        score: nextScore
                    });
                }
            }
            nextChains.sort((a, b) => b.score - a.score);
            chainsByK[k] = nextChains.slice(0, 35);
        }

        const finalPartitionChains = [emptyChain, ...k1Chains];
        for (let k = 2; k <= maxWaves; k++) {
            finalPartitionChains.push(...(chainsByK[k] || []).slice(0, 25));
        }
        return finalPartitionChains;
    }

    // 主尋優入口函式（支援 1m / 5m / 60m 與 Alpaca 10 年歷史資料）
    function simReadOptParams(kMeta, ticker) {
        if (simTpInvalid()) return { err: '停利參數請填入大於 0 的「分鐘數」與「百分比」' };
        const minWinPct = parseFloat(document.getElementById('sim-opt-min-win').value) || 0;
        const winMode = document.getElementById('sim-opt-win-mode').value;
        const maxWaves = parseInt(document.getElementById('sim-opt-max-waves').value, 10) || 1;
        const splitHurdleDec = Math.max(0, (parseFloat(document.getElementById('sim-opt-split-hurdle').value) || 0) / 100.0);
        const minDays = Math.max(1, parseInt(document.getElementById('sim-opt-min-days').value, 10) || 1);
        const maxLossRaw = (document.getElementById('sim-opt-max-loss').value || '').trim();
        const maxLossDec = maxLossRaw === '' ? null : Math.abs(parseFloat(maxLossRaw)) / 100;
        const minHoldMin = Math.max(kMeta.stepMin, parseInt(document.getElementById('sim-opt-min-hold').value, 10) || kMeta.stepMin);
        const waveBufMin = Math.max(0, parseInt(document.getElementById('sim-opt-wave-buf').value, 10) || 0);

        const minStartRaw = (document.getElementById('sim-opt-min-start').value || '').trim();
        const minStartMin = minStartRaw === '' ? null : parseInt(minStartRaw, 10);
        const maxFinishRaw = (document.getElementById('sim-opt-max-finish').value || '').trim();
        const maxFinishMin = maxFinishRaw === '' ? null : parseInt(maxFinishRaw, 10);

        const effectiveStart = minStartMin || 0;
        if (maxFinishMin !== null && (effectiveStart + minHoldMin > maxFinishMin)) {
            return { err: `時間窗衝突：「最早開始（${effectiveStart} 分）」＋「最短持倉（${minHoldMin} 分）」已超過「最晚完畢時間（${maxFinishMin} 分）」` };
        }

        const sortBy = document.getElementById('sim-opt-sort').value;
        const autoBl = document.getElementById('sim-opt-auto-bl').checked;
        const allowRev = document.getElementById('sim-opt-allow-rev').checked;
        const autoNbars = document.getElementById('sim-opt-auto-nbars').checked;
        const noLateExit = document.getElementById('sim-opt-no-late').checked;

        const offMode = !simIsTW(ticker);
        const hold = document.getElementById('sim-mode').value === 'holding';
        const feeOn = document.getElementById('sim-fee-on').checked;
        const baseNDecide = Math.max(0, Math.min(60, parseInt(document.getElementById('sim-nbars').value, 10) || 0));

        const userBls = [];
        for (const id of simBlIds) {
            const th = parseFloat(document.getElementById(`sim-${id}-th`).value);
            const toRaw = (document.getElementById(`sim-${id}-to`).value || '').trim();
            const to = toRaw === '' ? null : parseFloat(toRaw);
            if (th >= 0 && (to === null || to > th)) {
                userBls.push({ th, to, dir: document.getElementById(`sim-${id}-dir`).value });
            }
        }

        const tp = simGetTpParams();
        return { P: { minWinPct, winMode, maxWaves, splitHurdleDec, minDays, maxLossDec, minHoldMin, waveBufMin, minStartMin, maxFinishMin, effectiveStart, sortBy, autoBl, allowRev, autoNbars, noLateExit, offMode, hold, feeOn, baseNDecide, userBls, tp } };
    }

    function simOptCore(rawDays, P) {
        const { kMeta, ticker, baseNDecide, autoNbars, minHoldMin, effectiveStart, maxFinishMin, autoBl, userBls, offMode, hold, allowRev, maxWaves, splitHurdleDec, waveBufMin, maxLossDec, minStartMin, winMode, minWinPct, minDays, sortBy, feeOn, noLateExit, tp } = P;
            const candNbars = kMeta.is60m ? [baseNDecide, 0, 1, 2] : (kMeta.is1m ? [baseNDecide, 0, 1, 3, 5, 15] : [baseNDecide, 0, 1, 2, 3, 6]);
            const nDecideList = (autoNbars ? [...new Set(candNbars)] : [baseNDecide])
                .filter(nd => maxFinishMin === null || (Math.max(effectiveStart, nd * kMeta.stepMin) + minHoldMin) <= maxFinishMin);

            const blTemplates = [{ label: '無新增', rules: [] }];
            if (autoBl) {
                [2.0, 2.5, 3.0, 4.0].forEach(th => {
                    blTemplates.push({ label: `開漲≥${th}%空手`, rules: [{ th, to: null, dir: 'up' }] });
                    blTemplates.push({ label: `開跌≥${th}%空手`, rules: [{ th, to: null, dir: 'down' }] });
                    blTemplates.push({ label: `漲跌≥${th}%空手`, rules: [{ th, to: null, dir: 'both' }] });
                });
                [0.3, 0.5].forEach(to => {
                    blTemplates.push({ label: `幅度<${to}%空手`, rules: [{ th: 0, to, dir: 'both' }] });
                });
            }

            const allSolutions = [];

            for (const nd of nDecideList) {
                const tensorObj = simBuildDualReturnTensor(rawDays, nd, offMode, feeOn, ticker, noLateExit, minStartMin, maxFinishMin, kMeta.is60m, tp);
                if (!tensorObj) continue;

                const dayMeta = rawDays.map((d, idx) => {
                    const openP = nd > 0 ? d.bars[Math.min(nd, d.bars.length) - 1].c : d.bars[0].o;
                    const side = openP > d.prevClose ? 'up' : (openP < d.prevClose ? 'down' : 'flat');
                    const gap = openP / d.prevClose - 1;
                    const gapAbs = Math.abs(gap) * 100;
                    return { idx, key: d.key, side, gap, gapAbs };
                });

                for (const blTpl of blTemplates) {
                    const combinedBls = [...userBls, ...blTpl.rules];
                    const inBl = (m) => combinedBls.some(r => m.gapAbs >= r.th && (r.to === null || m.gapAbs < r.to) && (r.dir === 'both' || r.dir === m.side));

                    const upIdx = [], dnIdx = [];
                    let blSkipped = 0;
                    dayMeta.forEach(m => {
                        if (m.side === 'flat') return;
                        if (inBl(m)) { blSkipped++; return; }
                        if (m.side === 'up') upIdx.push(m.idx);
                        else if (m.side === 'down') dnIdx.push(m.idx);
                    });

                    if (upIdx.length + dnIdx.length < minDays) continue;

                    const solveOpts = { hold, allowRev, maxWaves, splitHurdleDec, minHoldMin, waveBufMin, maxLossDec, minStartMin, maxFinishMin, offMode, is60m: kMeta.is60m };
                    const upChains = simSolvePartitionMultiWave(upIdx, tensorObj, solveOpts);
                    const dnChains = simSolvePartitionMultiWave(dnIdx, tensorObj, solveOpts);

                    for (let u = 0; u < upChains.length; u++) {
                        const uc = upChains[u];
                        if (winMode === 'strict' && uc.on && (uc.winRate * 100) < minWinPct) continue;

                        for (let v = 0; v < dnChains.length; v++) {
                            const dc = dnChains[v];
                            if (!uc.on && !dc.on) continue;
                            if (winMode === 'strict' && dc.on && (dc.winRate * 100) < minWinPct) continue;

                            const totDays = uc.nDays + dc.nDays;
                            if (totDays < minDays) continue;

                            const totTrades = uc.nTrades + dc.nTrades;
                            const totWins = uc.wins + dc.wins;
                            const totWinRate = (totWins / totTrades) * 100;
                            if (totWinRate + 1e-9 < minWinPct) continue;

                            const totCum = (1 + uc.cum) * (1 + dc.cum) - 1;
                            const totAvg = (uc.sumRet + dc.sumRet) / totTrades;
                            const totPos = uc.posSum + dc.posSum;
                            const totNeg = uc.negSum + dc.negSum;
                            const pf = totNeg > 1e-6 ? (totPos / totNeg) : (totPos > 0 ? 99.9 : 0);
                            const worst = Math.min(uc.on ? uc.worst : 0, dc.on ? dc.worst : 0);
                            const stability = ((uc.on ? uc.stability * uc.nTrades : 0) + (dc.on ? dc.stability * dc.nTrades : 0)) / totTrades;

                            allSolutions.push({
                                ticker, offMode, hold, feeOn, tp, nDecide: nd, klineLabel: kMeta.label,
                                blLabel: blTpl.label, extraBls: blTpl.rules, blSkipped,
                                up: uc, down: dc,
                                nDays: totDays, nTrades: totTrades, wins: totWins, winRate: totWinRate,
                                cum: totCum, avg: totAvg, pf, worst, stability,
                                rawDays, dayMeta, tensorObj, tp
                            });
                        }
                    }
                }
            }

            if (!allSolutions.length) return [];

            const maxCum = Math.max(0.01, ...allSolutions.map(s => s.cum));
            allSolutions.forEach(s => {
                const normCum = Math.max(-0.5, Math.min(1.2, s.cum / maxCum));
                const normWin = s.winRate / 100;
                const normPf = Math.min(1, s.pf / 4);
                const normTail = Math.max(0, 1 - Math.abs(s.worst) * 15);
                s.score = (normCum * 38 + normWin * 22 + s.stability * 22 + normPf * 10 + normTail * 8);
            });

            const uniqueMap = new Map();
            allSolutions.forEach(s => {
                const upSig = s.up.on ? s.up.waves.map(w => `${w.act}:${w.buyMin}-${w.sellMin}`).join(',') : 'off';
                const dnSig = s.down.on ? s.down.waves.map(w => `${w.act}:${w.buyMin}-${w.sellMin}`).join(',') : 'off';
                const sig = `${s.nDecide}|${upSig}|${dnSig}|${s.nTrades}|${s.cum.toFixed(4)}`;
                if (!uniqueMap.has(sig) || uniqueMap.get(sig).score < s.score) {
                    uniqueMap.set(sig, s);
                }
            });
            const deduped = [...uniqueMap.values()];

            const sorters = {
                cum: (a, b) => b.cum - a.cum || b.winRate - a.winRate,
                score: (a, b) => b.score - a.score || b.cum - a.cum,
                win: (a, b) => b.winRate - a.winRate || b.cum - a.cum,
                pf: (a, b) => b.pf - a.pf || b.cum - a.cum,
                stability: (a, b) => b.stability - a.stability || b.cum - a.cum
            };
            deduped.sort(sorters[sortBy] || sorters.cum);

        return deduped;
    }

    async function runOpenOptimizer() {
        const errEl = document.getElementById('sim-error'), boardEl = document.getElementById('sim-opt-board'), btn = document.getElementById('sim-opt-btn');
        const fail = (m) => { errEl.style.display = 'block'; errEl.innerText = m; boardEl.style.display = 'none'; };
        errEl.style.display = 'none';

        let ticker = (document.getElementById('sim-ticker').value || '').trim().toUpperCase();
        const sv = document.getElementById('sim-start').value, ev = document.getElementById('sim-end').value;
        if (!ticker) return fail('請先在上方輸入股票代號');
        if (!sv || !ev) return fail('請選擇日期區間');
        const startMs = Date.parse(sv + 'T00:00:00Z'), endMs = Date.parse(ev + 'T00:00:00Z');
        if (endMs < startMs) return fail('結束日期不能早於起始日期');

        const kMeta = simGetKlineMeta('sim', ticker);
        if (Date.now() - startMs > kMeta.maxDays * 86400e3) {
            return fail(kMeta.useAlpaca
                ? `Alpaca 歷史資料支援自 2016 年起（約 ${kMeta.maxDays} 天內），請將起始日期設於 2016 年之後`
                : `目前使用 Yahoo 資料源，${kMeta.label} 最多提供最近 ${kMeta.maxDays} 天資料；若需回測美股長天期 1分K/5分K，請於頁面最下方填寫 Alpaca API Key`);
        }

        const rp = simReadOptParams(kMeta, ticker);
        if (rp.err) return fail(rp.err);
        const { minWinPct, winMode, maxWaves, splitHurdleDec, minDays, maxLossDec, minHoldMin, waveBufMin, minStartMin, maxFinishMin, effectiveStart, sortBy, autoBl, allowRev, autoNbars, noLateExit, offMode, hold, feeOn, baseNDecide, userBls, tp } = rp.P;

        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 正在讀取 ${kMeta.label} 並進行多波段動態規劃尋優...`;

        try {
            const tStart = performance.now();
            const p1 = Math.floor(startMs / 1000) - 8 * 86400, p2 = Math.floor(endMs / 1000) + 2 * 86400;
            const cands = /^\d{4,6}[A-Z]?$/.test(ticker) ? [ticker + '.TW', ticker + '.TWO'] : [ticker];
            let r = null;
            for (const c of cands) { try { r = await simFetchIntraday(c, p1, p2, kMeta.interval); } catch (e) { if (kMeta.useAlpaca) throw e; } if (r) { ticker = c; break; } }
            if (!r) throw new Error(`查無此代號的 ${kMeta.label} 資料`);

            const off = (r.meta && r.meta.gmtoffset) || 0, q = r.indicators.quote[0] || {};
            const days = new Map();
            r.timestamp.forEach((t, i) => {
                if (q.open[i] == null || q.close[i] == null) return;
                const d = new Date((t + off) * 1000), key = d.toISOString().slice(0, 10);
                if (!days.has(key)) days.set(key, []);
                days.get(key).push({ m: d.getUTCHours() * 60 + d.getUTCMinutes(), o: q.open[i], c: q.close[i] });
            });
            const keys = [...days.keys()].sort();
            const rawDays = [];
            for (let i = 1; i < keys.length; i++) {
                const key = keys[i];
                if (Date.parse(key + 'T00:00:00Z') < startMs || Date.parse(key + 'T00:00:00Z') > endMs) continue;
                const bars = days.get(key).sort((a, b) => a.m - b.m), prevBars = days.get(keys[i - 1]);
                const prevClose = prevBars[prevBars.length - 1].c;
                if (prevClose > 0 && bars.length > 1) rawDays.push({ key, bars, prevClose });
            }
            if (rawDays.length < 3) throw new Error('有效交易日過少，請拉長日期區間');

            const deduped = simOptCore(rawDays, { kMeta, ticker, baseNDecide, autoNbars, minHoldMin, effectiveStart, maxFinishMin, autoBl, userBls, offMode, hold, allowRev, maxWaves, splitHurdleDec, waveBufMin, maxLossDec, minStartMin, winMode, minWinPct, minDays, sortBy, feeOn, noLateExit, tp });
            if (!deduped.length) {
                throw new Error(`在目前條件下（${kMeta.label}・勝率 ≥ ${minWinPct}%、最低 ${minDays} 天）找不到合規解。建議調降最低勝率或放寬時間窗。`);
            }

            const topList = deduped.slice(0, 10);
            simOptCacheResults = topList;
            const elapsedMs = (performance.now() - tStart).toFixed(1);
            simRenderOptLeaderboard(topList, deduped.length, elapsedMs);
        } catch (err) {
            fail(err.message || '尋優運算失敗');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-ranking-star"></i> 計算單股單次／多波段當沖最優解排行';
        }
    }

    function simRenderOptLeaderboard(list, totalValid, elapsedMs) {
        const boardEl = document.getElementById('sim-opt-board');
        const pct = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%';
        const col = (x) => x >= 0 ? 'var(--color-up)' : 'var(--color-down)';
        const kLbl = list[0]?.klineLabel || simGetKlineMeta('sim').label;

        const formatChain = (chain, offMode, defaultHold) => {
            if (!chain.on || !chain.waves.length) return '<span style="color:#666;">空手不交易</span>';
            const waveStrs = chain.waves.map((w, i) => {
                const isRev = (defaultHold && w.act === 'long') || (!defaultHold && w.act === 'short');
                const actBadge = isRev ? `<span style="color:var(--color-warn);">[反手:${w.act === 'long' ? '先買後賣' : '先賣後買'}]</span>` : '';
                return `${chain.k > 1 ? `<b>#${i + 1}</b> ` : ''}${actBadge}${simFormatGridMin(w.buyMin, offMode, false)}→${simFormatGridMin(w.sellMin, offMode, w.isLate)}`;
            }).join(' <span style="color:var(--color-acc);">➔</span> ');
            return `${waveStrs} <span style="color:#888;">(${chain.k}波・${chain.wins}/${chain.nTrades}筆勝, <b style="color:${col(chain.cum)}">${pct(chain.cum)}</b>)</span>`;
        };

        boardEl.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; color:#aaa; padding:4px 2px;">
                <span>[${escapeHtml(kLbl)}] 共篩選出 <b style="color:#fff;">${totalValid.toLocaleString()}</b> 組單次／多波段合規方案</span>
                <span style="font-family:monospace; color:var(--color-acc);">耗時 ${elapsedMs} ms</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:8px; max-height:440px; overflow-y:auto; padding-right:2px;">
                ${list.map((s, idx) => {
                    const stabScore = Math.round(s.stability * 100);
                    const stabColor = stabScore >= 70 ? 'var(--color-buy)' : (stabScore >= 45 ? 'var(--color-warn)' : 'var(--color-sell)');
                    const waveBadge = (s.up.k > 1 || s.down.k > 1)
                        ? `<span style="background:rgba(0,255,170,0.15); color:var(--color-up); border:1px solid rgba(0,255,170,0.35); font-size:10px; padding:1px 6px; border-radius:4px; font-family:monospace;">漲${s.up.k}波 / 跌${s.down.k}波</span>`
                        : `<span style="background:rgba(255,255,255,0.08); color:#ccc; font-size:10px; padding:1px 6px; border-radius:4px; font-family:monospace;">單日單次 (1波)</span>`;
                    return `
                    <div class="sim-card" style="background:rgba(0,0,0,0.5); border-color:${idx === 0 ? 'var(--color-acc)' : 'rgba(255,255,255,0.12)'}; display:flex; flex-direction:column; gap:6px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                <span style="background:${idx === 0 ? 'var(--color-acc)' : 'rgba(255,255,255,0.15)'}; color:${idx === 0 ? '#000' : '#fff'}; font-weight:bold; font-size:11px; padding:2px 7px; border-radius:4px; font-family:monospace;">#${idx + 1}</span>
                                ${waveBadge}
                                <span style="font-size:12.5px; font-weight:bold; font-family:monospace; color:${col(s.cum)};">累計 ${pct(s.cum)}</span>
                                <span style="font-size:11px; font-family:monospace; color:#fff;">勝率 ${s.winRate.toFixed(1)}% <span style="color:#888;">(${s.wins}/${s.nTrades}筆・${s.nDays}天)</span></span>
                            </div>
                            <button type="button" onclick="simApplyOptSolution(${idx})" style="background:var(--color-acc); color:#000; border:none; border-radius:6px; padding:4px 10px; font-size:11px; font-weight:bold; cursor:pointer;">
                                <i class="fa-solid fa-check"></i> 套用並繪圖
                            </button>
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:4px; font-size:10.5px; font-family:monospace; color:#aaa; background:rgba(255,255,255,0.03); padding:5px 8px; border-radius:6px;">
                            <div>平均單筆: <span style="color:${col(s.avg)}">${pct(s.avg)}</span></div>
                            <div>最差單筆: <span style="color:${col(s.worst)}">${pct(s.worst)}</span></div>
                            <div>高原穩定: <span style="color:${stabColor}">${stabScore}分</span> / PF ${s.pf >= 99 ? '∞' : s.pf.toFixed(2)}</div>
                        </div>
                        <div style="font-size:11px; font-family:monospace; line-height:1.55; color:#ccc;">
                            <div><span style="color:var(--color-up);">▲ 開盤漲 (${s.up.nDays}天):</span> ${formatChain(s.up, s.offMode, s.hold)}</div>
                            <div><span style="color:var(--color-down);">▼ 開盤跌 (${s.down.nDays}天):</span> ${formatChain(s.down, s.offMode, s.hold)}</div>
                            <div style="color:#999; font-size:10.5px;">⚙️ 判定K棒: 前 <b>${s.nDecide}</b> 根 |${s.tp ? ` 停利: <b style="color:var(--color-warn)">${s.tp.min}分內${s.hold ? '跌' : '漲'}≥${(s.tp.pct * 100).toFixed(2).replace(/\.?0+$/, '')}%</b> |` : ''} 黑名單: <b style="color:${s.extraBls.length ? 'var(--color-warn)' : '#888'}">${escapeHtml(s.blLabel)}</b></div>
                        </div>
                    </div>`;
                }).join('')}
            </div>`;
        boardEl.style.display = 'flex';
    }

    function simApplyOptSolution(idx) {
        const sol = simOptCacheResults[idx];
        if (!sol) return;

        document.getElementById('sim-nbars').value = String(sol.nDecide);

        const applyFirstWave = (prefix, chain, offMode) => {
            document.getElementById(`sim-${prefix}-on`).checked = !!chain.on;
            if (!chain.on || !chain.waves.length) return;
            const w0 = chain.waves[0];
            if (!offMode) {
                document.getElementById(`sim-${prefix}-buy-ch`).value = String(Math.floor(w0.buyMin / 60)).padStart(2, '0');
                document.getElementById(`sim-${prefix}-buy-cm`).value = String(w0.buyMin % 60).padStart(2, '0');
                document.getElementById(`sim-${prefix}-sell-ch`).value = String(Math.floor(w0.sellMin / 60)).padStart(2, '0');
                document.getElementById(`sim-${prefix}-sell-cm`).value = String(w0.sellMin % 60).padStart(2, '0');
            } else {
                document.getElementById(`sim-${prefix}-buy-h`).value = String(Math.floor(w0.buyMin / 60));
                document.getElementById(`sim-${prefix}-buy-m`).value = String(w0.buyMin % 60);
                document.getElementById(`sim-${prefix}-sell-h`).value = String(Math.floor(w0.sellMin / 60));
                document.getElementById(`sim-${prefix}-sell-m`).value = String(w0.sellMin % 60);
            }
        };

        applyFirstWave('up', sol.up, sol.offMode);
        applyFirstWave('down', sol.down, sol.offMode);

        if (sol.extraBls && sol.extraBls.length) {
            sol.extraBls.forEach(b => {
                const exists = simBlIds.some(id => {
                    const th = parseFloat(document.getElementById(`sim-${id}-th`).value);
                    const toRaw = (document.getElementById(`sim-${id}-to`).value || '').trim();
                    const to = toRaw === '' ? null : parseFloat(toRaw);
                    const dir = document.getElementById(`sim-${id}-dir`).value;
                    return th === b.th && to === b.to && dir === b.dir;
                });
                if (!exists) simAddBl({ th: b.th, to: b.to ?? '', dir: b.dir });
            });
            document.getElementById('sim-bl').open = true;
        }

        simSyncMarket();

        const isSimple1Wave = (sol.up.k <= 1 && sol.down.k <= 1) &&
            sol.up.waves.every(w => w.act === (sol.hold ? 'short' : 'long')) &&
            sol.down.waves.every(w => w.act === (sol.hold ? 'short' : 'long'));

        if (isSimple1Wave) {
            runOpenSimulator();
            return;
        }

        const { tensorLong, tensorShort, buyPriceMat, sellPriceMat, T } = sol.tensorObj;
        const upSet = new Set(sol.up.dayIndices || []);
        const dnSet = new Set(sol.down.dayIndices || []);
        const trades = [];

        sol.dayMeta.forEach(m => {
            const chain = upSet.has(m.idx) ? sol.up : (dnSet.has(m.idx) ? sol.down : null);
            if (!chain || !chain.on) return;
            chain.waves.forEach((w, wIdx) => {
                const tensor = w.act === 'short' ? tensorShort : tensorLong;
                const ret = tensor[(m.idx * T + w.bi) * T + w.si];
                if (isNaN(ret)) return;
                const buyP = buyPriceMat[m.idx * T + w.bi];
                const sellP = sellPriceMat[m.idx * T + w.si];
                const waveRuleLabel = `第${wIdx + 1}波(${simFormatGridMin(w.buyMin, sol.offMode, false)}-${simFormatGridMin(w.sellMin, sol.offMode, w.isLate)})`;
                trades.push({
                    key: chain.k > 1 ? `${m.key}#${wIdx + 1}` : m.key,
                    side: m.side, gap: m.gap, buyP, sellP, ret, amt: null,
                    exitLate: w.isLate, rule: waveRuleLabel
                });
            });
        });

        if (trades.length) {
            renderOpenSimulator(`${sol.ticker} [${sol.klineLabel || ''}]`, trades, {}, sol.feeOn, {
                hold: sol.hold, nShares: 0, nDecide: sol.nDecide, blSkipped: sol.blSkipped, holdRet: null
            });
        }
    }

    window.runOpenOptimizer = runOpenOptimizer;
    window.simApplyOptSolution = simApplyOptSolution;

    // ════════════════════════════════════════════════════════════════
    // ⑦ 滾動回溯（Walk-Forward）：每天用「釘選起點～前一天」的 TOP 1 最優解交易當天
    // ════════════════════════════════════════════════════════════════
    function simEvalSolutionOnDay(sol, day, P) {
        const { bars, prevClose, key } = day, nd = sol.nDecide;
        const open = nd > 0 ? bars[Math.min(nd, bars.length) - 1].c : bars[0].o;
        if (!(prevClose > 0) || open === prevClose) return [];
        const side = open > prevClose ? 'up' : 'down', gapAbs = Math.abs(open / prevClose - 1) * 100;
        const bls = [...P.userBls, ...(sol.extraBls || [])];
        if (bls.some(r => gapAbs >= r.th && (r.to === null || gapAbs < r.to) && (r.dir === 'both' || r.dir === side))) return [];
        const chain = side === 'up' ? sol.up : sol.down;
        if (!chain || !chain.on || !chain.waves.length) return [];
        const t0 = sol.offMode ? bars[0].m : 0, N = 1000, out = [];
        let prevExit = -1;
        chain.waves.forEach((w, wi) => {
            const bi = bars.findIndex(b => (b.m - t0) >= w.buyMin);
            if (bi < 0 || bi < nd || bi <= prevExit) return;
            let si = w.isLate ? -1 : bars.findIndex((b, k) => k > bi && (b.m - t0) >= w.sellMin);
            if (si < 0 && bars.length - 1 <= bi) return;
            const buyP = bars[bi].o;
            let sellP = si >= 0 ? bars[si].o : bars[bars.length - 1].c;
            let exitIdx = si >= 0 ? si : bars.length - 1, tpHit = false;
            if (P.tp) {
                const x = simTpExit(bars, bi, buyP, w.act, P.tp);
                if (x && x.idx < exitIdx) { sellP = x.price; exitIdx = x.idx; si = x.idx; tpHit = true; }
            }
            let ret;
            if (w.act === 'long') {
                ret = sellP / buyP - 1;
                if (P.feeOn) { const bc = computeTradeCosts(sol.ticker, buyP * N, N, 'BUY'), sc = computeTradeCosts(sol.ticker, sellP * N, N, 'SELL'); ret = (sellP * N - sc.fee - sc.tax) / (buyP * N + bc.fee + (bc.tax || 0)) - 1; }
            } else {
                ret = buyP / sellP - 1;
                if (P.feeOn) { const sc = computeTradeCosts(sol.ticker, buyP * N, N, 'SELL'), bc = computeTradeCosts(sol.ticker, sellP * N, N, 'BUY'); ret = (buyP * N - sc.fee - sc.tax) / (sellP * N + bc.fee + (bc.tax || 0)) - 1; }
            }
            prevExit = exitIdx;
            out.push({ key: chain.k > 1 ? `${key}#${wi + 1}` : key, side, gap: open / prevClose - 1, buyP, sellP, ret, amt: null, exitLate: si < 0, rule: '滾動 TOP 1' + (tpHit ? '·停利' : '') });
        });
        return out;
    }

    async function simRunWalkForward() {
        const $ = (id) => document.getElementById(id);
        const errEl = $('sim-wf-error'), sumEl = $('sim-wf-summary'), btn = $('sim-wf-btn');
        const fail = (m) => { errEl.style.display = 'block'; errEl.innerText = m; sumEl.style.display = 'none'; };
        errEl.style.display = 'none';
        let ticker = ($('sim-ticker').value || '').trim().toUpperCase();
        const pin = $('sim-wf-pin').value, from = $('sim-wf-from').value, to = $('sim-wf-to').value;
        const minTrain = Math.max(3, parseInt($('sim-wf-mintrain').value, 10) || 3);
        if (!ticker) return fail('請先在上方輸入股票代號');
        if (!pin || !from || !to) return fail('請設定「釘選起點」與「回測起日／迄日」');
        const pinMs = Date.parse(pin + 'T00:00:00Z'), fromMs = Date.parse(from + 'T00:00:00Z'), toMs = Date.parse(to + 'T00:00:00Z');
        if (!(fromMs > pinMs)) return fail('回測起日必須晚於釘選起點');
        if (toMs < fromMs) return fail('回測迄日不能早於回測起日');
        const kMeta = simGetKlineMeta('sim', ticker);
        if (Date.now() - pinMs > kMeta.maxDays * 86400e3) {
            return fail(kMeta.useAlpaca
                ? `Alpaca 歷史資料支援自 2016 年起（約 ${kMeta.maxDays} 天內），請將釘選起點設於 2016 年之後`
                : `目前使用 Yahoo 資料源，${kMeta.label} 最多提供最近 ${kMeta.maxDays} 天資料，釘選起點太早；請改用 60分K，或於頁面最下方填寫 Alpaca API Key`);
        }
        const rp = simReadOptParams(kMeta, ticker);
        if (rp.err) return fail(rp.err);
        const idleLabel = btn.innerHTML;
        btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 讀取 ${kMeta.label} 歷史資料中...`;
        try {
            const p1 = Math.floor(pinMs / 1000) - 8 * 86400, p2 = Math.floor(toMs / 1000) + 2 * 86400;
            const cands = /^\d{4,6}[A-Z]?$/.test(ticker) ? [ticker + '.TW', ticker + '.TWO'] : [ticker];
            let r = null;
            for (const c of cands) { try { r = await simFetchIntraday(c, p1, p2, kMeta.interval); } catch (e) { if (kMeta.useAlpaca) throw e; } if (r) { ticker = c; break; } }
            if (!r) throw new Error(`查無此代號的 ${kMeta.label} 資料`);
            const P = { ...rp.P, kMeta, ticker, offMode: !simIsTW(ticker) };
            const off = (r.meta && r.meta.gmtoffset) || 0, q = r.indicators.quote[0] || {};
            const dm = new Map();
            r.timestamp.forEach((t, i) => {
                if (q.open[i] == null || q.close[i] == null) return;
                const d = new Date((t + off) * 1000), key = d.toISOString().slice(0, 10);
                if (!dm.has(key)) dm.set(key, []);
                dm.get(key).push({ m: d.getUTCHours() * 60 + d.getUTCMinutes(), o: q.open[i], c: q.close[i] });
            });
            const keys = [...dm.keys()].sort(), all = [];
            for (let i = 1; i < keys.length; i++) {
                const key = keys[i], ms = Date.parse(key + 'T00:00:00Z');
                if (ms < pinMs || ms > toMs) continue;
                const bars = dm.get(key).sort((a, b) => a.m - b.m), prev = dm.get(keys[i - 1]), prevClose = prev[prev.length - 1].c;
                if (prevClose > 0 && bars.length > 1) all.push({ key, bars, prevClose });
            }
            const testDays = all.filter(d => Date.parse(d.key + 'T00:00:00Z') >= fromMs);
            if (!testDays.length) throw new Error('回測區間內沒有交易日資料');
            const trades = [], log = []; let noSol = 0, tooFew = 0;
            const sigSet = new Set();
            for (let n = 0; n < testDays.length; n++) {
                const td = testDays[n], train = all.filter(d => d.key < td.key);
                btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 滾動回溯 ${n + 1} / ${testDays.length}（${td.key}）`;
                await new Promise(rs => setTimeout(rs, 0));
                if (train.length < minTrain) { tooFew++; log.push({ key: td.key, note: `訓練資料僅 ${train.length} 天，略過` }); continue; }
                const top = simOptCore(train, P)[0];
                if (!top) { noSol++; log.push({ key: td.key, note: `訓練 ${train.length} 天找不到合規解，當天空手` }); continue; }
                const fmtChain = (c) => c.on && c.waves.length ? c.waves.map(w => `${simFormatGridMin(w.buyMin, P.offMode, false)}→${simFormatGridMin(w.sellMin, P.offMode, w.isLate)}`).join('+') : '空手';
                const desc = `漲 ${fmtChain(top.up)}｜跌 ${fmtChain(top.down)}｜判定${top.nDecide}根${top.extraBls.length ? '｜' + top.blLabel : ''}`;
                sigSet.add(desc);
                const day = simEvalSolutionOnDay(top, td, P);
                trades.push(...day);
                log.push({ key: td.key, train: train.length, desc, ret: day.length ? day.reduce((a, t) => a * (1 + t.ret), 1) - 1 : null });
            }
            if (!trades.length) throw new Error('滾動回溯期間沒有產生任何交易（可能全部略過、空手或無合規解）');
            const holdRet = testDays.length ? testDays[testDays.length - 1].bars[testDays[testDays.length - 1].bars.length - 1].c / testDays[0].prevClose - 1 : null;
            if (typeof window.simExportSnap === 'function') window.simExportSnap('gap');
            renderOpenSimulator(`${ticker} [${kMeta.label}] 滾動回溯`, trades, {}, P.feeOn, { hold: P.hold, nShares: 0, nDecide: P.baseNDecide, blSkipped: 0, holdRet });
            const pct = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%';
            const col = (x) => x >= 0 ? 'var(--color-up)' : 'var(--color-down)';
            sumEl.innerHTML = `
                <div>釘選起點 <b style="color:#fff;">${pin}</b>・回測 <b style="color:#fff;">${testDays.length}</b> 個交易日・共 <b style="color:#fff;">${sigSet.size}</b> 種不同的 TOP 1 方案${noSol ? `・無合規解 ${noSol} 天` : ''}${tooFew ? `・訓練不足 ${tooFew} 天` : ''}。完整成交紀錄與績效已顯示於上方模擬結果區。</div>
                <details><summary style="cursor:pointer; color:var(--color-acc);">每日採用的 TOP 1 方案</summary>
                    <div style="max-height:260px; overflow:auto; margin-top:6px; font-family:monospace; font-size:10.5px; line-height:1.6;">
                        ${log.map(l => `<div style="border-top:1px solid rgba(255,255,255,0.05); padding:3px 0;"><b>${l.key.slice(5)}</b> ${l.desc ? `<span style="color:#888;">(訓練${l.train}天)</span> ${escapeHtml(l.desc)} <b style="color:${l.ret === null ? '#888' : col(l.ret)}">${l.ret === null ? '未成交' : pct(l.ret)}</b>` : `<span style="color:#888;">${escapeHtml(l.note)}</span>`}</div>`).join('')}
                    </div>
                </details>`;
            sumEl.style.display = 'flex';
            const res = $('sim-result'); if (res && res.scrollIntoView) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch (e) { fail(e.message || '滾動回溯失敗'); }
        finally { btn.disabled = false; btn.innerHTML = idleLabel; }
    }
    window.simRunWalkForward = simRunWalkForward;
    (function wfPrefill() {
        const d = document.getElementById('sim-wf-panel'); if (!d) return;
        d.addEventListener('toggle', () => {
            if (!d.open) return;
            const sv = document.getElementById('sim-start').value, ev = document.getElementById('sim-end').value;
            const pin = document.getElementById('sim-wf-pin'), fr = document.getElementById('sim-wf-from'), to = document.getElementById('sim-wf-to');
            if (!pin.value && sv) pin.value = sv;
            if (!to.value && ev) to.value = ev;
            if (!fr.value && pin.value && to.value) {
                const a = Date.parse(pin.value + 'T00:00:00Z'), b = Date.parse(to.value + 'T00:00:00Z');
                fr.value = new Date(a + Math.round((b - a) * 0.5 / 86400e3) * 86400e3).toISOString().slice(0, 10);
            }
        });
    })();
