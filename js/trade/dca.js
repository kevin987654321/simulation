// AcornTrade｜定期定額計畫
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。


    // 依使用者設定的頻率（每日／每週／每月），到期時以固定台幣金額換算成整股自動買進。
    // 與 checkLimitOrders 共用 executeTradeCore()，確保資金/貨幣庫存/分類帳邏輯一致。
    // ============================================================

    // 計算下一次執行時間：daily +1天、weekly +7天、monthly +1個月
    function computeNextDcaRun(fromTs, frequency) {
        const d = new Date(fromTs);
        if (frequency === 'daily') d.setDate(d.getDate() + 1);
        else if (frequency === 'weekly') d.setDate(d.getDate() + 7);
        else d.setMonth(d.getMonth() + 1);
        return d.getTime();
    }

    function createDcaPlan() {
        const tickerInput = document.getElementById('dca-ticker-input');
        const ticker = (tickerInput.value || '').trim().toUpperCase();
        if (!ticker) { alert('請輸入標的代號！'); return; }
        const amount = parseFloat(document.getElementById('dca-amount-input').value);
        if (!amount || amount <= 0) { alert('請輸入有效的每期投入金額！'); return; }
        const frequency = document.getElementById('dca-frequency-select').value;
        const runNow = document.getElementById('dca-run-now-checkbox').checked;
        const now = Date.now();
        const baseCur = getBaseCurrency();

        const plan = {
            id: 'DCA' + now + Math.floor(Math.random() * 1000),
            ticker: ticker,
            currency: baseCur,
            amountTWD: Math.round(amount),
            frequency: frequency,
            active: true,
            createdAt: now,
            nextRunAt: runNow ? now : computeNextDcaRun(now, frequency),
            lastRunAt: null,
            runCount: 0,
            totalInvestedTWD: 0,
            totalShares: 0
        };
        state.dcaPlans.push(plan);
        state.lastModified = Date.now();
        saveData();
        renderDcaPlansList();

        tickerInput.value = ''; document.getElementById('dca-amount-input').value = '';
        const freqLabel = { daily: '每日', weekly: '每週', monthly: '每月' };
        triggerDynamicFeedback(`已建立定期定額計畫：${ticker} ${freqLabel[frequency]} ${baseCur} $${Math.round(amount).toLocaleString()}`, 'buy', null, null);

        // 若尚未有該代號的報價快取，先補抓一次，讓「立即執行第一筆」可以馬上成交，而不必等下一輪 8 秒／30 分鐘輪詢
        if (!globalPriceCache[ticker]) { fetchHoldingsPrices().then(() => checkDcaPlans()); } else { checkDcaPlans(); }
    }

    function toggleDcaPlanActive(id) {
        const plan = (state.dcaPlans || []).find(p => p.id === id); if (!plan) return;
        plan.active = !plan.active;
        state.lastModified = Date.now(); saveData(); renderDcaPlansList();
    }
    window.toggleDcaPlanActive = toggleDcaPlanActive;

    function deleteDcaPlan(id) {
        const idx = (state.dcaPlans || []).findIndex(p => p.id === id); if (idx === -1) return;
        if (!confirm('確定要刪除這筆定期定額計畫嗎？（不會影響已經買入的持股）')) return;
        state.dcaPlans.splice(idx, 1);
        state.lastModified = Date.now(); saveData(); renderDcaPlansList();
    }
    window.deleteDcaPlan = deleteDcaPlan;

    function renderDcaPlansList() {
        const box = document.getElementById('dca-plans-list');
        if (!box) return;
        const plans = state.dcaPlans || [];
        if (!plans.length) { box.innerHTML = `<div style="text-align:center; color:#666; font-size:12px; padding:20px 0;">尚未建立任何定期定額計畫</div>`; return; }
        const freqLabel = { daily: '每日', weekly: '每週', monthly: '每月' };
        box.innerHTML = plans.slice().reverse().map(p => {
            const planCur = p.currency || 'TWD';
            return `
            <div class="limit-order-item" style="align-items:flex-start;">
                <div style="display:flex; flex-direction:column; gap:4px;">
                    <div style="font-weight:bold; font-size:13px; display:flex; align-items:center; gap:6px;">
                        ${p.ticker}
                        <span style="font-size:10px; font-weight:normal; padding:1px 6px; border-radius:4px; background:${p.active ? 'rgba(0,255,170,0.12)' : 'rgba(255,255,255,0.08)'}; color:${p.active ? 'var(--color-buy)' : '#888'};">${p.active ? '執行中' : '已暫停'}</span>
                    </div>
                    <div style="font-size:11px; color:#888;">${freqLabel[p.frequency]} ${planCur} $${p.amountTWD.toLocaleString()} · 下次執行 ${new Date(p.nextRunAt).toLocaleDateString()}</div>
                    <div style="font-size:10.5px; color:#666;">已執行 ${p.runCount || 0} 次 · 累計投入 ${planCur} $${Math.round(p.totalInvestedTWD || 0).toLocaleString()} · 累積 ${(p.totalShares || 0).toLocaleString()} 股</div>
                </div>
                <div style="display:flex; flex-direction:column; gap:6px;">
                    <button onclick="toggleDcaPlanActive('${p.id}')" title="${p.active ? '暫停' : '恢復'}" style="background:rgba(255,255,255,0.06); color:#ccc; border:1px solid rgba(255,255,255,0.15); padding:4px 8px; border-radius:4px; cursor:pointer; font-size:11px;"><i class="fa-solid ${p.active ? 'fa-pause' : 'fa-play'}"></i></button>
                    <button onclick="deleteDcaPlan('${p.id}')" title="刪除" style="background:rgba(255,69,96,0.15); color:var(--color-sell); border:1px solid rgba(255,69,96,0.3); padding:4px 8px; border-radius:4px; cursor:pointer; font-size:11px;"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `;
        }).join('');
    }

    // 每次檢查最多為每筆計畫執行一期，避免長時間未開啟 App 時瞬間補算出大量交易；
    // 若補算後的下次執行時間仍在過去（例如關閉數月），持續往後推算直到落在未來為止，但不會補買過去錯過的期數。
    function checkDcaPlans() {
        if (!state.dcaPlans || !state.dcaPlans.length) return;
        let changed = false;
        const now = Date.now();
        const curBase = getBaseCurrency();
        const freqLabel = { daily: '每日', weekly: '每週', monthly: '每月' };
        for (const plan of state.dcaPlans) {
            if (!plan.active) continue;
            if (now < plan.nextRunAt) continue;
            const price = globalPriceCache[plan.ticker] !== undefined ? globalPriceCache[plan.ticker] : (plan.ticker === currentTicker ? currentRealPrice : null);
            if (price === null || price === undefined || price <= 0) continue; // 報價尚未就緒，下次輪詢再試，nextRunAt 暫不推進

            const planCur = plan.currency || 'TWD';
            const tickerCur = getCurrencyForTicker(plan.ticker);
            const budgetInTickerCur = convertAmount(plan.amountTWD, planCur, tickerCur);
            const shares = maxAffordableShares(plan.ticker, budgetInTickerCur, price);
            changed = true;
            let guard = 0;
            plan.nextRunAt = computeNextDcaRun(plan.nextRunAt, plan.frequency);
            while (plan.nextRunAt <= now && guard < 1000) { plan.nextRunAt = computeNextDcaRun(plan.nextRunAt, plan.frequency); guard++; }

            if (shares <= 0) {
                triggerDynamicFeedback(`定期定額本期略過：${plan.ticker} 金額不足以買進 1 股`, 'gray', null, null);
                continue;
            }
            const result = executeTradeCore(plan.ticker, 'BUY', shares, price, { orderType: 'DCA' });
            if (result.success) {
                plan.lastRunAt = now; plan.runCount = (plan.runCount || 0) + 1;
                plan.totalInvestedTWD = (plan.totalInvestedTWD || 0) + convertAmount(result.twdTotalSpend, curBase, planCur);
                plan.totalShares = (plan.totalShares || 0) + shares;
                triggerDynamicFeedback(`定期定額（${freqLabel[plan.frequency]}）自動買進：${plan.ticker} ${shares} 股（約 ${curBase} $${Math.round(result.twdTotalSpend).toLocaleString()}）`, 'buy', null, null, { variant: 'buy-order' });
            } else {
                triggerDynamicFeedback(`定期定額本期略過：${plan.ticker} 資金不足`, 'gray', null, null);
            }
        }
        if (changed) {
            rebuildNavHistoryFromLedger();
            state.lastModified = Date.now();
            saveData();
            renderDcaPlansList();
        }
    }
