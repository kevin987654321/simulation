// AcornTrade｜依帳本重算持倉、補登與撤銷交易
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    function applyDividendsToRecalcResult(result) {
        const curBase = getBaseCurrency();
        let cash = result.cash;
        const wallet = Object.assign({}, result.wallet);
        (state.dividends || []).forEach(d => {
            const divCur = d.baseCurrency || 'TWD';
            const amt = d.amountTWD || 0;
            if (!amt) return;
            if (divCur === curBase) {
                cash += amt;
            } else {
                wallet[divCur] = (wallet[divCur] || 0) + amt;
                if (Math.abs(wallet[divCur]) < 0.0001) delete wallet[divCur];
            }
        });
        return { cash, wallet };
    }

    function recalculateState(ledgerArray) {
        const curBase = getBaseCurrency();
        const initCap = getInitialCapitalRaw();
        const initCur = getInitialCapitalCurrency();
        let tempBalances = {};
        tempBalances[initCur] = initCap;
        let tempHoldings = {}, invalidSellIndices = [];
        for (let i = ledgerArray.length - 1; i >= 0; i--) {
            let r = ledgerArray[i];
            const recBase = r.baseCurrency || 'TWD';
            let rate = r.rate || getFxRate(getCurrencyForTicker(r.ticker), recBase);
            if (r.action === 'BUY') {
                // 💱 若這筆交易當初有使用貨幣庫存扣款（walletCurrency），依當初的實際扣款來源重新扣回；
                // 舊資料或未使用貨幣庫存的交易（無 walletCurrency 欄位）維持原本「全額從當時主要貨幣現金扣除」的行為，向下相容。
                if (r.walletCurrency) {
                    tempBalances[r.walletCurrency] = (tempBalances[r.walletCurrency] || 0) - (r.walletSpendNative || 0);
                    const cashSpend = r.cashSpendBase !== undefined ? r.cashSpendBase : (r.cashSpendTWD || 0);
                    tempBalances[recBase] = (tempBalances[recBase] || 0) - cashSpend;
                } else {
                    tempBalances[recBase] = (tempBalances[recBase] || 0) - r.total;
                }
                if (!tempHoldings[r.ticker]) tempHoldings[r.ticker] = { shares: 0, avgPrice: 0 };
                let h = tempHoldings[r.ticker], origTotalSpend = r.origTotalSpend || (r.total / rate);
                h.avgPrice = ((h.shares * h.avgPrice) + origTotalSpend) / (h.shares + r.shares); h.shares += r.shares;
            } else if (r.action === 'SELL') {
                if (!tempHoldings[r.ticker] || tempHoldings[r.ticker].shares < r.shares) { invalidSellIndices.push(i); continue; }
                if (r.walletCurrency) {
                    tempBalances[r.walletCurrency] = (tempBalances[r.walletCurrency] || 0) + (r.walletCreditNative || 0);
                } else {
                    tempBalances[recBase] = (tempBalances[recBase] || 0) + r.total;
                }
                let h = tempHoldings[r.ticker], costBasis = r.shares * h.avgPrice * rate;
                r.realizedPnL = r.total - costBasis; h.shares -= r.shares;
                if (h.shares === 0) delete tempHoldings[r.ticker];
            }
        }
        const tempCash = tempBalances[curBase] || 0;
        const tempWallet = {};
        Object.keys(tempBalances).forEach(c => {
            if (c === curBase) return;
            if (Math.abs(tempBalances[c]) >= 0.0001) tempWallet[c] = tempBalances[c];
        });
        return { cash: tempCash, wallet: tempWallet, holdings: tempHoldings, invalidSellIndices };
    }

    function insertHistoricalTrade() {
        const dateVal = document.getElementById("tm-date").value, hVal = document.getElementById("tm-hour").value, mVal = document.getElementById("tm-minute").value;
        const ticker = document.getElementById("tm-ticker").value.trim().toUpperCase(), action = document.getElementById("tm-action").value;
        const price = parseFloat(document.getElementById("tm-price").value), shares = parseInt(document.getElementById("tm-shares").value);
        
        if (!dateVal || hVal.length !== 2 || mVal.length !== 2) { alert("請確認日期與時分格式正確"); return; }
        if (!ticker || !price || !shares || shares <= 0 || price <= 0) { alert("請完整填寫所有欄位，且單價與股數須大於 0。"); return; }
        
        const timestamp = new Date(`${dateVal}T${hVal}:${mVal}`).getTime();
        if (timestamp > Date.now()) { alert("不能登錄未來的交易時間！"); return; }
        
        const baseCur = getBaseCurrency();
        const fxInputVal = parseFloat(document.getElementById("tm-fxrate")?.value);
        const rate = (!isNaN(fxInputVal) && fxInputVal > 0) ? fxInputVal : getCurrencyMultiplier(ticker);
        const origSubtotal = shares * price;
        const _costs = computeTradeCosts(ticker, origSubtotal, shares, action);
        const origFee = _costs.fee;
        const origTax = _costs.tax;
        const twdTotalSpend = (origSubtotal + origFee) * rate, twdTotalGet = (origSubtotal - origFee - origTax) * rate, twdFee = origFee * rate, twdTax = origTax * rate;
        
        let newTrade = { time: getFullFormattedTimeFromDate(timestamp), timestamp: timestamp, action: action, ticker: ticker, price: price, shares: shares, fee: action === 'BUY' ? twdFee : (twdFee + twdTax), tax: twdTax, total: action === 'BUY' ? twdTotalSpend : twdTotalGet, rate: rate, baseCurrency: baseCur, origTotalSpend: action === 'BUY' ? (origSubtotal + origFee) : null, realizedPnL: null };
        newTrade.settleAt = computeSettleAt(ticker, timestamp);
        let testLedger = JSON.parse(JSON.stringify(state.ledger)); testLedger.push(newTrade); testLedger.sort((a, b) => b.timestamp - a.timestamp); 
        
        let result = recalculateState(testLedger);
        if (result.cash < 0 && !confirm("此筆補登將導致現金變為負數，確認要強制補登嗎？")) return;
        if (result.invalidSellIndices.length > 0) { alert(`補登失敗：此操作將導致後續存在 ${result.invalidSellIndices.length} 筆無效賣出 (庫存不足)！`); return; }
        
        state.ledger = testLedger;
        reconcileDividendsAfterLedgerChange();
        const applied = applyDividendsToRecalcResult(result);
        state.cash = applied.cash; state.wallet = applied.wallet; state.holdings = result.holdings;
        document.getElementById("tm-ticker").value = ''; document.getElementById("tm-price").value = ''; document.getElementById("tm-shares").value = ''; document.getElementById("tm-fxrate").value = ''; document.getElementById("tm-fxrate").disabled = false;
        rebuildNavHistoryFromLedger(); state.lastModified = Date.now(); saveData(); triggerDynamicFeedback("已成功補登時光機交易", "buy", null, "INSERTED");
    }

    function undoTrade(index) {
        if(!confirm("確定要撤銷這筆交易嗎？系統會為你重新結算所有歷史損益與庫存。")) return;
        let testLedger = JSON.parse(JSON.stringify(state.ledger)); testLedger.splice(index, 1); 
        let result = recalculateState(testLedger);
        if (result.invalidSellIndices.length > 0) {
            if(!confirm(`⚠️ 警告：撤銷此筆買入將導致後續 ${result.invalidSellIndices.length} 筆賣出操作失效 (因庫存不足)。\n\n系統將【強制一併撤銷】這些無效的賣出。\n是否繼續？`)) return;
            result.invalidSellIndices.forEach(i => { testLedger[i]._invalid = true; }); testLedger = testLedger.filter(x => !x._invalid); result = recalculateState(testLedger);
        }
        state.ledger = testLedger;
        reconcileDividendsAfterLedgerChange();
        const applied = applyDividendsToRecalcResult(result);
        state.cash = applied.cash; state.wallet = applied.wallet; state.holdings = result.holdings;
        rebuildNavHistoryFromLedger(); state.lastModified = Date.now(); saveData(); triggerDynamicFeedback("交易已成功撤銷", "buy", null, "UNDONE");
    }
