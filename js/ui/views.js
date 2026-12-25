// AcornTrade｜風險指標（最大回撤、夏普值）與 updateAllViews
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // 📉📐 最大回撤 (Max Drawdown) 與夏普值 (Sharpe Ratio)：皆依 state.navHistory.data（帳戶淨值歷史紀錄點）計算。
    // 因紀錄點是「每筆交易 + 即時報價刷新」觸發，時間間隔並不固定，並非嚴格意義上的「每日」取樣，
    // 故此處的夏普值為「未年化」版本（單純以各紀錄點間報酬率的平均值 / 標準差計算），僅供相對比較參考，非學術嚴謹的年化夏普值。
    function computeMaxDrawdown(navArr) {
        if (!navArr || navArr.length < 2) return null;
        let peak = navArr[0], maxDD = 0;
        for (let i = 1; i < navArr.length; i++) {
            if (navArr[i] > peak) peak = navArr[i];
            if (peak > 0) { const dd = (navArr[i] - peak) / peak; if (dd < maxDD) maxDD = dd; }
        }
        return maxDD; // 負數小數，例如 -0.123 代表回撤 12.3%
    }

    function computeSharpeRatio(navArr) {
        if (!navArr || navArr.length < 3) return null;
        const returns = [];
        for (let i = 1; i < navArr.length; i++) {
            if (navArr[i - 1] > 0) returns.push((navArr[i] - navArr[i - 1]) / navArr[i - 1]);
        }
        if (returns.length < 2) return null;
        const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
        const variance = returns.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (returns.length - 1);
        const stdev = Math.sqrt(variance);
        if (stdev === 0) return null;
        return mean / stdev;
    }

    function updateHoldingsRiskMetrics() {
        const mddEl = document.getElementById("holdings-max-drawdown"), sharpeEl = document.getElementById("holdings-sharpe-ratio");
        if (!mddEl || !sharpeEl) return; // 尚未渲染到「庫存與資產損益」頁面時，元素不存在，略過即可
        const navArr = (state.navHistory && state.navHistory.data) ? state.navHistory.data.filter(v => v !== null && v !== undefined) : [];
        const mdd = computeMaxDrawdown(navArr);
        mddEl.innerText = mdd === null ? "資料不足" : `${(mdd * 100).toFixed(1)}%`;
        mddEl.style.color = (mdd !== null && mdd < 0) ? "var(--color-down)" : "";
        const sharpe = computeSharpeRatio(navArr);
        sharpeEl.innerText = sharpe === null ? "資料不足" : sharpe.toFixed(2);
        sharpeEl.style.color = sharpe === null ? "" : (sharpe >= 0 ? "var(--color-up)" : "var(--color-down)");
    }

    function updateAllViews(animate = true) {
        let holdingsVal = 0, totalCost = 0, unrealizedPnlNet = 0;
        for(let t in state.holdings) { 
            const rate = getCurrencyMultiplier(t);
            let price = globalPriceCache[t] || (t === currentTicker && currentRealPrice !== null ? currentRealPrice : state.holdings[t].avgPrice); 
            const val = state.holdings[t].shares * price * rate, costBasis = state.holdings[t].shares * state.holdings[t].avgPrice * rate;
            // 🩹 未實現損益改以「若現在賣出」計算淨損益：市值先扣掉賣出時會產生的手續費與證交稅，再減去持股成本
            const { feeRate, taxRate } = getMarketFeeConfig(t, state.holdings[t].shares, price);
            unrealizedPnlNet += (val - val * feeRate - val * taxRate) - costBasis;

            holdingsVal += val; 
            totalCost += costBasis; 
        }
        const baseCur = getBaseCurrency();
        const walletValBase = getWalletValueBase();
        const nav = state.cash + walletValBase + holdingsVal, pnl = unrealizedPnlNet;
        const initCapBase = getInitialCapitalInBase(state);
        const assetMultiple = initCapBase > 0 ? (nav / initCapBase) : 0;
        // 🩹 將總資產與初始本金倍率快取於 state 同步至雲端：
        // assetMultiple 為精確倍率；totalAssetsTWD 以 1,000,000 歸一化倍率寫入，確保既有 GAS 後端也能正確回傳好友的初始本金倍率
        state.totalAssets = nav;
        state.assetMultiple = Number(assetMultiple.toFixed(4));
        state.totalAssetsTWD = assetMultiple * 1000000;
        document.getElementById("nav-total").innerText = `$ ${Math.floor(nav).toLocaleString()}`;
        const settledCashBase = getSettledBalance(baseCur);
        { const _pb = getPendingBuyPayable(baseCur), _ps = getPendingSettlement(baseCur), _navCashEl = document.getElementById("nav-cash");
            _navCashEl.innerText = `$ ${Math.floor(settledCashBase).toLocaleString()}`;
            _navCashEl.title = (_pb > 0.5 || _ps > 0.5) ? `帳戶餘額（${baseCur}，依交割日計）。待付款 ${Math.floor(_pb).toLocaleString()}、待入帳 ${Math.floor(_ps).toLocaleString()}；目前可用 ${Math.floor(state.cash - _ps).toLocaleString()}` : `${baseCur} 現金餘額`; }
        document.getElementById("nav-holdings").innerText = `$ ${Math.floor(holdingsVal).toLocaleString()}`;
        document.getElementById("nav-pnl").innerText = `${pnl >= 0 ? '+' : ''}$ ${Math.floor(pnl).toLocaleString()} (${totalCost > 0 ? ((pnl/totalCost)*100).toFixed(1) : 0}%)`;
        document.getElementById("nav-pnl").style.color = pnl >= 0 ? "var(--color-up)" : "var(--color-down)";

        // 極簡數值條：白色線條「可用現金餘額（含各貨幣現金等值） + 證券庫存總值 = 100%」
        const cashForBar = Math.max(0, settledCashBase) + Math.max(0, walletValBase);
        const holdingsForBar = Math.max(0, holdingsVal);
        const barSum = cashForBar + holdingsForBar;
        const cashBarPct = barSum > 0 ? (cashForBar / barSum) * 100 : 0;
        const holdingsBarPct = barSum > 0 ? (100 - cashBarPct) : 0;
        const cashBarEl = document.getElementById('nav-cash-bar-fill');
        const holdingsBarEl = document.getElementById('nav-holdings-bar-fill');
        if (cashBarEl) {
            cashBarEl.style.width = `${cashBarPct.toFixed(2)}%`;
            cashBarEl.style.minWidth = (cashBarPct > 0 && cashBarPct < 2.5) ? '4px' : '0px';
        }
        if (holdingsBarEl) {
            holdingsBarEl.style.width = `${holdingsBarPct.toFixed(2)}%`;
            holdingsBarEl.style.minWidth = (holdingsBarPct > 0 && holdingsBarPct < 2.5) ? '4px' : '0px';
        }
        if (typeof updateBaseCurrencyUI === 'function') updateBaseCurrencyUI();

        // 若目前正顯示「貨幣庫存」分頁，隨每輪報價/匯率刷新同步更新其內容
        if (document.getElementById('holdings-subview-currency') && document.getElementById('holdings-subview-currency').style.display !== 'none') renderCurrencyInventory();

        checkStopLossTrigger(pnl, totalCost);

        document.getElementById("holdings-table-body").innerHTML = Object.keys(state.holdings).length ? Object.keys(state.holdings).map(t => {
            const rate = getCurrencyMultiplier(t), h = state.holdings[t];
            const curP = globalPriceCache[t] || (t === currentTicker && currentRealPrice !== null ? currentRealPrice : h.avgPrice);
            const val = h.shares * curP * rate;
            const { feeRate, taxRate } = getMarketFeeConfig(t, h.shares, curP);
            // 🩹 與主頁「未實現總損益」邏輯一致：扣掉若現在賣出會產生的手續費及證交稅
            const itemPnl = (val - val * feeRate - val * taxRate) - (h.shares * h.avgPrice * rate);
            const breakEvenPrice = h.avgPrice / (1 - feeRate - taxRate);

            return `<tr>
                <td style="font-weight:bold; color:var(--color-acc)">${t}</td><td>${formatShares(h.shares)}</td>
                <td><div style="font-weight:bold;">$${h.avgPrice.toFixed(2)}</div><div style="font-size:10px; color:var(--color-warn); margin-top:2px;">低於 $${breakEvenPrice.toFixed(2)} 虧損</div></td>
                <td>$${curP.toFixed(2)}</td><td>$${Math.floor(val).toLocaleString()}</td>
                <td style="color:${itemPnl>=0?'var(--color-up)':'var(--color-down)'}; font-weight:bold;">${itemPnl>=0?'+':''}$${Math.floor(itemPnl).toLocaleString()}</td>
                <td><button onclick="openSltpSetupModal('${t}')" title="新增停損／停利單" style="background:rgba(254,176,25,0.15); color:var(--color-warn); border:1px solid rgba(254,176,25,0.3); padding:5px 9px; border-radius:4px; cursor:pointer; font-weight:bold; font-size:11px; white-space:nowrap;">自動條件單</button></td>
            </tr>`;
        }).join("") : `<tr><td colspan="7" style="text-align:center; color:#555; padding:40px;">尚未持有任何證券</td></tr>`;

        updateHoldingsRiskMetrics();

        renderHoldingsAllocationChart();

        renderLedgerTable();

        renderDividendsTable();
        renderAllCharts(animate);
    }

    // 👆 極簡數值條「按著時才顯示數值，放開恢復數值條」（支援滑鼠按住與手機觸控按住）
    (function bindStatBarPressHold() {
        const cards = document.querySelectorAll('.stat-bar-card');
        if (!cards.length) return;
        const releaseAll = () => cards.forEach(c => c.classList.remove('pressing'));
        cards.forEach(card => {
            const press = () => card.classList.add('pressing');
            const release = () => card.classList.remove('pressing');
            card.addEventListener('pointerdown', press);
            card.addEventListener('pointerup', release);
            card.addEventListener('pointercancel', release);
            card.addEventListener('pointerleave', release);
            card.addEventListener('mousedown', press);
            card.addEventListener('mouseup', release);
            card.addEventListener('mouseleave', release);
            card.addEventListener('touchstart', press, { passive: true });
            card.addEventListener('touchend', release);
            card.addEventListener('touchcancel', release);
            card.addEventListener('contextmenu', e => e.preventDefault());
        });
        window.addEventListener('mouseup', releaseAll);
        window.addEventListener('touchend', releaseAll);
        window.addEventListener('touchcancel', releaseAll);
        window.addEventListener('blur', releaseAll);
    })();
