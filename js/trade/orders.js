// AcornTrade｜下單核心、限價單、條件單、離線觸發
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ============================================================
    // ⏰ 模擬限價單自動下單（Simulated Limit Orders）
    // 交易核心邏輯抽出為 executeTradeCore()，供「市價單」(executeTrade)
    // 與「限價單自動成交」(checkLimitOrders) 共用同一套持股/現金/貨幣庫存/分類帳邏輯，
    // 避免邏輯分裂導致兩種下單方式算出不一致的結果。
    // ============================================================
    function executeTradeCore(ticker, mode, s, price, opts) {
        opts = opts || {};
        const baseCur = getBaseCurrency();
        const rate = getCurrencyMultiplier(ticker), origSubtotal = s * price;
        const _tc = computeTradeCosts(ticker, origSubtotal, s, mode);
        const origFee = _tc.fee;
        const origTax = _tc.tax;
        const twdTotalSpend = (origSubtotal + origFee) * rate, twdTotalGet = (origSubtotal - origFee - origTax) * rate, twdFee = origFee * rate, twdTax = origTax * rate;
        // 🎮 演練期間：帳本時間戳記用「模擬時間」而非真實現在，讓交易紀錄跟走勢圖的時間軸對得起來
        const timestamp = (drillActive && drillMeta && drillMeta.simTime) ? drillMeta.simTime.getTime() : Date.now();
        const tradeTime = getFullFormattedTimeFromDate(timestamp);

        if (mode === 'BUY') {
            const curr = getCurrencyForTicker(ticker), nativeCost = origSubtotal + origFee;
            let walletSpendNative = 0, cashSpendBase = 0;
            if (curr === baseCur) {
                if (nativeCost > getAvailableCurrencyBalance(baseCur) + 1e-6) return { success: false, reason: 'cash' };
                cashSpendBase = nativeCost; state.cash -= cashSpendBase;
            } else {
                const walletAvail = getAvailableCurrencyBalance(curr);
                const buyingPowerNative = walletAvail + (getAvailableCurrencyBalance(baseCur) / rate);
                if (nativeCost > buyingPowerNative + 1e-6) return { success: false, reason: 'cash' };
                walletSpendNative = Math.min(walletAvail, nativeCost);
                const shortfallNative = nativeCost - walletSpendNative;
                if (shortfallNative > 0) { cashSpendBase = shortfallNative * rate; state.cash -= cashSpendBase; }
                adjustCurrencyBalance(curr, -walletSpendNative);
            }
            if(!state.holdings[ticker]) state.holdings[ticker] = { shares: 0, avgPrice: 0 };
            const h = state.holdings[ticker], origTotalSpend = origSubtotal + origFee;
            h.avgPrice = ((h.shares * h.avgPrice) + origTotalSpend) / (h.shares + s); h.shares += s;
            state.ledger.unshift({ time: tradeTime, timestamp: timestamp, action: "BUY", ticker: ticker, price: price, shares: s, fee: twdFee, total: twdTotalSpend, realizedPnL: null, rate: rate, baseCurrency: baseCur, origTotalSpend: origTotalSpend, walletCurrency: curr !== baseCur ? curr : undefined, walletSpendNative: curr !== baseCur ? walletSpendNative : undefined, cashSpendBase: curr !== baseCur ? cashSpendBase : undefined, cashSpendTWD: curr !== baseCur ? cashSpendBase : undefined, orderType: opts.orderType, settleAt: computeSettleAt(ticker, timestamp) });
            return { success: true, curr, baseCur, walletSpendNative, twdTotalSpend };
        } else {
            const h = state.holdings[ticker]; if(!h || h.shares < s) return { success: false, reason: 'shares' };
            const curr = getCurrencyForTicker(ticker), netNative = origSubtotal - origFee - origTax;
            if (curr === baseCur) { state.cash += twdTotalGet; } else { adjustCurrencyBalance(curr, netNative); }
            const costBasisTWD = s * h.avgPrice * rate, realizedPnL = twdTotalGet - costBasisTWD;
            h.shares -= s; if(h.shares === 0) delete state.holdings[ticker];
            state.ledger.unshift({ time: tradeTime, timestamp: timestamp, action: "SELL", ticker: ticker, price: price, shares: s, fee: twdFee + twdTax, total: twdTotalGet, realizedPnL: realizedPnL, rate: rate, baseCurrency: baseCur, walletCurrency: curr !== baseCur ? curr : undefined, walletCreditNative: curr !== baseCur ? netNative : undefined, orderType: opts.orderType, settleAt: computeSettleAt(ticker, timestamp) });
            return { success: true, curr, baseCur, netNative, twdTotalGet };
        }
    }

    let isLimitOrderMode = false;

    function toggleLimitOrderMode() {
        isLimitOrderMode = !isLimitOrderMode;
        const btn = document.getElementById('limit-order-toggle-btn');
        const priceDisplay = document.getElementById('trade-price-display');
        const limitInput = document.getElementById('limit-price-input');
        btn.classList.toggle('active', isLimitOrderMode);
        btn.title = isLimitOrderMode ? '切換回市價下單' : '模擬限價單';

        if (isLimitOrderMode) {
            priceDisplay.style.display = 'none';
            limitInput.style.display = 'inline-block';
            // 預設帶入目前現價，使用者可再自行修改
            if (currentRealPrice !== null) limitInput.value = currentRealPrice.toFixed(2);
            limitInput.focus(); limitInput.select();
        } else {
            priceDisplay.style.display = 'block';
            limitInput.style.display = 'none';
        }
        updateExecBtnLabel();
        recalculateOrder();
    }

    // ⌨️🖱️ 限價輸入框的上下鍵／滑鼠滾輪調整已統一改為註冊在 NUM_ADJUST_CONFIG（與 App 其他數字輸入框共用同一套邏輯，見下方 script）

    function onLimitPriceInput() { recalculateOrder(); }

    function getEffectivePrice() {
        if (isLimitOrderMode) {
            const lp = parseFloat(document.getElementById('limit-price-input').value);
            if (!isNaN(lp) && lp > 0) return lp;
        }
        return currentRealPrice;
    }

    function updateExecBtnLabel() {
        const execBtn = document.getElementById('exec-trade-btn');
        if (!execBtn) return;
        if (isLimitOrderMode) {
            execBtn.innerText = tradeMode === 'BUY' ? '送出限價買單' : '送出限價賣單';
        } else {
            execBtn.innerText = tradeMode === 'BUY' ? '確認買進 BUY' : '確認賣出 SELL';
        }
    }

    function executeTrade() {
        // 🔒 防止按鈕連點：一進入函式立刻鎖住按鈕，所有出口（成功或提前 return）都會呼叫 validateSharesInput() 依實際狀態恢復
        document.getElementById("exec-trade-btn").disabled = true;

        if (isPriceLoading || currentRealPrice === null) { alert("報價連線中，請稍候！"); validateSharesInput(); return; }

        // ⏰ 限價模式：不立即成交，改為送出待成交限價單
        if (isLimitOrderMode) { placeLimitOrder(); return; }

        // 🛡️ 幣別未知風險攔截：代碼後綴不在系統已知的市場清單中，代表計價幣別是用美金 Fallback「猜測」出來的，
        // 若該代碼實際上是其他幣別計價（如 CAD/AUD/EUR/INR），直接執行會用錯誤匯率算出離譜的 NAV。
        // 交易前強制跳出警告並要求使用者明確確認，避免帳戶淨值被靜默污染。
        const baseCur = getBaseCurrency();
        if (isCurrencySuffixUnrecognized(currentTicker)) {
            const usdToBase = getFxRate('USD', baseCur).toFixed(4);
            const proceed = confirm(`⚠️ 無法辨識「${currentTicker}」的交易所後綴，系統暫時無法判斷正確計價幣別，將暫以美元兌 ${baseCur} 匯率（約 ${usdToBase}）換算。\n\n若此代碼實際上並非美元計價，換算出的金額將會嚴重錯誤！\n\n請確認代碼是否輸入正確，或聯絡開發者新增此市場支援。\n\n仍要以美元匯率繼續執行此筆交易嗎？`);
            if (!proceed) { validateSharesInput(); return; }
        }
        let s = parseFloat(sharesInput.value); if(!s || s <= 0) { validateSharesInput(); return; }

        const result = executeTradeCore(currentTicker, tradeMode, s, currentRealPrice, {});
        if (!result.success) {
            alert(result.reason === 'cash' ? (getCurrencyForTicker(currentTicker) === baseCur ? "現有現金不足！" : `「${getCurrencyForTicker(currentTicker)}」貨幣庫存與現有 ${baseCur} 現金合計不足！`) : "持股數量不足！");
            validateSharesInput(); return;
        }

        if (tradeMode === 'BUY') {
            const walletNote = (result.curr !== result.baseCur && result.walletSpendNative > 0) ? `（含使用貨幣庫存 ${result.curr} ${result.walletSpendNative.toLocaleString(undefined,{maximumFractionDigits:2})}）` : '';
            triggerDynamicFeedback(`成功買進 ${s} 股 ${currentTicker}${walletNote}`, 'buy', document.getElementById('exec-trade-btn'), `+${s} Shares`);
        } else {
            const walletNote = result.curr !== result.baseCur ? `（已存入貨幣庫存 ${result.curr} ${result.netNative.toLocaleString(undefined,{maximumFractionDigits:2})}）` : '';
            triggerDynamicFeedback(`成功賣出 ${s} 股 ${currentTicker}${walletNote}`, 'sell', document.getElementById('exec-trade-btn'), `+$${Math.floor(result.twdTotalGet).toLocaleString()}`);
        }

        rebuildNavHistoryFromLedger(); 
        state.lastModified = Date.now();
        saveData(); 
        validateSharesInput();
    }

    // 送出模擬限價單：不立即扣款/扣股，僅記錄委託，待背景報價輪詢偵測到價格觸價時自動成交（見 checkLimitOrders）
    async function placeLimitOrder() {
        if (isCurrencySuffixUnrecognized(currentTicker)) {
            const baseCur = getBaseCurrency();
            const usdToBase = getFxRate('USD', baseCur).toFixed(4);
            const proceed = confirm(`⚠️ 無法辨識「${currentTicker}」的交易所後綴，系統暫時無法判斷正確計價幣別，將暫以美元兌 ${baseCur} 匯率（約 ${usdToBase}）換算。\n\n若此代碼實際上並非美元計價，換算出的金額將會嚴重錯誤！\n\n仍要以美元匯率繼續送出此筆限價單嗎？`);
            if (!proceed) { validateSharesInput(); return; }
        }
        let s = parseFloat(sharesInput.value); if(!s || s <= 0) { validateSharesInput(); return; }
        const lp = parseFloat(document.getElementById('limit-price-input').value);
        if (isNaN(lp) || lp <= 0) { alert("請輸入有效的限價金額！"); validateSharesInput(); return; }

        // ⏳ 送出前要求選擇有效期限：預設無限期 (GTC)，亦可手動指定到期日期
        const choice = await openLimitExpiryChoice();
        if (choice.cancelled) { validateSharesInput(); return; }

        state.limitOrders.push({
            id: 'LMT' + Date.now() + Math.floor(Math.random() * 1000),
            ticker: currentTicker,
            mode: tradeMode,
            shares: s,
            limitPrice: Math.round(lp * 100) / 100,
            createdAt: Date.now(),
            expiry: choice.expiry // null = 無限期
        });
        state.lastModified = Date.now();
        saveData();
        renderPendingLimitOrders();
        const expiryNote = choice.expiry ? `，有效至 ${new Date(choice.expiry).toLocaleDateString('zh-TW')}` : '（無限期）';
        triggerDynamicFeedback(`已送出限價${tradeMode === 'BUY' ? '買' : '賣'}單：${currentTicker} @ $${lp.toFixed(2)} × ${s} 股${expiryNote}`, tradeMode === 'BUY' ? 'buy' : 'sell', document.getElementById('exec-trade-btn'), null);
        validateSharesInput();
    }

    function cancelLimitOrder(id) {
        const idx = state.limitOrders.findIndex(o => o.id === id);
        if (idx === -1) return;
        if (!confirm('確定要取消這筆限價單嗎？')) return;
        state.limitOrders.splice(idx, 1);
        state.lastModified = Date.now();
        saveData();
        renderPendingLimitOrders();
    }
    window.cancelLimitOrder = cancelLimitOrder;

    function renderPendingLimitOrders() {
        const box = document.getElementById('pending-limit-orders-box');
        const list = document.getElementById('pending-limit-orders-list');
        if (!box || !list) return;
        const orders = state.limitOrders || [];
        const condOrders = state.conditionalOrders || [];
        if (!orders.length && !condOrders.length) { box.style.display = 'none'; list.innerHTML = ''; return; }
        box.style.display = 'block';
        const limitHtml = orders.slice().reverse().map(o => `
            <div class="limit-order-item">
                <div style="display:flex; flex-direction:column; gap:2px;">
                    <span style="font-weight:bold; font-size:12px;"><span style="color:${o.mode === 'BUY' ? 'var(--color-buy)' : 'var(--color-sell)'};">${o.mode === 'BUY' ? '買' : '賣'}</span> ${o.ticker} <span style="font-size:9px; color:var(--color-acc); border:1px solid var(--color-acc); border-radius:3px; padding:0 3px;">限</span></span>
                    <span style="font-size:11px; color:#888; font-family:monospace;">@ $${o.limitPrice.toFixed(2)} × ${formatShares(o.shares)} 股 · ${o.expiry ? `效期至 ${new Date(o.expiry).toLocaleDateString('zh-TW')}` : '無限期'}</span>
                </div>
                <button onclick="cancelLimitOrder('${o.id}')" title="取消限價單" style="background:rgba(255,69,96,0.15); color:var(--color-sell); border:1px solid rgba(255,69,96,0.3); padding:4px 8px; border-radius:4px; cursor:pointer; font-size:11px;"><i class="fa-solid fa-xmark"></i></button>
            </div>
        `).join('');
        const condHtml = condOrders.slice().reverse().map(o => `
            <div class="limit-order-item">
                <div style="display:flex; flex-direction:column; gap:2px;">
                    <span style="font-weight:bold; font-size:12px;"><span style="color:var(--color-warn);">${o.mode === 'SL' ? '停損' : '停利'}</span> ${o.ticker} <span style="font-size:9px; color:var(--color-warn); border:1px solid var(--color-warn); border-radius:3px; padding:0 3px;">條件</span></span>
                    <span style="font-size:11px; color:#888; font-family:monospace;">觸發價 $${o.triggerPrice.toFixed(2)} × ${formatShares(o.shares)} 股</span>
                </div>
                <div style="display:flex; gap:6px; flex-shrink:0;">
                    <button onclick="openSltpEditModal('${o.id}')" title="修改條件單" style="background:rgba(254,176,25,0.15); color:var(--color-warn); border:1px solid rgba(254,176,25,0.3); padding:4px 8px; border-radius:4px; cursor:pointer; font-size:11px;"><i class="fa-solid fa-pen"></i></button>
                    <button onclick="cancelConditionalOrder('${o.id}')" title="取消條件單" style="background:rgba(255,69,96,0.15); color:var(--color-sell); border:1px solid rgba(255,69,96,0.3); padding:4px 8px; border-radius:4px; cursor:pointer; font-size:11px;"><i class="fa-solid fa-xmark"></i></button>
                </div>
            </div>
        `).join('');
        list.innerHTML = limitHtml + condHtml;
    }


    // 每輪報價刷新後檢查所有待成交限價單：BUY 於現價 ≤ 限價時成交，SELL 於現價 ≥ 限價時成交，成交價採用委託時設定的限價
    // 同時也會檢查委託是否已超過使用者設定的有效期限（無限期則永遠不會過期），過期則自動取消不成交。
    function checkLimitOrders() {
        checkConditionalOrders();
        if (!state.limitOrders || !state.limitOrders.length) return;
        let changed = false;
        for (const order of state.limitOrders.slice()) {
            // ⏳ 有效期限檢查：已設定到期日且已超過，直接取消，不再等待觸價
            if (order.expiry && Date.now() > order.expiry) {
                const idx = state.limitOrders.findIndex(o => o.id === order.id);
                if (idx !== -1) state.limitOrders.splice(idx, 1);
                changed = true;
                triggerDynamicFeedback(`限價單已到期自動取消：${order.ticker} @ $${order.limitPrice.toFixed(2)}`, 'gray', null, null);
                continue;
            }
            const price = globalPriceCache[order.ticker] !== undefined ? globalPriceCache[order.ticker] : (order.ticker === currentTicker ? currentRealPrice : null);
            if (price === null || price === undefined) continue;
            const triggered = order.mode === 'BUY' ? price <= order.limitPrice : price >= order.limitPrice;
            if (!triggered) continue;

            const result = executeTradeCore(order.ticker, order.mode, order.shares, order.limitPrice, { orderType: 'LIMIT' });
            const idx = state.limitOrders.findIndex(o => o.id === order.id);
            if (idx !== -1) state.limitOrders.splice(idx, 1);
            changed = true;

            if (result.success) {
                triggerDynamicFeedback(`限價單自動成交：${order.mode === 'BUY' ? '買進' : '賣出'} ${order.ticker} @ $${order.limitPrice.toFixed(2)} × ${order.shares} 股`, order.mode === 'BUY' ? 'buy' : 'sell', null, null);
            } else {
                triggerDynamicFeedback(`限價單已取消：${order.ticker} 觸價時${result.reason === 'cash' ? '資金' : '持股'}不足`, 'gray', null, null);
            }
        }
        if (changed) {
            rebuildNavHistoryFromLedger();
            state.lastModified = Date.now();
            saveData();
            renderPendingLimitOrders();
        }
    }

    // 🎯 每輪報價刷新後檢查所有待成交的自動條件單（觸價停損 / 停利 SL/TP）：
    // SL（停損）於現價 ≤ 觸發價時賣出；TP（停利）於現價 ≥ 觸發價時賣出。成交價採用觸發當下的市價（非委託時的觸發價），
    // 更貼近真實停損/停利單「觸價後以市價出場」的行為，與限價單「以掛單價成交」不同。
    function checkConditionalOrders() {
        if (!state.conditionalOrders || !state.conditionalOrders.length) return;
        let changed = false;
        for (const order of state.conditionalOrders.slice()) {
            const price = globalPriceCache[order.ticker] !== undefined ? globalPriceCache[order.ticker] : (order.ticker === currentTicker ? currentRealPrice : null);
            if (price === null || price === undefined) continue;
            const triggered = order.mode === 'SL' ? price <= order.triggerPrice : price >= order.triggerPrice;
            if (!triggered) continue;

            const availShares = (state.holdings[order.ticker] && state.holdings[order.ticker].shares) || 0;
            const sellShares = Math.min(order.shares, availShares);
            const idx = state.conditionalOrders.findIndex(o => o.id === order.id);
            if (idx !== -1) state.conditionalOrders.splice(idx, 1);
            changed = true;

            if (sellShares <= 0) {
                triggerDynamicFeedback(`條件單已取消：${order.ticker} 觸價時已無持股`, 'gray', null, null);
                continue;
            }
            const result = executeTradeCore(order.ticker, 'SELL', sellShares, price, { orderType: 'SLTP' });
            if (result.success) {
                triggerDynamicFeedback(`${order.mode === 'SL' ? '停損' : '停利'}單自動成交：賣出 ${order.ticker} @ $${price.toFixed(2)} × ${formatShares(sellShares)} 股`, 'sell', null, null);
            } else {
                triggerDynamicFeedback(`條件單觸價成交失敗：${order.ticker}`, 'gray', null, null);
            }
        }
        if (changed) {
            rebuildNavHistoryFromLedger();
            state.lastModified = Date.now();
            saveData();
            renderPendingLimitOrders();
        }
    }

    // 建立自動條件單（停損／停利），從歷史帳本列的「操作」展開選單中的表單送出
    function createConditionalOrder(ticker, mode, triggerPrice, shares) {
        state.conditionalOrders = state.conditionalOrders || [];
        state.conditionalOrders.push({
            id: 'SLTP' + Date.now() + Math.floor(Math.random() * 1000),
            ticker: ticker,
            mode: mode, // 'SL' | 'TP'
            triggerPrice: triggerPrice,
            shares: shares,
            createdAt: Date.now()
        });
        state.lastModified = Date.now();
        saveData();
        renderPendingLimitOrders();
        triggerDynamicFeedback(`已設定${mode === 'SL' ? '停損' : '停利'}單：${ticker} 觸發價 $${triggerPrice.toFixed(2)} × ${formatShares(shares)} 股`, 'sell', null, null);
    }

    function cancelConditionalOrder(id) {
        const idx = (state.conditionalOrders || []).findIndex(o => o.id === id);
        if (idx === -1) return;
        if (!confirm('確定要取消這筆自動條件單嗎？')) return;
        state.conditionalOrders.splice(idx, 1);
        state.lastModified = Date.now();
        saveData();
        renderPendingLimitOrders();
    }
    window.cancelConditionalOrder = cancelConditionalOrder;

    // ============================================================
    // 🌙 啟動時檢查「離線期間」是否曾經觸發過限價單
    // checkLimitOrders() 平常只比對「當下這一刻」的最新報價，如果使用者關閉分頁一段時間再打開，
    // 期間股價可能曾經瞬間觸及限價又彈回去，此時只看「回來當下」的報價會完全偵測不到——
    // 這裡改成在啟動時，額外去抓「上次離線時間點」到「現在」這段區間的歷史 K 棒（含最高/最低價），
    // 只要區間內任何一根K棒的高/低價曾經觸及限價，就視為「離線期間已觸發」，用限價成交回補這筆交易。
    // 依離線區間長短自動選擇資料粒度（依 Yahoo Finance 對分鐘級資料的可查範圍上限調整，避免請求失敗）。
    // ============================================================
    async function checkOfflineLimitOrderTriggers() {
        if (!state.limitOrders || !state.limitOrders.length) return;
        const sinceTs = state.lastActiveAt;
        if (!sinceTs || sinceTs <= 0) return; // 沒有基準時間可比對（例如全新帳號、或本次更新前建立的舊資料），略過，交給之後的即時輪詢正常處理即可
        const nowSec = Math.floor(Date.now() / 1000), sinceSec = Math.floor(sinceTs / 1000);
        if (nowSec - sinceSec < 60) return; // 離線不到 1 分鐘，沒有另外查歷史資料的必要

        const daysDiff = (nowSec - sinceSec) / 86400;
        let interval = '1m'; if (daysDiff > 59) interval = '1d'; else if (daysDiff > 6) interval = '5m';

        const tickers = Array.from(new Set(state.limitOrders.map(o => o.ticker)));
        const barsByTicker = {};
        await Promise.all(tickers.map(async (t) => {
            try {
                const proxyUrl = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${t}?period1=${sinceSec}&period2=${nowSec}&interval=${interval}`)}`;
                const res = await fetch(proxyUrl, { cache: "no-store" }); const json = await res.json();
                const result = json.chart && json.chart.result && json.chart.result[0]; if (!result) return;
                const timestamps = result.timestamp || [], quote = result.indicators.quote[0];
                const highs = quote.high || [], lows = quote.low || [], closes = quote.close || [];
                const bars = [];
                for (let i = 0; i < timestamps.length; i++) {
                    if (closes[i] === null || closes[i] === undefined) continue;
                    bars.push({ t: timestamps[i] * 1000, h: highs[i] !== null && highs[i] !== undefined ? highs[i] : closes[i], l: lows[i] !== null && lows[i] !== undefined ? lows[i] : closes[i] });
                }
                barsByTicker[t] = bars;
            } catch (err) {}
        }));

        let changed = false;
        for (const order of state.limitOrders.slice()) {
            const bars = barsByTicker[order.ticker]; if (!bars || !bars.length) continue;
            // 找出離線區間內第一根「高低價曾觸及限價」的K棒，而不是只看目前最新報價
            const hitBar = bars.find(b => order.mode === 'BUY' ? b.l <= order.limitPrice : b.h >= order.limitPrice);
            if (!hitBar) continue;

            const result = executeTradeCore(order.ticker, order.mode, order.shares, order.limitPrice, { orderType: 'LIMIT' });
            const idx = state.limitOrders.findIndex(o => o.id === order.id);
            if (idx !== -1) state.limitOrders.splice(idx, 1);
            changed = true;

            const hitTimeText = new Date(hitBar.t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            if (result.success) {
                triggerDynamicFeedback(`離線期間限價單已觸價成交：${order.mode === 'BUY' ? '買進' : '賣出'} ${order.ticker} @ $${order.limitPrice.toFixed(2)} × ${order.shares} 股（約於 ${hitTimeText} 觸及限價）`, order.mode === 'BUY' ? 'buy' : 'sell', null, null);
            } else {
                triggerDynamicFeedback(`離線期間限價單曾觸價，但補算時${result.reason === 'cash' ? '資金' : '持股'}不足，已自動取消：${order.ticker}`, 'gray', null, null);
            }
        }
        if (changed) {
            rebuildNavHistoryFromLedger();
            state.lastModified = Date.now();
            saveData();
            renderPendingLimitOrders();
        }
    }
