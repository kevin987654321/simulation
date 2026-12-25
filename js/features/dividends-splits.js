// AcornTrade｜股息自動配發、股票分割、帳本分頁切換
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ============================================================
    // 💰 股息自動配發系統
    // 每天自動查詢一次持股股息（Yahoo Finance events=div），
    // 依照歷史帳本回溯除息日當下的實際持股數，
    // 若歷史上有應配發但尚未入帳的股息，會自動補發。
    // ============================================================

    // 回溯計算：截至指定時間點（含）為止，某代號依帳本回放後的持有股數
    function computeSharesHeldAtDate(ticker, atTimestamp) {
        const trades = state.ledger.filter(r => r.ticker === ticker && r.timestamp <= atTimestamp).sort((a, b) => a.timestamp - b.timestamp);
        let shares = 0;
        trades.forEach(r => { if (r.action === 'BUY') shares += r.shares; else if (r.action === 'SELL') shares -= r.shares; });
        return Math.max(0, shares);
    }

    // 帳本異動（補登/撤銷）後，依照新帳本重新核算既有股息紀錄的合理性
    // 若除息當下持股數已改變，等比例調整入帳金額；若已無持股，移除該筆股息
    function reconcileDividendsAfterLedgerChange() {
        if (!state.dividends || !state.dividends.length) return;
        state.dividends = state.dividends.map(d => {
            const correctShares = computeSharesHeldAtDate(d.ticker, d.date);
            if (correctShares === d.shares) return d;
            if (correctShares <= 0) return null;
            const ratio = correctShares / d.shares;
            return Object.assign({}, d, { shares: correctShares, amountTWD: d.amountTWD * ratio });
        }).filter(Boolean);
    }

    function getDividendsTotalTWD() {
        if (!state.dividends || !state.dividends.length) return 0;
        const curBase = getBaseCurrency();
        return state.dividends.reduce((sum, d) => sum + convertAmount(d.amountTWD || 0, d.baseCurrency || 'TWD', curBase), 0);
    }

    // 是否已跨過一天未查詢過股息（達成「每天自動查詢一次」）
    function checkDividendsIfDue() {
        const last = state.lastDividendCheck || 0;
        const lastDay = new Date(last).toDateString();
        const today = new Date().toDateString();
        if (lastDay !== today) checkDividends(false);
    }

    async function checkDividends(manual) {
        const btns = [document.getElementById('manual-dividend-check-btn'), document.getElementById('ledger-dividend-check-btn')].filter(Boolean);
        const originalHtml = btns.map(b => b.innerHTML);
        if (manual) btns.forEach(b => { b.disabled = true; b.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 查詢中...`; });

        try {
            const curBase = getBaseCurrency();
            const heldTickers = Object.keys(state.holdings).filter(t => state.holdings[t] && state.holdings[t].shares > 0);
            const tickers = heldTickers;
            state.dividends = state.dividends || [];
            const paidKeys = new Set(state.dividends.map(d => d.key));
            let totalNewTWD = 0, newCount = 0;

            for (const ticker of tickers) {
                try {
                    const nowSec = Math.floor(Date.now() / 1000);
                    const period1 = nowSec - 5 * 365 * 86400; // 回溯 5 年，涵蓋歷史股息入帳所需範圍
                    const period2 = nowSec;
                    const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?period1=${period1}&period2=${period2}&interval=1d&events=div`)}`;
                    const res = await fetch(proxyUrl, { cache: "no-store" });
                    if (!res.ok) continue;
                    const json = await res.json();
                    const result = json && json.chart && json.chart.result && json.chart.result[0];
                    const divEvents = result && result.events && result.events.dividends;
                    if (!divEvents) continue;

                    const rate = getCurrencyMultiplier(ticker);
                    for (const key in divEvents) {
                        const ev = divEvents[key];
                        const exTimestamp = ev.date * 1000;
                        if (exTimestamp > Date.now()) continue;
                        const exDateStr = new Date(exTimestamp).toISOString().slice(0, 10);
                        const dividendKey = `${ticker}_${exDateStr}`;
                        if (paidKeys.has(dividendKey)) continue;

                        const sharesHeldAtExDate = computeSharesHeldAtDate(ticker, exTimestamp);
                        if (sharesHeldAtExDate <= 0) continue;

                        const perShare = ev.amount;
                        const amountTWD = perShare * sharesHeldAtExDate * rate;

                        state.dividends.unshift({ key: dividendKey, date: exTimestamp, ticker: ticker, perShare: perShare, shares: sharesHeldAtExDate, amountTWD: amountTWD, baseCurrency: curBase, receivedAt: Date.now() });
                        paidKeys.add(dividendKey);

                        // 💰 股息再投資 (DRIP)：若開啟，依目前快取報價自動買回整股，湊不滿 1 股的餘額仍存為現金；無可用報價時比照一般情況存入現金
                        let reinvested = false;
                        if (state.dripEnabled) {
                            const curPrice = globalPriceCache[ticker];
                            if (curPrice && curPrice > 0) {
                                const twdPricePerShare = curPrice * rate;
                                const buyShares = Math.floor(amountTWD / twdPricePerShare);
                                if (buyShares > 0) {
                                    const spend = buyShares * twdPricePerShare, leftover = amountTWD - spend;
                                    if (!state.holdings[ticker]) state.holdings[ticker] = { shares: 0, avgPrice: 0 };
                                    const h = state.holdings[ticker];
                                    h.avgPrice = ((h.shares * h.avgPrice) + spend) / (h.shares + buyShares);
                                    h.shares += buyShares;
                                    state.cash += leftover;
                                    state.ledger.unshift({ time: getFullFormattedTimeFromDate(Date.now()), timestamp: Date.now(), action: "BUY", ticker: ticker, price: curPrice, shares: buyShares, fee: 0, total: spend, realizedPnL: null, rate: rate, baseCurrency: curBase, isDrip: true });
                                    reinvested = true;
                                }
                            }
                        }
                        if (!reinvested) state.cash += amountTWD;

                        totalNewTWD += amountTWD;
                        newCount++;
                    }
                } catch (e) { console.error(`股息查詢失敗: ${ticker}`, e); }
            }

            state.dividends.sort((a, b) => b.date - a.date);
            state.lastDividendCheck = Date.now();
            state.lastModified = Date.now();
            saveData();
            renderDividendsTable();
            updateLastDividendCheckLabel();

            if (newCount > 0) {
                triggerDynamicFeedback(`已入帳 ${newCount} 筆股息，共 ${curBase} $${Math.floor(totalNewTWD).toLocaleString()}`, 'buy', null, null);
            } else if (manual) {
                triggerDynamicFeedback("查詢完成，目前無新股息入帳", 'gray', null, null);
            }
        } finally {
            if (manual) btns.forEach((b, i) => { b.disabled = false; b.innerHTML = originalHtml[i]; });
        }
    }

    function updateLastDividendCheckLabel() {
        const el = document.getElementById('last-dividend-check-label');
        if (!el) return;
        if (!state.lastDividendCheck) { el.innerText = '尚未查詢過'; return; }
        el.innerText = `上次查詢：${getFullFormattedTimeFromDate(state.lastDividendCheck)}`;
    }

    function renderDividendsTable() {
        const body = document.getElementById('dividends-table-body');
        const totalLabel = document.getElementById('dividend-total-label');
        if (!body) return;
        const divs = state.dividends || [];
        const curBase = getBaseCurrency();

        body.innerHTML = divs.length ? divs.map(d => {
            const dispAmt = convertAmount(d.amountTWD || 0, d.baseCurrency || 'TWD', curBase);
            return `<tr>
                <td>${new Date(d.date).toLocaleDateString()}</td>
                <td style="font-weight:bold; color:var(--color-acc)">${d.ticker}</td>
                <td>$${d.perShare.toFixed(4)}</td>
                <td>${d.shares}</td>
                <td style="font-weight:bold; color:var(--color-buy);">+$${Math.floor(dispAmt).toLocaleString()}</td>
            </tr>`;
        }).join("") : `<tr><td colspan="5" style="text-align:center; color:#555; padding:40px;">尚無股息入帳紀錄</td></tr>`;
    }

    // ============================================================
    // ✂️ 股票分割（拆股 / 合股）自動偵測系統
    // 比照股息自動配發的作法：每天自動查詢一次持股的分割事件（Yahoo Finance events=split），
    // 偵測到歷史上尚未套用過的分割時，自動將該檔位「分割生效日（含）以前」的所有歷史帳本交易
    // 回溯調整：股數 × 分割比例、成交均價 ÷ 分割比例；手續費/交割金額/已實現損益等金額類欄位
    // 維持不變（分割本身不影響實際現金流動，只是股數與每股價格的重新切分），
    // 再依調整後的新帳本重新結算目前庫存與均價，避免長期記帳因分割未反映而造成股數/市值誤差。
    // ============================================================

    function checkSplitsIfDue() {
        const last = state.lastSplitCheck || 0;
        const lastDay = new Date(last).toDateString();
        const today = new Date().toDateString();
        if (lastDay !== today) checkSplits(false);
    }

    async function checkSplits(manual) {
        const btns = [document.getElementById('manual-split-check-btn'), document.getElementById('ledger-split-check-btn')].filter(Boolean);
        const originalHtml = btns.map(b => b.innerHTML);
        if (manual) btns.forEach(b => { b.disabled = true; b.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> 查詢中...`; });

        try {
            // 僅查詢目前持有中的標的：已全數賣出的檔位不會再影響目前庫存與現金，範圍與股息查詢一致
            const tickers = Object.keys(state.holdings).filter(t => state.holdings[t] && state.holdings[t].shares > 0);
            state.splits = state.splits || [];
            const appliedKeys = new Set(state.splits.map(s => s.key));
            let newCount = 0, ledgerChanged = false, appliedTickers = [];

            for (const ticker of tickers) {
                try {
                    const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=10y&interval=1d&events=split`)}`;
                    const res = await fetch(proxyUrl, { cache: "no-store" });
                    if (!res.ok) continue;
                    const json = await res.json();
                    const result = json && json.chart && json.chart.result && json.chart.result[0];
                    const splitEvents = result && result.events && result.events.splits;
                    if (!splitEvents) continue;

                    // 依生效日由舊到新排序，確保同一檔位若有多次分割時，回溯調整順序正確
                    const events = Object.values(splitEvents).sort((a, b) => a.date - b.date);

                    for (const ev of events) {
                        const exTimestamp = ev.date * 1000;
                        if (exTimestamp > Date.now()) continue;
                        const exDateStr = new Date(exTimestamp).toISOString().slice(0, 10);
                        const splitKey = `${ticker}_${exDateStr}`;
                        if (appliedKeys.has(splitKey)) continue;

                        const numerator = ev.numerator, denominator = ev.denominator;
                        if (!numerator || !denominator) continue;
                        const ratio = numerator / denominator;
                        if (!isFinite(ratio) || ratio <= 0 || ratio === 1) continue;

                        let affectedCount = 0;
                        state.ledger.forEach(r => {
                            if (r.ticker === ticker && r.timestamp <= exTimestamp) {
                                r.shares = r.shares * ratio;
                                r.price = r.price / ratio;
                                affectedCount++;
                            }
                        });
                        if (affectedCount === 0) continue; // 生效日以前並無此檔位的任何交易紀錄，略過

                        state.splits.unshift({ key: splitKey, date: exTimestamp, ticker: ticker, numerator: numerator, denominator: denominator, ratio: ratio, affectedTrades: affectedCount, appliedAt: Date.now() });
                        appliedKeys.add(splitKey);
                        newCount++;
                        ledgerChanged = true;
                        if (!appliedTickers.includes(ticker)) appliedTickers.push(ticker);
                    }
                } catch (e) { console.error(`股票分割查詢失敗: ${ticker}`, e); }
            }

            if (ledgerChanged) {
                // 帳本已被回溯調整，依新帳本重新結算庫存與現金（邏輯與補登/撤銷交易一致）
                state.ledger.sort((a, b) => b.timestamp - a.timestamp);
                const result = recalculateState(state.ledger);
                const applied = applyDividendsToRecalcResult(result);
                state.cash = applied.cash;
                state.wallet = applied.wallet;
                state.holdings = result.holdings;

                // 🪙 碎股容錯：分割比例非整數（如 3:2）或合股（如 1:10）可能讓持股數出現小數點零股。
                // 系統本身可完整支援小數股數運算（庫存、市值、損益皆以浮點數計算，不會出錯），
                // 但為貼近實務上「零股無法在整股盤面直接下單」的限制，這裡針對本次分割新增的零股尾數，
                // 主動詢問使用者是否要以目前市價自動折算為現金，折算後會於帳本留下一筆可追溯的紀錄。
                const curBase = getBaseCurrency();
                appliedTickers.forEach(ticker => {
                    const h = state.holdings[ticker];
                    if (!h || h.shares <= 0) return;
                    const wholeShares = Math.floor(h.shares + 1e-6);
                    const fracShares = h.shares - wholeShares;
                    if (fracShares < 1e-4) return; // 幾乎整數，視為無零股
                    const settlePrice = globalPriceCache[ticker] || h.avgPrice;
                    const rate = getCurrencyMultiplier(ticker);
                    const settleValueTWD = fracShares * settlePrice * rate;
                    const doSettle = confirm(`⚠️ ${ticker} 因股票分割／合股產生零股尾數：${formatShares(fracShares)} 股。\n\n是否要以目前市價 $${settlePrice.toFixed(2)} 自動折算為現金（約 ${curBase} $${Math.floor(settleValueTWD).toLocaleString()}）？\n\n選擇「取消」則保留小數股數（系統仍可正確計算市值與損益）。`);
                    if (!doSettle) return;
                    const timestamp = Date.now(), tradeTime = getFullFormattedTimeFromDate(timestamp);
                    const costBasisTWD = fracShares * h.avgPrice * rate, realizedPnL = settleValueTWD - costBasisTWD;
                    state.cash += settleValueTWD;
                    h.shares = wholeShares;
                    if (h.shares === 0) delete state.holdings[ticker];
                    state.ledger.unshift({ time: tradeTime, timestamp: timestamp, action: "SELL", ticker: ticker, price: settlePrice, shares: fracShares, fee: 0, total: settleValueTWD, realizedPnL: realizedPnL, rate: rate, baseCurrency: curBase, orderType: 'ODDLOT' });
                });

                rebuildNavHistoryFromLedger();
            }

            state.splits.sort((a, b) => b.date - a.date);
            state.lastSplitCheck = Date.now();
            state.lastModified = Date.now();
            saveData();
            renderSplitsTable();
            updateLastSplitCheckLabel();

            if (newCount > 0) {
                triggerDynamicFeedback(`偵測到 ${newCount} 筆股票分割（${appliedTickers.join('、')}），已自動調整歷史股數與均價`, 'buy', null, null);
                updateAllViews(false);
            } else if (manual) {
                triggerDynamicFeedback("查詢完成，目前無新股票分割", 'gray', null, null);
            }
        } finally {
            if (manual) btns.forEach((b, i) => { b.disabled = false; b.innerHTML = originalHtml[i]; });
        }
    }

    function updateLastSplitCheckLabel() {
        const el = document.getElementById('last-split-check-label');
        if (!el) return;
        if (!state.lastSplitCheck) { el.innerText = '尚未查詢過'; return; }
        el.innerText = `上次查詢：${getFullFormattedTimeFromDate(state.lastSplitCheck)}`;
    }

    function renderSplitsTable() {
        const body = document.getElementById('splits-table-body');
        if (!body) return;
        const splits = state.splits || [];
        body.innerHTML = splits.length ? splits.map(s => {
            const ratioText = s.numerator >= s.denominator
                ? `${(s.numerator / s.denominator).toFixed(s.numerator % s.denominator === 0 ? 0 : 2)} : 1（拆股）`
                : `1 : ${(s.denominator / s.numerator).toFixed(s.denominator % s.numerator === 0 ? 0 : 2)}（合股）`;
            return `<tr>
                <td>${new Date(s.date).toLocaleDateString()}</td>
                <td style="font-weight:bold; color:var(--color-acc)">${s.ticker}</td>
                <td>${ratioText}</td>
                <td>${s.affectedTrades} 筆</td>
            </tr>`;
        }).join("") : `<tr><td colspan="4" style="text-align:center; color:#555; padding:40px;">尚無股票分割紀錄</td></tr>`;
    }

    // --- 📒 歷史帳本 / 股息紀錄 / 股票分割紀錄 面板切換鍵 ---
    function switchLedgerTab(tab) {
        document.getElementById('ledger-tab-btn-ledger').classList.toggle('active', tab === 'ledger');
        document.getElementById('ledger-tab-btn-dividends').classList.toggle('active', tab === 'dividends');
        document.getElementById('ledger-tab-btn-splits').classList.toggle('active', tab === 'splits');
        document.getElementById('ledger-tab-view-ledger').style.display = tab === 'ledger' ? '' : 'none';
        document.getElementById('ledger-tab-view-dividends').style.display = tab === 'dividends' ? '' : 'none';
        document.getElementById('ledger-tab-view-splits').style.display = tab === 'splits' ? '' : 'none';
        document.getElementById('ledger-tab-icon').className = tab === 'ledger' ? 'fa-solid fa-list-ul' : (tab === 'dividends' ? 'fa-solid fa-sack-dollar' : 'fa-solid fa-code-compare');
        document.getElementById('ledger-tab-icon').style.color = tab === 'ledger' ? '' : 'var(--color-acc)';
        document.getElementById('ledger-tab-title').innerText = tab === 'ledger' ? '歷史帳本與撤銷管理' : (tab === 'dividends' ? '股息發放紀錄' : '股票分割紀錄');
        document.getElementById('ledger-jump-date-wrap').style.display = tab === 'ledger' ? '' : 'none';
        document.getElementById('ledger-dividend-check-btn').style.display = tab === 'dividends' ? '' : 'none';
        document.getElementById('ledger-split-check-btn').style.display = tab === 'splits' ? '' : 'none';
        if (tab === 'dividends') renderDividendsTable();
        if (tab === 'splits') renderSplitsTable();
    }
